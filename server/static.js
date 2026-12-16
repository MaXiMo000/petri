import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, extname, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};
const KEEP = 'public, max-age=31536000, immutable';

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)]));
}

function entry(body, type) {
  const hash = createHash('sha256').update(body).digest('base64url').slice(0, 16);
  return { body, type, hash, etag: `"${hash}"`, gzip: /^(text|image\/svg)|json/.test(type) && body.length > 1024 ? gzipSync(body) : null };
}

// The modules a page script loads: it and everything it imports, followed through `from '...'`.
function modulesFrom(files, start) {
  const found = new Set(), queue = [start];
  while (queue.length) {
    const url = queue.pop();
    if (found.has(url) || !files.has(url)) continue;
    found.add(url);
    for (const [, , path] of files.get(url).body.toString().matchAll(/\bfrom\s*(['"])(\.{1,2}\/[^'"]+)\1/g)) queue.push(new URL(path, `http://page${url}`).pathname);
  }
  return [...found].sort();
}

/**
 * Serves the page. Every file is read once at startup (the site is small) and kept with a gzip
 * copy and a content hash, so requests are answered from memory. Only listed file types are served.
 *
 * The page links its styles, font, icon and script by hashed URLs (?v=hash), stylesheets link
 * their files the same way, and an import map gives every module the page loads a hashed URL too,
 * so browsers keep them for a year and fetch only what changed; modulepreload fetches the modules
 * all at once instead of one level of imports at a time. The page itself is checked on every visit.
 * `inlineScripts` is the CSP hash that allows the import map.
 */
export function createStatic(root) {
  const files = new Map();
  for (const file of walk(root)) {
    const type = TYPES[extname(file)];
    if (type) files.set('/' + relative(root, file).split(sep).join('/'), entry(readFileSync(file), type));
  }

  const hashed = (url) => `${url}?v=${files.get(url).hash}`;
  for (const [url, file] of files) {
    if (file.type !== TYPES['.css']) continue;
    const css = file.body.toString().replace(/url\("([^":?#]+)"\)/g, (all, path) => {
      const to = new URL(path, `http://page${url}`).pathname;
      return files.has(to) ? `url("${hashed(to)}")` : all;
    });
    files.set(url, entry(Buffer.from(css), file.type));
  }
  const modules = modulesFrom(files, '/src/main.js');
  const importMap = JSON.stringify({ imports: Object.fromEntries(modules.map((url) => [url, hashed(url)])) });
  const page = files.get('/index.html').body.toString()
    .replace(/ (href|src)="([^":?#]+)"/g, (all, attr, path) => (files.has(`/${path}`) ? ` ${attr}="${hashed(`/${path}`)}"` : all))
    .replace(/<script type="module"/, () => [
      `<script type="importmap">${importMap}</script>`,
      ...modules.map((url) => `<link rel="modulepreload" href="${hashed(url)}">`),
      '<script type="module"',
    ].join('\n'));
  files.set('/index.html', entry(Buffer.from(page), TYPES['.html']));

  function serve(req, res, url) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    const file = files.get(url.pathname === '/' ? '/index.html' : url.pathname);
    if (!file) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
      return;
    }
    // A hashed URL always has the same content; anything else is checked back each time and usually gets a 304.
    const cache = url.searchParams.get('v') === file.hash ? KEEP : 'no-cache';
    const headers = { 'Content-Type': file.type, 'Cache-Control': cache, ETag: file.etag, Vary: 'Accept-Encoding' };
    if (req.headers['if-none-match']?.split(',').some((tag) => tag.trim().replace(/^W\//, '') === file.etag)) {
      res.writeHead(304, headers).end();
      return;
    }
    const gzip = file.gzip && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
    const body = gzip ? file.gzip : file.body;
    res.writeHead(200, { ...headers, 'Content-Length': body.length, ...(gzip && { 'Content-Encoding': 'gzip' }) });
    res.end(req.method === 'HEAD' ? undefined : body);
  }

  return { serve, inlineScripts: `'sha256-${createHash('sha256').update(importMap).digest('base64')}'` };
}
