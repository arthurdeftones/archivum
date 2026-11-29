# TMDB Proxy (Cloudflare Worker)

Keeps the TMDB API key out of the app. People using Archivum don't need their own key.

## Deploy

```
cd worker
npx wrangler login
npx wrangler secret put TMDB_API_KEY   # paste your key (never committed to git)
npx wrangler deploy
```

The deploy prints the URL, like `https://arquivo-tmdb.YOUR-USERNAME.workers.dev`.

## Connect it to the app

- For everyone: paste the URL into `DEFAULT_TMDB_PROXY_URL` in `server.js`.
- Just for you: set `TMDB_PROXY_URL=` in `.env`.

## Test

```
curl "https://YOUR-URL.workers.dev/search/movie?query=matrix&language=pt-BR"
```

Only accepts GET on `/search/movie` and `/movie/:id`. Responses are cached for 24h.
