import Anthropic, { APIError } from '@anthropic-ai/sdk';
import { Buffer } from 'node:buffer';

// Server-only Claude client. Load inside server handlers:
// const { readImageAsJson } = await import('@/lib/claude.server');
// ANTHROPIC_API_KEY must never reach browser code.
export const defaultVisionModel = 'claude-sonnet-5-5';

export type VisionFailure = 'not_configured' | 'rate_limited' | 'unavailable' | 'invalid_output';
export class VisionError extends Error {
  constructor(readonly kind: VisionFailure) { super(kind); }
}

let client: Anthropic | undefined;
function getClient() {
  const apiKey = process.env['ANTHROPIC_API_KEY'];
  if (!apiKey) throw new VisionError('not_configured');
  client ??= new Anthropic({ apiKey, maxRetries: 2, timeout: 60_000 });
  return client;
}

type ImageType = 'image/jpeg' | 'image/png' | 'image/webp';

// Sends one image to Claude and returns its JSON answer, shaped by `schema`.
// The caller still validates the result with zod before trusting it.
export async function readImageAsJson(options: {
  image: ArrayBuffer; mediaType: ImageType; instructions: string; prompt: string; schema: Record<string, unknown>;
}): Promise<unknown> {
  try {
    const response = await getClient().messages.create({
      model: process.env['ANTHROPIC_MODEL'] || defaultVisionModel,
      max_tokens: 4096,
      system: options.instructions,
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: options.mediaType, data: Buffer.from(options.image).toString('base64') } },
          { type: 'text', text: options.prompt },
        ],
      }],
      output_config: { format: { type: 'json_schema', schema: options.schema } },
    });
    const text = response.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('');
    try { return JSON.parse(text); } catch { throw new VisionError('invalid_output'); }
  } catch (error) {
    if (error instanceof VisionError) throw error;
    if (error instanceof APIError) {
      console.error('Claude vision request failed', { status: error.status, requestId: error.requestID });
      if (error.status === 429 || error.status === 402 || error.status === 529) throw new VisionError('rate_limited');
    } else console.error('Claude vision request failed', error);
    throw new VisionError('unavailable');
  }
}
