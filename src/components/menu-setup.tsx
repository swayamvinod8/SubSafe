import { useRef, useState } from "react";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Camera, Download, FileSpreadsheet, Pencil, Plus, Save, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useRestaurant } from "@/components/subsafe-shell";
import { allergens, type Allergen } from "@/lib/allergens";
import { csvTemplate, importFromCsv, importFromMenuPhoto, payloadIsEmpty, type ImportPayload, type ImportProblem } from "@/lib/menu-import";
import { deleteIngredient, deleteMenuItem, importMenu, readMenuPhoto, saveIngredient, saveMenuItem } from "@/lib/menu-setup.functions";
import { updateRestaurant } from "@/lib/restaurant.functions";
import { uploadPhoto, acceptedPhotoTypes } from "@/lib/photo-upload";
import { inventoryQuery, type Inventory } from "@/lib/subsafe";

type Ingredient = Inventory["ingredients"][number];
type Dish = Inventory["dishes"][number];

function useRefresh() {
  const client = useQueryClient();
  const { restaurant } = useRestaurant();
  return () => Promise.all([client.invalidateQueries({ queryKey: ["staff"] }), client.invalidateQueries({ queryKey: ["guest-menu", restaurant.slug] })]);
}

function AllergenPicker({ value, onChange, label }: { value: Allergen[]; onChange: (value: Allergen[]) => void; label: string }) {
  return <div className="ss-chips small" role="group" aria-label={label}>
    {allergens.map(a => {
      const on = value.includes(a);
      return <button type="button" key={a} className={on ? "ss-chip on" : "ss-chip"} aria-pressed={on} onClick={() => onChange(on ? value.filter(x => x !== a) : [...value, a])}>{a}</button>;
    })}
  </div>;
}

export function MenuSetup() {
  const { restaurant } = useRestaurant();
  const { data } = useSuspenseQuery(inventoryQuery(restaurant.id));
  return <div className="ss-menu-setup">
    <ImportPanel data={data} />
    <IngredientsPanel data={data} />
    <DishesPanel data={data} />
    <SettingsPanel />
  </div>;
}

