import { useHydrated } from '@tanstack/react-router';
import { formatClockTime, formatViewerTime } from '@/lib/viewer-time';
import { Skeleton } from './ui/skeleton';

export function LocalTime({ value, clock = false }: { value: string | number | Date; clock?: boolean }) {
  const hydrated = useHydrated();
  return hydrated ? <time dateTime={new Date(value).toISOString()}>{clock ? formatClockTime(value) : formatViewerTime(value)}</time> : <Skeleton className={clock ? "inline-block h-4 w-12" : "inline-block h-4 w-32"} />;
}