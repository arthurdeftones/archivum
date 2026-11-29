require('dotenv').config();
const path = require('path');
const fs = require('fs');
const express = require('express');
const multer = require('multer');
const fetch = require('node-fetch');

const { createDb } = require('./db');
const { extractText } = require('./extractText');

const TMDB_BASE = 'https://api.themoviedb.org/3';
// After deploying the Worker (see worker/README.md), paste its URL here so users need no key of their own.
const DEFAULT_TMDB_PROXY_URL = 'https://arquivo-tmdb.tutuchess.workers.dev';
const TMDB_IMG = 'https://image.tmdb.org/t/p/w500';
const TMDB_BACKDROP = 'https://image.tmdb.org/t/p/w1280';

const TMDB_LANGS = { en: 'en-US', 'en-US': 'en-US', pt: 'pt-BR', 'pt-BR': 'pt-BR', it: 'it-IT', 'it-IT': 'it-IT' };

function tmdbLang(value) {
  return TMDB_LANGS[value] || 'en-US';
}

const ALLOWED_TAGS = new Set([
  'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's',
  'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'div', 'span'
]);

function sanitizeHtml(html) {
  if (!html) return '';
  let clean = html.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, '');
  clean = clean.replace(/<\/?([a-zA-Z0-9]+)([^>]*)>/g, (match, tag) => {
    const t = tag.toLowerCase();
    if (!ALLOWED_TAGS.has(t)) return '';
    if (match.startsWith('</')) return `</${t}>`;
    return `<${t}>`;
  });
  return clean.trim();
}

