import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { menuPollInterval } from "@/lib/guest-allergens";

// Listens for this restaurant's menu changes; polls as a backup while the live connection is down.
export function useGuestMenuLive(restaurantId: string | undefined, slug: string) {
  const queryClient = useQueryClient();
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (!restaurantId) return;
    let closed = false;
    let poll: ReturnType<typeof setInterval> | undefined;
    const refresh = () => {
      if (!closed) void queryClient.invalidateQueries({ queryKey: ["guest-menu", slug] });
    };
    const fallback = () => {
      if (closed) return;
      setLive(false);
      poll ??= setInterval(refresh, menuPollInterval);
    };
    fallback();
    const channel = supabase.channel(`guest-menu:${restaurantId}`, { config: { private: false } })
      .on("broadcast", { event: "menu_changed" }, refresh)
      .subscribe((status) => {
        if (closed) return;
        if (status === "SUBSCRIBED") {
          if (poll) clearInterval(poll);
          poll = undefined;
          setLive(true);
          refresh(); // Catch changes between the first read and the subscription.
        } else {
          fallback();
        }
      });
    const resume = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", refresh);
    return () => {
      closed = true;
      if (poll) clearInterval(poll);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", refresh);
      void supabase.removeChannel(channel);
    };
  }, [queryClient, restaurantId, slug]);
  return live;
}
