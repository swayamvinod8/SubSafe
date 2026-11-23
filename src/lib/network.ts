import { queryOptions } from '@tanstack/react-query';
import { getNetwork } from './network.functions';
export const networkQuery = queryOptions({ queryKey: ['staff-inventory', 'network'], queryFn: () => getNetwork() });
export type NetworkData = Awaited<ReturnType<typeof getNetwork>>;
export function routeRecipients(data: NetworkData, originId: string) {
  const origin = data.locations.find(location => location.id === originId);
  return origin ? data.locations.filter(location => location.id !== originId && location.distributor_route === origin.distributor_route) : [];
}
export function locationAlerts(data: NetworkData, locationId: string) {
  return data.alerts.filter(alert => alert.from_location_id !== locationId && routeRecipients(data, alert.from_location_id).some(location => location.id === locationId));
}