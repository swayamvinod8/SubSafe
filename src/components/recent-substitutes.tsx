import { useSuspenseQuery } from '@tanstack/react-query';
import { ArrowRight, Library } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { productLibraryQuery } from '@/lib/product-library-query';
import type { KnownProduct } from '@/lib/product-library';

export function RecentSubstitutes({ disabled, onPick }: { disabled: boolean; onPick: (product: KnownProduct) => void }) {
  const { data } = useSuspenseQuery(productLibraryQuery);
  return <div className="recent-substitutes">
    <h3><Library size={16} />Recent substitutes</h3>
    <div className="recent-substitute-row">{data.recent.map(product => <Button key={product.id} variant="outline" disabled={disabled} onClick={() => onPick(product)}><span>{product.brand_and_product}<small>Seen {product.times_seen} times</small></span><ArrowRight /></Button>)}</div>
    {!data.recent.length && <p>No substitutes recorded yet.</p>}
  </div>;
}