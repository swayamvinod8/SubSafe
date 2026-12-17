import { createHmac, timingSafeEqual } from "node:crypto";

// Small Stripe client over its REST API (form-encoded), so the app needs no Stripe package.
// Server only: it reads STRIPE_SECRET_KEY.

export class StripeError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) { super(message); }
}

export function stripeConfigured() {
  return Boolean(process.env["STRIPE_SECRET_KEY"]);
}

type Value = string | number | boolean | null | undefined | Params | Params[];
interface Params { [key: string]: Value }
// Flattens {a: {b: 1}, c: [{d: 2}]} into a[b]=1&c[0][d]=2, the way Stripe expects.
export function encodeForm(params: Params, prefix = ""): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    const name = prefix ? `${prefix}[${key}]` : key;
    if (Array.isArray(value)) value.forEach((item, i) => parts.push(encodeForm(item, `${name}[${i}]`)));
    else if (typeof value === "object") parts.push(encodeForm(value, name));
    else parts.push(`${encodeURIComponent(name)}=${encodeURIComponent(String(value))}`);
  }
  return parts.filter(Boolean).join("&");
}

export async function stripe<T>(method: "GET" | "POST", path: string, params?: Params, idempotencyKey?: string): Promise<T> {
  const key = process.env["STRIPE_SECRET_KEY"];
  if (!key) throw new StripeError("Card payments are not set up", 503);
  const body = params ? encodeForm(params) : undefined;
  const url = method === "GET" && body ? `https://api.stripe.com/v1/${path}?${body}` : `https://api.stripe.com/v1/${path}`;
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/x-www-form-urlencoded",
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    ...(method === "POST" ? { body: body ?? "" } : {}),
    signal: AbortSignal.timeout(15000),
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = (json as { error?: { message?: string; code?: string } }).error;
    throw new StripeError(err?.message ?? "Stripe request failed", response.status, err?.code);
  }
  return json as T;
}

// Checks the Stripe-Signature header (t=…,v1=…) against the raw body, within five minutes.
export function verifyWebhook(rawBody: string, header: string | null, secret: string, now = Date.now()) {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=", 2) as [string, string]));
  const timestamp = Number(parts["t"]);
  const signatures = header.split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  if (!timestamp || !signatures.length || Math.abs(now / 1000 - timestamp) > 300) return false;
  const expected = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest();
  return signatures.some((sig) => {
    const given = Buffer.from(sig, "hex");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

export type CheckoutSession = { id: string; url: string | null; status: string; payment_status: string; payment_intent: string | null; amount_total: number; metadata?: Record<string, string> };
export type StripeAccount = { id: string; charges_enabled: boolean; details_submitted: boolean };