function startServer(opts = {}) {
  const port = opts.port || process.env.PORT || 3000;
  const dataDir = opts.dataDir || path.join(__dirname, 'data');
  const uploadsDir = opts.uploadsDir || path.join(__dirname, 'uploads');
  const publicDir = opts.publicDir || path.join(__dirname, 'public');
  const TMDB_API_KEY = opts.tmdbApiKey || process.env.TMDB_API_KEY || '';
  const TMDB_PROXY_URL = (opts.tmdbProxyUrl || process.env.TMDB_PROXY_URL || DEFAULT_TMDB_PROXY_URL || '').replace(/\/+$/, '');
  // With a proxy the key lives on the proxy; without one the local key is used.
  const tmdbEnabled = Boolean(TMDB_PROXY_URL || TMDB_API_KEY);
  const tmdbBase = TMDB_PROXY_URL || TMDB_BASE;
  const tmdbAuth = TMDB_PROXY_URL ? '' : `api_key=${TMDB_API_KEY}&`;

  const coversDir = path.join(uploadsDir, 'covers');
  const notesDir = path.join(uploadsDir, 'notes');
  fs.mkdirSync(coversDir, { recursive: true });
  fs.mkdirSync(notesDir, { recursive: true });

  const db = createDb(path.join(dataDir, 'arquivo.db'));

  const app = express();
  app.use(express.json());
  app.use('/uploads', express.static(uploadsDir));
  app.use(express.static(publicDir));

  const storage = multer.diskStorage({
    destination: (req, file, cb) => {
      cb(null, (file.fieldname === 'cover' || file.fieldname === 'banner') ? coversDir : notesDir);
    },
    filename: (req, file, cb) => {
      const safe = Date.now() + '-' + file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
      cb(null, safe);
    }
  });
  const upload = multer({ storage, limits: { fileSize: 20 * 1024 * 1024 } });

  app.get('/api/tmdb/search', async (req, res) => {
    const q = req.query.q;
    if (!q) return res.json([]);
    if (!tmdbEnabled) return res.status(400).json({ error: 'TMDB is not configured (set TMDB_API_KEY or TMDB_PROXY_URL in .env)', code: 'tmdb_not_configured' });
    try {
      const url = `${tmdbBase}/search/movie?${tmdbAuth}language=${tmdbLang(req.query.lang)}&query=${encodeURIComponent(q)}`;
      const r = await fetch(url);
      const data = await r.json();
      const results = (data.results || []).slice(0, 12).map(m => ({
        tmdb_id: m.id,
        title: m.title,
        year: m.release_date ? m.release_date.slice(0, 4) : null,
        overview: m.overview,
        poster: m.poster_path ? TMDB_IMG + m.poster_path : null,
        backdrop: m.backdrop_path ? TMDB_BACKDROP + m.backdrop_path : null
      }));
      res.json(results);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to search TMDB', code: 'tmdb_failed' });
    }
  });

  app.get('/api/tmdb/movie/:id', async (req, res) => {
    if (!tmdbEnabled) return res.status(400).json({ error: 'TMDB is not configured', code: 'tmdb_not_configured' });
    try {
      const url = `${tmdbBase}/movie/${encodeURIComponent(req.params.id)}?${tmdbAuth}language=${tmdbLang(req.query.lang)}&append_to_response=credits`;
      const r = await fetch(url);
      const m = await r.json();
      const director = (m.credits?.crew || []).find(c => c.job === 'Director');
      res.json({
        tmdb_id: m.id,
        title: m.title,
        year: m.release_date ? m.release_date.slice(0, 4) : null,
        genre: (m.genres || []).map(g => g.name).join(', '),
        director: director ? director.name : '',
        poster: m.poster_path ? TMDB_IMG + m.poster_path : null,
        backdrop: m.backdrop_path ? TMDB_BACKDROP + m.backdrop_path : null
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to fetch TMDB details', code: 'tmdb_failed' });
    }
  });

  app.get('/api/items', (req, res) => {
    res.json(db.prepare('SELECT * FROM items ORDER BY created_at DESC').all());
  });

  app.get('/api/items/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM items WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Item not found' });
    res.json(row);
  });

  app.post('/api/items', upload.fields([
    { name: 'cover', maxCount: 1 },
    { name: 'banner', maxCount: 1 },
    { name: 'note', maxCount: 1 }
  ]), async (req, res) => {
    try {
      const body = req.body;
      let coverPath = null;
      let coverSource = 'manual';

      if (req.files?.cover?.[0]) {
        coverPath = '/uploads/covers/' + req.files.cover[0].filename;
        coverSource = 'manual';
      } else if (body.tmdb_poster_url) {
        const savedName = await downloadImage(body.tmdb_poster_url, body.title || 'capa', coversDir);
        if (savedName) {
          coverPath = '/uploads/covers/' + savedName;
          coverSource = 'tmdb';
        }
      }

      let bannerPath = null;
      if (req.files?.banner?.[0]) {
        bannerPath = '/uploads/covers/' + req.files.banner[0].filename;
      } else if (body.tmdb_backdrop_url) {
        const savedBanner = await downloadImage(body.tmdb_backdrop_url, (body.title || 'banner') + '-banner', coversDir);
        if (savedBanner) bannerPath = '/uploads/covers/' + savedBanner;
      }

      let noteText = '';
      let noteFormat = 'text';
      let noteFilePath = null;
      let noteFileName = null;
      if (req.files?.note?.[0]) {
        const f = req.files.note[0];
        noteFilePath = '/uploads/notes/' + f.filename;
        noteFileName = f.originalname;
        noteText = await extractText(f.path, f.originalname);
        noteFormat = 'text';
      } else if (body.note_html) {
        noteText = sanitizeHtml(body.note_html);
        noteFormat = 'html';
      }

      const stmt = db.prepare(`
        INSERT INTO items (type, title, year, director, genre, rating, cover_path, cover_source, banner_path, tmdb_id, note_text, note_format, note_file_path, note_file_name, reviewed_at)
        VALUES (@type, @title, @year, @director, @genre, @rating, @cover_path, @cover_source, @banner_path, @tmdb_id, @note_text, @note_format, @note_file_path, @note_file_name, @reviewed_at)
      `);
      const info = stmt.run({
        type: body.type || 'filme',
        title: body.title,
        year: body.year ? Number(body.year) : null,
        director: body.director || null,
        genre: body.genre || null,
        rating: body.rating ? Number(body.rating) : 0,
        cover_path: coverPath,
        cover_source: coverSource,
        banner_path: bannerPath,
        tmdb_id: body.tmdb_id ? Number(body.tmdb_id) : null,
        note_text: noteText,
        note_format: noteFormat,
        note_file_path: noteFilePath,
        note_file_name: noteFileName,
        reviewed_at: body.reviewed_at || null
      });

      res.status(201).json(db.prepare('SELECT * FROM items WHERE id = ?').get(info.lastInsertRowid));
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to create item' });
    }
  });

  app.put('/api/items/:id', upload.fields([
    { name: 'cover', maxCount: 1 },
    { name: 'banner', maxCount: 1 },
    { name: 'note', maxCount: 1 }
  ]), async (req, res) => {
    const existing = db.prepare('SELECT * FROM items WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Item not found' });

    const body = req.body;
    let coverPath = existing.cover_path;
    let coverSource = existing.cover_source;
    if (req.files?.cover?.[0]) {
      coverPath = '/uploads/covers/' + req.files.cover[0].filename;
      coverSource = 'manual';
    }

    let bannerPath = existing.banner_path;
    if (req.files?.banner?.[0]) {
      bannerPath = '/uploads/covers/' + req.files.banner[0].filename;
    }

    let noteText = existing.note_text;
    let noteFormat = existing.note_format || 'text';
    let noteFilePath = existing.note_file_path;
    let noteFileName = existing.note_file_name;
    if (req.files?.note?.[0]) {
      const f = req.files.note[0];
      noteFilePath = '/uploads/notes/' + f.filename;
      noteFileName = f.originalname;
      noteText = await extractText(f.path, f.originalname);
      noteFormat = 'text';
    } else if (body.note_html !== undefined) {
      noteText = sanitizeHtml(body.note_html);
      noteFormat = 'html';
      noteFilePath = null;
      noteFileName = null;
    }

    db.prepare(`
      UPDATE items SET
        title=@title, year=@year, director=@director, genre=@genre, rating=@rating,
        cover_path=@cover_path, cover_source=@cover_source, banner_path=@banner_path,
        note_text=@note_text, note_format=@note_format, note_file_path=@note_file_path, note_file_name=@note_file_name,
        reviewed_at=@reviewed_at
      WHERE id=@id
    `).run({
      id: req.params.id,
      title: body.title ?? existing.title,
      year: body.year ? Number(body.year) : existing.year,
      director: body.director ?? existing.director,
      genre: body.genre ?? existing.genre,
      rating: body.rating !== undefined ? Number(body.rating) : existing.rating,
      cover_path: coverPath,
      cover_source: coverSource,
      banner_path: bannerPath,
      note_text: noteText,
      note_format: noteFormat,
      note_file_path: noteFilePath,
      note_file_name: noteFileName,
      reviewed_at: body.reviewed_at !== undefined ? (body.reviewed_at || null) : existing.reviewed_at
    });

    res.json(db.prepare('SELECT * FROM items WHERE id = ?').get(req.params.id));
  });

  app.delete('/api/items/:id', (req, res) => {
    db.prepare('DELETE FROM items WHERE id = ?').run(req.params.id);
    res.status(204).end();
  });

  app.get('/api/wishlist', (req, res) => {
    res.json(db.prepare('SELECT * FROM wishlist ORDER BY (planned_date IS NULL), planned_date ASC').all());
  });

  app.post('/api/wishlist', upload.fields([{ name: 'cover', maxCount: 1 }]), async (req, res) => {
    try {
      const body = req.body;
      let coverPath = null;
      let coverSource = 'manual';

      if (req.files?.cover?.[0]) {
        coverPath = '/uploads/covers/' + req.files.cover[0].filename;
        coverSource = 'manual';
      } else if (body.tmdb_poster_url) {
        const savedName = await downloadImage(body.tmdb_poster_url, body.title || 'capa', coversDir);
        if (savedName) {
          coverPath = '/uploads/covers/' + savedName;
          coverSource = 'tmdb';
        }
      }

      const stmt = db.prepare(`
        INSERT INTO wishlist (title, year, director, genre, cover_path, cover_source, tmdb_id, planned_date)
        VALUES (@title, @year, @director, @genre, @cover_path, @cover_source, @tmdb_id, @planned_date)
      `);
      const info = stmt.run({
        title: body.title,
        year: body.year ? Number(body.year) : null,
        director: body.director || null,
        genre: body.genre || null,
        cover_path: coverPath,
        cover_source: coverSource,
        tmdb_id: body.tmdb_id ? Number(body.tmdb_id) : null,
        planned_date: body.planned_date || null
      });

      res.status(201).json(db.prepare('SELECT * FROM wishlist WHERE id = ?').get(info.lastInsertRowid));
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Failed to save to the watchlist' });
    }
  });

  app.put('/api/wishlist/:id', (req, res) => {
    const existing = db.prepare('SELECT * FROM wishlist WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Item not found' });
    const body = req.body;
    db.prepare(`
      UPDATE wishlist SET title=@title, year=@year, director=@director, genre=@genre, planned_date=@planned_date
      WHERE id=@id
    `).run({
      id: req.params.id,
      title: body.title ?? existing.title,
      year: body.year !== undefined ? (body.year ? Number(body.year) : null) : existing.year,
      director: body.director ?? existing.director,
      genre: body.genre ?? existing.genre,
      planned_date: body.planned_date !== undefined ? (body.planned_date || null) : existing.planned_date
    });
    res.json(db.prepare('SELECT * FROM wishlist WHERE id = ?').get(req.params.id));
  });

  app.delete('/api/wishlist/:id', (req, res) => {
    db.prepare('DELETE FROM wishlist WHERE id = ?').run(req.params.id);
    res.status(204).end();
  });

  app.post('/api/wishlist/:id/watched', (req, res) => {
    const w = db.prepare('SELECT * FROM wishlist WHERE id = ?').get(req.params.id);
    if (!w) return res.status(404).json({ error: 'Item not found' });

    const stmt = db.prepare(`
      INSERT INTO items (type, title, year, director, genre, rating, cover_path, cover_source, tmdb_id)
      VALUES ('filme', @title, @year, @director, @genre, 0, @cover_path, @cover_source, @tmdb_id)
    `);
    const info = stmt.run({
      title: w.title, year: w.year, director: w.director, genre: w.genre,
      cover_path: w.cover_path, cover_source: w.cover_source, tmdb_id: w.tmdb_id
    });
    db.prepare('DELETE FROM wishlist WHERE id = ?').run(req.params.id);

    res.status(201).json(db.prepare('SELECT * FROM items WHERE id = ?').get(info.lastInsertRowid));
  });

  return new Promise((resolve) => {
    const host = opts.host || process.env.HOST || '127.0.0.1';
    const server = app.listen(port, host, () => {
      const actualPort = server.address().port;
      const url = `http://localhost:${actualPort}`;
      console.log(`Archivum running at ${url}`);
      if (!tmdbEnabled) {
        console.log('Warning: neither TMDB_PROXY_URL nor TMDB_API_KEY is set, so automatic movie search will not work. See the README.');
      }
      resolve({ server, port: actualPort, url });
    });
  });
}

async function downloadImage(url, titleHint, coversDir) {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const buffer = await r.buffer();
    const safeName = Date.now() + '-' + titleHint.replace(/[^a-zA-Z0-9._-]/g, '_') + '.jpg';
    fs.writeFileSync(path.join(coversDir, safeName), buffer);
    return safeName;
  } catch (err) {
    console.error('Failed to download TMDB image', err.message);
    return null;
  }
}

module.exports = { startServer };

if (require.main === module) {
  startServer();
}