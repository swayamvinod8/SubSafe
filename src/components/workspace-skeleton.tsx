import { Skeleton } from './ui/skeleton';

export function WorkspaceSkeleton({ label = 'Loading records', compact = false }: { label?: string; compact?: boolean }) {
  return <div className={`workspace-skeleton${compact ? ' compact' : ''}`} role="status" aria-label={label} aria-busy="true">
    <Skeleton className="h-5 w-2/5" />
    <Skeleton className="h-4 w-3/4" />
    {!compact && <div className="skeleton-records">{[1, 2, 3].map(value => <Skeleton key={value} className="h-16 w-full" />)}</div>}
    <span className="sr-only">{label}</span>
  </div>;
}