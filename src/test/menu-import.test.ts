import { describe, expect, it } from "vitest";
import { csvTemplate, importFromCsv, importFromMenuPhoto, parseAllergenCell, parseCsv, payloadIsEmpty } from "@/lib/menu-import";

describe("Menu CSV import", () => {
  it("parses quoted fields, doubled quotes and line breaks inside quotes", () => {
    expect(parseCsv('a,"b, c","say ""hi"""\r\n"line\nbreak",x,\n')).toEqual([["a", "b, c", 'say "hi"'], ["line\nbreak", "x", ""]]);
  });
  it("keeps 'not checked yet' apart from 'no allergens'", () => {
    expect(parseAllergenCell("")).toEqual({ allergens: undefined, unknown: [] });
    expect(parseAllergenCell("none")).toEqual({ allergens: [], unknown: [] });
    expect(parseAllergenCell("soy; tree nut, Gluten")).toEqual({ allergens: ["Tree Nuts", "Soybeans"], unknown: ["Gluten"] });
  });
  it("imports the template: dishes grouped, ingredients shared, prices read", () => {
    const { payload, problems } = importFromCsv(csvTemplate);
    expect(problems).toEqual([]);
    expect(payload.dishes.map(d => [d.name, d.price, d.ingredients])).toEqual([
      ["Carne Asada Taco", 4.5, ["Salsa Roja", "Flour Tortilla"]],
      ["Quesadilla", 9, ["Flour Tortilla"]],
    ]);
    expect(payload.dishes[1]?.allergens).toEqual(["Milk"]);
    expect(payload.ingredients.map(i => i.name)).toEqual(["Salsa Roja", "Flour Tortilla", "Crema"]);
    expect(payload.ingredients[0]).toMatchObject({ allergens: [], barcode: "0750000000011" });
  });
  it("reports rows it can't use instead of guessing", () => {
    const { problems } = importFromCsv("dish,ingredient,ingredient_allergens,price\nTaco,Salsa,Gluten,abc\n");
    expect(problems.map(p => p.row)).toContain(2);
    expect(problems.some(p => /Gluten/.test(p.message))).toBe(true);
  });
  it("ignores the byte-order mark Excel adds", () => {
    expect(importFromCsv("\uFEFF" + csvTemplate).problems).toEqual([]);
  });
  it("needs the dish or ingredient column", () => {
    expect(importFromCsv("name,price\nTaco,3\n").problems.length).toBeGreaterThan(0);
  });
});

describe("Menu photo import", () => {
  it("never assigns allergens to dishes or new ingredients read from a photo", () => {
    const payload = importFromMenuPhoto({ dishes: [{ name: "Pad Thai", category: "", description: "Rice noodles, peanuts", price: 14, likely_ingredients: ["Peanuts", "rice noodles", "Tamarind Sauce"] }] }, ["Rice Noodles"]);
    expect(payload.dishes[0]).toMatchObject({ category: "Menu", allergens: [], ingredients: ["Peanuts", "Rice Noodles", "Tamarind Sauce"] });
    expect(payload.ingredients.every(i => i.allergens === undefined)).toBe(true);
    expect(payload.ingredients.map(i => i.name)).toEqual(["Peanuts", "Tamarind Sauce"]);
  });
  it("treats an empty reading as nothing to import", () => {
    expect(payloadIsEmpty(importFromMenuPhoto({ dishes: [] }))).toBe(true);
  });
});
