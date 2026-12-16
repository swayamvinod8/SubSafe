import { z } from "zod";
import { allergens, isAllergen, type Allergen } from "./allergens";

// What import_menu in the database accepts. `allergens: undefined` on an ingredient means
// "not checked yet": it imports flagged as unverified instead of as allergen-free.
export type ImportIngredient = { name: string; category: string; brand: string; allergens?: Allergen[]; barcode?: string };
export type ImportDish = { name: string; category: string; description: string; price: number | null; allergens: Allergen[]; ingredients: string[] };
export type ImportPayload = { ingredients: ImportIngredient[]; dishes: ImportDish[] };
export type ImportProblem = { row: number; message: string };

export const csvColumns = ["dish", "category", "description", "price", "dish_allergens", "ingredient", "ingredient_category", "brand", "ingredient_allergens", "barcode"] as const;

export const csvTemplate = [
  csvColumns.join(","),
  'Carne Asada Taco,Tacos,Grilled steak with salsa,4.50,,Salsa Roja,Sauces,Casa Roja,none,0750000000011',
  'Carne Asada Taco,Tacos,Grilled steak with salsa,4.50,,Flour Tortilla,Bakery,Sonora Tortillas,Wheat,',
  'Quesadilla,Plates,"Cheese, tortilla",9.00,Milk,Flour Tortilla,Bakery,Sonora Tortillas,Wheat,',
  ',,,,,Crema,Dairy,Lala,Milk,',
].join("\n");

// RFC 4180 CSV: quoted fields, doubled quotes, commas and newlines inside quotes.
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const source = text.replace(/^\uFEFF/, ""); // Excel adds a byte-order mark
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(field); field = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += char;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((cell) => cell.trim()));
}

// "Milk; Wheat", "Milk|Wheat" or a quoted "Milk, Wheat" → ["Milk", "Wheat"]. "none" → []. Empty → undefined (not checked yet).
export function parseAllergenCell(cell: string): { allergens?: Allergen[]; unknown: string[] } {
  const value = cell.trim();
  if (!value) return { unknown: [] };
  if (/^(none|no|-)$/i.test(value)) return { allergens: [], unknown: [] };
  const parts = value.split(/[;|,]/).map((part) => part.trim()).filter(Boolean);
  const found: Allergen[] = [];
  const unknown: string[] = [];
  for (const part of parts) {
    const match = allergens.find((a) => a.toLowerCase() === part.toLowerCase() || (a === "Soybeans" && /^soy$/i.test(part)) || (a === "Tree Nuts" && /^tree ?nuts?$/i.test(part)) || (a === "Shellfish" && /^crustacean shellfish$/i.test(part)) || (a === "Eggs" && /^egg$/i.test(part)) || (a === "Peanuts" && /^peanut$/i.test(part)));
    if (match) { if (!found.includes(match)) found.push(match); } else unknown.push(part);
  }
  return { allergens: allergens.filter((a) => found.includes(a)), unknown };
}