function ImportPanel({ data }: { data: Inventory }) {
  const { restaurant } = useRestaurant();
  const refresh = useRefresh();
  const runImport = useServerFn(importMenu);
  const readPhoto = useServerFn(readMenuPhoto);
  const [preview, setPreview] = useState<{ payload: ImportPayload; problems: ImportProblem[]; from: "csv" | "photo" } | null>(null);
  const [busy, setBusy] = useState("");
  const csvInput = useRef<HTMLInputElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const templateUrl = `data:text/csv;charset=utf-8,${encodeURIComponent(csvTemplate)}`;

  async function onCsv(file: File) {
    if (file.size > 2 * 1024 * 1024) { toast.error("Use a CSV file under 2 MB."); return; }
    setPreview({ ...importFromCsv(await file.text()), from: "csv" });
    if (csvInput.current) csvInput.current.value = "";
  }
  async function onPhoto(file: File) {
    setBusy("Reading your menu…");
    try {
      const photo = await uploadPhoto(restaurant.id, file);
      const result = await readPhoto({ data: { restaurantId: restaurant.id, photoPath: photo.path } });
      if (!result.ok) { toast.error(result.error); return; }
      setPreview({ payload: importFromMenuPhoto(result.menu, data.ingredients.map(i => i.name)), problems: [], from: "photo" });
    } catch (e) { toast.error(e instanceof Error ? e.message : "The menu photo could not be read."); }
    finally { setBusy(""); if (photoInput.current) photoInput.current.value = ""; }
  }
  async function confirmImport() {
    if (!preview) return;
    setBusy("Importing…");
    try {
      const result = await runImport({ data: { restaurantId: restaurant.id, menu: preview.payload } });
      if (!result.ok) { toast.error(result.error); return; }
      toast.success(`Imported ${result.counts.dishes} dishes and ${result.counts.ingredients} ingredients.`);
      setPreview(null);
      await refresh();
    } catch { toast.error("The import could not be saved. Nothing was changed."); }
    finally { setBusy(""); }
  }
  const unverified = preview?.payload.ingredients.filter(i => !i.allergens).length ?? 0;
  return <section className="inventory-section" aria-labelledby="import-heading">
    <div className="section-heading"><h2 id="import-heading">Import your menu</h2></div>
    <div className="ss-import-options">
      <div className="ss-scan-card">
        <h3><FileSpreadsheet size={17} aria-hidden="true" />From a spreadsheet</h3>
        <p>One row per dish and ingredient. Leave ingredient allergens blank if you haven’t checked them; write “none” if there are none.</p>
        <div className="ss-actions">
          <Button variant="outline" asChild><a href={templateUrl} download="subsafe-menu-template.csv"><Download />Template</a></Button>
          <input ref={csvInput} id="menu-csv" className="sr-only" type="file" accept=".csv,text/csv" onChange={e => { const f = e.target.files?.[0]; if (f) void onCsv(f); }} />
          <Button asChild disabled={Boolean(busy)}><label htmlFor="menu-csv"><Upload />Upload CSV</label></Button>
        </div>
      </div>
      <div className="ss-scan-card">
        <h3><Camera size={17} aria-hidden="true" />From a photo of your menu</h3>
        <p>SubSafe lists the dishes and the ingredients the menu names. It never guesses allergens: you confirm each ingredient after.</p>
        <input ref={photoInput} id="menu-photo" className="sr-only" type="file" accept={acceptedPhotoTypes.join(",")} onChange={e => { const f = e.target.files?.[0]; if (f) void onPhoto(f); }} />
        <Button asChild variant="outline" disabled={Boolean(busy)}><label htmlFor="menu-photo"><Camera />{busy === "Reading your menu…" ? busy : "Choose menu photo"}</label></Button>
      </div>
    </div>
    {preview && <div className="ss-import-preview">
      <h3>Check before importing</h3>
      {preview.problems.map(p => <p key={`${p.row}-${p.message}`} className="ss-warn"><AlertTriangle size={15} aria-hidden="true" />Row {p.row}: {p.message}</p>)}
      {payloadIsEmpty(preview.payload) ? <p>Nothing to import.</p> : <>
        <p>{preview.payload.dishes.length} dishes · {preview.payload.ingredients.length} ingredients{unverified ? ` · ${unverified} without confirmed allergens (flagged until you fill them in)` : ""}. Dishes and ingredients with the same name are updated, not duplicated.</p>
        <ul className="ss-preview-list">{preview.payload.dishes.slice(0, 30).map(d => <li key={d.name}><strong>{d.name}</strong> · {d.ingredients.join(", ") || "no ingredients listed"}</li>)}</ul>
        {preview.payload.dishes.length > 30 && <p className="ss-hint">…and {preview.payload.dishes.length - 30} more.</p>}
      </>}
      <div className="ss-actions">
        <Button variant="ghost" onClick={() => setPreview(null)}>Cancel</Button>
        <Button disabled={Boolean(busy) || payloadIsEmpty(preview.payload) || preview.problems.length > 0 && preview.from === "csv" && preview.payload.dishes.length === 0} onClick={() => void confirmImport()}>{busy === "Importing…" ? busy : "Import"}</Button>
      </div>
    </div>}
  </section>;
}

function IngredientsPanel({ data }: { data: Inventory }) {
  const [editing, setEditing] = useState<Ingredient | "new" | null>(null);
  return <section className="inventory-section" aria-labelledby="ing-heading">
    <div className="section-heading"><h2 id="ing-heading">Ingredients <span className="subtle-badge">{data.ingredients.length}</span></h2><Button variant="outline" size="sm" onClick={() => setEditing("new")}><Plus />Add ingredient</Button></div>
    {editing === "new" && <IngredientForm onDone={() => setEditing(null)} />}
    <ul className="ss-edit-list">
      {data.ingredients.map(i => editing !== "new" && editing?.id === i.id ? <li key={i.id}><IngredientForm ingredient={i} onDone={() => setEditing(null)} /></li> : <li key={i.id}>
        <span><strong>{i.name}</strong><small>{i.default_brand} · {i.allergens_unverified ? <em className="ss-unverified">allergens not confirmed</em> : i.default_allergens.join(", ") || "no major allergens"}{i.is_substituted ? " · swap in use" : ""}</small></span>
        <Button variant="ghost" size="sm" onClick={() => setEditing(i)}><Pencil />Edit</Button>
      </li>)}
    </ul>
  </section>;
}

