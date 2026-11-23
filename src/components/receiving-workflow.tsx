import { useState, useRef } from 'react';
import { useSuspenseQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Camera, ScanLine, FlaskConical, AlertTriangle, CheckCircle2, RotateCcw, ArrowRight, LockKeyhole, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { supabase } from '@/integrations/supabase/client';
import { inventoryQuery, menuQuery } from '@/lib/subsafe';
import { demoSamples, newlyAddedAllergens, affectedMenuIds, supportedAllergens, type LabelResult } from '@/lib/label-review';
import { analyzeLabel, publishSubstitution, revertSubstitution } from '@/lib/analyze-label.functions';
import { AllergenTags } from './subsafe-shell';

type Review = LabelResult & { source: 'PHOTO' | 'DEMO_SAMPLE'; photoPath: string | null; photoUrl: string | null };
export function ReceivingWorkflow() {
  const { data } = useSuspenseQuery(inventoryQuery); const { data: menu } = useSuspenseQuery(menuQuery);
  const queryClient = useQueryClient(); const analyze = useServerFn(analyzeLabel); const publish = useServerFn(publishSubstitution); const revert = useServerFn(revertSubstitution);
  const [ingredientId, setIngredientId] = useState(''); const [review, setReview] = useState<Review | null>(null);
  const [checked, setChecked] = useState(false); const [busy, setBusy] = useState(''); const [error, setError] = useState(''); const [success, setSuccess] = useState('');
  const [revertConfirm, setRevertConfirm] = useState(false); const input = useRef<HTMLInputElement>(null);
  const ingredient = data.ingredients.find(i => i.id === ingredientId);
  const affectedIds = affectedMenuIds(ingredientId, data.recipes); const affected = menu.filter(m => affectedIds.includes(m.id));
  const added = ingredient && review ? newlyAddedAllergens(ingredient.default_allergens, review.detectedAllergens) : [];
  function reset() { setReview(null); setChecked(false); setError(''); setSuccess(''); setRevertConfirm(false); }
  async function refresh() { await Promise.all([queryClient.invalidateQueries({ queryKey: ['staff-inventory'] }), queryClient.invalidateQueries({ queryKey: ['guest-menu'] })]); }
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
      if (!result.ok) throw new Error(result.error);
      setReview({ ...result.result, source: 'PHOTO', photoPath: path, photoUrl: signed.data.signedUrl });
    } catch (e) { setError(e instanceof Error ? e.message : 'Photo analysis failed. Try again or use a demo sample.'); }
    finally { setBusy(''); if (input.current) input.current.value=''; }
  }
  async function publishReview() {
    if (!review || !ingredient || !checked || ingredient.is_substituted) return;
    setBusy('Publishing swap…'); setError('');
    try {
      const result = await publish({ data: { ingredientId, brand: review.brand, ingredientText: review.ingredientText, detectedAllergens: review.detectedAllergens, mayContainAllergens: review.mayContainAllergens, source: review.source, photoPath: review.photoPath, checked: true, logId: crypto.randomUUID() } });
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
    <div className="section-heading"><div><span className="step-number">01</span><h2>Check an incoming ingredient</h2></div><span className="subtle-badge">STAFF WORKSPACE</span></div>
    <label className="field-label" htmlFor="base-ingredient">Base ingredient</label>
    <select id="base-ingredient" className="workflow-input" value={ingredientId} disabled={Boolean(busy)} onChange={e => { setIngredientId(e.target.value); reset(); }}><option value="">Select an existing ingredient</option>{data.ingredients.map(i => <option key={i.id} value={i.id}>{i.name}{i.is_substituted ? ' · Active swap' : ''}</option>)}</select>
    {ingredient && <div className="base-record"><div><span className="stat-label">Default brand</span><strong>{ingredient.default_brand}</strong></div><div><span className="stat-label">Default allergens</span><AllergenTags values={ingredient.default_allergens}/></div></div>}
    {success && <div className="notice" role="status"><CheckCircle2/><div><strong>Swap published</strong><p>{success}</p></div></div>}
    {error && <div className="workflow-error" role="alert"><AlertTriangle/><p>{error}</p></div>}
    {ingredient?.is_substituted ? <div className="active-swap-warning"><AlertTriangle/><h3>Revert the existing swap first</h3><p><strong>{ingredient.active_brand}</strong> is currently active. It will not be overwritten.</p><AllergenTags values={ingredient.active_allergens}/>{revertConfirm ? <div className="revert-actions"><p>Restore the default brand and allergens, and mark its active log as reverted?</p><Button variant="destructive" disabled={Boolean(busy)} onClick={async () => { setBusy('Reverting swap…'); setError(''); try { const result=await revert({ data:{ ingredientId } }); if(!result.ok) setError(result.error); else { reset(); await refresh(); } } catch { setError('Reverting failed. Refresh and try again.'); } finally { setBusy(''); } }}>Confirm revert</Button><Button variant="outline" disabled={Boolean(busy)} onClick={() => setRevertConfirm(false)}>Cancel</Button></div> : <Button variant="outline" disabled={Boolean(busy)} onClick={() => setRevertConfirm(true)}><RotateCcw/>Revert active swap</Button>}</div> : <>
      {!review && <div className="photo-entry"><div className="scan-graphic"><ScanLine size={42}/></div><h3>Read the label. Review the change.</h3><p>Capture the full ingredient panel and allergen statement.</p><input ref={input} className="sr-only" type="file" accept="image/*" capture="environment" aria-label="Upload label photo" disabled={!ingredient || Boolean(busy)} onChange={e => { const file=e.target.files?.[0]; if(file) void upload(file); }}/><Button size="lg" disabled={!ingredient || Boolean(busy)} onClick={() => input.current?.click()}>{busy ? <LoaderCircle className="loading-spin"/> : <Camera/>}{busy || 'Take or upload label photo'}</Button><span className="scanner-note"><LockKeyhole size={13}/>Private staff photos · JPEG, PNG, WebP · Up to 10 MB</span></div>}
      <div className="demo-samples"><span className="field-label"><FlaskConical size={15}/> Fictional demo samples · No AI analysis</span><div>{demoSamples.map(sample => { const base=data.ingredients.find(i => i.name===sample.ingredientName); return <Button variant="outline" key={sample.label} disabled={!base || base.is_substituted || Boolean(busy)} onClick={() => { if(!base) return; reset(); setIngredientId(base.id); setReview({ ...sample.result, source:'DEMO_SAMPLE', photoPath:null, photoUrl:null }); }}>{sample.label}<ArrowRight/></Button>; })}</div></div>
      {review && ingredient && <section className="label-review" aria-label="Substitution review"><div className="section-heading"><div><span className="step-number">02</span><h2>Review substitution</h2></div><span className="subtle-badge">{review.source==='PHOTO' ? 'PHOTO ANALYSIS' : 'DEMO SAMPLE'}</span></div><div className="review-source"><strong>{ingredient.name}</strong><span>{review.product || 'Product not readable'}</span>{review.source==='PHOTO' && <span>Confidence: {review.confidence}</span>}<p>{review.explanation}</p></div>
        {review.photoUrl && <img className="label-photo-preview" src={review.photoUrl} alt="Uploaded ingredient label for staff review"/>}
        {review.warnings.length>0 && <div className="notice warning"><AlertTriangle/><div><strong>Check the label carefully</strong>{review.warnings.map((w,i) => <p key={i}>{w}</p>)}</div></div>}
        <label className="field-label" htmlFor="review-brand">Confirmed brand</label><input id="review-brand" className="workflow-input" maxLength={200} value={review.brand} disabled={Boolean(busy)} onChange={e => { setReview({...review,brand:e.target.value});setChecked(false); }}/>
        <label className="field-label" htmlFor="review-text">Visible ingredient text</label><textarea id="review-text" className="workflow-input" rows={4} maxLength={12000} value={review.ingredientText} disabled={Boolean(busy)} onChange={e => { setReview({...review,ingredientText:e.target.value});setChecked(false); }}/>
        <fieldset disabled={Boolean(busy)} className="allergen-checks"><legend>Confirmed contained allergens</legend>{supportedAllergens.map(a => <label key={a}><Checkbox checked={review.detectedAllergens.includes(a)} onCheckedChange={() => toggleAllergen('detectedAllergens',a)}/>{a}</label>)}</fieldset>
        <fieldset disabled={Boolean(busy)} className="allergen-checks"><legend>Separately stated “may contain” warnings</legend>{supportedAllergens.map(a => <label key={a}><Checkbox checked={review.mayContainAllergens.includes(a)} onCheckedChange={() => toggleAllergen('mayContainAllergens',a)}/>{a}</label>)}</fieldset>
        <div className="allergen-diff"><h3>New vs. default recipe</h3><div>{added.length ? added.map(a => <span className="new-allergen" key={a}><AlertTriangle size={12}/>{a}</span>) : <span className="no-allergens">No newly added contained allergens</span>}</div><p>“May contain” warnings are saved separately, not counted as contained allergens.</p></div>
        <div className="affected-dishes"><h3>{affected.length} affected dishes</h3>{affected.map(m => <div key={m.id}><span>{m.name}</span><AllergenTags values={m.current_allergens}/></div>)}</div>
        <div className="notice warning"><AlertTriangle/><div><strong>Staff must check the physical label</strong><p>AI and demo results are not a food-safety guarantee. Verify every ingredient, allergen statement, and cross-contact warning.</p></div></div>
        <label className="confirm-label"><Checkbox checked={checked} disabled={Boolean(busy)} onCheckedChange={v => setChecked(v===true)}/>I checked the label and confirmed the brand, ingredients, allergens and warnings.</label>
        <div className="publish-actions"><Button disabled={!checked || !review.brand.trim() || !review.ingredientText.trim() || Boolean(busy)} onClick={publishReview}>{busy ? <LoaderCircle className="loading-spin"/> : <CheckCircle2/>}{busy || 'Confirm and Publish'}</Button><Button variant="outline" disabled={Boolean(busy)} onClick={reset}><RotateCcw/>Start over</Button></div>
      </section>}
    </>}
  </section>;
}