import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { allergenChanges, type KnownProduct, type ScanLibrary } from '@/lib/product-library';
import type { LabelResult } from '@/lib/label-review';

export type LibraryReview = { product: KnownProduct; instant: boolean; scan: ScanLibrary | null };
export function ProductLibraryReview({ library, result }: { library: LibraryReview; result: LabelResult }) {
  const contained = library.scan ? allergenChanges(library.scan.previousDetected, result.detectedAllergens) : { added: [], removed: [] };
  const warnings = library.scan ? allergenChanges(library.scan.previousMayContain, result.mayContainAllergens) : { added: [], removed: [] };
  const changed = [...contained.added, ...contained.removed, ...warnings.added, ...warnings.removed].length > 0;
  return <>
    <div className="notice" role="status"><CheckCircle2 /><div><strong>Known substitute · seen {library.product.times_seen} times · {library.instant ? 'instant match, no AI call' : 'matched after AI scan'}</strong></div></div>
    {library.scan?.matched && changed && <div className="notice warning" role="alert"><AlertTriangle /><div>
      <strong>Label changed since last scan</strong>
      {contained.added.length > 0 && <p>Contained allergens added: {contained.added.join(', ')}</p>}
      {contained.removed.length > 0 && <p>Contained allergens removed: {contained.removed.join(', ')}</p>}
      {warnings.added.length > 0 && <p>May-contain warnings added: {warnings.added.join(', ')}</p>}
      {warnings.removed.length > 0 && <p>May-contain warnings removed: {warnings.removed.join(', ')}</p>}
    </div></div>}
  </>;
}