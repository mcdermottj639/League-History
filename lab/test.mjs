/* Opens a lab build in Chromium and uses it the way Jack would. Fails on any
   page error, any request that is not one of the build's own files, anything
   wider than the screen, any lab button with cut-off words, any tab that shows
   an error or an empty state, and a header that wraps where the live one does
   not. The live app is only measured: every request it makes is blocked.

     node lab/test.mjs                              lab/dist
     node lab/test.mjs <build folder> [...]         other builds
     node lab/test.mjs --shots <folder>             and save a picture of every screen

   Playwright comes from PLAYWRIGHT_MODULE, or from the usual places. */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const LAB = path.dirname(fileURLToPath(import.meta.url)), args = process.argv.slice(2);
const shotsAt = args.includes('--shots') ? path.resolve(args.splice(args.indexOf('--shots'), 2)[1]) : null;
const builds = args.length ? args.map((a) => path.resolve(a)) : [path.join(LAB, 'dist')];
const SIZES = [[320, 690], [390, 844], [466, 678], [960, 676]];

async function playwright() {
  for (const at of [process.env.PLAYWRIGHT_MODULE, 'playwright', '/opt/npm-tools/node_modules/playwright/index.mjs'].filter(Boolean)) {
    try { return (await import(at.startsWith('/') ? pathToFileURL(at).href : at)); } catch (_) { /* next place */ }
  }
  throw new Error('Playwright not found. Set PLAYWRIGHT_MODULE to its index.mjs.');
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.txt': 'text/plain' };
function serve(dir) {
  const server = http.createServer((q, r) => {
    const name = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (name === '/frame.html') { r.writeHead(200, { 'Content-Type': 'text/html' }); r.end('<!DOCTYPE html><title>frame</title><style>html,body,iframe{margin:0;width:100%;height:100%;border:0;display:block}</style><iframe sandbox="allow-scripts" src="index.html"></iframe>'); return; }
    fs.readFile(path.join(dir, name), (e, body) => { r.writeHead(e ? 404 : 200, { 'Content-Type': TYPES[path.extname(name)] || 'application/octet-stream' }); r.end(e ? '' : body); });
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done(server)));
}

/* Runs in the page: anything that sticks out of the screen, and any sentence
   the app only says when something is missing or broken. */
function faults(allowed) {
  const out = [], wide = innerWidth;
  const root = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
  if (root > wide) out.push(`page is ${root}px wide on a ${wide}px screen`);
  const clipped = (el) => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).overflowX !== 'visible') return true; return false; };
  for (const el of document.querySelectorAll('.lab-box button')) if (el.offsetWidth && el.scrollWidth > el.clientWidth + 1) out.push(`the lab button "${el.textContent.trim()}" is cut off`);
  for (const el of document.querySelectorAll('header *, #lg-pick *, #lg-app *, #lg-sheet *, .pr-top *, #pr-rank *')) {
    const b = el.getBoundingClientRect();
    if (b.width && b.height && (b.right > wide + 1 || b.left < -1) && !clipped(el)) { out.push(`${el.tagName.toLowerCase()}.${el.className} runs from ${Math.round(b.left)} to ${Math.round(b.right)}`); break; }
  }
  for (const el of document.querySelectorAll('#lg-body .ffp-empty, #lg-body .or-empty, #lg-body .pn-error, #lg-body .rk-empty')) {
    const text = el.textContent.trim().replace(/\s+/g, ' ');
    if (text && !allowed.some((a) => text.startsWith(a))) out.push('says: ' + text.slice(0, 120));
  }
  if (/undefined|NaN|\[object/.test((document.querySelector('#lg-body') || document.body).innerText)) out.push('prints a missing value');
  return out;
}
/* Week 16 is past the regular season, so the real app says this too. */
const EXPECTED = ['The regular season is over.'];

/* The live page with the lab's font in place of Google's, and nothing else let through. */
async function headerHeight(context, from, file, header, dir) {
  const page = await context.newPage();
  await page.route((u) => u.origin !== from, (r) => (dir && /fonts\.googleapis/.test(r.request().url())
    ? r.fulfill({ contentType: 'text/css', body: fs.readFileSync(path.join(dir, 'lab-font.css'), 'utf8') }) : r.abort()));
  await page.goto(`${from}/${file}`, { waitUntil: 'load' }); await page.evaluate(() => document.fonts.ready);
  const height = await page.locator(header).first().evaluate((h) => Math.round(h.getBoundingClientRect().height));
  await page.close(); return height;
}

const { chromium } = await playwright();
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
let checks = 0; const failures = [];
const liveServer = await serve(path.dirname(LAB)), liveOrigin = `http://127.0.0.1:${liveServer.address().port}`;

