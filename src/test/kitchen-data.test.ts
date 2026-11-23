import { describe, expect, it } from "vitest";
import { kitchenSummary, shiftBriefing, currentMenuUrl, type KitchenData } from "@/lib/kitchen-data";

const ingredient = { id: "glaze", name: "House Teriyaki Glaze", category: "Sauces", default_brand: "Original", default_allergens: ["Soybeans"], active_brand: "Demo Brand B Teriyaki", active_allergens: ["Soybeans", "Sesame"], is_substituted: true, updated_at: "2026-11-23T12:00:00Z" };
const log = { id: "swap", ingredient_id: "glaze", scanned_brand: "Demo Brand B Teriyaki", extracted_ingredients: "soybeans, sesame", detected_allergens: ["Soybeans", "Sesame"], may_contain_allergens: [], newly_added_allergens: ["Sesame"], affected_menu_items: ["Bowl", "Wings", "Rice", "Wraps"], photo_url: null, source: "DEMO_SAMPLE", status: "ACTIVE", created_at: "2026-11-23T12:00:00Z", reverted_at: null };
const data: KitchenData = { ingredients: [ingredient], logs: [log], recipes: ["bowl", "wings", "rice", "wraps"].map(id => ({ ingredient_id: "glaze", menu_item_id: id })) };
describe("Staff dashboard rules", () => {
  it("counts one active teriyaki substitution and exactly four distinct dishes", () => {
    const result = kitchenSummary(data, new Date("2026-11-23T12:00:00Z"));
    expect(result.activeCount).toBe(1); expect(result.affectedCount).toBe(4);
  });
  it("deduplicates impacts across active ingredients and excludes reverted logs", () => {
    const result = kitchenSummary({ ...data, logs: [log, { ...log, id: "other", ingredient_id: "oil" }, { ...log, id: "old", ingredient_id: "bun", status: "REVERTED" }], recipes: [...data.recipes, { ingredient_id: "oil", menu_item_id: "bowl" }, { ingredient_id: "bun", menu_item_id: "burger" }] }, new Date());
    expect(result.activeCount).toBe(2); expect(result.affectedCount).toBe(4);
  });
  it("counts only published PHOTO logs in the current local day, including reverted scans", () => {
    const now = new Date(2026, 10, 23, 12);
    const summary = kitchenSummary({ ...data, logs: [
      { ...log, source: "PHOTO", created_at: new Date(2026, 10, 23, 0).toISOString(), status: "REVERTED" },
      { ...log, source: "PHOTO", created_at: new Date(2026, 10, 22, 23, 59).toISOString() },
      { ...log, source: "PHOTO", created_at: new Date(2026, 10, 24, 0).toISOString() },
      { ...log, source: "DEMO_SAMPLE", created_at: now.toISOString() },
    ] }, now);
    expect(summary.scansToday).toBe(1);
  });
  it("briefs the actual brand, newly added Sesame, and four recipe-linked dishes", () => {
    expect(shiftBriefing(data)).toContain("Demo Brand B Teriyaki adds Sesame. Review 4 affected dishes (House Teriyaki Glaze) and notify staff before service.");
    expect(shiftBriefing({ ...data, logs: [{ ...log, status: "REVERTED" }] })).toBe("");
  });
  it("builds the QR destination from any current site origin, never a fixed preview URL", () => {
    expect(currentMenuUrl("https://restaurant.example")).toBe("https://restaurant.example/menu");
    expect(currentMenuUrl("http://localhost:8080")).toBe("http://localhost:8080/menu");
  });
});