import { describe, expect, it } from "vitest";
import { affectedMenuIds, labelJsonSchema, labelSchema, newlyAddedAllergens, publishSchema } from "@/lib/label-review";

const valid = {
  restaurantId: "00000000-0000-4000-8000-0000000000aa",
  ingredientId: "00000000-0000-4000-8000-000000000001",
  logId: "00000000-0000-4000-8000-000000000002",
  brand: "Brand",
  ingredientText: "sesame",
  detectedAllergens: ["Sesame"],
  mayContainAllergens: ["Milk"],
  source: "DEMO_SAMPLE",
  demoSampleId: "00000000-0000-4000-8000-000000000004",
  photoPath: null,
  barcode: null,
  checked: true,
  expectedEndDate: "2026-12-23",
};
describe("Receiving review rules", () => {
  it("finds new allergens against the usual brand only", () => {
    expect(newlyAddedAllergens(["Soybeans"], ["Soybeans", "Sesame"])).toEqual(["Sesame"]);
    expect(newlyAddedAllergens(["Soybeans"], ["Soybeans"])).toEqual([]);
  });
  it("calculates affected dishes without duplicates", () => {
    expect(affectedMenuIds("glaze", [
      { ingredient_id: "glaze", menu_item_id: "bowl" }, { ingredient_id: "glaze", menu_item_id: "wings" },
      { ingredient_id: "oil", menu_item_id: "burger" }, { ingredient_id: "glaze", menu_item_id: "bowl" },
    ])).toEqual(["bowl", "wings"]);
  });
  it("requires the label checkbox, a brand and an ingredient list", () => {
    expect(publishSchema.safeParse(valid).success).toBe(true);
    expect(publishSchema.safeParse({ ...valid, checked: false }).success).toBe(false);
    expect(publishSchema.safeParse({ ...valid, brand: " " }).success).toBe(false);
    expect(publishSchema.safeParse({ ...valid, ingredientText: "" }).success).toBe(false);
  });
  it("matches each source to its evidence", () => {
    expect(publishSchema.safeParse({ ...valid, source: "PHOTO" }).success).toBe(false);
    expect(publishSchema.safeParse({ ...valid, source: "PHOTO", photoPath: "r/u/label.jpg" }).success).toBe(true);
    expect(publishSchema.safeParse({ ...valid, photoPath: "r/u/label.jpg" }).success).toBe(false);
    expect(publishSchema.safeParse({ ...valid, source: "BARCODE" }).success).toBe(false);
    expect(publishSchema.safeParse({ ...valid, source: "BARCODE", barcode: "000000100017" }).success).toBe(true);
    expect(publishSchema.safeParse({ ...valid, source: "KNOWN_PRODUCT" }).success).toBe(false);
    expect(publishSchema.safeParse({ ...valid, demoSampleId: undefined }).success).toBe(false);
  });
  it("rejects unknown allergens, bad barcodes and bad dates", () => {
    expect(publishSchema.safeParse({ ...valid, detectedAllergens: ["Dairy"] }).success).toBe(false);
    expect(publishSchema.safeParse({ ...valid, source: "BARCODE", barcode: "12ab" }).success).toBe(false);
    expect(publishSchema.safeParse({ ...valid, expectedEndDate: "next week" }).success).toBe(false);
  });
  it("keeps Claude's reading strict and in step with its JSON schema", () => {
    expect(labelSchema.safeParse({ brand: "Guess" }).success).toBe(false);
    expect([...labelJsonSchema.required].sort()).toEqual(Object.keys(labelSchema.shape).sort());
  });
});
