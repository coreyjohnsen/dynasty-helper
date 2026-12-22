'use strict';
/* Serves the site from disk and opens it in Chromium with every outside request answered by the made-up league. */
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium, devices } = require('playwright');
const mock = require('./league');
const ROOT = path.join(__dirname, '..', '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/json' };
const server = http.createServer((req, res) => {
  const p = path.normalize(decodeURIComponent(req.url.split('?')[0])), f = path.join(ROOT, p.endsWith('/') ? p + 'index.html' : p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
let base = null, browser = null;
async function open(opts) {
  if (!base) { await new Promise(r => server.listen(0, '127.0.0.1', r)); base = 'http://localhost:' + server.address().port; }
  browser = browser || await chromium.launch();
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' }, opts));
  const page = await ctx.newPage(); page.errs = [];
  page.on('pageerror', e => page.errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource|Content Security Policy/.test(m.text())) page.errs.push(m.text().slice(0, 300)); });
  await ctx.route(u => !u.href.startsWith(base), r => {
    const url = r.request().url(), headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (!/api\.|raw\.githubusercontent/.test(url)) return r.abort();
    const d = mock.handle(url);
    if (d && d.__status) return r.fulfill({ status: d.__status, body: 'x', headers });
    return r.fulfill({ status: d === null ? 404 : 200, contentType: 'application/json', body: JSON.stringify(d), headers });
  });
  page.base = base;
  return page;
}
const ready = (page) => page.waitForSelector('.shell', { timeout: 30000 });
/** Open a league by its address, as a shared link does. The season odds settle on their own a moment later. */
async function load(page, id, view) {
  await page.goto(page.base + '/?' + Math.random() + '#/' + (view || 'home') + '?l=' + (id || mock.IDS[0]));
  await ready(page);
  await page.waitForFunction(() => S.sim && !S._simRun, null, { timeout: 20000 });
}
async function close() { if (browser) await browser.close(); browser = null; server.close(); server.closeAllConnections && server.closeAllConnections(); base = null; }
function reset() { mock.log.length = 0; for (const k in mock.fail) delete mock.fail[k]; }
module.exports = { open, load, ready, close, reset, mock, devices };
