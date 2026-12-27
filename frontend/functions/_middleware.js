const apiPaths = new Set(['/stations', '/journeys'])

export async function onRequest({ request, env, next }) {
  const url = new URL(request.url)
  if (!apiPaths.has(url.pathname)) return next()

  if (!env.METRO_API_ORIGIN) {
    return Response.json({ detail: 'Route service is unavailable.' }, { status: 503 })
  }

  const upstream = new URL(url.pathname + url.search, env.METRO_API_ORIGIN)
  return fetch(new Request(upstream, request))
}
