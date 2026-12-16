import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { ExternalLink, QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { guestMenuUrl } from "@/lib/kitchen-data";

export function MenuQr({ slug }: { slug: string }) {
  const [url, setUrl] = useState("");
  useEffect(() => { setUrl(guestMenuUrl(window.location.origin, slug)); }, [slug]);
  return <section className="kitchen-qr" aria-label="Guest menu QR code">
    <div className="section-heading"><h2>Guest menu QR</h2><QrCode size={20} /></div>
    {url ? <div className="qr-content">
      <QRCodeSVG className="guest-menu-qr" value={url} size={240} level="M" marginSize={4} bgColor="var(--qr-paper)" fgColor="var(--qr-ink)" title="Open the guest allergen menu" />
      <div className="qr-links"><a className="qr-menu-url" href={url}>{url}</a>
      <Button variant="outline" asChild><a href={url} target="_blank" rel="noreferrer">Open guest menu<ExternalLink /></a></Button></div>
      <p className="ss-hint">Print it for tables and the counter. It always shows today’s allergens.</p>
    </div> : <p>Preparing menu code…</p>}
  </section>;
}
