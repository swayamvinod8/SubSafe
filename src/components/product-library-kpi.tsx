import { useSuspenseQuery } from '@tanstack/react-query';
import { productLibraryQuery } from '@/lib/product-library-query';
import { instantMatchPercent } from '@/lib/product-library';

export function ProductLibraryKpi() {
  const { data } = useSuspenseQuery({ ...productLibraryQuery, refetchInterval: 10_000 });
  return <div className="library-kpi"><dt>Product library</dt><dd>{data.stats.productCount} products</dd><small>{instantMatchPercent(data.stats.aiScans, data.stats.instantMatches)}% of scans matched instantly</small></div>;
}