import { describe, expect, it } from "vitest";
import { activeSwaps, dishesUsing, guestMenuUrl, kitchenSummary, shiftBriefing } from "@/lib/kitchen-data";
import { data, ingredient, log } from "./fixtures";

const tz = "America/Phoenix";
const noon = new Date("2026-12-16T19:00:00Z"); // noon in Phoenix
describe("Kitchen records", () => {
  it("finds the dishes that use an ingredient", () => {
    expect(dishesUsing(data, "glaze").map(d => d.name)).toEqual(["Teriyaki Chicken Bowl", "Crispy Glazed Wings"]);
  });
  it("counts active swaps and distinct affected dishes, ignoring ended swaps", () => {
    const summary = kitchenSummary({ ...data, logs: [log, { ...log, id: "old", status: "ENDED" }] }, tz, noon);
    expect(summary.activeCount).toBe(1);
    expect(summary.affectedCount).toBe(2);
  });
  it("counts deliveries checked on the kitchen's own day", () => {
    const logs = [log, { ...log, id: "late", created_at: "2026-12-17T06:30:00Z" }, { ...log, id: "yesterday", created_at: "2026-12-15T12:00:00Z" }];
    // 06:30 UTC on the 17th is still 11:30 PM on the 16th in Phoenix.
    expect(kitchenSummary({ ...data, logs }, tz, noon).checksToday).toBe(2);
  });
  it("asks for a daily check on swaps not confirmed today", () => {
    expect(kitchenSummary(data, tz, noon).needsCheck).toHaveLength(0);
    expect(kitchenSummary(data, tz, new Date("2026-12-17T19:00:00Z")).needsCheck).toHaveLength(1);
  });
  it("lists ingredients whose allergens nobody has confirmed", () => {
    expect(kitchenSummary({ ...data, ingredients: [{ ...ingredient, allergens_unverified: true }] }, tz, noon).unverified).toHaveLength(1);
  });
  it("writes a briefing with the brand, the new allergen and the dishes", () => {
    expect(shiftBriefing(data, tz, noon)).toBe("House Teriyaki Glaze: now Demo Brand B Teriyaki, adds Sesame. Dishes: Teriyaki Chicken Bowl, Crispy Glazed Wings.");
    expect(shiftBriefing({ ...data, logs: [{ ...log, status: "ENDED" }] }, tz, noon)).toBe("");
    expect(activeSwaps(data, tz, noon)[0]?.attention.daysLeft).toBe(7);
  });
  it("builds the QR link from the current site and the restaurant's slug", () => {
    expect(guestMenuUrl("https://subsafe.example", "mesa-street-kitchen")).toBe("https://subsafe.example/r/mesa-street-kitchen");
  });
});