async function run(dir, [width, height], framed) {
  const name = `${path.basename(path.dirname(dir))}/${path.basename(dir)} ${width}x${height}${framed ? ' in a sandboxed frame' : ''}`;
  const server = await serve(dir), origin = `http://127.0.0.1:${server.address().port}`;
  const context = await browser.newContext({ viewport: { width, height }, isMobile: width < 700, hasTouch: true, reducedMotion: 'reduce', timezoneId: 'America/New_York' });
  const page = await context.newPage(), noise = [];
  page.on('pageerror', (e) => noise.push('page error: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') noise.push('console: ' + m.text()); });
  page.on('request', (q) => { const u = new URL(q.url()); if (u.protocol === 'data:' || u.protocol === 'blob:') return; if (u.origin !== origin) noise.push('asked for ' + q.url()); else if (['fetch', 'xhr'].includes(q.resourceType())) noise.push('fetched ' + u.pathname); });
  page.on('requestfailed', (q) => noise.push('did not load ' + q.url()));
  page.on('response', (r) => { if (r.status() >= 400) noise.push(`${r.status()} ${r.url()}`); });
  const problem = (where, what) => failures.push(`${name} · ${where}: ${what}`);
  const ok = (where, yes, what) => { checks++; if (!yes) problem(where, what); };
  try {
    await page.goto(`${origin}/${framed ? 'frame.html' : 'index.html'}`, { waitUntil: 'load' });
    const app = framed ? page.frames().find((f) => f.url().endsWith('/index.html')) : page.mainFrame();
    const $ = (s) => app.locator(s), tap = (s) => app.locator(s).first().click();
    let n = 0;
    const look = async (where, ready) => {
      await $(ready).first().waitFor({ timeout: 8000 });
      const found = await app.evaluate(faults, EXPECTED); checks++;
      found.forEach((f) => problem(where, f));
      noise.splice(0).forEach((f) => problem(where, f));
      if (shotsAt) { const to = path.join(shotsAt, `${width}${framed ? '-framed' : ''}`); fs.mkdirSync(to, { recursive: true }); await page.screenshot({ path: path.join(to, `${String(++n).padStart(2, '0')}-${where.replace(/[^\w]+/g, '-').toLowerCase()}.png`), fullPage: false }); }
    };
    const controls = async (then) => { await tap('.lab-tag'); await $('#lab-controls').waitFor(); await then(); await tap('.lg-sheet-x'); };
    const tab = (k) => tap(`[data-l1="${k}"]`);

    /* Nobody picked yet. */
    await look('first open', '.lg-who');
    ok('first open', await $('.lg-who').count() === 12, 'the picker should offer all twelve names');
    ok('header', /^LAB · v\d+$/.test(await $('.lab-tag').innerText()), 'no LAB tag');
    if (width === 390) {
      await tap('.lg-skip'); await look('just looking', '#lg-body .section-title');
      for (const [k, ready] of [['season', '.ls-so'], ['oracle', '.or-editorial-card'], ['rank', '.rk-card'], ['parlay', '.pn-game']]) { await tab(k); await look('just looking, ' + k, ready); }
      await tap('#lg-me');
    }

    /* History. */
    await tap('[data-me="McD"]');
    await look('You', '.fh-you-g');
    for (const k of ['hon', 'rec', 'lore', 'cb']) { await tap(`[data-l2="${k}"]`); await look('History ' + k, '#lg-body .section-title'); }
    await tap('[data-l2="rec"]'); await tap('#lg-body [data-mgr]:not([data-mgr="McD"])'); await look('a manager profile', '.fh-back');

    /* Season, Oracle, Rankings. */
    await tab('season'); await look('Season', '.ls-so');
    ok('Season', await $('.ls-so').count() === 13, 'the standings should have twelve teams');
    await tab('oracle'); await look('Oracle', '.or-editorial-card');
    ok('Oracle', await $('.or-editorial-card').count() === 6, 'there should be six matchups');
    await tab('rank'); await look('Rankings', '.rk-card');
    ok('Rankings', await $('.rk-card').count() === 12, 'there should be twelve teams');
    const weeks = await $('#lg-wksel option[value^="live-"]').evaluateAll((all) => all.map((o) => o.value));
    ok('Rankings', weeks.length === 4, 'there should be four published weeks');
    await $('#lg-wksel').selectOption(weeks[1]); await look('Rankings, an earlier week', '.rk-writeup');

    /* Parlay: make a pick, change it, see it in all four scenes. */
    await tab('parlay'); await look('Parlay picks', '.pn-game');
    const free = $('.pn-markets [data-pn="select"]:not([disabled])'), slot = () => $('.pn-saved > div > b').innerText();
    const choose = async (i) => { await free.nth(i).click(); await tap('[data-pn="save"]'); await $('.pn-message', { hasText: 'Saved' }).waitFor(); };
    await choose(0); const first = await slot(); await look('Parlay, pick saved', '.pn-saved');
    await tap('[data-pn="edit"]'); await free.nth(3).waitFor();
    await choose(3); const second = await slot();
    ok('Parlay', first && second && first !== second, `changing the pick left it at ${second}`);
    for (const k of ['ticket', 'season']) { await tap(`[data-pn="tab"][data-tab="${k}"]`); await look('Parlay ' + k, k === 'ticket' ? '.pn-ticket-summary' : '.pn-record'); }
    const title = { live: 'Still alive.', lost: 'Ticket lost.', won: 'Every leg hit.', before: 'The ticket is taking shape.' };
    for (const scene of ['live', 'lost', 'won', 'before']) {
      await controls(async () => { await tap(`[data-lab="stage"][data-v="${scene}"]`); if (scene === 'live') await look('Lab controls', '.lab-said button'); });
      await tap('[data-pn="tab"][data-tab="ticket"]');
      await $('.pn-title', { hasText: title[scene] }).waitFor({ timeout: 8000 }).catch(() => problem('Parlay ' + scene, 'the ticket does not say ' + title[scene]));
      await look('Parlay ' + scene, '.pn-ticket-summary');
      const legs = await app.evaluate(async () => { const s = await (await fetch('https://lab.invalid/functions/v1/league-parlay/api/parlay/state')).json(); return s.weeks[0].ticket.legs.map((l) => [l.member, l.quote.label, l.result]); });
      const his = legs.find(([m]) => m === 'McD');
      ok('Parlay ' + scene, his && second.startsWith(his[1]) && (scene === 'before' ? his[2] === 'upcoming' : scene === 'live' ? ['live', 'upcoming', 'hit'].includes(his[2]) : his[2] === 'hit'), `his own pick should be there and graded, got ${his}`);
      ok('Parlay ' + scene, legs.length === (scene === 'before' ? 8 : 12) && legs.filter((l) => l[2] === 'miss').length === (scene === 'lost' ? 1 : 0), `legs are ${legs.map((l) => l[2])}`);
      await tap('[data-pn="tab"][data-tab="picks"]'); await look(`Parlay ${scene}, picks`, '.pn-members');
    }

    /* What the organizer and the commissioner see. */
    await controls(() => tap('[data-lab="organizer"][data-v="on"]'));
    await tap('[data-pn="manage"]'); await $('#pn-target').selectOption('Riz'); await look('Parlay, organizer', '#pn-target');
    await tab('rank'); await look('Rankings, organizer', '[data-edit]');
    await tap('[data-edit]'); await look('Rankings, editing', '.lg-ranking-edit'); await tap('[data-cancel]');
    await $('[data-edit]').waitFor();
    await tab('oracle'); await look('Oracle, editor', '.or-edit');
    ok('Oracle, editor', await $('.or-edit').count() === 6, 'the editor should have six matchups');
    await controls(() => tap('[data-lab="organizer"][data-v="off"]'));
    await look('Oracle, reading again', '.or-editorial-card');

    /* Start over. */
    await tap('.lab-tag'); await tap('[data-lab="over"]'); await tap('[data-lab="over"]');
    await look('started over', '.lg-who');
    await tap('[data-me="McD"]'); await tab('parlay'); await look('Parlay after starting over', '.pn-game');
    ok('started over', await $('.pn-saved').count() === 0, 'his old pick is still there');

    ok('everything', (await app.evaluate(() => window.LAB.refused)).length === 0, 'refused: ' + await app.evaluate(() => window.LAB.refused.join(', ')));
    if (framed) ok('storage', await app.evaluate(() => window.origin === 'null'), 'the frame was not sandboxed');
    else ok('storage', await app.evaluate(() => { const f = document.createElement('iframe'); document.body.append(f); const keys = Object.keys(f.contentWindow.localStorage); f.remove(); return keys.length > 0 && keys.every((k) => k.startsWith('lab:')); }), 'something was saved outside lab:');

    /* The commissioner's own page, reached from the footer and from Rankings. */
    if (!framed) {
      await page.goto(`${origin}/power.html`, { waitUntil: 'load' });
      await page.locator('#pr-rank .pr-row').nth(11).waitFor({ timeout: 8000 });
      (await page.evaluate(faults, EXPECTED)).forEach((f) => problem('power.html', f)); checks++;
      ok('power.html', await page.locator('.lab-tag').evaluate((t) => /^LAB · v\d+$/.test(t.innerText)), 'the LAB tag is missing or in capitals');
      if (shotsAt) await page.screenshot({ path: path.join(shotsAt, String(width), `${String(++n).padStart(2, '0')}-power.png`) });
      for (const [file, header] of [['index.html', 'header'], ['power.html', '.pr-top']]) {
        const [lab, now] = [await headerHeight(context, origin, file, header), await headerHeight(context, liveOrigin, file, header, dir)];
        ok(file, lab - now <= 6, `the header is ${lab}px high, the live one is ${now}px`);
      }
    }
    noise.splice(0).forEach((f) => problem('at the end', f));
  } catch (e) {
    problem('stopped', e.message.split('\n')[0]); noise.splice(0).forEach((f) => problem('stopped', f));
    if (shotsAt) await page.screenshot({ path: path.join(shotsAt, `stopped-${width}.png`) }).catch(() => {});
  }
  await context.close(); server.close();
}

for (const dir of builds) {
  const before = failures.length, was = checks;
  for (const size of SIZES) await run(dir, size, false);
  await run(dir, [390, 844], true);
  console.log(`${dir}: ${checks - was} checks, ${failures.length - before} failed`);
}
await browser.close(); liveServer.close();
failures.forEach((f) => console.log('FAIL ' + f));
process.exit(failures.length ? 1 : 0);
