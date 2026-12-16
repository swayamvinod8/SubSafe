import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowRight, Check, LayoutDashboard, Network, RefreshCcw, ScanLine, ShieldCheck, Truck, Utensils, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { pageHead } from "@/lib/subsafe";

export const Route = createFileRoute("/")({
  head: () => pageHead("Live restaurant allergen menus", "Catch supplier brand swaps at the back door and update the guest allergen menu before service."),
  component: HomePage,
});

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

function HomePage() {
  return <div className="ss-home">
    <header className="ss-home-nav">
      <Link to="/" className="brand" aria-label="SubSafe home"><span className="brand-mark"><ShieldCheck size={24} aria-hidden="true" /></span><span>SubSafe<span className="brand-dot">.</span></span></Link>
      <nav aria-label="Homepage sections">
        <a href="#how">How it works</a><a href="#chains">For chains</a><a href="#pricing">Pricing</a><Link to="/demo">Live demo</Link>
        <Link to="/login">Sign in</Link>
      </nav>
    </header>

    <main>
      <section className="ss-home-hero">
        <div>
          <p className="ss-home-kicker">For restaurant groups preparing for allergen menu laws like California SB 68<sup><a href="#note-sb68">1</a></sup></p>
          <h1>Allergen menus are a snapshot. <em>SubSafe makes them live.</em></h1>
          <p className="ss-home-lede">When a distributor swaps a sauce or a bun for another brand, SubSafe catches it at the back door and updates the guest allergen menu before lunch service.</p>
          <div className="ss-home-cta">
            <Button asChild size="lg"><Link to="/signup">Set up your restaurant<ArrowRight /></Link></Button>
            <Button asChild variant="outline" size="lg"><Link to="/demo">Try the live demo</Link></Button>
          </div>
          <p className="ss-home-small">No POS integration. No new hardware. Works on any phone.</p>
        </div>
        <PhonePreview />
      </section>

      <section className="ss-home-section">
        <p className="eyebrow">THE PROBLEM</p>
        <h2>One unlogged brand swap makes a correct menu wrong by lunch.</h2>
        <ol className="ss-home-timeline">{timeline.map(t => <li key={t.time}><span>{t.time}</span><h3>{t.title}</h3><p>{t.text}</p></li>)}</ol>
      </section>

      <section className="ss-home-section alt" id="how">
        <p className="eyebrow">HOW IT WORKS</p>
        <h2>From the loading dock to the guest’s phone</h2>
        <ol className="ss-home-steps">{steps.map((s, i) => <li key={s.title}><span>{i + 1}</span><h3>{s.title}</h3><p>{s.text}</p></li>)}</ol>
      </section>

      <section className="ss-home-section">
        <p className="eyebrow">ONE SWAP. EVERYONE IN THE LOOP.</p>
        <div className="ss-home-cards">
          <div><ScanLine aria-hidden="true" /><h3>Receiving</h3><p>Scan at the back door, one-handed, on any phone.</p></div>
          <div><Utensils aria-hidden="true" /><h3>Guests</h3><p>Pick every allergy, see what’s safe, and get live updates from the table QR code.</p></div>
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
            <li><Check aria-hidden="true" />Pre-shift board, daily swap checks and a full audit log</li>
            <li><Check aria-hidden="true" />Menu import from a spreadsheet or a photo</li>
          </ul>
          <Button asChild size="lg"><Link to="/signup">Set up your restaurant</Link></Button>
          <p className="ss-home-small">Not a final price. Pilot terms are agreed with each restaurant.</p>
        </div>
      </section>

      <section className="ss-home-notes" aria-label="Sources">
        <p id="note-sb68"><sup>1</sup> California SB 68, in effect since July 1, 2026, requires restaurant chains with 20 or more locations to list the nine major allergens in each menu item. SubSafe helps keep that information current; it is not legal advice. <a href="https://sd20.senate.ca.gov/node/455" target="_blank" rel="noreferrer">Senator Menjivar’s announcement</a></p>
        <p id="note-verdict"><sup>2</sup> Allergic Living, “Family Awarded $200K for Girl’s Reaction to Peanut in Burrito,” May 28, 2024. <a href="https://www.allergicliving.com/2024/05/28/family-awarded-200k-for-girls-reaction-to-peanut-in-burrito/" target="_blank" rel="noreferrer">allergicliving.com</a></p>
      </section>
    </main>

    <footer className="ss-home-footer">
      <span><ShieldCheck size={16} aria-hidden="true" /> © 2026 SubSafe · 3rd place, VillageHacks Lite ’26</span>
      <span>Staff check every label. SubSafe is not a food-safety guarantee.</span>
    </footer>
  </div>;
}
