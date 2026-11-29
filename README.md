# Archivum

A personal, local library for movies and reviews, styled like a cut-and-paste newspaper collage.
Catalog what you watch, rate it, and write reviews. Everything stays on your computer.

Runs two ways:

- **Web mode:** starts a local server, open it in your browser.
- **Desktop mode (Electron):** a standalone app with its own window.

> The interface is available in English (default), Portuguese and Italian. Switch language with the EN / PT / IT buttons under the Mode button. Your choice is remembered.

![Archivum screenshot](docs/screenshot.png)

## Features

- **Movies:** poster grid with year and rating (colored dots from red to dark green). Add a movie by searching TMDB (poster, banner, year, director, genre filled in for you) or manually with your own cover.
- **Reviews:** write directly in the app with a rich-text editor (bold, headings, lists, quotes), or attach a `.txt`, `.pdf` or `.docx` file. All reviews are collected in one list automatically.
- **Ratings:** clickable dots with a hover preview.
- **Review date:** editable, also used to sort your collection.
- **Watchlist:** save movies you plan to watch, with a planned date. Move them to your library once watched.
- **Filters:** minimum rating, review length, genre and sorting.
- **Color mode:** switches the app palette while keeping it readable.
- **Languages:** English (default), Português and Italiano.
- **Private:** the server listens only on `127.0.0.1`. Your database, covers and reviews never leave your machine.

## Requirements

- Node.js 18 or newer

## Install

```
git clone https://github.com/arthurdeftones/archivum.git
cd archivum
npm install
```

## TMDB setup (optional, recommended)

Automatic movie search uses [TMDB](https://www.themoviedb.org). Without it you can still add movies manually.

Pick one:

**A) Your own key (simplest)**

1. Create a free account at https://www.themoviedb.org
2. Go to Settings > API and generate a key (the 32-character *API Key*).
3. Copy the example config and paste your key:
   ```
   cp .env.example .env
   ```
   On Windows (PowerShell): `copy .env.example .env`
   ```
   TMDB_API_KEY=your_key_here
   ```

**B) A proxy (no key needed for users)**

Deploy the Cloudflare Worker in [`worker/`](worker/README.md) and set `TMDB_PROXY_URL` in `.env`, or paste the URL into `DEFAULT_TMDB_PROXY_URL` in `server.js`.

## Run

### Web mode

```
npm start
```

Open http://localhost:3000

### Desktop mode

```
npm run electron
```

Your data is stored in the system user folder. In desktop mode, put the `.env` file in that same folder.

### Switching between modes

`better-sqlite3` is a native module and must be built for the runtime you use.
If `npm start` fails with `NODE_MODULE_VERSION`, run `npm run rebuild:node`.
`npm run electron` rebuilds for Electron automatically.

## Build an installer

```
npm run dist
```

Creates a `.exe`, `.dmg` or `.AppImage` in `dist/`. The app icon is read from `build/icon.png` (512x512 or larger).

## Project structure

- `server.js`: Express server and API routes
- `db.js`: SQLite setup
- `extractText.js`: text extraction from `.txt`, `.pdf` and `.docx`
- `main.js`: Electron main process
- `public/`: the single-page app (`index.html`, `style.css`, `app.js`, `i18n.js` translations, font)
- `worker/`: TMDB proxy (Cloudflare Worker)
- `.env.example`: configuration template

## Configuration

| Variable | Default | Description |
|---|---|---|
| `TMDB_API_KEY` | none | Your TMDB key |
| `TMDB_PROXY_URL` | none | TMDB proxy URL (takes priority over the key) |
| `PORT` | `3000` | Web mode port |
| `HOST` | `127.0.0.1` | Use `0.0.0.0` to expose on your network |

## Credits

Movie data and images by [TMDB](https://www.themoviedb.org). This product uses the TMDB API but is not endorsed or certified by TMDB.

## License

MIT. See [LICENSE](LICENSE).
