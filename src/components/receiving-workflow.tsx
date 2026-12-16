import { useRef, useState } from 'react';
import { useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Link } from '@tanstack/react-router';
import { AlertTriangle, ArrowLeft, Camera, CheckCircle2, ChevronRight, FlaskConical, History, PencilLine, RotateCcw, ShieldCheck, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { inventoryQuery, productLibraryQuery } from '@/lib/subsafe';
import { allergens, type Allergen } from '@/lib/allergens';
import { newlyAddedAllergens } from '@/lib/label-review';
import { analyzeLabel, endSwap, lookupBarcode, publishSubstitution } from '@/lib/analyze-label.functions';
import { pickKnownProduct } from '@/lib/product-library.functions';
import { libraryTrust, productName, allergenChanges, type KnownProduct } from '@/lib/product-library';
import { addDays, endDateChoices, localDate } from '@/lib/swap-status';
import { dishesUsing } from '@/lib/kitchen-data';
import { uploadPhoto, acceptedPhotoTypes } from '@/lib/photo-upload';
import { BarcodeScanner } from './barcode-scanner';
import { useRestaurant } from './subsafe-shell';
import { useFeedbackToast } from './use-feedback-toast';

type Source = 'PHOTO' | 'BARCODE' | 'KNOWN_PRODUCT' | 'DEMO_SAMPLE';
type Review = {
  source: Source;
  brand: string;
  product: string;
  ingredientText: string;
  contains: Allergen[];
  mayContain: Allergen[];
  barcode: string | null;
  photoPath: string | null;
  photoUrl: string | null;
  knownProduct: KnownProduct | null;   // the library record this came from or matches
  knownProductId?: string;
  demoSampleId?: string;
  editable: boolean;                   // photo readings and typed labels can be corrected
  notes: string[];
  lowConfidence: boolean;
};
type Step = 'pick' | 'scan' | 'review' | 'done';
const steps: { key: Step; label: string }[] = [{ key: 'pick', label: 'Pick' }, { key: 'scan', label: 'Scan' }, { key: 'review', label: 'Review' }, { key: 'done', label: 'Done' }];

function fromProduct(product: KnownProduct, source: Source): Review {
  return {
    source, brand: product.brand, product: product.product, ingredientText: product.ingredient_text,
    contains: [...product.detected_allergens], mayContain: [...product.may_contain_allergens], barcode: product.barcode,
    photoPath: null, photoUrl: null, knownProduct: product, knownProductId: product.id, editable: false, notes: [], lowConfidence: false,
  };
}

export function ReceivingWorkflow() {
  const { restaurant, role } = useRestaurant();
  const sandbox = role === 'demo' || restaurant.is_demo;
  const { data } = useSuspenseQuery(inventoryQuery(restaurant.id));
  const library = useQuery(productLibraryQuery(restaurant.id));
  const queryClient = useQueryClient();
  const analyze = useServerFn(analyzeLabel);
  const lookup = useServerFn(lookupBarcode);
  const pick = useServerFn(pickKnownProduct);
  const publish = useServerFn(publishSubstitution);
  const end = useServerFn(endSwap);

  const [step, setStep] = useState<Step>('pick');
  const [ingredientId, setIngredientId] = useState('');
  const [review, setReview] = useState<Review | null>(null);
  const [notFound, setNotFound] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [endDays, setEndDays] = useState<number>(7);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [published, setPublished] = useState<{ logId: string; added: Allergen[]; dishes: string[] } | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  useFeedbackToast(error);

  const ingredient = data.ingredients.find(i => i.id === ingredientId);
  const dishes = ingredient ? dishesUsing(data, ingredient.id) : [];
  const added = ingredient && review ? newlyAddedAllergens(ingredient.default_allergens, review.contains) as Allergen[] : [];
  const samples = ingredient ? data.demoSamples.filter(s => s.ingredient_name === ingredient.name) : [];
  const sampleNames = [...new Set(data.demoSamples.map(s => s.ingredient_name))];
  const today = localDate(restaurant.timezone);

  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['staff'] }),
      queryClient.invalidateQueries({ queryKey: ['guest-menu', restaurant.slug] }),
    ]);
  }
  function startOver() {
    setStep('pick'); setIngredientId(''); setReview(null); setNotFound(null); setChecked(false); setEndDays(7); setError(''); setPublished(null);
  }
  function choose(id: string) {
    setIngredientId(id); setReview(null); setNotFound(null); setChecked(false); setError(''); setStep('scan');
  }
  async function run(label: string, task: () => Promise<void>) {
    if (busy) return;
    setBusy(label); setError('');
    try { await task(); }
    catch (e) {
      const message = e instanceof Error ? e.message : '';
      setError(!message || /failed to fetch|network|fetch failed/i.test(message) ? 'SubSafe could not connect. Nothing was published. Check your connection and try again.' : message);
    } finally { setBusy(''); }
  }

  const onBarcode = (code: string) => run('Looking up the barcode…', async () => {
    setNotFound(null);
    const result = await lookup({ data: { restaurantId: restaurant.id, barcode: code, eventId: crypto.randomUUID() } });
    if (!result.ok) throw new Error(result.error);
    if (!result.product) { setNotFound(code); return; }
    setReview(fromProduct(result.product, 'BARCODE')); setChecked(false); setStep('review');
    void queryClient.invalidateQueries({ queryKey: ['staff', 'product-library', restaurant.id] });
  });
  const onRecent = (product: KnownProduct) => run('Loading the saved product…', async () => {
    const result = await pick({ data: { restaurantId: restaurant.id, productId: product.id, eventId: crypto.randomUUID() } });
    if (!result.ok) throw new Error(result.error);
    setReview(fromProduct(result.product, 'KNOWN_PRODUCT')); setChecked(false); setStep('review');
  });
  const onSample = (sample: (typeof data.demoSamples)[number]) => {
    setReview({ source: 'DEMO_SAMPLE', brand: sample.brand, product: '', ingredientText: sample.ingredient_text, contains: sample.detected_allergens as Allergen[],
      mayContain: sample.may_contain_allergens as Allergen[], barcode: null, photoPath: null, photoUrl: null, knownProduct: null, demoSampleId: sample.id,
      editable: false, notes: ['Fictional demo label.'], lowConfidence: false });
    setChecked(false); setStep('review');
  };
  const onTypeIn = (code: string) => {
    setReview({ source: 'BARCODE', brand: '', product: '', ingredientText: '', contains: [], mayContain: [], barcode: code, photoPath: null, photoUrl: null,
      knownProduct: null, editable: true, notes: ['Type the brand, the ingredient list and the allergens exactly as the label shows them.'], lowConfidence: false });
    setChecked(false); setStep('review');
  };
  const onPhoto = (file: File) => run('Saving the photo…', async () => {
    try {
      const photo = await uploadPhoto(restaurant.id, file);
      setBusy('Reading the label…');
      const result = await analyze({ data: { restaurantId: restaurant.id, photoPath: photo.path } });
      if (!result.ok) throw new Error(result.error);
      const r = result.result;
      const notes = [...r.warnings];
      if (result.libraryMatch) {
        const change = allergenChanges(result.libraryMatch.detected_allergens, r.detectedAllergens);
        if (change.added.length || change.removed.length) notes.unshift(`Other kitchens confirmed different allergens for this product (${result.libraryMatch.detected_allergens.join(', ') || 'none'}). The label may have changed: check it carefully.`);
      }
      if (!r.ingredientText) notes.unshift('The ingredient list could not be read. Type it in from the label.');
      setReview({ source: 'PHOTO', brand: r.brand, product: r.product, ingredientText: r.ingredientText, contains: r.detectedAllergens, mayContain: r.mayContainAllergens,
        barcode: r.barcode || null, photoPath: photo.path, photoUrl: photo.previewUrl, knownProduct: result.libraryMatch, editable: true, notes,
        lowConfidence: r.confidence === 'low' });
      setChecked(false); setStep('review');
      void queryClient.invalidateQueries({ queryKey: ['staff', 'product-library', restaurant.id] });
    } finally { if (photoInput.current) photoInput.current.value = ''; }
  });
  const onPublish = () => run('Publishing…', async () => {
    if (!ingredient || !review) return;
    const logId = crypto.randomUUID();
    const result = await publish({ data: {
      restaurantId: restaurant.id, ingredientId: ingredient.id, logId, source: review.source,
      brand: review.brand.trim() || (review.source === 'DEMO_SAMPLE' ? 'Demo sample' : ''), product: review.product,
      ingredientText: review.ingredientText.trim() || (review.source === 'DEMO_SAMPLE' ? 'Demo sample' : ''),
      detectedAllergens: review.contains, mayContainAllergens: review.mayContain,
      photoPath: review.source === 'PHOTO' ? review.photoPath : null,
      barcode: review.barcode && /^[0-9]{8,14}$/.test(review.barcode) ? review.barcode : null,
      ...(review.knownProductId && review.source !== 'PHOTO' ? { knownProductId: review.knownProductId } : {}),
      ...(review.demoSampleId ? { demoSampleId: review.demoSampleId } : {}),
      checked: true, expectedEndDate: addDays(today, endDays),
    } });
    if (!result.ok) throw new Error(result.error);
    setPublished({ logId, added, dishes: dishes.map(d => d.name) });
    setStep('done');
    await refresh();
  });
  const onUndo = (logId: string) => run('Switching back…', async () => {
    const result = await end({ data: { restaurantId: restaurant.id, logId, reason: 'REVERTED' } });
    if (!result.ok) throw new Error(result.error);
    toast.success('Back to the usual brand. The guest menu is updated.');
    await refresh();
    startOver();
  });

  const canPublish = review && checked && review.brand.trim() && (review.ingredientText.trim() || review.source === 'DEMO_SAMPLE') && !busy;
  const stepIndex = steps.findIndex(s => s.key === step);

  return <div className="ss-dock">
    <ol className="ss-steps" aria-label="Receiving steps">
      {steps.map((s, i) => <li key={s.key} className={i < stepIndex ? 'done' : i === stepIndex ? 'current' : ''} aria-current={i === stepIndex ? 'step' : undefined}><span />{s.label}</li>)}
    </ol>

    {busy && <p className="ss-busy" role="status">{busy}</p>}
    {error && <p role="alert" className="ss-error-box"><AlertTriangle size={16} aria-hidden="true" />{error}</p>}

    {step === 'pick' && <section aria-labelledby="pick-heading">
      <h2 id="pick-heading" className="ss-step-title">What got swapped?</h2>
      <p className="ss-step-note">Pick the ingredient that arrived in a different brand than usual.</p>
      {!data.ingredients.length && <div className="ss-empty-card"><h3>No ingredients yet</h3><p>Add your menu and ingredients first.</p>{role !== 'staff' && role !== 'demo' && <Button asChild><Link to="/app/$slug/menu" params={{ slug: restaurant.slug }}>Set up the menu</Link></Button>}</div>}
      <div className="ss-ingredient-list">
        {data.ingredients.map(i => {
          const active = data.logs.find(l => l.ingredient_id === i.id && l.status === 'ACTIVE');
          const count = dishesUsing(data, i.id).length;
          return <div key={i.id} className={active ? 'ss-ingredient swapped' : 'ss-ingredient'}>
            <button type="button" disabled={Boolean(active) || Boolean(busy)} onClick={() => choose(i.id)}>
              <span><strong>{i.name}</strong><small>{active ? <>Swapped: now {active.scanned_brand}</> : <>Usual: {i.default_brand}</>}</small></span>
              <span className="ss-count">{count} {count === 1 ? 'dish' : 'dishes'}</span>
              {!active && <ChevronRight aria-hidden="true" />}
            </button>
            {active && <Button variant="outline" size="sm" disabled={Boolean(busy)} onClick={() => void onUndo(active.id)}><RotateCcw />Back to usual</Button>}
          </div>;
        })}
      </div>
    </section>}

    {step === 'scan' && ingredient && <section aria-labelledby="scan-heading">
      <h2 id="scan-heading" className="ss-step-title">Scan the substitute</h2>
      <p className="ss-step-note">Replacing {ingredient.name} (usually {ingredient.default_brand}).</p>
      <div className="ss-scan-card">
        <h3><ShieldCheck size={17} aria-hidden="true" />Barcode</h3>
        <p>Fastest. Matches labels other kitchens already confirmed.</p>
        <BarcodeScanner onCode={code => void onBarcode(code)} busy={Boolean(busy)} />
        {notFound && <div className="ss-hint-box">
          <strong>{notFound} isn’t in the library yet.</strong>
          {sandbox ? <span>The demo library has 000000100017 (teriyaki), 000000100024 (bun) and 000000100031 (canola oil). Or use a demo sample below.</span>
            : <span>Take a photo of the label so SubSafe can read it, or type the label in yourself.
              <Button variant="outline" size="sm" onClick={() => onTypeIn(notFound)}><PencilLine />Type in the label</Button></span>}
        </div>}
      </div>
      {!sandbox && <div className="ss-scan-card">
        <h3><Camera size={17} aria-hidden="true" />Label photo</h3>
        <p>No barcode? Photograph the ingredient list and SubSafe reads it. You check it before anything is published.</p>
        <input ref={photoInput} className="sr-only" id="label-photo" type="file" accept={acceptedPhotoTypes.join(',')} capture="environment" onChange={e => { const file = e.target.files?.[0]; if (file) void onPhoto(file); }} />
        <Button asChild variant="outline" size="lg" className="w-full" disabled={Boolean(busy)}><label htmlFor="label-photo"><Camera />Take a label photo</label></Button>
      </div>}
      {sandbox && <div className="ss-scan-card">
        <h3><FlaskConical size={17} aria-hidden="true" />Demo samples</h3>
        <p>Photo reading is off in the demo. Use a sample label instead.</p>
        {samples.length ? samples.map(s => <Button key={s.id} variant="outline" className="w-full justify-between" disabled={Boolean(busy)} onClick={() => onSample(s)}>{s.label}<ChevronRight /></Button>)
          : <p className="ss-hint">There’s no demo sample for {ingredient.name}{sampleNames.length ? `. Samples exist for ${sampleNames.join(' and ')}` : ''}. You can also type a demo barcode above.</p>}
      </div>}
      {(library.data?.recent.length ?? 0) > 0 && <div className="ss-scan-card">
        <h3><History size={17} aria-hidden="true" />Recent substitutes</h3>
        <ul className="ss-recent">
          {library.data!.recent.map(p => <li key={p.id}><span><strong>{productName(p)}</strong><small>{libraryTrust(p).title}</small></span>
            <Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => void onRecent(p)}>Use</Button></li>)}
        </ul>
      </div>}
      <Button variant="ghost" onClick={startOver}><ArrowLeft />Back</Button>
    </section>}

    {step === 'review' && ingredient && review && <section aria-labelledby="review-heading">
      <h2 id="review-heading" className="ss-step-title">Check it against the label</h2>
      <div className="ss-review-card">
        {review.editable ? <div className="ss-review-fields">
          <label htmlFor="rv-brand">Brand</label>
          <input id="rv-brand" maxLength={200} value={review.brand} onChange={e => setReview({ ...review, brand: e.target.value })} />
          <label htmlFor="rv-product">Product</label>
          <input id="rv-product" maxLength={200} value={review.product} onChange={e => setReview({ ...review, product: e.target.value })} />
        </div> : <h3>{productName(review) || review.brand}</h3>}
        <p className="ss-source">{review.source === 'PHOTO' ? 'Read from your label photo' : review.source === 'DEMO_SAMPLE' ? 'Demo sample label' : review.source === 'BARCODE' && !review.knownProduct ? `Typed in · barcode ${review.barcode}` : `Saved product${review.barcode ? ` · barcode ${review.barcode}` : ''}`}</p>
        {review.knownProduct && review.source !== 'PHOTO' && <TrustBadge product={review.knownProduct} />}
        {review.photoUrl && <img className="ss-review-photo" src={review.photoUrl} alt="The label photo you took" />}
        {review.lowConfidence && <p className="ss-warn"><AlertTriangle size={15} aria-hidden="true" />The photo was hard to read. Check every allergen by hand, or retake it.</p>}
        {review.notes.map(n => <p key={n} className="ss-warn"><AlertTriangle size={15} aria-hidden="true" />{n}</p>)}

        <h4>Allergens on this label</h4>
        {review.editable && <p className="ss-hint">Tap to fix anything that doesn’t match the label.</p>}
        <AllergenEditor review={review} onChange={setReview} />

        <details className="ss-ingredient-text" open={review.editable}>
          <summary>Ingredient list</summary>
          {review.editable
            ? <textarea aria-label="Ingredient list" maxLength={12000} rows={5} value={review.ingredientText} onChange={e => setReview({ ...review, ingredientText: e.target.value })} />
            : <p>{review.ingredientText}</p>}
        </details>
      </div>

      <div className={added.length ? 'ss-impact danger' : 'ss-impact'}>
        {added.length ? <><strong>Adds {added.join(' and ')} to {dishes.length} {dishes.length === 1 ? 'dish' : 'dishes'}</strong>
          <ul>{dishes.map(d => <li key={d.id}>{d.name}</li>)}</ul>
          <span>The guest menu updates as soon as you publish{restaurant.distributor_route ? ', and other restaurants on your route get an alert' : ''}.</span></>
          : <><strong>No new allergens.</strong><span>The guest menu won’t change. The swap is still logged.</span></>}
      </div>

      <label className="ss-field-row" htmlFor="end-days">How long will you use this brand?</label>
      <select id="end-days" className="ss-select" value={endDays} onChange={e => setEndDays(Number(e.target.value))}>
        {endDateChoices.map(c => <option key={c.days} value={c.days}>{c.label}</option>)}
      </select>
      <p className="ss-hint">We’ll ask the kitchen to confirm it daily. {added.length || review.mayContain.length ? 'Because it adds allergens, it stays on the menu until someone ends it.' : 'After the end date it switches back to your usual brand on its own.'}</p>

      <label className="ss-confirm"><Checkbox checked={checked} onCheckedChange={v => setChecked(v === true)} />I checked this against the physical label</label>
      <div className="ss-actions">
        <Button variant="ghost" disabled={Boolean(busy)} onClick={() => { setReview(null); setStep('scan'); }}><ArrowLeft />Back</Button>
        <Button size="lg" disabled={!canPublish} onClick={() => void onPublish()}>{added.length ? 'Publish to live menu' : 'Log swap (menu unchanged)'}</Button>
      </div>
    </section>}

    {step === 'done' && published && ingredient && review && <section className="ss-done" aria-labelledby="done-heading">
      <CheckCircle2 size={40} aria-hidden="true" />
      <h2 id="done-heading">{published.added.length ? 'Live menu updated' : 'Swap logged'}</h2>
      <p>{review.brand} is now on record for {ingredient.name}.</p>
      <ul className="ss-done-list">
        {published.added.length > 0 && <li>{published.dishes.length} {published.dishes.length === 1 ? 'dish now shows' : 'dishes now show'} {published.added.join(' and ')}</li>}
        <li>Planned end date: {addDays(today, endDays)}</li>
        {!sandbox && <li><Users size={14} aria-hidden="true" />Added to the shared product library</li>}
      </ul>
      <div className="ss-actions">
        <Button variant="outline" disabled={Boolean(busy)} onClick={() => void onUndo(published.logId)}><RotateCcw />Undo: back to usual brand</Button>
        <Button size="lg" onClick={startOver}>Scan another delivery</Button>
      </div>
    </section>}
  </div>;
}

