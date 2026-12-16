import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { ArrowLeft, ArrowRight, Check, FlaskConical, Monitor, Phone, RotateCcw, ScanLine, ShieldCheck, Truck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DemoStaffButton } from "@/components/demo-staff-button";
import { demoSlug, pageHead } from "@/lib/subsafe";

export const Route = createFileRoute("/demo")({
  head: () => pageHead("Live demo", "Try SubSafe with a fictional restaurant: log a supplier swap at the dock and watch the guest allergen menu update on your phone."),
  component: DemoPage,
});

const guestPath = `/r/${demoSlug}?allergies=Sesame`;
const barcodes = [
  { code: "000000100017", product: "Demo Brand B Teriyaki Glaze", use: "House Teriyaki Glaze", adds: "Sesame" },
  { code: "000000100024", product: "Demo Brand B Brioche Bun", use: "Brioche Burger Bun", adds: "Milk, Sesame" },
  { code: "000000100031", product: "Demo Brand B Canola Oil", use: "Neutral Frying Oil", adds: "Nothing new" },
];

function DemoPage() {
  const [guestUrl, setGuestUrl] = useState("");
  useEffect(() => { setGuestUrl(new URL(guestPath, window.location.origin).href); }, []);
  return <div className="ss-home ss-demo-page">
    <div className="ss-home-ribbon ss-demo-ribbon"><FlaskConical size={14} aria-hidden="true" /> Demo mode: Mesa Street Kitchen is a fictional restaurant. Everything here resets every night.</div>
    <header className="ss-home-nav">
      <Link to="/" className="brand" aria-label="SubSafe home"><span className="brand-mark"><ShieldCheck size={24} aria-hidden="true" /></span><span>SubSafe<span className="brand-dot">.</span></span></Link>
      <nav aria-label="Demo navigation">
        <Link to="/"><ArrowLeft size={14} aria-hidden="true" /> Back to SubSafe</Link>
        <Link to="/signup">Set up your restaurant</Link>
      </nav>
    </header>

    <main>
      <section className="ss-home-section ss-demo-hero">
        <p className="eyebrow">LIVE DEMO · ABOUT 2 MINUTES</p>
        <h1>Catch a supplier swap and watch the menu change.</h1>
        <p className="ss-home-lede">You’ll play two people at once: a guest with a sesame allergy looking at the menu on their phone, and the cook checking in a delivery at the back door.</p>
      </section>

      <section className="ss-home-section ss-demo-steps" aria-label="Demo steps">
        <article className="ss-demo-step">
          <span className="ss-demo-num">1</span>
          <div>
            <h2><Phone size={20} aria-hidden="true" /> Be the guest</h2>
            <p>Scan this with your phone. The menu opens with a sesame allergy already picked. Everything with the teriyaki glaze is <strong>safe</strong> for now.</p>
            <div className="ss-demo-qr">
              {guestUrl ? <QRCodeSVG value={guestUrl} size={168} level="M" marginSize={2} title="Open the demo guest menu on your phone" /> : <div className="ss-demo-qr-placeholder" />}
              <div>
                <Button asChild variant="outline"><a href={guestPath} target="_blank" rel="noreferrer">Open the guest menu<ArrowRight /></a></Button>
                <p className="ss-hint">No phone handy? Open it in a second browser window next to this one.</p>
              </div>
            </div>
          </div>
        </article>

        <article className="ss-demo-step">
          <span className="ss-demo-num">2</span>
          <div>
            <h2><ScanLine size={20} aria-hidden="true" /> Be the cook</h2>
            <p>The distributor sent a different teriyaki brand. Open the receiving dock, pick <strong>House Teriyaki Glaze</strong>, and either type barcode <code>000000100017</code> or tap the demo sample. Tick “I checked this against the physical label” and publish.</p>
            <DemoStaffButton label="Open the receiving dock" variant="default" />
          </div>
        </article>

        <article className="ss-demo-step">
          <span className="ss-demo-num">3</span>
          <div>
            <h2><Check size={20} aria-hidden="true" /> Watch the phone</h2>
            <p>Within a second, four teriyaki dishes flip to <span className="ss-demo-flag"><X size={13} aria-hidden="true" />Not safe: contains Sesame</span> and a “Changed today” banner appears. Nobody refreshed anything.</p>
          </div>
        </article>
      </section>

      <section className="ss-home-section alt" aria-labelledby="more-heading">
        <h2 id="more-heading">Then look around</h2>
        <div className="ss-home-cards">
          <div><Monitor aria-hidden="true" /><h3>Pre-shift board</h3><p>From the Kitchen page, open the board. It shows today’s swaps in large type for the TV on the pass.</p></div>
          <div><Truck aria-hidden="true" /><h3>Route alerts</h3><p>Switch to Mesa Street Kitchen – Scottsdale from the account menu. Your swap in Tempe sent it a heads-up.</p></div>
          <div><RotateCcw aria-hidden="true" /><h3>Undo it</h3><p>Back at the dock, tap “Back to usual” on the teriyaki. The guest menu goes back to safe.</p></div>
        </div>
      </section>

      <section className="ss-home-section" aria-labelledby="barcodes-heading">
        <h2 id="barcodes-heading">Demo barcodes</h2>
        <p className="ss-home-lede narrow">Type these at the dock. They’re fictional products in the shared library.</p>
        <div className="audit-table-wrap"><table className="audit-table ss-demo-table">
          <thead><tr><th>Barcode</th><th>Product</th><th>Use it for</th><th>Adds</th></tr></thead>
          <tbody>{barcodes.map(b => <tr key={b.code}><td><code>{b.code}</code></td><td>{b.product}</td><td>{b.use}</td><td>{b.adds}</td></tr>)}</tbody>
        </table></div>
        <p className="ss-hint">The demo can’t read label photos, type its own labels, edit the menu or invite people. A real restaurant account can do all of those.</p>
      </section>

      <section className="ss-home-section ss-demo-cta">
        <h2>Ready to use it for real?</h2>
        <p className="ss-home-lede narrow">Create a restaurant, import your menu from a spreadsheet or a photo, and print your own QR code.</p>
        <div className="ss-home-cta"><Button asChild size="lg"><Link to="/signup">Set up your restaurant</Link></Button><Button asChild size="lg" variant="outline"><Link to="/">Back to SubSafe</Link></Button></div>
      </section>
    </main>

    <footer className="ss-home-footer">
      <span><ShieldCheck size={16} aria-hidden="true" /> SubSafe demo · fictional data, reset nightly</span>
      <span>Staff check every label. SubSafe is not a food-safety guarantee.</span>
    </footer>
  </div>;
}
