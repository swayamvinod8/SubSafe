import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useSuspenseQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ArrowLeft, Check, MapPin, RefreshCw, Truck, Radio } from 'lucide-react';
import { Button } from './ui/button';
import { AllergenTags } from './subsafe-shell';
import { inventoryQuery } from '@/lib/subsafe';
import { networkQuery, locationAlerts } from '@/lib/network';
import { acknowledgeNetworkAlert } from '@/lib/network.functions';
import { LocalTime } from './local-time';
import { useFeedbackToast } from './use-feedback-toast';

export function NetworkView() {
  const { data, refetch, isFetching, isRefetchError } = useSuspenseQuery({ ...networkQuery, refetchInterval: 10_000 });
  const { data: inventory } = useSuspenseQuery({ ...inventoryQuery, refetchInterval: 10_000 });
  const client = useQueryClient();
  const acknowledge = useServerFn(acknowledgeNetworkAlert);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  useFeedbackToast(error || (isRefetchError ? 'Connection not verified. Alerts may be outdated.' : ''));
  async function confirm(alertId: string, locationId: string) {
    setBusy(`${alertId}:${locationId}`); setError('');
    try {
      const result = await acknowledge({ data: { alertId, locationId } });
      if (!result.ok) setError(result.error);
      await client.invalidateQueries({ queryKey: networkQuery.queryKey });
    } catch { setError('Acknowledgement could not be saved. Please retry.'); }
    finally { setBusy(''); }
  }
  return <div className="network-view">
    <div className="network-toolbar"><Button variant="outline" asChild><Link to="/kitchen"><ArrowLeft />Kitchen</Link></Button><span><Truck size={18} />Sysco Phoenix · 4 locations</span><Button variant="outline" disabled={isFetching} onClick={() => { void refetch(); }}><RefreshCw />Refresh alerts</Button></div>
    {(error || isRefetchError) && <p role="alert" className="workflow-error">{error || 'Connection not verified. Alerts may be outdated.'}</p>}
    <div className="network-locations">{data.locations.map(location => {
      const alerts = locationAlerts(data, location.id);
      const active = inventory.logs.filter(log => log.status === 'ACTIVE');
      return <article className={`network-location ${location.is_live ? 'live-location' : ''}`} key={location.id} aria-label={location.name}>
        <header><MapPin size={20} /><div><h2>{location.name}</h2><span>{location.distributor_route}</span></div></header>
        <span className={location.is_live ? 'network-live-tag' : 'network-simulated-tag'}>{location.is_live ? <><Radio size={13} />Live workspace</> : 'Simulated location'}</span>
        {location.is_live ? <><h3>{active.length} real active {active.length === 1 ? 'swap' : 'swaps'}</h3>{active.length ? active.map(log => <div className="network-swap" key={log.id}><strong>{log.scanned_brand}</strong><p>{inventory.ingredients.find(ingredient => ingredient.id === log.ingredient_id)?.name ?? 'Ingredient unavailable'}</p><AllergenTags values={log.newly_added_allergens} /><small>Newly added contained allergens</small></div>) : <p className="network-empty">No active swaps recorded at Tempe.</p>}</> : <>{alerts.length ? alerts.map(alert => {
          const resolved = Boolean(alert.resolved_at);
          const acknowledged = alert.acknowledged_location_ids.includes(location.id);
          return <div className={`network-alert ${resolved ? 'resolved' : ''}`} key={alert.id}>
            <span className="eyebrow">{resolved ? 'RESOLVED · SWAP REVERTED' : acknowledged ? 'ACKNOWLEDGED' : 'HEADS-UP FROM TEMPE'}</span>
            <p>{resolved ? `${alert.product_name} substitution was reverted at Tempe.` : `Heads-up: ${alert.product_name} may arrive on today's ${location.distributor_route} truck — ${alert.new_allergens.length ? `adds ${alert.new_allergens.join(', ').toUpperCase()}` : 'no newly added contained allergens'}`}</p>
            <small>{alert.base_ingredient} · <LocalTime value={alert.created_at} /></small>
            {!resolved && <Button variant="outline" disabled={Boolean(busy) || acknowledged || isRefetchError} onClick={() => { void confirm(alert.id, location.id); }}>{acknowledged ? <Check /> : null}{acknowledged ? 'Acknowledged' : busy === `${alert.id}:${location.id}` ? 'Saving…' : 'Acknowledge'}</Button>}
          </div>;
        }) : <p className="network-empty">No route heads-ups yet.</p>}</>}
      </article>;
    })}</div>
    <p className="guest-prototype-note">Fictional chain demo. Acknowledgements at simulated locations are recorded by the signed-in staff member. A route heads-up is not confirmation of a delivery or a food-safety guarantee.</p>
  </div>;
}