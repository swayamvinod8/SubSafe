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
    ended: entries.filter(log => log.status === 'ENDED').length,
    // Every swap is published through the database function that requires checked=true.
    // This records the staff attestation, not independent physical verification.
    confirmationPercent: entries.length ? 100 : null,
  };
}

export function sourceLabel(source: string) {
  return source === 'PHOTO' ? 'Label photo' : source === 'BARCODE' ? 'Barcode' : source === 'KNOWN_PRODUCT' ? 'Saved product' : source === 'DEMO_SAMPLE' ? 'Demo sample' : source;
}
export function endedLabel(reason: string | null) {
  return reason === 'REVERTED' ? 'Back to usual brand' : reason === 'RAN_OUT' ? 'Ran out' : reason === 'AUTO_EXPIRED' ? 'Ended automatically' : 'Ended';
}
