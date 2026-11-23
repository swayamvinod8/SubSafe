import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  demoSamples,
  newlyAddedAllergens,
  affectedMenuIds,
  publishSchema,
  labelSchema,
} from "@/lib/label-review";
const sql = readFileSync(
  "drizzle/migrations/0001_dock_atomic_swaps_and_private_photos.sql",
  "utf8",
);
describe("Receiving substitution rules", () => {
  it("teriyaki sample contains Soybeans and Sesame and only Sesame is new", () => {
    const sample = demoSamples[0];
    if (!sample) throw new Error("Missing teriyaki sample");
    expect(sample.result.brand).toBe("Demo Brand B Teriyaki");
    expect(sample.result.ingredientText).toBe("water, soy sauce, sugar, sesame");
    expect(sample.result.detectedAllergens).toEqual(["Soybeans", "Sesame"]);
    expect(newlyAddedAllergens(["Soybeans"], sample.result.detectedAllergens)).toEqual(["Sesame"]);
  });
  it("bun sample adds Milk and Sesame compared with default Wheat", () => {
    const sample = demoSamples[1];
    if (!sample) throw new Error("Missing bun sample");
    expect(sample.result.brand).toBe("Demo Brand B Bun");
    expect(sample.result.ingredientText).toBe("wheat flour, milk, sesame");
    expect(sample.result.detectedAllergens).toEqual(["Wheat", "Milk", "Sesame"]);
    expect(newlyAddedAllergens(["Wheat"], sample.result.detectedAllergens)).toEqual([
      "Milk",
      "Sesame",
    ]);
  });
  it("calculates recipe impacts from actual IDs without duplicates", () => {
    expect(
      affectedMenuIds("glaze", [
        { ingredient_id: "glaze", menu_item_id: "bowl" },
        { ingredient_id: "glaze", menu_item_id: "wings" },
        { ingredient_id: "oil", menu_item_id: "burger" },
        { ingredient_id: "glaze", menu_item_id: "bowl" },
      ]),
    ).toEqual(["bowl", "wings"]);
  });
  const valid = {
    ingredientId: "00000000-0000-4000-8000-000000000001",
    logId: "00000000-0000-4000-8000-000000000002",
    brand: "Brand",
    ingredientText: "sesame",
    detectedAllergens: ["Sesame"],
    mayContainAllergens: ["Milk"],
    source: "DEMO_SAMPLE",
    photoPath: null,
    checked: true,
  };
  it("requires explicit label confirmation and valid brand and ingredients", () => {
    expect(publishSchema.safeParse(valid).success).toBe(true);
    expect(publishSchema.safeParse({ ...valid, checked: false }).success).toBe(false);
    expect(publishSchema.safeParse({ ...valid, brand: "" }).success).toBe(false);
    expect(publishSchema.safeParse({ ...valid, ingredientText: "" }).success).toBe(false);
  });
  it("rejects unsupported allergens and invalid AI responses", () => {
    expect(publishSchema.safeParse({ ...valid, detectedAllergens: ["Dairy"] }).success).toBe(false);
    expect(labelSchema.safeParse({ brand: "Guess" }).success).toBe(false);
  });
  it("keeps may-contain separate and requires a photo only for photo source", () => {
    expect(newlyAddedAllergens(["Soybeans"], ["Soybeans"])).toEqual([]);
    expect(publishSchema.safeParse({ ...valid, source: "PHOTO" }).success).toBe(false);
    expect(publishSchema.safeParse({ ...valid, photoPath: "claimed-photo" }).success).toBe(false);
    expect(sql).toContain("p_may_contain,added,dishes");
  });
  it("prevents active swap overwrites with a row lock and unique active log", () => {
    expect(sql).toContain("FOR UPDATE");
    expect(sql).toContain("WHERE status='ACTIVE'");
    expect(sql).toContain("Revert the existing active swap first");
    expect(sql).toContain("NOT a=ANY(base.default_allergens)");
  });
  it("requires auth and stored photo ownership, and atomically logs the update", () => {
    expect(sql).toContain("IF auth.uid() IS NULL");
    expect(sql).toContain("split_part(p_photo_path,'/',1)<>auth.uid()::text");
    expect(sql).toContain("The private label photo was not saved");
    const update = sql.indexOf("UPDATE public.ingredients SET active_brand=trim(p_brand)");
    const insert = sql.indexOf("INSERT INTO public.substitution_logs");
    expect(update).toBeGreaterThan(0);
    expect(insert).toBeGreaterThan(update);
    expect(sql).toContain("p_checked IS DISTINCT FROM true");
  });
});
