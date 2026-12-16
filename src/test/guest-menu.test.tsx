import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { chartCells, dishStatus, menuPollInterval, safeCount, sortForGuest } from "@/lib/guest-allergens";
import { allergenListParam, parseAllergenList } from "@/lib/allergens";
import { useGuestMenuLive } from "@/components/guest-menu-live";

const mock = vi.hoisted(() => ({
  invalidate: vi.fn(), remove: vi.fn(), topic: "",
  status: null as null | ((status: string) => void),
  notify: null as null | (() => void),
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => client }));
const client = { invalidateQueries: mock.invalidate };
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  channel: (topic: string) => { mock.topic = topic; return { on: (_type: string, _filter: unknown, callback: () => void) => {
    mock.notify = callback;
    return { subscribe: (callback: (status: string) => void) => { mock.status = callback; return {}; } };
  } }; }, removeChannel: mock.remove,
} }));

const dish = (current: string[], extra: Partial<{ added_allergens: string[]; may_contain_allergens: string[]; has_substitution: boolean }> = {}) =>
  ({ current_allergens: current, added_allergens: [], may_contain_allergens: [], has_substitution: false, ...extra });

describe("Guest allergen matching", () => {
  it("marks a dish unsafe when it contains any picked allergen", () => {
    expect(dishStatus(dish(["Wheat", "Soybeans"]), ["Sesame", "Wheat"])).toMatchObject({ status: "unsafe", contains: ["Wheat"] });
  });
  it("says ask staff for a may-contain warning, never safe", () => {
    expect(dishStatus(dish(["Soybeans"], { may_contain_allergens: ["Sesame"] }), ["Sesame"])).toMatchObject({ status: "ask", mayContain: ["Sesame"] });
  });
  it("is safe only when nothing picked is listed, and unchecked when nothing is picked", () => {
    expect(dishStatus(dish(["Soybeans"]), ["Sesame"]).status).toBe("safe");
    expect(dishStatus(dish(["Soybeans"]), []).status).toBe("unchecked");
  });
  it("flags allergens a supplier swap added for this guest", () => {
    const swapped = dish(["Soybeans", "Sesame"], { added_allergens: ["Sesame"], has_substitution: true });
    expect(dishStatus(swapped, ["Sesame"]).changedForYou).toEqual(["Sesame"]);
    expect(dishStatus(swapped, ["Soybeans"]).changedForYou).toEqual([]);
  });
  it("sorts safe dishes first, then ask staff, then unsafe, keeping menu order", () => {
    const menu = [{ id: "a", ...dish(["Sesame"]) }, { id: "b", ...dish([]) }, { id: "c", ...dish([], { may_contain_allergens: ["Sesame"] }) }, { id: "d", ...dish(["Milk"]) }];
    expect(sortForGuest(menu, ["Sesame"]).map(d => d.id)).toEqual(["b", "d", "c", "a"]);
    expect(safeCount(menu, ["Sesame"])).toBe(2);
  });
  it("chart has exactly nine columns in the standard order", () => {
    expect(chartCells({ current_allergens: ["Eggs", "Soybeans", "Sesame"] }, ["Milk", "Eggs", "Fish", "Shellfish", "Tree Nuts", "Peanuts", "Wheat", "Soybeans", "Sesame"]))
      .toEqual([false, true, false, false, false, false, false, true, true]);
  });
  it("reads allergies from the link, dropping unknown names and keeping the standard order", () => {
    expect(parseAllergenList("Sesame,Gluten, Wheat")).toEqual(["Wheat", "Sesame"]);
    expect(allergenListParam(["Sesame", "Milk"])).toBe("Milk,Sesame");
    expect(parseAllergenList(undefined)).toEqual([]);
  });
});

describe("Guest live updates", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); });
  afterEach(() => vi.useRealTimers());
  it("listens on this restaurant's own topic", () => {
    renderHook(() => useGuestMenuLive("rid-1", "mesa"));
    expect(mock.topic).toBe("guest-menu:rid-1");
  });
  it("polls as a backup until connected and stops when the page closes", () => {
    const hook = renderHook(() => useGuestMenuLive("rid-1", "mesa"));
    act(() => vi.advanceTimersByTime(menuPollInterval - 1)); expect(mock.invalidate).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1)); expect(mock.invalidate).toHaveBeenCalledWith({ queryKey: ["guest-menu", "mesa"] });
    hook.unmount(); act(() => vi.advanceTimersByTime(menuPollInterval * 2));
    expect(mock.invalidate).toHaveBeenCalledTimes(1); expect(mock.remove).toHaveBeenCalledTimes(1);
  });
  it("refreshes on broadcasts and falls back to polling after a disconnect", () => {
    const hook = renderHook(() => useGuestMenuLive("rid-1", "mesa"));
    act(() => mock.status?.("SUBSCRIBED")); expect(hook.result.current).toBe(true);
    mock.invalidate.mockClear(); act(() => vi.advanceTimersByTime(menuPollInterval * 2)); expect(mock.invalidate).not.toHaveBeenCalled();
    act(() => mock.notify?.()); expect(mock.invalidate).toHaveBeenCalledTimes(1);
    act(() => mock.status?.("CHANNEL_ERROR")); expect(hook.result.current).toBe(false);
    act(() => vi.advanceTimersByTime(menuPollInterval)); expect(mock.invalidate).toHaveBeenCalledTimes(2);
  });
  it("does nothing until the restaurant is known", () => {
    renderHook(() => useGuestMenuLive(undefined, "missing"));
    act(() => vi.advanceTimersByTime(menuPollInterval * 2));
    expect(mock.invalidate).not.toHaveBeenCalled();
  });
});