function TrustBadge({ product }: { product: KnownProduct }) {
  const trust = libraryTrust(product);
  return <div className={`ss-trust ${trust.tone}`}>
    {trust.tone === 'warning' ? <AlertTriangle size={16} aria-hidden="true" /> : <ShieldCheck size={16} aria-hidden="true" />}
    <div><strong>{trust.title}</strong><span>{trust.detail}</span></div>
  </div>;
}

function AllergenEditor({ review, onChange }: { review: Review; onChange: (review: Review) => void }) {
  const cycle = (a: Allergen) => {
    // none → contains → may contain → none
    if (review.contains.includes(a)) onChange({ ...review, contains: review.contains.filter(x => x !== a), mayContain: [...review.mayContain, a] });
    else if (review.mayContain.includes(a)) onChange({ ...review, mayContain: review.mayContain.filter(x => x !== a) });
    else onChange({ ...review, contains: [...review.contains, a] });
  };
  return <ul className="ss-allergen-grid">
    {allergens.map(a => {
      const state = review.contains.includes(a) ? 'contains' : review.mayContain.includes(a) ? 'may' : 'none';
      const text = state === 'contains' ? 'Contains' : state === 'may' ? 'May contain' : 'Not listed';
      return <li key={a} className={state}>
        {review.editable
          ? <button type="button" onClick={() => cycle(a)} aria-label={`${a}: ${text}. Tap to change.`}><span>{a}</span><em>{text}</em></button>
          : <span className="ss-allergen-cell"><span>{a}</span><em>{text}</em></span>}
      </li>;
    })}
  </ul>;
}