function IngredientForm({ ingredient, onDone }: { ingredient?: Ingredient; onDone: () => void }) {
  const { restaurant } = useRestaurant();
  const refresh = useRefresh();
  const save = useServerFn(saveIngredient);
  const remove = useServerFn(deleteIngredient);
  const [name, setName] = useState(ingredient?.name ?? "");
  const [category, setCategory] = useState(ingredient?.category ?? "");
  const [brand, setBrand] = useState(ingredient?.default_brand ?? "");
  const [list, setList] = useState<Allergen[]>((ingredient?.default_allergens ?? []) as Allergen[]);
  const [barcode, setBarcode] = useState(ingredient?.default_barcode ?? "");
  const [busy, setBusy] = useState(false);
  async function act(task: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    setBusy(true);
    try {
      const result = await task();
      if (!result.ok) { toast.error(result.error); return; }
      toast.success(success); await refresh(); onDone();
    } catch { toast.error("SubSafe could not connect. Try again."); }
    finally { setBusy(false); }
  }
  return <form className="ss-edit-form" onSubmit={e => { e.preventDefault(); void act(() => save({ data: { restaurantId: restaurant.id, ingredientId: ingredient?.id ?? null, name, category, brand, allergens: list, barcode: barcode.replace(/\D/g, "") } }), "Ingredient saved."); }}>
    <div className="ss-form-grid">
      <label>Name<input required maxLength={120} value={name} onChange={e => setName(e.target.value)} /></label>
      <label>Category<input maxLength={60} value={category} onChange={e => setCategory(e.target.value)} /></label>
      <label>Usual brand<input required maxLength={200} value={brand} onChange={e => setBrand(e.target.value)} /></label>
      <label>Usual barcode (optional)<input inputMode="numeric" maxLength={14} value={barcode} onChange={e => setBarcode(e.target.value)} /></label>
    </div>
    <p className="ss-field-row">Allergens in the usual brand</p>
    <AllergenPicker label="Allergens in the usual brand" value={list} onChange={setList} />
    {ingredient?.allergens_unverified && <p className="ss-hint">Saving confirms these allergens, including “none”.</p>}
    {ingredient?.is_substituted && <p className="ss-hint">A swap is in use. Changes apply when the kitchen switches back.</p>}
    <div className="ss-actions">
      {ingredient && <Button type="button" variant="ghost" disabled={busy} onClick={() => { if (window.confirm(`Delete ${ingredient.name}? It is removed from every dish.`)) void act(() => remove({ data: { restaurantId: restaurant.id, ingredientId: ingredient.id } }), "Ingredient deleted."); }}><Trash2 />Delete</Button>}
      <Button type="button" variant="outline" disabled={busy} onClick={onDone}>Cancel</Button>
      <Button type="submit" disabled={busy}><Save />Save</Button>
    </div>
  </form>;
}

function DishesPanel({ data }: { data: Inventory }) {
  const [editing, setEditing] = useState<Dish | "new" | null>(null);
  const ingredientsOf = (dishId: string) => data.recipes.filter(r => r.menu_item_id === dishId).map(r => data.ingredients.find(i => i.id === r.ingredient_id)?.name).filter(Boolean);
  return <section className="inventory-section" aria-labelledby="dish-heading">
    <div className="section-heading"><h2 id="dish-heading">Dishes <span className="subtle-badge">{data.dishes.length}</span></h2><Button variant="outline" size="sm" onClick={() => setEditing("new")}><Plus />Add dish</Button></div>
    {editing === "new" && <DishForm data={data} onDone={() => setEditing(null)} />}
    <ul className="ss-edit-list">
      {data.dishes.map(d => editing !== "new" && editing?.id === d.id ? <li key={d.id}><DishForm data={data} dish={d} onDone={() => setEditing(null)} /></li> : <li key={d.id}>
        <span><strong>{d.name}</strong><small>{d.category} · {ingredientsOf(d.id).join(", ") || "no ingredients linked"}</small></span>
        <Button variant="ghost" size="sm" onClick={() => setEditing(d)}><Pencil />Edit</Button>
      </li>)}
    </ul>
  </section>;
}

