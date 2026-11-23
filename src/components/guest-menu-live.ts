import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { menuPollInterval } from "@/lib/guest-allergens";

export function useGuestMenuLive() {
  const queryClient = useQueryClient();
  const [live, setLive] = useState(false);
  useEffect(() => {
    let closed = false;
    let poll: ReturnType<typeof setInterval> | undefined;
    const refresh = () => {
      if (!closed) void queryClient.invalidateQueries({ queryKey: ["guest-menu"] });
    };
    const fallback = () => {
      if (closed) return;
      setLive(false);
      poll ??= setInterval(refresh, menuPollInterval);
    };
    fallback();
    const channel = supabase.channel("guest-menu", { config: { private: false } })
      .on("broadcast", { event: "menu_changed" }, refresh)
      .subscribe((status) => {
        if (closed) return;
        if (status === "SUBSCRIBED") {
          if (poll) clearInterval(poll);
          poll = undefined;
          setLive(true);
          refresh(); // Catch changes between initial read and subscription/reconnection.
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
  }, [queryClient]);
  return live;
}