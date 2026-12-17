import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Bell, Check, LayoutDashboard, MapPin, Network, QrCode, ReceiptText, RefreshCcw, ScanLine, Search, ShieldCheck, Truck, Utensils, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { allergens, allergenListParam, parseAllergenList, type Allergen } from "@/lib/allergens";
import { rememberedAllergiesKey } from "@/lib/guest-allergens";
import { getDirectory, type DirectoryRestaurant } from "@/lib/subsafe.functions";
import { pageHead } from "@/lib/subsafe";

export const Route = createFileRoute("/")({
  head: () => pageHead("Eat out with food allergies", "Diners see what’s safe for their allergies and order from the table. Restaurants keep allergen menus live, even when a supplier swaps a brand."),
  component: HomePage,
});

type Audience = "diners" | "restaurants";
const dinerSteps = [
  { icon: QrCode, title: "Scan the table code", text: "No app to download. The menu opens on your phone." },
  { icon: ShieldCheck, title: "Pick your allergies once", text: "Safe dishes come first. Save them to a free profile for next time." },
  { icon: ReceiptText, title: "Order from your seat", text: "Your allergies print on the kitchen ticket. “May contain” dishes get checked by a server first." },
  { icon: Bell, title: "A person when you want one", text: "Tap “Call a server” any time. Otherwise, nobody has to interrupt your meal." },
];

const timeline = [
  { time: "6:00 AM", title: "The truck arrives", text: "The usual teriyaki is out of stock, so the distributor sends another brand." },
  { time: "6:15 AM", title: "Nobody reads the label", text: "Same case, same-looking sauce. It goes straight onto the prep line." },
  { time: "11:30 AM", title: "The menu is wrong", text: "The new brand has sesame. The menu still says sesame-free." },
];
const steps = [
  { title: "Scan the substitute", text: "Scan its barcode, or photograph the label if there isn’t one." },
  { title: "See what’s new", text: "SubSafe compares it with your usual brand across the 9 major allergens." },
  { title: "Find every dish", text: "Your recipes show exactly which dishes use that ingredient." },
  { title: "Confirm and publish", text: "A person checks the label. The QR menu, printed chart and pre-shift board all update." },
];
const demoDishes = [
  { name: "Teriyaki Chicken Bowl", swapped: true },
  { name: "Crispy Glazed Wings", swapped: true },
  { name: "Harvest Crunch Salad", swapped: false },
];

function PhonePreview() {
  const [after, setAfter] = useState(true);
  return <div className="ss-home-phone-wrap">
    <div className="ss-home-toggle" role="group" aria-label="Show the guest menu">
      <button type="button" aria-pressed={!after} className={!after ? "on" : ""} onClick={() => setAfter(false)}>Before 6 AM</button>
      <button type="button" aria-pressed={after} className={after ? "on" : ""} onClick={() => setAfter(true)}>After the swap</button>
    </div>
    <div className="ss-home-phone" aria-label="Example guest menu for a guest with a sesame allergy">
      <p className="ss-home-phone-title">Mesa Street Kitchen</p>
      <span className="ss-chip on"><Check size={14} aria-hidden="true" />Sesame allergy</span>
      {demoDishes.map(d => {
        const unsafe = after && d.swapped;
        return <div key={d.name} className={`ss-dish ${unsafe ? "unsafe" : "safe"}`}>
          <div className={`ss-dish-status ${unsafe ? "unsafe" : "safe"}`}>{unsafe ? <><X size={14} aria-hidden="true" />Not safe: contains Sesame</> : <><Check size={14} aria-hidden="true" />Safe for your allergies</>}</div>
          <h3>{d.name}</h3>
          {unsafe && <p className="ss-dish-changed">Changed today: supplier swap added Sesame</p>}
        </div>;
      })}
    </div>
  </div>;
}

function safeFor(r: DirectoryRestaurant, mine: readonly Allergen[]) {
  return r.dishes.filter((d) => !mine.some((a) => d.contains.includes(a) || d.mayContain.includes(a))).length;
}

