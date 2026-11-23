import type { AuditLog } from './kitchen-data';

export const defaultReportDays = 7;
export function reportPeriod(now: Date, days = defaultReportDays) {
  const end = new Date(now);
  const start = new Date(now);
  start.setDate(start.getDate() - days);
  return { start, end };
}
export function reportSummary(logs: AuditLog[], start: Date, end: Date) {
  const entries = logs.filter(log => {
    const time = new Date(log.created_at).getTime();
    return time >= start.getTime() && time <= end.getTime();
  });
  return {
    entries,
    substitutions: entries.length,
    newAllergens: new Set(entries.flatMap(log => log.newly_added_allergens)).size,
    dishes: new Set(entries.flatMap(log => log.affected_menu_items)).size,
    // All logs come from the staff-authorized transaction requiring checked=true.
    // This records the required attestation, not independent physical verification.
    confirmationPercent: entries.length ? 100 : null,
  };
}