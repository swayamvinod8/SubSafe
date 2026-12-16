import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Skeleton } from './ui/skeleton';

export function AuditPhoto({ path, brand }: { path: string; brand: string }) {
  const { data, isError } = useQuery({
    queryKey: ["staff", "audit-photo", path],
    queryFn: async () => {
      const result = await supabase.storage.from("label-photos").createSignedUrl(path, 120);
      if (result.error) throw new Error("Photo access unavailable");
      return result.data.signedUrl;
    },
    staleTime: 60_000,
    refetchInterval: 60_000,
    retry: false,
  });
  if (isError) return <span className="audit-photo-unavailable">Photo unavailable</span>;
  if (!data) return <Skeleton className="h-16 w-16" role="status" aria-label="Loading label photo" />;
  return <a href={data} target="_blank" rel="noreferrer" aria-label={`Open label photo for ${brand}`}><img className="audit-photo" src={data} alt={`Label for ${brand}`} /></a>;
}