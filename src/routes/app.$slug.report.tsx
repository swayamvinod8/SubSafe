import { createFileRoute } from '@tanstack/react-router';
import { Suspense } from 'react';
import { PageError, Shell } from '@/components/subsafe-shell';
import { ComplianceReport } from '@/components/compliance-report';
import { WorkspaceSkeleton } from '@/components/workspace-skeleton';
import { defaultReportDays } from '@/lib/compliance-report';
import { pageHead } from '@/lib/subsafe';

export const Route = createFileRoute('/app/$slug/report')({
  validateSearch: (search: Record<string, unknown>): { days: number } => ({ days: [7, 30, 90].includes(Number(search['days'])) ? Number(search['days']) : defaultReportDays }),
  head: () => pageHead('Allergen report', 'Printable swap history and the current allergen chart.'),
  component: ReportPage,
  errorComponent: PageError,
});

function ReportPage() {
  const { days } = Route.useSearch();
  const navigate = Route.useNavigate();
  return <Shell current="kitchen">
    <Suspense fallback={<WorkspaceSkeleton label="Loading report records" />}><ComplianceReport days={days} onPeriodChange={value => { void navigate({ search: { days: value } }); }} /></Suspense>
  </Shell>;
}
