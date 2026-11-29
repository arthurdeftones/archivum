// TMDB proxy: keeps the API key on Cloudflare and exposes only two read-only routes.
const ALLOWED = [
  { re: /^\/search\/movie$/, params: ['query', 'language', 'page'] },
  { re: /^\/movie\/\d+$/, params: ['language', 'append_to_response'] }
];

export default {
  async fetch(request, env, ctx) {
    if (request.method !== 'GET') return json({ error: 'Método não permitido' }, 405);
    if (!env.TMDB_API_KEY) return json({ error: 'Worker sem TMDB_API_KEY' }, 500);

    const url = new URL(request.url);
    const rule = ALLOWED.find(r => r.re.test(url.pathname));
    if (!rule) return json({ error: 'Rota não permitida' }, 404);

    const target = new URL('https://api.themoviedb.org/3' + url.pathname);
    for (const p of rule.params) {
      const v = url.searchParams.get(p);
      if (v !== null) target.searchParams.set(p, v.slice(0, 200));
    }

    const cache = caches.default;
    const cacheKey = new Request(target.toString(), { method: 'GET' });
    const hit = await cache.match(cacheKey);
    if (hit) return hit;

    target.searchParams.set('api_key', env.TMDB_API_KEY);
    const upstream = await fetch(target.toString());
    const res = new Response(upstream.body, {
      status: upstream.status,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': upstream.ok ? 'public, max-age=86400' : 'no-store'
      }
    });
    if (upstream.ok) ctx.waitUntil(cache.put(cacheKey, res.clone()));
    return res;
  }
};

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' }
  });
}
