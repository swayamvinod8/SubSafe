import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { labelInstructions, labelJsonSchema, labelSchema, publishSchema } from './label-review';
import { friendlyError, requireRole } from './staff-access';
import { knownProductSchema } from './product-library';

const restaurantId = z.string().uuid();
export const dailyAiScanLimit = 100;

// Shared by label and menu photos: checks the photo belongs to this restaurant and caller, claims
// one unit of the restaurant's daily AI budget, and hands back the image.
export async function loadPhotoForAi(context: { supabase: SupabaseClient<Database>; userId: string }, input: { restaurantId: string; photoPath: string }, kind: 'AI_SCAN' | 'MENU_SCAN') {
  const role = await requireRole(context.supabase, input.restaurantId);
  if (role === 'demo') return { ok: false as const, error: 'Photo reading is turned off in the demo. Use a demo sample or a saved barcode, or create your own restaurant.' };
  const [folder, owner] = input.photoPath.split('/');
  if (folder !== input.restaurantId || owner !== context.userId) return { ok: false as const, error: 'Choose a photo you uploaded for this restaurant.' };
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const claim = await supabaseAdmin.rpc('claim_ai_scan', { p_restaurant_id: input.restaurantId, p_user_id: context.userId, p_event_id: crypto.randomUUID(), p_kind: kind, p_daily_limit: dailyAiScanLimit });
  if (claim.error) return { ok: false as const, error: 'Photo reading is unavailable right now. Try again shortly.' };
  if (claim.data !== true) return { ok: false as const, error: `This restaurant has used today's ${dailyAiScanLimit} photo readings. Scan a barcode or try again tomorrow.` };
  const { data: photo, error } = await context.supabase.storage.from('label-photos').download(input.photoPath);
  if (error || !photo) return { ok: false as const, error: 'The photo could not be read from private storage. Upload it again.' };
  if (photo.size > 10 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(photo.type)) return { ok: false as const, error: 'Use a JPEG, PNG, or WebP image under 10 MB.' };
  return { ok: true as const, image: await photo.arrayBuffer(), mediaType: photo.type as 'image/jpeg' | 'image/png' | 'image/webp' };
}

export function visionErrorMessage(kind: string) {
  if (kind === 'rate_limited') return 'The photo reader is busy or has reached its limit. Nothing was published. Try again in a minute.';
  if (kind === 'not_configured') return 'Photo reading is not set up yet (missing ANTHROPIC_API_KEY). Use a barcode or enter the label by hand.';
  return 'The photo could not be read. Nothing was published. Try a clearer, closer photo.';
}

export const analyzeLabel = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ restaurantId, photoPath: z.string().min(1).max(500) }).parse(data))
  .handler(async ({ data, context }) => {
    const photo = await loadPhotoForAi(context, data, 'AI_SCAN');
    if (!photo.ok) return photo;
    const { readImageAsJson, VisionError } = await import('./claude.server');
    try {
      const raw = await readImageAsJson({ image: photo.image, mediaType: photo.mediaType, instructions: labelInstructions, prompt: 'Read this food label and return the JSON for staff review.', schema: labelJsonSchema });
      const parsed = labelSchema.safeParse(raw);
      if (!parsed.success) return { ok: false as const, error: 'The label reading was incomplete. Try a clearer photo.' };
      const result = { ...parsed.data, barcode: /^[0-9]{8,14}$/.test(parsed.data.barcode) ? parsed.data.barcode : '' };
      // Compare with what other kitchens confirmed for the same product, if anything.
      const key = `${result.brand} ${result.product}`.trim().toLowerCase();
      const match = result.barcode
        ? await context.supabase.from('known_products').select('*').eq('barcode', result.barcode).maybeSingle()
        : await context.supabase.from('known_products').select('*').eq('normalized_key', key).is('barcode', null).maybeSingle();
      return { ok: true as const, result, libraryMatch: match.data ? knownProductSchema.parse(match.data) : null };
    } catch (error) {
      return { ok: false as const, error: visionErrorMessage(error instanceof VisionError ? error.kind : 'unavailable') };
    }
  });

export const lookupBarcode = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ restaurantId, barcode: z.string().regex(/^[0-9]{8,14}$/), eventId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await requireRole(context.supabase, data.restaurantId);
    const result = await context.supabase.rpc('lookup_barcode', { p_restaurant_id: data.restaurantId, p_barcode: data.barcode, p_event_id: data.eventId });
    if (result.error) return { ok: false as const, error: friendlyError(result.error, 'The barcode could not be checked. Try again.') };
    return { ok: true as const, product: result.data?.id ? knownProductSchema.parse(result.data) : null };
  });

export const publishSubstitution = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => publishSchema.parse(data))
  .handler(async ({ data, context }) => {
    await requireRole(context.supabase, data.restaurantId);
    const { restaurantId: _restaurant, ...review } = data;
    const { error } = await context.supabase.rpc('publish_substitution', { p_review: review });
    if (error) return { ok: false as const, error: friendlyError(error, 'Publishing failed. Refresh the inventory and try again; nothing was overwritten.') };
    return { ok: true as const, logId: data.logId };
  });

export const endSwap = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ restaurantId, logId: z.string().uuid(), reason: z.enum(['REVERTED', 'RAN_OUT']) }).parse(data))
  .handler(async ({ data, context }) => {
    await requireRole(context.supabase, data.restaurantId);
    const { error } = await context.supabase.rpc('end_swap', { p_log_id: data.logId, p_reason: data.reason });
    return error ? { ok: false as const, error: friendlyError(error, 'The swap could not be ended. Refresh and try again.') } : { ok: true as const };
  });

export const confirmStillUsing = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ restaurantId, logId: z.string().uuid(), newEndDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable() }).parse(data))
  .handler(async ({ data, context }) => {
    await requireRole(context.supabase, data.restaurantId);
    const { error } = await context.supabase.rpc('confirm_still_using', { p_log_id: data.logId, ...(data.newEndDate ? { p_new_end_date: data.newEndDate } : {}) });
    return error ? { ok: false as const, error: friendlyError(error, 'That could not be saved. Try again.') } : { ok: true as const };
  });