function Directory() {
  const [mine, setMine] = useState<Allergen[]>([]);
  const [city, setCity] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => { try { setMine(parseAllergenList(window.localStorage.getItem(rememberedAllergiesKey))); } catch { /* ignore */ } }, []);
  const list = useQuery({ queryKey: ["directory", search], queryFn: () => getDirectory({ data: { city: search } }) });
  const toggle = (a: Allergen) => setMine((m) => m.includes(a) ? m.filter((x) => x !== a) : [...m, a]);
  return <section className="ss-home-section" id="restaurants">
    <p className="eyebrow">RESTAURANTS ON SUBSAFE</p>
    <h2>Find a place that knows what’s in the food</h2>
    <form className="ss-dir-search" onSubmit={(e) => { e.preventDefault(); setSearch(city); }}>
      <MapPin size={18} aria-hidden="true" />
      <label htmlFor="dir-city" className="sr-only">City</label>
      <input id="dir-city" placeholder="City, like Tempe" value={city} onChange={(e) => setCity(e.target.value)} />
      <Button type="submit" size="sm"><Search />Search</Button>
    </form>
    <div className="ss-chips small" role="group" aria-label="Your allergies">
      {allergens.map((a) => { const on = mine.includes(a); return <button type="button" key={a} className={on ? "ss-chip on" : "ss-chip"} aria-pressed={on} onClick={() => toggle(a)}>{on && <Check size={13} aria-hidden="true" />}{a}</button>; })}
    </div>
    {list.isPending ? <p className="ss-hint">Loading restaurants…</p> : list.isError ? <p className="ss-hint">Restaurants couldn’t be loaded. Try again.</p> :
      list.data.length === 0 ? <p className="ss-hint">No SubSafe restaurants there yet.</p> :
      <div className="ss-dir-grid">{list.data.map((r) => <Link key={r.slug} to="/r/$slug" params={{ slug: r.slug }} search={mine.length ? { allergies: allergenListParam(mine) } : {}} className="ss-dir-card">
        <span className="ss-dir-name">{r.name}{r.is_demo && <span className="ss-demo-pill">Demo</span>}</span>
        <small>{[r.cuisine, r.city].filter(Boolean).join(" · ")}</small>
        <span className="ss-dir-count">{mine.length ? <><strong>{safeFor(r, mine)}</strong> of {r.dishes.length} dishes safe for you</> : <>{r.dishes.length} dishes with allergens listed</>}</span>
      </Link>)}</div>}
    <p className="ss-home-small">Counts leave out dishes that contain or may contain your allergens. Always tell your server about a severe allergy.</p>
  </section>;
}

