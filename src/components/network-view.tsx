import { useState } from 'react';
import { useSuspenseQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Check, MapPin, RefreshCw, Truck } from 'lucide-react';
import { Button } from './ui/button';
import { AllergenTags, useRestaurant } from './subsafe-shell';
import { networkQuery } from '@/lib/subsafe';
import { acknowledgeNetworkAlert } from '@/lib/network.functions';
import { LocalTime } from './local-time';
import { useFeedbackToast } from './use-feedback-toast';

export function NetworkView() {
  const { restaurant } = useRestaurant();
  const { data, refetch, isFetching, isRefetchError } = useSuspenseQuery({ ...networkQuery(restaurant.id), refetchInterval: 20_000 });
  const client = useQueryClient();
  const acknowledge = useServerFn(acknowledgeNetworkAlert);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  useFeedbackToast(error || (isRefetchError ? 'Connection not verified. Alerts may be out of date.' : ''));
  if (!data.route) return <section className="signin-panel"><h2>No delivery route set</h2><p className="text-muted-foreground">Add your distributor route in the restaurant settings on the Menu setup page to share heads-ups with other restaurants on the same truck.</p></section>;
  const name = (id: string) => data.restaurants.find(r => r.id === id)?.name ?? 'Another restaurant';
  const incoming = data.alerts.filter(a => a.from_restaurant_id !== restaurant.id);
  const outgoing = data.alerts.filter(a => a.from_restaurant_id === restaurant.id);
  const acked = (alertId: string) => data.acks.some(a => a.alert_id === alertId && a.restaurant_id === restaurant.id);
  async function confirm(alertId: string) {
    setBusy(alertId); setError('');
    try {
      const result = await acknowledge({ data: { alertId, restaurantId: restaurant.id } });
      if (!result.ok) setError(result.error);
      await client.invalidateQueries({ queryKey: ['staff', 'network', restaurant.id] });
    } catch { setError('The acknowledgement could not be saved. Please retry.'); }
    finally { setBusy(''); }
  }
  return <div className="network-view">
    <div className="network-toolbar"><span><Truck size={18} />{data.route} · {data.restaurants.length} {data.restaurants.length === 1 ? 'restaurant' : 'restaurants'}</span><Button variant="outline" disabled={isFetching} onClick={() => { void refetch(); }}><RefreshCw />Refresh</Button></div>
    <section className="inventory-section"><div className="section-heading"><h2>Heads-ups for {restaurant.name}</h2></div>
      {incoming.length ? incoming.map(alert => {
        const resolved = Boolean(alert.resolved_at);
        const done = acked(alert.id);
        return <div className={`network-alert ${resolved ? 'resolved' : ''}`} key={alert.id}>
          <span className="eyebrow">{resolved ? `RESOLVED · ${name(alert.from_restaurant_id).toUpperCase()} SWITCHED BACK` : done ? 'ACKNOWLEDGED' : `FROM ${name(alert.from_restaurant_id).toUpperCase()}`}</span>
          <p>{resolved ? `${alert.product_name} is no longer in use there.` : <>{alert.product_name} may arrive on your truck in place of your usual {alert.base_ingredient}. It adds:</>}</p>
          {!resolved && <AllergenTags values={alert.new_allergens} />}
          <small><LocalTime value={alert.created_at} />{alert.barcode ? ` · barcode ${alert.barcode}` : ''}</small>
          {!resolved && <Button variant="outline" disabled={Boolean(busy) || done || isRefetchError} onClick={() => { void confirm(alert.id); }}>{done ? <Check /> : null}{done ? 'Acknowledged' : busy === alert.id ? 'Saving…' : 'We’ll check our delivery'}</Button>}
        </div>;
      }) : <p className="network-empty">No heads-ups from your route yet.</p>}
    </section>
    <section className="inventory-section"><div className="section-heading"><h2>Restaurants on this route</h2></div>
      <div className="network-locations">{data.restaurants.map(r => <article className="network-location" key={r.id}><header><MapPin size={20} /><div><h2>{r.name}{r.id === restaurant.id ? ' (you)' : ''}</h2><span>{r.city}</span></div></header></article>)}</div>
    </section>
    {outgoing.length > 0 && <section className="inventory-section"><div className="section-heading"><h2>Heads-ups you sent</h2></div>
      {outgoing.map(alert => <div className={`network-alert ${alert.resolved_at ? 'resolved' : ''}`} key={alert.id}><p><strong>{alert.product_name}</strong> · adds {alert.new_allergens.join(', ')}</p><small><LocalTime value={alert.created_at} /> · {data.acks.filter(a => a.alert_id === alert.id).length} acknowledged{alert.resolved_at ? ' · resolved' : ''}</small></div>)}
    </section>}
    <p className="guest-prototype-note">A heads-up means another kitchen received this product. It doesn’t confirm what is on your truck: check your own delivery at the dock.</p>
  </div>;
}
