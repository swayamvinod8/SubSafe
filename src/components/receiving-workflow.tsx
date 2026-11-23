import { useState, useRef, Suspense } from 'react';
import { useSuspenseQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Link } from '@tanstack/react-router';
import { Camera, ScanLine, FlaskConical, AlertTriangle, CheckCircle2, RotateCcw, ArrowRight, LockKeyhole, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { supabase } from '@/integrations/supabase/client';
import { inventoryQuery, menuQuery } from '@/lib/subsafe';
import { demoSamples, newlyAddedAllergens, affectedMenuIds, supportedAllergens, type LabelResult } from '@/lib/label-review';
import { analyzeLabel, publishSubstitution, revertSubstitution } from '@/lib/analyze-label.functions';
import { AllergenTags } from './subsafe-shell';
import { RecentSubstitutes } from './recent-substitutes';
import { ProductLibraryReview, type LibraryReview } from './product-library-review';
import { knownProductLabel, type KnownProduct } from '@/lib/product-library';
import { pickKnownProduct } from '@/lib/product-library.functions';
import { ProductLibraryBoundary } from './product-library-boundary';
import { WorkspaceSkeleton } from './workspace-skeleton';
import { useFeedbackToast } from './use-feedback-toast';
import { toast } from 'sonner';

type Review = LabelResult & { source: 'PHOTO' | 'DEMO_SAMPLE' | 'KNOWN_PRODUCT'; photoPath: string | null; photoUrl: string | null; library?: LibraryReview; libraryError?: string };
export function ReceivingWorkflow() {
  const { data } = useSuspenseQuery(inventoryQuery); const { data: menu } = useSuspenseQuery(menuQuery);
  const queryClient = useQueryClient(); const analyze = useServerFn(analyzeLabel); const publish = useServerFn(publishSubstitution); const revert = useServerFn(revertSubstitution);
  const pick = useServerFn(pickKnownProduct);
  const [ingredientId, setIngredientId] = useState(''); const [review, setReview] = useState<Review | null>(null);
  const [checked, setChecked] = useState(false); const [busy, setBusy] = useState(''); const [error, setError] = useState(''); const [success, setSuccess] = useState('');
  const [revertConfirm, setRevertConfirm] = useState(false); const input = useRef<HTMLInputElement>(null);
  useFeedbackToast(error, success);
  const ingredient = data.ingredients.find(i => i.id === ingredientId);
  const affectedIds = affectedMenuIds(ingredientId, data.recipes); const affected = menu.filter(m => affectedIds.includes(m.id));
  const added = ingredient && review ? newlyAddedAllergens(ingredient.default_allergens, review.detectedAllergens) : [];
  function reset() { setReview(null); setChecked(false); setError(''); setSuccess(''); setRevertConfirm(false); }
  async function refresh() { await Promise.all([queryClient.invalidateQueries({ queryKey: ['staff-inventory'] }), queryClient.invalidateQueries({ queryKey: ['guest-menu'] })]); }
  async function pickProduct(product: KnownProduct) {
    if (!ingredient || ingredient.is_substituted || busy) return;
    reset(); setBusy('Loading stored substitute…');
    try {
      const result = await pick({ data: { productId: product.id, eventId: crypto.randomUUID() } });
      if (!result.ok) { setError(result.error); return; }
      setReview({ ...knownProductLabel(result.product), source: 'KNOWN_PRODUCT', photoPath: null, photoUrl: null, library: { product: result.product, instant: true, scan: null } });
      await queryClient.invalidateQueries({ queryKey: ['staff-inventory', 'product-library'] });
    } catch { setError('Stored substitute could not be loaded. Try again or scan its label.'); }
    finally { setBusy(''); }
  }
  async function upload(file: File) {
    if (!ingredient || ingredient.is_substituted || busy) return;
    reset(); setBusy('Saving private photo…');
    let path: string | null = null;
    try {
      if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 10*1024*1024) throw new Error('Use a JPEG, PNG or WebP photo under 10 MB. Convert HEIC photos to JPEG first.');
      const { data: user, error: userError } = await supabase.auth.getUser();
      if (userError || !user.user) throw new Error('Your staff session expired. Sign in again.');
      const extension = file.type === 'image/jpeg' ? 'jpg' : file.type === 'image/png' ? 'png' : 'webp';
      path = `${user.user.id}/${crypto.randomUUID()}.${extension}`;
      const saved = await supabase.storage.from('label-photos').upload(path, file, { contentType: file.type, upsert: false });
      if (saved.error) throw new Error('Photo storage failed. Nothing was analyzed or published. Try uploading again, or choose a demo sample.');
      const signed = await supabase.storage.from('label-photos').createSignedUrl(path, 600);
      if (signed.error) throw new Error('The photo was saved, but its private preview could not be opened. Try again or use a demo sample.');
      setBusy('Reading the label…');
      const result = await analyze({ data: { photoPath: path } });
      if (!result.ok) {
        const message = /429|rate.?limit|too many|limit|quota|credits|402/i.test(result.error)
          ? 'The label reader has reached its limit. Nothing was published. Try again later or choose a demo sample.'
          : `The label could not be read. Nothing was published. Try a clearer photo or choose a demo sample. ${result.error}`;
        throw new Error(message);
      }
      setReview({ ...result.result, source: 'PHOTO', photoPath: path, photoUrl: signed.data.signedUrl,
        ...(result.library?.matched ? { library: { product: result.library.product, instant: false, scan: result.library } } : {}), libraryError: result.libraryError });
      await queryClient.invalidateQueries({ queryKey: ['staff-inventory', 'product-library'] });
    } catch (e) {
      const message = e instanceof Error ? e.message : '';
      setError(!message || /failed to fetch|network|fetch failed/i.test(message)
        ? 'The label reader could not connect. Nothing was published. Check your connection and try again, or choose a demo sample.'
        : message);
    }
    finally { setBusy(''); if (input.current) input.current.value=''; }
  }
  async function publishReview() {
    if (!review || !ingredient || !checked || ingredient.is_substituted) return;
    setBusy('Publishing swap…'); setError('');
    try {
      const result = await publish({ data: { ingredientId, brand: review.brand, ingredientText: review.ingredientText, detectedAllergens: review.detectedAllergens, mayContainAllergens: review.mayContainAllergens, source: review.source, photoPath: review.photoPath, checked: true, logId: crypto.randomUUID(), ...(review.source === 'KNOWN_PRODUCT' && review.library ? { knownProductId: review.library.product.id } : {}) } });
      if (!result.ok) { setError(result.error); await refresh(); return; }
      setReview(null); setChecked(false); setSuccess(`Published ${review.brand}. ${affected.length} connected dishes refreshed.`);
      await refresh();
    } catch { setError('Publishing could not be confirmed. Refresh the inventory before retrying; an active swap cannot be overwritten.'); await refresh(); }
    finally { setBusy(''); }
  }
  function toggleAllergen(key: 'detectedAllergens' | 'mayContainAllergens', name: typeof supportedAllergens[number]) {
    setReview(prev => prev ? { ...prev, [key]: prev[key].includes(name) ? prev[key].filter(a => a!==name) : [...prev[key], name] } : null); setChecked(false);
  }
  return <section className="receiving-flow">
    <div className="section-heading"><div><h2>Incoming ingredient</h2></div><span className="subtle-badge">STAFF WORKSPACE</span></div>
    <ol className="workflow-steps" aria-label="Receiving steps">
      <li className={!ingredient ? 'current' : 'complete'}><span>01</span>Select</li>
      <li className={ingredient && !review ? 'current' : review ? 'complete' : ''}><span>02</span>Scan</li>
      <li className={review && !checked ? 'current' : checked ? 'complete' : ''}><span>03</span>Review</li>
      <li className={checked ? 'current' : ''}><span>04</span>Publish</li>
    </ol>
    <label className="field-label" htmlFor="base-ingredient">01 · Choose the base ingredient</label>
    <select id="base-ingredient" className="workflow-input" value={ingredientId} disabled={Boolean(busy)} onChange={e => { setIngredientId(e.target.value); reset(); }}><option value="">Select an existing ingredient</option>{data.ingredients.map(i => <option key={i.id} value={i.id}>{i.name}{i.is_substituted ? ' · Active swap' : ''}</option>)}</select>
    {ingredient && <div className="base-record"><div><span className="stat-label">Default brand</span><strong>{ingredient.default_brand}</strong></div><div><span className="stat-label">Default allergens</span><AllergenTags values={ingredient.default_allergens}/></div></div>}
    {success && <div className="notice" role="status"><CheckCircle2/><div><strong>Swap published</strong><p>{success}</p><p>Heads-up sent to 3 other locations on the Sysco Phoenix route</p><Button variant="outline" size="sm" asChild><Link to="/kitchen/network">View chain heads-ups<ArrowRight /></Link></Button></div></div>}
    {error && <div className="workflow-error" role="alert"><AlertTriangle/><p>{error}</p></div>}
    {ingredient?.is_substituted ? <div className="active-swap-warning"><AlertTriangle/><h3>Revert the existing swap first</h3><p><strong>{ingredient.active_brand}</strong> is currently active. It will not be overwritten.</p><AllergenTags values={ingredient.active_allergens}/>{revertConfirm ? <div className="revert-actions"><p>Restore the default brand and allergens, and mark its active log as reverted?</p><Button variant="destructive" disabled={Boolean(busy)} onClick={async () => { setBusy('Reverting swap…'); setError(''); try { const result=await revert({ data:{ ingredientId } }); if(!result.ok) setError(result.error); else { reset(); toast.success('Standard brand restored. The audit record is retained.'); await refresh(); } } catch { setError('Reverting failed. Refresh and try again.'); } finally { setBusy(''); } }}>Confirm revert</Button><Button variant="outline" disabled={Boolean(busy)} onClick={() => setRevertConfirm(false)}>Cancel</Button></div> : <Button variant="outline" disabled={Boolean(busy)} onClick={() => setRevertConfirm(true)}><RotateCcw/>Revert active swap</Button>}</div> : <>
      {!review && <div className="photo-entry"><div className="scan-graphic"><ScanLine size={42}/></div><h3>02 · Read the incoming label</h3><p>Capture the full ingredient panel and allergen statement.</p><ProductLibraryBoundary fallback={<p>Recent substitutes unavailable. You can still scan a label.</p>}><Suspense fallback={<WorkspaceSkeleton compact label="Loading recent substitutes" />}><RecentSubstitutes disabled={!ingredient || Boolean(busy)} onPick={product => { void pickProduct(product); }} /></Suspense></ProductLibraryBoundary><input ref={input} className="sr-only" type="file" accept="image/*" capture="environment" aria-label="Upload label photo" disabled={!ingredient || Boolean(busy)} onChange={e => { const file=e.target.files?.[0]; if(file) void upload(file); }}/><Button size="lg" disabled={!ingredient || Boolean(busy)} onClick={() => input.current?.click()}>{busy ? <LoaderCircle className="loading-spin"/> : <Camera/>}{busy || 'Take or upload label photo'}</Button><span className="scanner-note"><LockKeyhole size={13}/>Private staff photos · JPEG, PNG, WebP · Up to 10 MB</span></div>}
      {!review && <div className="demo-samples"><span className="field-label"><FlaskConical size={15}/> Fictional demo samples · No AI analysis</span><div>{demoSamples.map(sample => { const base=data.ingredients.find(i => i.name===sample.ingredientName); return <Button variant="outline" key={sample.label} disabled={!base || base.is_substituted || Boolean(busy)} onClick={() => { if(!base) return; reset(); setIngredientId(base.id); setReview({ ...sample.result, source:'DEMO_SAMPLE', photoPath:null, photoUrl:null }); }}>{sample.label}<ArrowRight/></Button>; })}</div></div>}
      {review && ingredient && <section className="label-review" aria-label="Substitution review"><div className="section-heading"><div><span className="step-number">03</span><h2>Review substitution</h2></div><span className="subtle-badge">{review.source==='PHOTO' ? 'PHOTO ANALYSIS' : review.source==='KNOWN_PRODUCT' ? 'PRODUCT LIBRARY' : 'DEMO SAMPLE'}</span></div><div className="review-source"><strong>{ingredient.name}</strong><span>{review.product || 'Product not readable'}</span>{review.source==='PHOTO' && <span>Confidence: {review.confidence}</span>}<p>{review.explanation}</p></div>
        {review.library && <ProductLibraryReview library={review.library} result={review} />}
        {review.libraryError && <div className="notice warning" role="alert"><AlertTriangle /><p>{review.libraryError}</p></div>}
        <div className="review-impact" aria-label="Changes from the default recipe">
          <div className="review-impact-heading"><AlertTriangle size={20}/><h3>What changes with this swap</h3><span>NOT YET PUBLISHED</span></div>
          <div className="allergen-diff"><h3>Newly added contained allergens</h3><div>{added.length ? added.map(a => <span className="new-allergen" key={a}><AlertTriangle size={14}/>{a}</span>) : <span className="no-allergens">No newly added contained allergens</span>}</div><p>Compared with the default ingredient. “May contain” warnings remain separate.</p></div>
          <div className="affected-dishes"><h3>{affected.length} affected dishes</h3>{affected.map(m => <div key={m.id}><span>{m.name}</span><AllergenTags values={m.current_allergens}/></div>)}</div>
        </div>
        {review.photoUrl && <img className="label-photo-preview" src={review.photoUrl} alt="Uploaded ingredient label for staff review"/>}
        {review.warnings.length>0 && <div className="notice warning"><AlertTriangle/><div><strong>Check the label carefully</strong>{review.warnings.map((w,i) => <p key={i}>{w}</p>)}</div></div>}
        <label className="field-label" htmlFor="review-brand">Confirmed brand</label><input id="review-brand" className="workflow-input" maxLength={200} value={review.brand} disabled={Boolean(busy)} onChange={e => { setReview({...review,brand:e.target.value});setChecked(false); }}/>
        <label className="field-label" htmlFor="review-text">Visible ingredient text</label><textarea id="review-text" className="workflow-input" rows={4} maxLength={12000} value={review.ingredientText} disabled={Boolean(busy)} onChange={e => { setReview({...review,ingredientText:e.target.value});setChecked(false); }}/>
        <fieldset disabled={Boolean(busy)} className="allergen-checks"><legend>Confirmed contained allergens</legend>{supportedAllergens.map(a => <label key={a}><Checkbox checked={review.detectedAllergens.includes(a)} onCheckedChange={() => toggleAllergen('detectedAllergens',a)}/>{a}</label>)}</fieldset>
        <fieldset disabled={Boolean(busy)} className="allergen-checks"><legend>Separately stated “may contain” warnings</legend>{supportedAllergens.map(a => <label key={a}><Checkbox checked={review.mayContainAllergens.includes(a)} onCheckedChange={() => toggleAllergen('mayContainAllergens',a)}/>{a}</label>)}</fieldset>
        <div className="notice warning"><AlertTriangle/><div><strong>Staff must check the physical label</strong><p>AI and demo results are not a food-safety guarantee. Verify every ingredient, allergen statement, and cross-contact warning.</p></div></div>
        <div className="section-heading publish-heading"><div><span className="step-number">04</span><h2>Confirm & publish</h2></div></div>
        <label className="confirm-label"><Checkbox checked={checked} disabled={Boolean(busy)} onCheckedChange={v => setChecked(v===true)}/>I checked the label and confirmed the brand, ingredients, allergens and warnings.</label>
        <div className="publish-actions"><Button disabled={!checked || !review.brand.trim() || !review.ingredientText.trim() || Boolean(busy)} onClick={publishReview}>{busy ? <LoaderCircle className="loading-spin"/> : <CheckCircle2/>}{busy || 'Confirm and Publish'}</Button><Button variant="outline" disabled={Boolean(busy)} onClick={reset}><RotateCcw/>Start over</Button></div>
      </section>}
    </>}
  </section>;
}