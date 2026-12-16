// Dates are YYYY-MM-DD strings in the restaurant's own time zone, so "today" means the
// kitchen's today, not the viewer's.

export function localDate(timeZone: string, at: Date | string | number = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(at));
}

export function addDays(date: string, days: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

export const endDateChoices = [
  { days: 3, label: "Until this case runs out (about 3 days)" },
  { days: 7, label: "About a week" },
  { days: 14, label: "Two weeks" },
  { days: 30, label: "A month" },
] as const;

type ActiveSwap = { status: string; expected_end_date: string | null; last_confirmed_at: string; newly_added_allergens: string[]; may_contain_allergens: string[] };

// What a manager needs to do about an active swap today.
export function swapAttention(swap: ActiveSwap, timeZone: string, now = new Date()) {
  const today = localDate(timeZone, now);
  const active = swap.status === "ACTIVE";
  const daysLeft = swap.expected_end_date ? daysBetween(today, swap.expected_end_date) : null;
  const overdue = active && daysLeft !== null && daysLeft < 0;
  const checkedToday = localDate(timeZone, swap.last_confirmed_at) === today;
  const addsAllergens = swap.newly_added_allergens.length > 0 || swap.may_contain_allergens.length > 0;
  return { today, daysLeft, overdue, needsCheck: active && !checkedToday, addsAllergens, autoEnds: overdue && !addsAllergens };
}

export function endDateLabel(daysLeft: number | null) {
  if (daysLeft === null) return "No end date";
  if (daysLeft < 0) return `${-daysLeft} ${daysLeft === -1 ? "day" : "days"} past its end date`;
  if (daysLeft === 0) return "Ends today";
  if (daysLeft === 1) return "Ends tomorrow";
  return `Ends in ${daysLeft} days`;
}
