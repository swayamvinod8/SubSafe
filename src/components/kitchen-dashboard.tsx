import { useState, useEffect, Suspense } from "react";
import { Link } from "@tanstack/react-router";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Check, RefreshCw, RotateCcw, ArrowRight, History, ClipboardList, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from "@/components/ui/alert-dialog";
import { AllergenTags } from "@/components/subsafe-shell";
import { MenuQr } from "@/components/menu-qr";
import { AuditPhoto } from "@/components/audit-photo";
import { kitchenSummary, shiftBriefing, type AuditLog } from "@/lib/kitchen-data";
import { inventoryQuery, affectedDishCount } from "@/lib/subsafe";
import { revertSubstitution } from "@/lib/analyze-label.functions";
import { ProductLibraryKpi } from './product-library-kpi';
import { ProductLibraryBoundary } from './product-library-boundary';
import { LocalTime } from './local-time';
import { WorkspaceSkeleton } from './workspace-skeleton';
import { useFeedbackToast } from './use-feedback-toast';

export function KitchenDashboard() {
  const { data, dataUpdatedAt, refetch, isFetching, isRefetchError } = useSuspenseQuery({ ...inventoryQuery, refetchInterval: 10_000 });
  const client = useQueryClient();
  const revert = useServerFn(revertSubstitution);
  const [now, setNow] = useState(() => new Date());
  const [confirm, setConfirm] = useState<AuditLog | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  useFeedbackToast(error || (isRefetchError ? 'Kitchen records could not be refreshed. Check your connection before acting on the briefing.' : copyError ? 'Clipboard access failed. Select and copy the briefing text instead.' : ''), message);
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const summary = kitchenSummary(data, now);
  const briefing = shiftBriefing(data);
  useEffect(() => { setCopied(false); }, [briefing]);
  const base = data.ingredients.find(i => i.id === confirm?.ingredient_id);
  async function confirmRevert() {
    if (!confirm || busy) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await revert({ data: { ingredientId: confirm.ingredient_id } });
      if (!result.ok) { setError(result.error); await refetch(); return; }
      setConfirm(null);
      await Promise.all([client.invalidateQueries({ queryKey: ["staff-inventory"] }), client.invalidateQueries({ queryKey: ["guest-menu"] })]);
      setMessage("Standard brand restored. The audit record is retained as REVERTED.");
    } catch { setError("The revert could not be confirmed. Refresh the records before retrying."); }
    finally { setBusy(false); }
  }
  return <div className="kitchen-dashboard">
    <div className="kitchen-report-link"><Button variant="outline" asChild><Link to="/kitchen/network"><ArrowRight />Chain view</Link></Button><Button variant="outline" asChild><Link to="/kitchen/report" search={{ days: 7 }}><FileText />Compliance report</Link></Button></div>
    <div className="kitchen-refresh-bar"><span>{isRefetchError ? "Connection not verified · Records may be outdated" : isFetching ? "Checking current records…" : "Last read successful"}</span><Button variant="outline" size="sm" disabled={isFetching || busy} onClick={() => { setMessage(""); void refetch(); }}><RefreshCw className={isFetching ? "loading-spin" : ""} />Refresh records</Button></div>
    {isRefetchError && <p className="workflow-error" role="alert">Could not refresh kitchen records. Check your connection before acting on this briefing.</p>}
    <dl className="kitchen-summary-strip">
      <ProductLibraryBoundary fallback={<div><dt>Product library</dt><dd className="refresh-time">Unavailable</dd></div>}><Suspense fallback={<div><dt>Product library</dt><dd><WorkspaceSkeleton compact label="Loading product library" /></dd></div>}><ProductLibraryKpi /></Suspense></ProductLibraryBoundary>
      <div><dt>Active substitutions</dt><dd>{summary.activeCount}</dd></div>
      <div><dt>Distinct dishes affected</dt><dd>{summary.affectedCount}</dd></div>
      <div><dt>Scans logged today</dt><dd>{summary.scansToday}</dd><small>Published PHOTO records · Local day</small></div>
      <div><dt>Last successful refresh</dt><dd className="refresh-time">{dataUpdatedAt ? <LocalTime value={dataUpdatedAt} /> : "Not verified"}</dd></div>
    </dl>
    {message && <p className="notice" role="status"><Check />{message}</p>}
    {error && <p className="workflow-error" role="alert">{error}</p>}
    <div className="kitchen-shift-layout">
      <section className="kitchen-briefing" aria-label="Pre-shift briefing">
        <div className="section-heading"><div><ClipboardList size={20} /><h2>Pre-shift briefing</h2></div><Button variant="outline" size="sm" disabled={!briefing || isRefetchError} onClick={async () => {
          try { await navigator.clipboard.writeText(briefing); setCopied(true); setCopyError(false); }
          catch { setCopyError(true); }
        }}>{copied ? <Check /> : <Copy />}{copied ? "Copied" : "Copy briefing"}</Button></div>
        {summary.activeLogs.length ? summary.activeLogs.map(log => {
          const ingredient = data.ingredients.find(i => i.id === log.ingredient_id);
          const text = shiftBriefing({ ...data, logs: [log] });
          return <article className="shift-update" key={log.id}>
            <div className="shift-update-heading"><span className="eyebrow">{ingredient?.name ?? "Ingredient unavailable"}</span><span className="audit-status active">ACTIVE</span></div>
            <p>{text}</p><AllergenTags values={log.newly_added_allergens} />
            <Button variant="outline" disabled={busy || isRefetchError} onClick={() => { setConfirm(log); setError(""); }}><RotateCcw />Revert to Standard Brand</Button>
          </article>;
        }) : <div className="briefing-empty"><ClipboardList size={28} /><h3>No active swaps today</h3><p>No ingredient substitutions are currently active. New updates will appear here.</p></div>}
        {copyError && <p role="alert" className="text-destructive">Clipboard access failed. Select and copy the briefing text instead.</p>}
      </section>
      <MenuQr />
    </div>
    <section className="inventory-section">
      <div className="section-heading"><h2>Current ingredient records</h2><Button variant="outline" asChild><Link to="/dock">Receiving dock<ArrowRight /></Link></Button></div>
      <div className="inventory-table"><div className="inventory-row table-header"><span>Ingredient / current brand</span><span>Current allergens</span><span>Recipe links</span></div>{data.ingredients.map(i => <div className="inventory-row" key={i.id}><div><strong>{i.name}</strong><span>{i.active_brand}</span><span className={i.is_substituted ? "changed-label" : "original-label"}>{i.is_substituted ? "Substituted" : "Standard brand"}</span></div><AllergenTags values={i.active_allergens} /><span>{affectedDishCount(i.id, data.recipes)} dishes</span></div>)}</div>
    </section>
    <section className="inventory-section" aria-label="Substitution audit log">
      <div className="section-heading"><div><History size={20} /><h2>Substitution audit log</h2></div><span className="subtle-badge">{data.logs.length} RECORDS</span></div>
      {data.logs.length ? <div className="audit-table-wrap"><table className="audit-table"><thead><tr><th>Timestamp</th><th>Ingredient / replacement brand</th><th>New allergens</th><th>Affected dishes</th><th>Source</th><th>Status</th><th>Label photo</th></tr></thead><tbody>{data.logs.map(log => <tr key={log.id}>
        <td><LocalTime value={log.created_at} />{log.reverted_at && <small>Reverted <LocalTime value={log.reverted_at} /></small>}</td>
        <td><strong>{data.ingredients.find(i => i.id === log.ingredient_id)?.name ?? "Ingredient unavailable"}</strong><span>{log.scanned_brand}</span></td>
        <td>{log.newly_added_allergens.length ? <AllergenTags values={log.newly_added_allergens} /> : <span>None added</span>}{log.may_contain_allergens.length > 0 && <small>May contain (separate): {log.may_contain_allergens.join(", ")}</small>}</td>
        <td>{new Set(log.affected_menu_items).size}</td><td><span className="audit-source">{log.source}</span></td><td><span className={`audit-status ${log.status === "ACTIVE" ? "active" : "reverted"}`}>{log.status}</span></td>
        <td>{log.source === "PHOTO" && log.photo_url ? <AuditPhoto path={log.photo_url} brand={log.scanned_brand} /> : <span>—</span>}</td>
      </tr>)}</tbody></table></div> : <div className="history-empty"><History /><h3>No substitutions logged</h3><p>Published label scans and demo substitutions will appear here.</p></div>}
    </section>
    <AlertDialog open={Boolean(confirm)} onOpenChange={open => { if (!open && !busy) setConfirm(null); }}>
      <AlertDialogContent className="kitchen-revert-dialog"><AlertDialogHeader><AlertDialogTitle>Revert to Standard Brand?</AlertDialogTitle><AlertDialogDescription>Restore {base?.name ?? "this ingredient"} to {base?.default_brand ?? "its standard brand"}, with default allergens: {base?.default_allergens.join(", ") || "none listed"}. The current substitution will be marked REVERTED; its audit history will remain.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel><Button variant="destructive" disabled={busy} onClick={confirmRevert}><RotateCcw />{busy ? "Reverting…" : "Confirm revert"}</Button></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>;
}