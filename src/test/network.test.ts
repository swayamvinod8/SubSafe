import { describe, expect, it } from 'vitest';
import { routeRecipients, locationAlerts, type NetworkData } from '@/lib/network';
const locations = ['Tempe', 'Scottsdale', 'Downtown Phoenix', 'Chandler'].map((city, index) => ({ id: String(index), name: `Mesa Street Kitchen – ${city}`, city, distributor_route: 'Sysco Phoenix', is_live: index === 0 }));
const alert = { id: 'alert', from_location_id: '0', product_name: 'Demo Brand B Teriyaki', base_ingredient: 'Glaze', new_allergens: ['Sesame'], created_at: '2026-11-23', acknowledged_location_ids: [], substitution_log_id: 'log', resolved_at: null };
const data: NetworkData = { locations, alerts: [alert] };
describe('Chain route rules', () => {
  it('has exactly one live Tempe workspace and three simulated locations on Sysco Phoenix', () => {
    expect(locations.filter(location => location.is_live).map(location => location.city)).toEqual(['Tempe']);
    expect(routeRecipients(data, '0').map(location => location.city)).toEqual(['Scottsdale', 'Downtown Phoenix', 'Chandler']);
  });
  it('never sends heads-ups to the origin or to another distributor route', () => {
    expect(locationAlerts(data, '0')).toEqual([]);
    expect(locationAlerts({ ...data, locations: [...locations, { id: 'other', name: 'Other', city: 'Other', distributor_route: 'Other', is_live: false }] }, 'other')).toEqual([]);
  });
  it('retains resolved alert history rather than losing it on revert', () => {
    expect(locationAlerts({ ...data, alerts: [{ ...alert, resolved_at: '2026-11-23T06:00:00Z' }] }, '1')[0]?.resolved_at).toBe('2026-11-23T06:00:00Z');
  });
});