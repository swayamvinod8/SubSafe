import { createFileRoute } from '@tanstack/react-router';
import { Suspense } from 'react';
import { Shell, StaffSignIn, useStaff, PageError } from '@/components/subsafe-shell';
import { ComplianceReport } from '@/components/compliance-report';
import { menuQuery, pageHead } from '@/lib/subsafe';
import { defaultReportDays } from '@/lib/compliance-report';
import { WorkspaceSkeleton } from '@/components/workspace-skeleton';

export const Route = createFileRoute('/kitchen_/report')({
  validateSearch: (search: Record<string, unknown>): { days: number } => ({ days: [7, 30, 90].includes(Number(search['days'])) ? Number(search['days']) : defaultReportDays }),
  loader: ({ context }) => context.queryClient.ensureQueryData(menuQuery),
  head: () => pageHead('Compliance report', 'Staff-only printable substitution history and current Top 9 allergen records for Mesa Street Kitchen.'),
  component: ReportPage,
  pendingComponent: WorkspaceSkeleton,
  errorComponent: PageError,
  notFoundComponent: PageError,
});
function ReportPage() {
  const staff = useStaff();
  const { days } = Route.useSearch();
  const navigate = Route.useNavigate();
  return <Shell current="kitchen" hideConnection>
    {!staff.ready ? <WorkspaceSkeleton label="Checking staff access" /> : !staff.email ? <StaffSignIn /> : <Suspense fallback={<WorkspaceSkeleton label="Loading report records" />}><ComplianceReport days={days} onPeriodChange={value => { void navigate({ search: { days: value } }); }} /></Suspense>}
  </Shell>;
}