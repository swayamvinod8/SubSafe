import type { AuditLog, KitchenData } from "@/lib/kitchen-data";

export const rid = "00000000-0000-4000-8000-0000000000aa";
export const ingredient: KitchenData["ingredients"][number] = {
  id: "glaze", restaurant_id: rid, name: "House Teriyaki Glaze", category: "Sauces", default_brand: "Original", default_allergens: ["Soybeans"],
  default_barcode: null, allergens_unverified: false, active_brand: "Demo Brand B Teriyaki", active_allergens: ["Soybeans", "Sesame"], is_substituted: true, updated_at: "2026-12-16T12:00:00Z",
};
export const log: AuditLog = {
  id: "swap", restaurant_id: rid, ingredient_id: "glaze", scanned_brand: "Demo Brand B Teriyaki", barcode: null, known_product_id: null, extracted_ingredients: "soybeans, sesame",
  detected_allergens: ["Soybeans", "Sesame"], may_contain_allergens: [], newly_added_allergens: ["Sesame"], affected_menu_items: ["Teriyaki Chicken Bowl", "Crispy Glazed Wings"],
  photo_url: null, source: "DEMO_SAMPLE", status: "ACTIVE", published_by: null, expected_end_date: "2026-12-23", last_confirmed_at: "2026-12-16T12:00:00Z",
  created_at: "2026-12-16T12:00:00Z", ended_at: null, ended_reason: null,
};
const dish = (id: string, name: string) => ({ id, restaurant_id: rid, name, category: "Bowls", description: "", price: 12, sort_order: 0, static_allergens: [], updated_at: "2026-12-16T12:00:00Z" });
export const data: KitchenData = {
  role: "staff",
  ingredients: [ingredient],
  dishes: [dish("bowl", "Teriyaki Chicken Bowl"), dish("wings", "Crispy Glazed Wings"), dish("salad", "Harvest Salad")],
  recipes: ["bowl", "wings"].map(id => ({ restaurant_id: rid, ingredient_id: "glaze", menu_item_id: id })),
  logs: [log],
  demoSamples: [],
};
