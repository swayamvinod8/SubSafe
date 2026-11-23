export function formatViewerTime(value: Date | string | number) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unavailable';
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' });
}

export function supplierSwapLabel(value: string | null | undefined, now = new Date()) {
  if (!value) return 'Updated · supplier swap';
  const date = new Date(value);
  return date.toDateString() === now.toDateString()
    ? 'Updated today · supplier swap'
    : `Supplier swap · ${date.toLocaleDateString(undefined, { dateStyle: 'medium' })}`;
}