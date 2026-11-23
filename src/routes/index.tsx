import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Camera, ScanLine, Utensils, LayoutDashboard, ShieldCheck, Sparkles, Network, Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import food from "@/assets/subsafe-food.png.asset.json";
import { pageHead } from "@/lib/subsafe";
export const Route = createFileRoute("/")({
  head: () => ({ ...pageHead("Live restaurant allergen menus", "Catch supplier brand swaps at the back door and update the guest allergen menu instantly with SubSafe."), meta: [...pageHead("Live restaurant allergen menus", "Catch supplier brand swaps at the back door and update the guest allergen menu instantly with SubSafe.").meta, { property: 'og:image', content: food.url }, { name: 'twitter:image', content: food.url }] }),
  component: LandingPage,
});

const audiences = [
  { title: "Receiving worker", description: "Scan a substituted ingredient", to: "/dock", icon: ScanLine, number: "01" },
  { title: "Guest", description: "Check dishes for your allergies", to: "/menu", icon: Utensils, number: "02" },
  { title: "Manager", description: "Swaps, staff alerts and the audit record", to: "/kitchen", icon: LayoutDashboard, number: "03" },
] as const;
const steps = [
  { label: "Snap label", icon: Camera },
  { label: "AI reads allergens", icon: Sparkles },
  { label: "Find affected dishes", icon: Network },
  { label: "One tap updates everything", icon: Radio },
];

function LandingPage() {
  return (
    <div className="subsafe-landing">
      <header className="landing-header">
        <div className="landing-inner landing-nav">
          <Link to="/" className="brand" aria-label="SubSafe home">
            <span className="brand-mark"><ShieldCheck size={25} aria-hidden="true" /></span>
            <span>SubSafe<span className="brand-dot">.</span></span>
          </Link>
          <span className="demo-badge">HACKATHON DEMO</span>
        </div>
      </header>
      <main>
        <section className="landing-hero" aria-labelledby="landing-title">
          <img className="landing-hero-image" src={food.url} alt="" fetchPriority="high" />
          <div className="landing-inner landing-hero-content">
            <p className="landing-kicker"><span aria-hidden="true" /> SubSafe · From delivery to dinner</p>
            <h1 id="landing-title">Allergen menus are a snapshot. <em>SubSafe makes them live.</em></h1>
            <p className="landing-intro">Catch supplier brand swaps at the back door and update the guest allergen menu instantly.</p>
            <div className="landing-actions">
              <Button asChild size="lg"><Link to="/dock">Try the live demo <ArrowRight /></Link></Button>
              <Button asChild variant="outline" size="lg"><Link to="/menu">View guest menu <Utensils /></Link></Button>
            </div>
            <p className="landing-hero-note">Mesa Street Kitchen · Fictional restaurant, connected demo</p>
          </div>
        </section>
        <section className="landing-inner landing-audiences" aria-labelledby="audience-title">
          <div className="landing-section-heading"><h2 id="audience-title">Who uses it</h2><span>One swap. Everyone in the loop.</span></div>
          <div className="landing-audience-grid">
            {audiences.map((audience) => (
              <Button asChild variant="outline" className="landing-audience" key={audience.to}>
                <Link to={audience.to}>
                  <span className="landing-audience-top"><audience.icon aria-hidden="true" /><span>{audience.number}</span></span>
                  <span className="landing-audience-title">{audience.title}</span>
                  <span className="landing-audience-bottom"><span>{audience.description}</span><ArrowRight aria-hidden="true" /></span>
                </Link>
              </Button>
            ))}
          </div>
        </section>
        <section className="landing-process" aria-labelledby="process-title">
          <div className="landing-inner">
            <div className="landing-section-heading"><h2 id="process-title">How it works</h2><span>From a new label to an updated menu.</span></div>
            <ol className="landing-step-grid">
              {steps.map((step, index) => <li key={step.label}><span className="landing-step-number">0{index + 1}</span><step.icon aria-hidden="true" /><span>{step.label}</span></li>)}
            </ol>
          </div>
        </section>
      </main>
      <footer className="landing-inner landing-footer"><span><ShieldCheck aria-hidden="true" /> Generated for the SubSafe demo</span><span>Fictional data · Not a food-safety guarantee</span></footer>
    </div>
  );
}