export function importFromCsv(text: string): { payload: ImportPayload; problems: ImportProblem[] } {
  const rows = parseCsv(text);
  const problems: ImportProblem[] = [];
  const header = (rows[0] ?? []).map((cell) => cell.trim().toLowerCase().replace(/\s+/g, "_"));
  const col = (name: (typeof csvColumns)[number]) => header.indexOf(name);
  if (col("dish") < 0 && col("ingredient") < 0) {
    return { payload: { ingredients: [], dishes: [] }, problems: [{ row: 1, message: `The first row must be the column names: ${csvColumns.join(", ")}` }] };
  }
  const get = (row: string[], name: (typeof csvColumns)[number]) => (col(name) >= 0 ? (row[col(name)] ?? "").trim() : "");
  const ingredients = new Map<string, ImportIngredient>();
  const dishes = new Map<string, ImportDish>();
  rows.slice(1).forEach((row, index) => {
    const line = index + 2;
    const ingredientName = get(row, "ingredient");
    if (ingredientName) {
      const parsed = parseAllergenCell(get(row, "ingredient_allergens"));
      if (parsed.unknown.length) problems.push({ row: line, message: `Unknown allergen "${parsed.unknown.join(", ")}" for ${ingredientName}. Use: ${allergens.join(", ")}.` });
      const barcode = get(row, "barcode").replace(/\s/g, "");
      if (barcode && !/^[0-9]{8,14}$/.test(barcode)) problems.push({ row: line, message: `Barcode for ${ingredientName} must be 8 to 14 digits.` });
      const existing = ingredients.get(ingredientName.toLowerCase());
      const next: ImportIngredient = {
        name: existing?.name ?? ingredientName,
        category: get(row, "ingredient_category") || existing?.category || "Other",
        brand: get(row, "brand") || existing?.brand || "Standard brand",
        ...(parsed.allergens ?? existing?.allergens ? { allergens: parsed.allergens ?? existing?.allergens ?? [] } : {}),
        ...(barcode || existing?.barcode ? { barcode: barcode || existing?.barcode || "" } : {}),
      };
      ingredients.set(ingredientName.toLowerCase(), next);
    }
    const dishName = get(row, "dish");
    if (!dishName) return;
    const priceText = get(row, "price").replace(/[$,\s]/g, "");
    const price = priceText ? Number(priceText) : null;
    if (priceText && (!Number.isFinite(price) || (price ?? 0) < 0)) problems.push({ row: line, message: `Price "${get(row, "price")}" for ${dishName} is not a number.` });
    const dishAllergens = parseAllergenCell(get(row, "dish_allergens"));
    if (dishAllergens.unknown.length) problems.push({ row: line, message: `Unknown allergen "${dishAllergens.unknown.join(", ")}" for ${dishName}.` });
    const existing = dishes.get(dishName.toLowerCase());
    const dish: ImportDish = existing ?? { name: dishName, category: "Menu", description: "", price: null, allergens: [], ingredients: [] };
    dish.category = get(row, "category") || dish.category;
    dish.description = get(row, "description") || dish.description;
    if (priceText && Number.isFinite(price)) dish.price = price;
    dish.allergens = [...new Set([...dish.allergens, ...(dishAllergens.allergens ?? [])])];
    const linked = ingredientName ? ingredients.get(ingredientName.toLowerCase())?.name : undefined;
    if (linked && !dish.ingredients.includes(linked)) dish.ingredients.push(linked);
    dishes.set(dishName.toLowerCase(), dish);
  });
  if (!ingredients.size && !dishes.size) problems.push({ row: 2, message: "No dishes or ingredients found below the column names." });
  return { payload: { ingredients: [...ingredients.values()], dishes: [...dishes.values()] }, problems };
}

// Claude's reading of a menu photo: dishes and the ingredients their descriptions name.
export const menuPhotoSchema = z.object({
  dishes: z.array(z.object({
    name: z.string().max(120),
    category: z.string().max(60),
    description: z.string().max(500),
    price: z.number().nullable(),
    likely_ingredients: z.array(z.string().max(120)).max(20),
  })).max(200),
});
export type MenuPhotoResult = z.infer<typeof menuPhotoSchema>;

// Ingredients guessed from a menu photo never claim allergens: staff confirm them, or scan their labels.
export function importFromMenuPhoto(result: MenuPhotoResult, knownIngredients: readonly string[] = []): ImportPayload {
  const known = new Map(knownIngredients.map((name) => [name.toLowerCase(), name]));
  const ingredients = new Map<string, ImportIngredient>();
  const dishes = result.dishes.filter((d) => d.name.trim()).map((d) => {
    const names = [...new Set(d.likely_ingredients.map((n) => n.trim()).filter(Boolean))].map((name) => {
      const existing = known.get(name.toLowerCase());
      if (existing) return existing;
      if (!ingredients.has(name.toLowerCase())) ingredients.set(name.toLowerCase(), { name, category: "Other", brand: "Standard brand" });
      return ingredients.get(name.toLowerCase())!.name;
    });
    return { name: d.name.trim(), category: d.category.trim() || "Menu", description: d.description.trim(), price: d.price, allergens: [], ingredients: names };
  });
  return { ingredients: [...ingredients.values()], dishes };
}

export function payloadIsEmpty(payload: ImportPayload) {
  return !payload.dishes.length && !payload.ingredients.length;
}

export function isKnownAllergen(value: string) {
  return isAllergen(value);
}
