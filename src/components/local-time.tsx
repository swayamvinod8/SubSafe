import { useHydrated } from '@tanstack/react-router';
import { formatViewerTime } from '@/lib/viewer-time';
import { Skeleton } from './ui/skeleton';

export function LocalTime({ value }: { value: string | number | Date }) {
  const hydrated = useHydrated();
  return hydrated ? <time dateTime={new Date(value).toISOString()}>{formatViewerTime(value)}</time> : <Skeleton className="inline-block h-4 w-32" />;
}