function HomePage() {
  const [audience, setAudience] = useState<Audience>("diners");
  return <div className="ss-home">
    <header className="ss-home-nav">
      <Link to="/" className="brand" aria-label="SubSafe home"><span className="brand-mark"><ShieldCheck size={24} aria-hidden="true" /></span><span>SubSafe<span className="brand-dot">.</span></span></Link>
      <nav aria-label="Homepage sections">
        <a href="#restaurants">Restaurants</a><a href="#how">For restaurants</a><a href="#pricing">Pricing</a><Link to="/demo">Live demo</Link>
        <Link to="/me">My allergies</Link><Link to="/login">Restaurant sign in</Link>
      </nav>
    </header>

    <main>
      <div className="ss-audience" role="group" aria-label="Who is this for?">
        <button type="button" aria-pressed={audience === "diners"} className={audience === "diners" ? "on" : ""} onClick={() => setAudience("diners")}>For diners</button>
        <button type="button" aria-pressed={audience === "restaurants"} className={audience === "restaurants" ? "on" : ""} onClick={() => setAudience("restaurants")}>For restaurants</button>
      </div>
      {audience === "diners" ? <section className="ss-home-hero">
        <div>
          <p className="ss-home-kicker">For anyone who eats out with a food allergy</p>
          <h1>Know what’s safe <em>before you ask.</em></h1>
          <p className="ss-home-lede">Scan the code on your table. The menu sorts itself around your allergies, you order from your seat, and the kitchen sees your allergies on every ticket.</p>
          <div className="ss-home-cta">
            <Button asChild size="lg"><a href="#restaurants">Find a restaurant<ArrowRight /></a></Button>
            <Button asChild variant="outline" size="lg"><Link to="/me">Save my allergies</Link></Button>
          </div>
          <p className="ss-home-small">Free for diners. No app, and no account needed to order.</p>
        </div>
        <PhonePreview />
      </section> : <section className="ss-home-hero">
        <div>
          <p className="ss-home-kicker">For restaurant groups preparing for allergen menu laws like California SB 68<sup><a href="#note-sb68">1</a></sup></p>
          <h1>Allergen menus are a snapshot. <em>SubSafe makes them live.</em></h1>
          <p className="ss-home-lede">When a distributor swaps a sauce or a bun for another brand, SubSafe catches it at the back door and updates the guest allergen menu before lunch service. Guests order from the table with their allergies on every ticket.</p>
          <div className="ss-home-cta">
            <Button asChild size="lg"><Link to="/signup">Set up your restaurant<ArrowRight /></Link></Button>
            <Button asChild variant="outline" size="lg"><Link to="/demo">Try the live demo</Link></Button>
          </div>
          <p className="ss-home-small">No POS integration. No new hardware. Works on any phone.</p>
        </div>
        <PhonePreview />
      </section>}

      {audience === "diners" && <section className="ss-home-section alt">
        <p className="eyebrow">HOW IT WORKS FOR DINERS</p>
        <h2>Fewer awkward questions. The same people looking out for you.</h2>
        <div className="ss-home-cards four">{dinerSteps.map((d) => <div key={d.title}><d.icon aria-hidden="true" /><h3>{d.title}</h3><p>{d.text}</p></div>)}</div>
      </section>}

      <Directory />

      <section className="ss-home-section">
        <p className="eyebrow">FOR RESTAURANTS · THE PROBLEM</p>
        <h2>One unlogged brand swap makes a correct menu wrong by lunch.</h2>
        <ol className="ss-home-timeline">{timeline.map(t => <li key={t.time}><span>{t.time}</span><h3>{t.title}</h3><p>{t.text}</p></li>)}</ol>
      </section>

      <section className="ss-home-section alt" id="how">
        <p className="eyebrow">HOW IT WORKS FOR RESTAURANTS</p>
        <h2>From the loading dock to the guest’s phone</h2>
        <ol className="ss-home-steps">{steps.map((s, i) => <li key={s.title}><span>{i + 1}</span><h3>{s.title}</h3><p>{s.text}</p></li>)}</ol>
      </section>

      <section className="ss-home-section">
        <p className="eyebrow">ONE SWAP. EVERYONE IN THE LOOP.</p>
        <div className="ss-home-cards">
          <div><ScanLine aria-hidden="true" /><h3>Receiving</h3><p>Scan at the back door, one-handed, on any phone.</p></div>
          <div><Utensils aria-hidden="true" /><h3>Guests</h3><p>Scan the table code, see what’s safe, order, and call a server. Allergies print on every kitchen ticket.</p></div>
          <div><LayoutDashboard aria-hidden="true" /><h3>Managers</h3><p>A pre-shift board for the kitchen screen, daily “still using it?” checks, and a printable record with label photos.</p></div>
        </div>
      </section>

      <section className="ss-home-section alt" id="chains">
        <p className="eyebrow">BUILT FOR CHAINS</p>
        <h2>Every scan makes the network smarter</h2>
        <div className="ss-home-cards">
          <div><Network aria-hidden="true" /><h3>Shared product library</h3><p>Once one kitchen confirms a substitute’s label, the next kitchen gets an instant barcode match, with how many kitchens confirmed it.</p></div>
          <div><RefreshCcw aria-hidden="true" /><h3>Catches quiet recipe changes</h3><p>If a known product’s label changes, SubSafe shows exactly which allergens moved.</p></div>
          <div><Truck aria-hidden="true" /><h3>Route-wide heads-up</h3><p>One location’s swap warns every location on the same delivery route before their truck arrives.</p></div>
        </div>
      </section>

      <section className="ss-home-section ss-home-demo-strip">
        <div><p className="eyebrow">SEE IT WORK</p><h2>Try it with a fictional restaurant</h2><p>Log a supplier swap on your laptop and watch the guest menu change on your phone. Takes about two minutes.</p></div>
        <Button asChild size="lg" variant="outline"><Link to="/demo">Open the live demo<ArrowRight /></Link></Button>
      </section>

      <section className="ss-home-section" id="pricing">
        <p className="eyebrow">PRICING</p>
        <h2>Simple, per location</h2>
        <p className="ss-home-lede narrow">In 2024 a jury ordered a Boston burrito chain to pay a family more than $200,000 after a peanut reaction<sup><a href="#note-verdict">2</a></sup>. That’s more than 160 years of SubSafe at the pilot price.</p>
        <div className="ss-home-price">
          <span className="ss-home-price-tag">Pilot pricing (proposed)</span>
          <p><strong>$99</strong> / location / month</p>
          <ul>
            <li><Check aria-hidden="true" />Unlimited scans and swaps</li>
            <li><Check aria-hidden="true" />Live QR menu and printable allergen chart</li>
            <li><Check aria-hidden="true" />Ordering from the table, with server checks for “may contain” dishes</li>
            <li><Check aria-hidden="true" />Pre-shift board, daily swap checks and a full audit log</li>
            <li><Check aria-hidden="true" />Menu import from a spreadsheet or a photo</li>
          </ul>
          <Button asChild size="lg"><Link to="/signup">Set up your restaurant</Link></Button>
          <p className="ss-home-small">Not a final price. Pilot terms are agreed with each restaurant. Card payments go through Stripe, with Stripe’s standard fees.</p>
        </div>
      </section>

      <section className="ss-home-notes" aria-label="Sources">
        <p id="note-sb68"><sup>1</sup> California SB 68, in effect since July 1, 2026, requires restaurant chains with 20 or more locations to list the nine major allergens in each menu item. SubSafe helps keep that information current; it is not legal advice. <a href="https://sd20.senate.ca.gov/node/455" target="_blank" rel="noreferrer">Senator Menjivar’s announcement</a></p>
        <p id="note-verdict"><sup>2</sup> Allergic Living, “Family Awarded $200K for Girl’s Reaction to Peanut in Burrito,” May 28, 2024. <a href="https://www.allergicliving.com/2024/05/28/family-awarded-200k-for-girls-reaction-to-peanut-in-burrito/" target="_blank" rel="noreferrer">allergicliving.com</a></p>
      </section>
    </main>

    <footer className="ss-home-footer">
      <span><ShieldCheck size={16} aria-hidden="true" /> © 2026 SubSafe · 3rd place, VillageHacks Lite ’26</span>
      <span>Staff check every label. SubSafe shows what each restaurant records and is not a food-safety guarantee.</span>
    </footer>
  </div>;
}
