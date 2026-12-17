import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

// Calls onChange when the database broadcasts on this topic, and every pollMs as a backup while
// the live connection is down. Broadcasts carry no data: listeners refetch through checked functions.
export function useLiveRefresh(topic: string | undefined, event: string, onChange: () => void, pollMs = 5000) {
  const [live, setLive] = useState(false);
  const latest = useRef(onChange);
  latest.current = onChange;
  useEffect(() => {
    if (!topic) return;
    let closed = false;
    let poll: ReturnType<typeof setInterval> | undefined;
    const refresh = () => { if (!closed) latest.current(); };
    const fallback = () => {
      if (closed) return;
      setLive(false);
      poll ??= setInterval(refresh, pollMs);
    };
    fallback();
    const channel = supabase.channel(topic, { config: { private: false } })
      .on("broadcast", { event }, refresh)
      .subscribe((status) => {
        if (closed) return;
        if (status === "SUBSCRIBED") {
          if (poll) clearInterval(poll);
          poll = undefined;
          setLive(true);
          refresh();
        } else fallback();
      });
    const resume = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", resume);
    return () => {
      closed = true;
      if (poll) clearInterval(poll);
      document.removeEventListener("visibilitychange", resume);
      void supabase.removeChannel(channel);
    };
  }, [topic, event, pollMs]);
  return live;
}
