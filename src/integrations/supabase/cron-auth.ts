// Vercel Cron sends `Authorization: Bearer $CRON_SECRET` on every scheduled request.
export async function authenticateCronRequest(
  request: Request,
): Promise<Response | null> {
  const secret = process.env['CRON_SECRET']

  if (!secret) {
    return new Response('Server configuration error', { status: 500 })
  }

  const match = /^Bearer ([^\s,]+)$/.exec(
    request.headers.get('authorization') ?? '',
  )
  const token = match?.[1]
  if (!token) {
    return new Response('Unauthorized', { status: 401 })
  }

  const { createHash, timingSafeEqual } = await import('node:crypto')
  const digest = (value: string) =>
    createHash('sha256').update(value, 'utf8').digest()

  if (!timingSafeEqual(digest(token), digest(secret))) {
    return new Response('Unauthorized', { status: 401 })
  }

  return null
}
