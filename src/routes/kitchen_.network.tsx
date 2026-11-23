import { createFileRoute } from '@tanstack/react-router';
import { Suspense } from 'react';
import { Shell, StaffSignIn, useStaff, PageError } from '@/components/subsafe-shell';
import { NetworkView } from '@/components/network-view';
import { pageHead } from '@/lib/subsafe';
import { WorkspaceSkeleton } from '@/components/workspace-skeleton';
export const Route = createFileRoute('/kitchen_/network')({
  head: () => pageHead('Chain heads-ups', 'Staff-only Sysco Phoenix route alerts, active Tempe swaps, and simulated location acknowledgements for Mesa Street Kitchen.'),
  component: NetworkPage, errorComponent: PageError, notFoundComponent: PageError,
});
function NetworkPage() {
  const staff = useStaff();
  return <Shell current="kitchen" hideConnection><div className="page-heading"><div><span className="eyebrow">ONE LABEL · SHARED AWARENESS</span><h1>Chain heads-ups</h1><p>Mesa Street Kitchen · Sysco Phoenix route</p></div></div>{!staff.ready ? <WorkspaceSkeleton label="Checking staff access" /> : !staff.email ? <StaffSignIn /> : <Suspense fallback={<WorkspaceSkeleton label="Loading chain records" />}><NetworkView /></Suspense>}</Shell>;
}