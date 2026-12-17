import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { Check, Mail, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Shell, useStaff } from "@/components/subsafe-shell";
import { WorkspaceSkeleton } from "@/components/workspace-skeleton";
import { useFeedbackToast } from "@/components/use-feedback-toast";
import { supabase } from "@/integrations/supabase/client";
import { allergens, allergenListParam, parseAllergenList, type Allergen } from "@/lib/allergens";
import { rememberedAllergiesKey } from "@/lib/guest-allergens";
import { pageHead } from "@/lib/subsafe";

// Only send people back to pages on this site.
const searchSchema = z.object({ next: z.string().regex(/^\/(t|r)\/[a-z0-9-]{1,60}$/).optional().catch(undefined) });

export const Route = createFileRoute("/me")({
  validateSearch: searchSchema,
  head: () => pageHead("Your allergy profile", "Save your allergies once and every SubSafe restaurant shows what’s safe for you."),
  component: DinerProfile,
});

function DinerProfile() {
  const staff = useStaff();
  const { next } = Route.useSearch();
  const [mine, setMine] = useState<Allergen[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useFeedbackToast(error, saved ? "Allergies saved" : undefined);

  useEffect(() => {
    if (!staff.ready) return;
    let remembered: Allergen[] = [];
    try { remembered = parseAllergenList(window.localStorage.getItem(rememberedAllergiesKey)); } catch { /* ignore */ }
    if (!staff.userId) { setMine(remembered); setLoaded(true); return; }
    void supabase.from("diner_profiles").select("allergies").maybeSingle().then(({ data }) => {
      // First sign-in: start from what this phone already remembers.
      setMine(data ? parseAllergenList(data.allergies.join(",")) : remembered);
      setLoaded(true);
    });
  }, [staff.ready, staff.userId]);

  async function sendLink(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    const back = `${window.location.origin}/me${next ? `?next=${encodeURIComponent(next)}` : ""}`;
    const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: back } });
    setBusy(false);
    if (error) setError(error.status === 429 ? "Too many emails just now. Wait a minute and try again." : "The sign-in email couldn’t be sent. Check the address.");
    else setSent(true);
  }
  async function save() {
    setBusy(true); setError(""); setSaved(false);
    const { error } = await supabase.rpc("save_my_allergies", { p_allergies: mine });
    setBusy(false);
    if (error) { setError("Your allergies couldn’t be saved. Try again."); return; }
    try { window.localStorage.setItem(rememberedAllergiesKey, allergenListParam(mine)); } catch { /* ignore */ }
    setSaved(true);
  }
  const toggle = (a: Allergen) => { setSaved(false); setMine((m) => m.includes(a) ? m.filter((x) => x !== a) : [...m, a]); };

  return <Shell>
    <section className="ss-profile-page">
      <div className="section-icon"><ShieldCheck /></div>
      <h1>Your allergy profile</h1>
      <p className="text-muted-foreground">Save your allergies once. At any SubSafe restaurant, scan the table code and the menu shows what’s safe for you, and the kitchen sees your allergies on every order.</p>
      {!staff.ready || !loaded ? <WorkspaceSkeleton compact label="Loading your profile" /> : !staff.userId ? (
        sent ? <div className="ss-profile-card"><Mail aria-hidden="true" /><strong>Check your email</strong><span>We sent a sign-in link to {email}. Open it on this phone.</span></div>
          : <form className="ss-profile-card" onSubmit={sendLink}>
            <strong>Sign in with your email</strong>
            <span>No password. We email you a link. You never need an account to order.</span>
            <label htmlFor="diner-email" className="sr-only">Email address</label>
            <input id="diner-email" type="email" autoComplete="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Button type="submit" disabled={busy}>{busy ? "Sending…" : "Email me a sign-in link"}</Button>
          </form>
      ) : <>
        <p className="ss-signed-in">Signed in as {staff.email}</p>
        <div className="ss-chips" role="group" aria-label="Your allergies">
          {allergens.map((a) => { const on = mine.includes(a); return <button type="button" key={a} className={on ? "ss-chip on" : "ss-chip"} aria-pressed={on} onClick={() => toggle(a)}>{on && <Check size={15} aria-hidden="true" />}{a}</button>; })}
        </div>
        <Button size="lg" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : saved ? "Saved" : "Save my allergies"}</Button>
        <Button variant="ghost" onClick={() => void supabase.auth.signOut()}>Sign out</Button>
      </>}
      {next && <Button variant="outline" asChild><a href={next}>Back to the menu</a></Button>}
      <p className="signin-note">SubSafe shows what each restaurant records about its ingredients. Always tell your server about severe allergies.</p>
    </section>
  </Shell>;
}