function DishForm({ data, dish, onDone }: { data: Inventory; dish?: Dish; onDone: () => void }) {
  const { restaurant } = useRestaurant();
  const refresh = useRefresh();
  const save = useServerFn(saveMenuItem);
  const remove = useServerFn(deleteMenuItem);
  const [name, setName] = useState(dish?.name ?? "");
  const [category, setCategory] = useState(dish?.category ?? "");
  const [description, setDescription] = useState(dish?.description ?? "");
  const [price, setPrice] = useState(dish?.price === null || dish?.price === undefined ? "" : String(dish.price));
  const [extra, setExtra] = useState<Allergen[]>((dish?.static_allergens ?? []) as Allergen[]);
  const [linked, setLinked] = useState<string[]>(dish ? data.recipes.filter(r => r.menu_item_id === dish.id).map(r => r.ingredient_id) : []);
  const [busy, setBusy] = useState(false);
  async function act(task: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    setBusy(true);
    try {
      const result = await task();
      if (!result.ok) { toast.error(result.error); return; }
      toast.success(success); await refresh(); onDone();
    } catch { toast.error("SubSafe could not connect. Try again."); }
    finally { setBusy(false); }
  }
  const priceValue = price.trim() === "" ? null : Number(price);
  return <form className="ss-edit-form" onSubmit={e => { e.preventDefault(); if (priceValue !== null && Number.isNaN(priceValue)) { toast.error("Enter the price as a number."); return; } void act(() => save({ data: { restaurantId: restaurant.id, itemId: dish?.id ?? null, name, category, description, price: priceValue, allergens: extra, ingredientIds: linked } }), "Dish saved."); }}>
    <div className="ss-form-grid">
      <label>Name<input required maxLength={120} value={name} onChange={e => setName(e.target.value)} /></label>
      <label>Menu section<input maxLength={60} value={category} onChange={e => setCategory(e.target.value)} /></label>
      <label className="wide">Description<input maxLength={500} value={description} onChange={e => setDescription(e.target.value)} /></label>
      <label>Price<input inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} placeholder="12.50" /></label>
    </div>
    <p className="ss-field-row">Ingredients in this dish</p>
    <div className="ss-chips small" role="group" aria-label="Ingredients in this dish">
      {data.ingredients.map(i => { const on = linked.includes(i.id); return <button type="button" key={i.id} className={on ? "ss-chip on" : "ss-chip"} aria-pressed={on} onClick={() => setLinked(on ? linked.filter(x => x !== i.id) : [...linked, i.id])}>{i.name}</button>; })}
      {!data.ingredients.length && <span className="ss-hint">Add ingredients first.</span>}
    </div>
    <p className="ss-field-row">Other allergens not tracked as an ingredient (garnishes, cooking steps)</p>
    <AllergenPicker label="Other allergens" value={extra} onChange={setExtra} />
    <div className="ss-actions">
      {dish && <Button type="button" variant="ghost" disabled={busy} onClick={() => { if (window.confirm(`Delete ${dish.name} from the menu?`)) void act(() => remove({ data: { restaurantId: restaurant.id, itemId: dish.id } }), "Dish deleted."); }}><Trash2 />Delete</Button>}
      <Button type="button" variant="outline" disabled={busy} onClick={onDone}>Cancel</Button>
      <Button type="submit" disabled={busy}><Save />Save</Button>
    </div>
  </form>;
}

function SettingsPanel() {
  const { restaurant } = useRestaurant();
  const client = useQueryClient();
  const update = useServerFn(updateRestaurant);
  const [name, setName] = useState(restaurant.name);
  const [city, setCity] = useState(restaurant.city);
  const [route, setRoute] = useState(restaurant.distributor_route);
  const [timezone, setTimezone] = useState(restaurant.timezone);
  const [busy, setBusy] = useState(false);
  return <section className="inventory-section" aria-labelledby="settings-heading">
    <div className="section-heading"><h2 id="settings-heading">Restaurant settings</h2></div>
    <form className="ss-edit-form" onSubmit={async e => {
      e.preventDefault(); setBusy(true);
      try {
        const result = await update({ data: { restaurantId: restaurant.id, name, city, distributorRoute: route, timezone } });
        if (!result.ok) toast.error(result.error);
        else { toast.success("Settings saved."); await client.invalidateQueries({ queryKey: ["staff"] }); }
      } catch { toast.error("SubSafe could not connect. Try again."); }
      finally { setBusy(false); }
    }}>
      <div className="ss-form-grid">
        <label>Name<input required maxLength={120} value={name} onChange={e => setName(e.target.value)} /></label>
        <label>City<input maxLength={80} value={city} onChange={e => setCity(e.target.value)} /></label>
        <label>Distributor route<input maxLength={80} value={route} onChange={e => setRoute(e.target.value)} placeholder="e.g. Sysco Phoenix" /></label>
        <label>Time zone<input maxLength={60} value={timezone} onChange={e => setTimezone(e.target.value)} /></label>
      </div>
      <p className="ss-hint">Guest menu link: /r/{restaurant.slug}</p>
      <div className="ss-actions"><Button type="submit" disabled={busy}><Save />Save settings</Button></div>
    </form>
  </section>;
}
