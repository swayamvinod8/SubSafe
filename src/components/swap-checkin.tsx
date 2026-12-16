import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { AlertTriangle, CalendarClock, Check, PackageX, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from './ui/button';
import { confirmStillUsing, endSwap } from '@/lib/analyze-label.functions';
import { addDays, endDateLabel, type swapAttention } from '@/lib/swap-status';
import type { AuditLog } from '@/lib/kitchen-data';
import { useRestaurant } from './subsafe-shell';

// "Still using Brand B Teriyaki?" A daily yes/no so swaps don't stay on the menu after the case is gone.
export function SwapCheckin({ log, ingredientName, attention }: { log: AuditLog; ingredientName: string; attention: ReturnType<typeof swapAttention> }) {
  const { restaurant } = useRestaurant();
  const client = useQueryClient();
  const confirm = useServerFn(confirmStillUsing);
  const end = useServerFn(endSwap);
  const [busy, setBusy] = useState(false);
  const [extend, setExtend] = useState(false);
  async function act(task: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    setBusy(true);
    try {
      const result = await task();
      if (!result.ok) { toast.error(result.error ?? 'That could not be saved.'); return; }
      toast.success(success);
      await Promise.all([client.invalidateQueries({ queryKey: ['staff'] }), client.invalidateQueries({ queryKey: ['guest-menu', restaurant.slug] })]);
    } catch { toast.error('SubSafe could not connect. Try again.'); }
    finally { setBusy(false); setExtend(false); }
  }
  const stillUsing = (newEndDate: string | null) => act(() => confirm({ data: { restaurantId: restaurant.id, logId: log.id, newEndDate } }), newEndDate ? 'End date updated.' : 'Thanks. Marked as still in use today.');
  const stop = (reason: 'REVERTED' | 'RAN_OUT') => act(() => end({ data: { restaurantId: restaurant.id, logId: log.id, reason } }), 'Back to the usual brand. The guest menu is updated.');
  return <div className={attention.overdue ? 'ss-checkin overdue' : 'ss-checkin'}>
    <p className="ss-checkin-question">
      {attention.overdue ? <AlertTriangle size={16} aria-hidden="true" /> : <CalendarClock size={16} aria-hidden="true" />}
      <span><strong>Still using {log.scanned_brand}?</strong> {ingredientName} · {endDateLabel(attention.daysLeft)}
        {attention.overdue && attention.addsAllergens && <em> It adds allergens, so it stays on the menu until someone ends it.</em>}</span>
    </p>
    {extend ? <div className="ss-checkin-actions">
      {[3, 7, 14].map(days => <Button key={days} size="sm" variant="outline" disabled={busy} onClick={() => void stillUsing(addDays(attention.today, days))}>{days} more days</Button>)}
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => setExtend(false)}>Cancel</Button>
    </div> : <div className="ss-checkin-actions">
      <Button size="sm" disabled={busy} onClick={() => void (attention.overdue ? setExtend(true) : stillUsing(null))}><Check />{attention.overdue ? 'Yes, extend' : 'Yes, still using'}</Button>
      {!attention.overdue && <Button size="sm" variant="outline" disabled={busy} onClick={() => setExtend(true)}><CalendarClock />Change end date</Button>}
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void stop('RAN_OUT')}><PackageX />Ran out</Button>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void stop('REVERTED')}><RotateCcw />Back to usual</Button>
    </div>}
  </div>;
}
