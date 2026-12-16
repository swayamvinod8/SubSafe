import { useEffect, useRef, useState } from "react";
import { Keyboard, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";

export const barcodePattern = /^[0-9]{8,14}$/;

// Camera barcode scanner (UPC/EAN, the codes on food cases) with a typed fallback, since
// dock lighting, glare or a blocked camera are common.
export function BarcodeScanner({ onCode, busy }: { onCode: (code: string) => void; busy: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState<"off" | "starting" | "on" | "blocked">("off");
  const [typed, setTyped] = useState("");
  const done = useRef(onCode);
  done.current = onCode;

  useEffect(() => {
    if (camera !== "starting") return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    (async () => {
      try {
        const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([import("@zxing/browser"), import("@zxing/library")]);
        const hints = new Map([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E]]]);
        const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 150 });
        const controls = await reader.decodeFromConstraints({ video: { facingMode: "environment" } }, video.current ?? undefined, (result, _error, ctl) => {
          const code = result?.getText();
          if (code && barcodePattern.test(code)) {
            ctl.stop();
            setCamera("off");
            done.current(code);
          }
        });
        if (cancelled) controls.stop(); else { stop = () => controls.stop(); setCamera("on"); }
      } catch {
        if (!cancelled) setCamera("blocked");
      }
    })();
    return () => { cancelled = true; stop?.(); };
  }, [camera]);

  const code = typed.replace(/\D/g, "");
  return <div className="ss-scanner">
    {camera === "starting" || camera === "on" ? <div className="ss-scanner-view">
      <video ref={video} muted playsInline aria-label="Camera view for barcode scanning" />
      <span className="ss-scanner-frame" aria-hidden="true" />
      <p>{camera === "on" ? "Point the camera at the barcode on the case." : "Starting the camera…"}</p>
      <Button variant="outline" size="sm" onClick={() => setCamera("off")}>Stop camera</Button>
    </div> : <Button size="lg" className="w-full" disabled={busy} onClick={() => setCamera("starting")}><ScanLine />Scan barcode with camera</Button>}
    {camera === "blocked" && <p role="alert" className="ss-hint">The camera isn’t available here. Allow camera access, or type the numbers under the barcode.</p>}
    <form className="ss-barcode-entry" onSubmit={e => { e.preventDefault(); if (barcodePattern.test(code)) onCode(code); }}>
      <label htmlFor="barcode-digits"><Keyboard size={15} aria-hidden="true" />Or type the barcode numbers</label>
      <div><input id="barcode-digits" inputMode="numeric" autoComplete="off" placeholder="e.g. 000000100017" value={typed} onChange={e => setTyped(e.target.value)} />
        <Button type="submit" variant="outline" disabled={busy || !barcodePattern.test(code)}>Look up</Button></div>
    </form>
  </div>;
}
