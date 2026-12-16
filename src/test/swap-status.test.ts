import { describe, expect, it } from "vitest";
import { addDays, daysBetween, endDateLabel, localDate, swapAttention } from "@/lib/swap-status";

const swap = { status: "ACTIVE", expected_end_date: "2026-12-20", last_confirmed_at: "2026-12-16T15:00:00Z", newly_added_allergens: [] as string[], may_contain_allergens: [] as string[] };
describe("Swap end dates", () => {
  it("uses the restaurant's time zone for today", () => {
    expect(localDate("America/Phoenix", "2026-12-17T05:00:00Z")).toBe("2026-12-16");
    expect(localDate("Asia/Kolkata", "2026-12-16T20:00:00Z")).toBe("2026-12-17");
  });
  it("adds days across month and year ends", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(daysBetween("2026-12-30", "2027-01-02")).toBe(3);
  });
  it("needs a check once a day and knows when it's overdue", () => {
    const sameDay = swapAttention(swap, "America/Phoenix", new Date("2026-12-16T20:00:00Z"));
    expect(sameDay).toMatchObject({ needsCheck: false, overdue: false, daysLeft: 4 });
    const later = swapAttention(swap, "America/Phoenix", new Date("2026-12-22T20:00:00Z"));
    expect(later).toMatchObject({ needsCheck: true, overdue: true, daysLeft: -2, autoEnds: true });
  });
  it("never auto-ends a swap that added allergens or a may-contain warning", () => {
    const now = new Date("2026-12-22T20:00:00Z");
    expect(swapAttention({ ...swap, newly_added_allergens: ["Sesame"] }, "America/Phoenix", now).autoEnds).toBe(false);
    expect(swapAttention({ ...swap, may_contain_allergens: ["Milk"] }, "America/Phoenix", now).autoEnds).toBe(false);
  });
  it("labels end dates in plain words", () => {
    expect(endDateLabel(0)).toBe("Ends today");
    expect(endDateLabel(1)).toBe("Ends tomorrow");
    expect(endDateLabel(5)).toBe("Ends in 5 days");
    expect(endDateLabel(-1)).toBe("1 day past its end date");
    expect(endDateLabel(null)).toBe("No end date");
  });
});
