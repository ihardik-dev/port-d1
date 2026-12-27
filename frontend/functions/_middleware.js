const apiPaths = new Set(['/stations', '/journeys'])

export async function onRequest({ request, env, next, waitUntil }) {
  const url = new URL(request.url)
  if (!apiPaths.has(url.pathname)) return next()

  if (!env.METRO_API_ORIGIN) {
    return Response.json({ detail: 'Route service is unavailable.' }, { status: 503 })
  }

  const upstream = new URL(url.pathname + url.search, env.METRO_API_ORIGIN)
  const upstreamRequest = new Request(upstream, request)
  if (request.method !== 'GET' || url.pathname !== '/journeys') {
    return fetch(upstreamRequest)
  }

  // Journeys use the bundled timetable and are identical for all visitors.
  const cache = caches.default
  const cached = await cache.match(request)
  if (cached) return cached

  const response = await fetch(upstreamRequest)
  if (response.status !== 200) return response

  const cacheable = new Response(response.body, response)
  cacheable.headers.set('Cache-Control', 'public, max-age=0, s-maxage=3600')
  waitUntil(cache.put(request, cacheable.clone()))
  return cacheable
}
