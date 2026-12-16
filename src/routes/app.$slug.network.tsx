import { createFileRoute } from '@tanstack/react-router';
import { Suspense } from 'react';
import { Truck } from 'lucide-react';
import { PageError, Shell } from '@/components/subsafe-shell';
import { NetworkView } from '@/components/network-view';
import { WorkspaceSkeleton } from '@/components/workspace-skeleton';
import { pageHead } from '@/lib/subsafe';

export const Route = createFileRoute('/app/$slug/network')({
  head: () => pageHead('Route alerts', 'Heads-ups from other restaurants on your delivery route.'),
  component: NetworkPage,
  errorComponent: PageError,
});

function NetworkPage() {
  return <Shell current="kitchen">
    <div className="page-heading"><div><div className="eyebrow">SAME TRUCK, SAME SWAP</div><h1>Route alerts</h1><p>When a restaurant on your delivery route receives a swap that adds allergens, you hear about it before your truck arrives.</p></div><span className="page-label"><Truck size={15} />Delivery route</span></div>
    <Suspense fallback={<WorkspaceSkeleton label="Loading route alerts" />}><NetworkView /></Suspense>
  </Shell>;
}
