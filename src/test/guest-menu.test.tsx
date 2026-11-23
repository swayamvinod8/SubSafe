import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { chartCells, selectedAllergenState, menuPollInterval } from "@/lib/guest-allergens";
import { useGuestMenuLive } from "@/components/guest-menu-live";

const mock = vi.hoisted(() => ({
  invalidate: vi.fn(), remove: vi.fn(),
  status: null as null | ((status: string) => void),
  notify: null as null | (() => void),
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => client }));
const client = { invalidateQueries: mock.invalidate };
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  channel: () => ({ on: (_type: string, _filter: unknown, callback: () => void) => {
    mock.notify = callback;
    return { subscribe: (callback: (status: string) => void) => { mock.status = callback; return {}; } };
  } }), removeChannel: mock.remove,
} }));
describe("Guest allergen rules", () => {
  it("highlights only confirmed Sesame, not a separate may-contain warning", () => {
    const dish = { current_allergens: ["Soybeans"], added_allergens: [], has_substitution: true, may_contain_allergens: ["Sesame"] };
    expect(selectedAllergenState(dish, "Sesame")).toEqual({ contains: false, updated: false });
    expect(chartCells(dish, ["Soybeans", "Sesame"])).toEqual([true, false]);
  });
  it("marks an update only for an active substitution adding the selected allergen", () => {
    const dish = { current_allergens: ["Soybeans", "Sesame"], added_allergens: ["Sesame"], has_substitution: true };
    expect(selectedAllergenState(dish, "Sesame")).toEqual({ contains: true, updated: true });
    expect(selectedAllergenState(dish, "Soybeans")).toEqual({ contains: true, updated: false });
    expect(selectedAllergenState({ ...dish, has_substitution: false }, "Sesame").updated).toBe(false);
  });
  it("chart has exactly nine columns in the supported allergen order", () => {
    expect(chartCells({ current_allergens: ["Eggs", "Soybeans", "Sesame"] }, ["Milk", "Eggs", "Fish", "Shellfish", "Tree Nuts", "Peanuts", "Wheat", "Soybeans", "Sesame"]))
      .toEqual([false, true, false, false, false, false, false, true, true]);
  });
});
describe("Guest live lifecycle", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); });
  afterEach(() => vi.useRealTimers());
  it("polls every two seconds when unavailable and stops when the page closes", () => {
    expect(menuPollInterval).toBe(2000);
    const hook = renderHook(() => useGuestMenuLive());
    act(() => vi.advanceTimersByTime(1999)); expect(mock.invalidate).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1)); expect(mock.invalidate).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(2000)); expect(mock.invalidate).toHaveBeenCalledTimes(2);
    hook.unmount(); act(() => vi.advanceTimersByTime(4000));
    expect(mock.invalidate).toHaveBeenCalledTimes(2); expect(mock.remove).toHaveBeenCalledTimes(1);
  });
  it("refreshes on broadcasts, switches back to polling after disconnect, and ignores late callbacks", () => {
    const hook = renderHook(() => useGuestMenuLive());
    act(() => mock.status?.("SUBSCRIBED")); expect(hook.result.current).toBe(true);
    mock.invalidate.mockClear(); act(() => vi.advanceTimersByTime(4000)); expect(mock.invalidate).not.toHaveBeenCalled();
    act(() => mock.notify?.()); expect(mock.invalidate).toHaveBeenCalledTimes(1);
    act(() => mock.status?.("CHANNEL_ERROR")); expect(hook.result.current).toBe(false);
    act(() => vi.advanceTimersByTime(2000)); expect(mock.invalidate).toHaveBeenCalledTimes(2);
    hook.unmount(); act(() => { mock.status?.("SUBSCRIBED"); mock.notify?.(); });
    expect(mock.invalidate).toHaveBeenCalledTimes(2);
  });
});