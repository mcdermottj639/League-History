/* Builds the League History lab: a copy of the live app that talks to a pretend
   league service running inside the page (backend.js). Nothing in the live app
   is changed; every edit below is applied to the copy.

     node lab/build.mjs                       the public copy, into lab/dist
     node lab/build.mjs --overlay <dir>       plus private extras, into <dir>/dist-private
     node lab/build.mjs --out <dir>           somewhere else

   Node 22.13 or newer, no packages. It stops with a message if a lab edit no
   longer matches the live code, if a live file differs from main, or if a real
   league address is left anywhere in the result. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire, stripTypeScriptTypes } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const LAB = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(LAB);
const require = createRequire(import.meta.url);
const fail = (message) => { console.error('Lab build stopped: ' + message); process.exit(1); };
const live = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const mine = (file) => fs.readFileSync(path.join(LAB, file), 'utf8');
const git = (...args) => execFileSync('git', ['-C', ROOT, ...args], { encoding: 'utf8' }).trim();

const flag = (name) => { const i = process.argv.indexOf(name); return i < 0 ? null : path.resolve(process.argv[i + 1] || fail(name + ' needs a folder')); };
const overlayDir = flag('--overlay');
const outDir = flag('--out') || (overlayDir ? path.join(overlayDir, 'dist-private') : path.join(LAB, 'dist'));
if (overlayDir && !path.relative(ROOT, outDir).startsWith('..')) fail('the private build must not be written inside the public repo.');

/* ── which main this is ─────────────────────────────────────────────────── */
const commit = (() => { try { return git('merge-base', 'HEAD', 'origin/main'); } catch (_) { return git('rev-parse', 'HEAD'); } })();
const touched = git('diff', '--name-only', commit, '--', '.', ':!lab');
if (touched) fail('these live files differ from main (' + commit.slice(0, 7) + '):\n' + touched);
const version = (live('league.js').match(/const APP_VERSION = '(v\d+)';/) || [])[1] || fail('no APP_VERSION in league.js.');
const TAG = `LAB · ${version}`;

/* ── lab edits to copies of live files ──────────────────────────────────────
   [what to find, what to put there, how many times it must be found (1)] */
const tag = (el, more = '') => `<${el} class="lab-tag"${more}>${TAG}</${el}>`;
const FONT_LINKS = /  <link rel="preconnect" href="https:\/\/fonts\.gstatic\.com"[^\n]*\n  <link href="https:\/\/fonts\.googleapis\.com\/[^\n]*\n/;
const captured = JSON.parse(mine('data/season.json')).capturedAt;
const capturedDay = new Date(captured).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' });

const EDITS = {
  'index.html': [
    ['<title>Nectars Bolonga — League History</title>', '<title>League History Lab</title>'],
    ['content="Nectars Bolonga" />', 'content="League Lab" />'],
    ['  <link rel="manifest" href="manifest.webmanifest" />\n', ''],
    [FONT_LINKS, '  <link rel="stylesheet" href="lab-font.css" />\n'],
    ['</head>', '  <link rel="stylesheet" href="lab-ui.css" />\n</head>'],
    ['<h1>Nectars Bolonga<small>League history</small></h1>', `<h1><span>Nectars Bolonga</span> ${tag('button', ' type="button" data-lab="open" aria-label="Lab controls"')} <small>League history</small></h1>`],
    ['  <script src="rankings-media.js', '  <script src="lab-seed.js" defer></script>\n  <script src="lab-engine.js" defer></script>\n  <script src="lab-backend.js" defer></script>\n  <script src="rankings-media.js'],
    ['</body>', '  <script src="lab-ui.js" defer></script>\n</body>'],
  ],
  'power.html': [
    ['<title>Power Rankings Lab — Nectars Bolonga</title>', '<title>League History Lab — Power Rankings</title>'],
    [FONT_LINKS, '  <link rel="stylesheet" href="lab-font.css" />\n'],
    ['</head>', '  <link rel="stylesheet" href="lab-ui.css" />\n</head>'],
    ['<h1>Power Rankings<small>Nectars Bolonga</small></h1>', `<h1><span>Power Rankings</span> ${tag('b')} <small>Nectars Bolonga</small></h1>`],
    ['  <script src="rankings-media.js', '  <script src="lab-seed.js" defer></script>\n  <script src="lab-backend.js" defer></script>\n  <script src="rankings-media.js'],
  ],
  'league.js': [
    /* McD is always on offer: the lab has no gate, and it is his lab. */
    ['return LH.roster().filter((r) => r.m !== OWNER || ownerHere());', 'return LH.roster(); /* LAB */'],
    /* "Send it to someone" keeps showing the real app's address. */
    ['  const appURL = () => {\n', "  const appURL = () => {\n    return 'https://mcdermottj639.github.io/League-History/'; /* LAB */\n"],
    ['      <div class="lg-sheet-b">\n', '      <div class="lg-sheet-b">\n        ${window.LAB.controls()}\n'],
    [/  if \('serviceWorker' in navigator\) \{\n[^\n]*\n  \}\n/, '  /* LAB: no service worker. The lab controls need a handle on the shell. */\n  window.LabShell = { S, paint, openHelp, closeHelp, showPicker, labLink };\n'],
  ],
  'season.js': [
    ['  function freshLine() {\n', `  function freshLine() {\n    return 'Real numbers from ${capturedDay}, saved for the lab.'; /* LAB */\n`],
  ],
  'parlay-next.js': [
    ['if(!confirm(', 'if(!await window.LAB.confirm(', 2],
    ["window.ParlayNext={entry:!!invite};", "window.ParlayNext={entry:!!invite};\n /* LAB: forget who is signed in when Organizer tools is switched. */\n window.LabParlay={reset(all){Object.assign(S,{session:null,verified:false,authTried:false,manage:false,target:'',draft:null,editing:false,message:'',error:false,props:{},fix:{}},all?{data:null,week:null,tab:'picks'}:{});write(KEY,null);if(all)write(CACHE,null);}};"],
  ],
  'oracle.js': [
    ['  window.LeagueOracle={paint,', "  /* LAB: swap between reading and Hurd's editor. */\n  window.LabOracle={use(session){Object.assign(S,{session,editor:false,data:null,week:null,manualWeek:false,preview:null,message:'',busy:false,working:{}});publicData=null;publicNotice='';put(KEY,session);put(DRAFT_KEY,null);put(WEEK_KEY,null);}};\n  window.LeagueOracle={paint,"],
  ],
  'rankings-editor.js': [
    ['if (!confirm(', 'if (!await window.LAB.confirm('],
  ],
  'rankings-media.js': [
    /* A picked picture stays in the page; nothing is uploaded or loaded from outside. */
    ["    if (src.length > 2048 || /[\\s\\\\]/.test(src)) return '';\n", "    return ''; /* LAB */\n"],
    ['if(store && store.hasSession && store.hasSession() && store.idToken) {', 'if(false) { /* LAB */'],
    [/throw new Error\('Sign in to publishing [^\n]*?'\);/, "throw new Error('That GIF is too big for the lab. Pick one under 650 KB.');"],
    ["throw new Error('Use a public HTTPS image link. You can upload a file above.');", "throw new Error('Image links are off in the lab. Upload a file above.');"],
  ],
  'ranking-store.js': [
    [/const PUBLISHER_UID = '[^']+';/, "const PUBLISHER_UID = 'lab-publisher';"],
    [/!\/\^https:[^\n]*?\.test\(data\.sync \|\| ''\)/, "data.sync !== 'https://lab.invalid'"],
    ['  async function signIn(apiKey, email, password) {\n', "  async function signIn(apiKey, email, password) {\n    throw new Error('There is no sign-in in the lab.');\n"],
    /* Never put the real password form in front of anybody here. */
    ['  function signInForm(host, onDone) {\n', '  function signInForm(host, onDone) {\n    return window.LAB.signInForm(host, onDone);\n'],
  ],
  'power.js': [
    ["  $('#pr-generate-style').onclick = () => {", "  $('#pr-generate-style').onclick = async () => {"],
    ['  if (rw) rw.onclick = () => {', '  if (rw) rw.onclick = async () => {'],
    ["  $('#pr-rebuild').onclick = () => {", "  $('#pr-rebuild').onclick = async () => {"],
    ['  b.onclick = () => {\n    const msg = g\n', '  b.onclick = async () => {\n    const msg = g\n'],
    [/!confirm\(/, '!await window.LAB.confirm(', 5],
  ],
};
const STUBS = ['owner.js', 'owner-links.js', 'ticket-photo.js'];

/* ── every outside address becomes one that can never resolve ───────────── */
const NOWHERE = 'https://lab.invalid';
const SERVICES = [
  /https:\/\/[a-z0-9]+\.supabase\.co/g, /https:\/\/[a-z0-9-]+\.onrender\.com/g, /https:\/\/[a-z0-9-]+\.firebaseio\.com/g,
  /https:\/\/(?:identitytoolkit|securetoken|www)\.googleapis\.com/g, /https:\/\/site\.api\.espn\.com/g, /https:\/\/cdn\.jsdelivr\.net/g,
  /https:\/\/mcdermottj639\.github\.io(?!\/League-History\/')/g,
];
/* Addresses that may be printed but are never requested. */
const PRINTED = new Set(['lab.invalid', 'mcdermottj639.github.io', 'www.w3.org', 'github.com', 'scripts.sil.org']);

function copyOf(file) {
  let text = STUBS.includes(file) ? mine('stubs/' + file) : live(file);
  for (const [find, put, times = 1] of EDITS[file] || []) {
    const all = find instanceof RegExp ? new RegExp(find.source, 'g') : null;
    const found = all ? (text.match(all) || []).length : text.split(find).length - 1;
    if (found !== times) fail(`${file} has changed. Expected ${times} of this, found ${found}:\n  ${find}\nUpdate the edit in lab/build.mjs.`);
    text = all ? text.replace(all, () => put) : text.split(find).join(put);
  }
  for (const s of SERVICES) text = text.replace(s, NOWHERE);
  return text;
}

/* ── the parlay and Oracle rules, as one plain script ───────────────────────
   These are the same modules the live service runs, unedited. They are wrapped
   so they load without `type=module`, which a sandboxed frame may refuse. */
function wrapModule(name, source) {
  const out = [];
  const code = source
    .replace(/^import\s+'\.\.\/(ticket-values|spread-pricing)\.js';[ \t]*$/gm, '')                    // the page loads these two itself
    .replace(/^import\s*\{([^}]+)\}\s*from\s*'\.\/([^']+)';[ \t]*$/gm, (_, names, from) => `const {${names.replace(/\s+as\s+/g, ':')}} = modules['${from}'];`)
    .replace(/^export\s*\{([^}]+)\};[ \t]*$/gm, (_, names) => { out.push(...names.split(',').map((n) => n.trim())); return ''; })
    .replace(/^export\s+((?:async\s+)?function|class|const)\s+([\w$]+)/gm, (_, kind, id) => { out.push(id); return `${kind} ${id}`; });
  if (/^\s*(import|export)\b/m.test(code)) fail(`server/${name} uses an import or export the lab build does not know.`);
  return `/* ── server/${name} ── */\nmodules['${name}'] = (function (crypto) {\n${code}\nreturn {${[...new Set(out)].join(', ')}};\n})(LAB_CRYPTO);\n`;
}
function engine() {
  const oracle = live('supabase/functions/league-oracle/index.ts');
  if (!/^import \{ createClient \}[^\n]*\n/.test(oracle)) fail('the Oracle function no longer starts with its database import.');
  return [
    '/* Built by lab/build.mjs. The live parlay modules and the live Oracle function, unedited, in one plain script. */',
    '(function () {', "'use strict';", 'const modules = {};',
    `/* The lab guards nothing, so this is a scrambler, not real hashing. It also works where the browser has no crypto.subtle. */
const LAB_CRYPTO = {
  getRandomValues: (a) => window.crypto.getRandomValues(a),
  subtle: { digest: async (_, data) => {
    const bytes = new Uint8Array(data), out = new Uint32Array(8);
    for (let k = 0; k < 8; k++) { let h = 0x811c9dc5 ^ (k * 0x9e3779b1); for (const b of bytes) { h ^= b; h = Math.imul(h, 0x01000193); h ^= h >>> 13; } out[k] = h >>> 0; }
    return out.buffer;
  } },
};`,
    wrapModule('props.mjs', live('server/props.mjs')),
    wrapModule('domain.mjs', live('server/domain.mjs')),
    wrapModule('engine.mjs', live('server/engine.mjs')),
    wrapModule('supabase-store.mjs', live('server/supabase-store.mjs')),
    "/* The live collector reads ESPN. The lab writes its own scoreboard (backend.js). */\nmodules['supabase-collector.mjs'] = { collect: async () => ({ ok: true, disabled: true }) };",
    wrapModule('supabase-runtime.mjs', live('server/supabase-runtime.mjs')),
    `/* ── supabase/functions/league-oracle/index.ts ── */\nmodules.oracle = function (createClient, Deno, Date, crypto) {\n${stripTypeScriptTypes(oracle.replace(/^import[^\n]+\n/, ''))}\n};`,
    'modules.crypto = LAB_CRYPTO;', 'window.LAB_ENGINE = modules;', '})();', '',
  ].join('\n').replace(/https:\/\/[a-z0-9]+\.supabase\.co|https:\/\/site\.api\.espn\.com|https:\/\/sports-hub-fantasy-api\.onrender\.com|https:\/\/mcdermottj639\.github\.io/g, NOWHERE);
}

/* ── the lab's data: real season, real rankings ─────────────────────────── */
function seed() {
  const { capturedAt, ...season } = JSON.parse(mine('data/season.json'));
  const box = { window: { addEventListener() {} }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, URL };
  for (const file of ['espn.js', 'ranking-store.js']) vm.runInNewContext(live(file), box);
  const { toSnapshot, mgrFor } = box.window.LeagueESPN, valid = box.window.RankingStore.valid;
  const visuals = require('../rankings-view.js'), media = require('../rankings-media.js');

  const published = JSON.parse(mine('data/rankings.json')), weeks = {};
  for (const { facts, pic, ...week } of published.weeks) {
    const before = Object.values(weeks).at(-1);
    const last = season.teams.map((t) => t.scores[week.k - 1]);
    week.o = week.o.map((row, i) => {
      const team = season.teams.find((t) => mgrFor(t.team, season.teams) === row[7]) || fail('no team for ' + row[7]);
      const extra = facts ? visuals.capture(season, team.teamId, week.k) : {};
      if (pic) {
        const run = extra.outcomes.join('').match(/(W+|L+)$/)?.[0] || '';
        extra.media = media.suggest({ rank: i + 1, n: 12, week: week.k, topScore: extra.scores.at(-1) === Math.max(...last), lowScore: extra.scores.at(-1) === Math.min(...last),
          streakC: run[0], streakN: run.length, prevRank: before ? before.o.findIndex((r) => r[7] === row[7]) + 1 : 0 });
      }
      return Object.keys(extra).length ? [...row, extra] : row;
    });
    if (!valid(week)) fail(`Week ${week.k} of the rankings does not pass the app's own valid().`);
    weeks[week.k] = week;
  }

  const parlay = JSON.parse(live('parlay/current.json'));
  const data = {
    live: version, capturedAt, season, rankings: { [published.year]: weeks },
    files: {
      'parlay/config.json': { enabled: true, api: NOWHERE + '/functions/v1/league-parlay', year: 2026, preview: false },
      'parlay/current.json': { ...parlay, note: undefined, sync: NOWHERE },
      'oracle-config.json': { enabled: true, api: NOWHERE + '/functions/v1/league-oracle', year: 2026 },
      'season/current.json': { ...toSnapshot(season, { date: capturedAt.slice(0, 10) }), y: 2026 },
      'rankings/index.json': { weeks: [] },
    },
  };
  return '/* Built by lab/build.mjs from lab/data. */\nwindow.LAB_SEED = ' + JSON.stringify(data).replace(/</g, '\\u003c') + ';\n';
}

function font() {
  const file = fs.readFileSync(path.join(LAB, 'font/archivo-latin-wght-normal.woff2')).toString('base64');
  return `/* Archivo. Copyright 2020 The Archivo Project Authors. SIL Open Font License 1.1, full text in lab-font-OFL.txt. */
@font-face{font-family:Archivo;font-style:normal;font-weight:100 900;font-display:swap;unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;src:url(data:font/woff2;base64,${file}) format('woff2')}
`;
}

/* ── put the folder together ────────────────────────────────────────────── */
const files = new Map();
for (const page of ['index.html', 'power.html']) {
  files.set(page, copyOf(page));
  for (const [, file] of live(page).matchAll(/<(?:script|link)[^>]*?(?:src|href)="([\w./-]+\.(?:js|css))(?:\?[^"]*)?"/g)) if (!files.has(file)) files.set(file, copyOf(file));
}
for (const file of Object.keys(EDITS)) if (!files.has(file)) fail(`${file} is no longer loaded by the app, but the lab still edits it.`);
for (const file of ['favicon.png', 'apple-touch-icon.png', ...fs.readdirSync(path.join(ROOT, 'logos')).map((f) => 'logos/' + f)]) files.set(file, fs.readFileSync(path.join(ROOT, file)));
files.set('lab-seed.js', seed());
files.set('lab-engine.js', engine());
files.set('lab-backend.js', mine('backend.js'));
files.set('lab-ui.js', mine('ui.js'));
files.set('lab-ui.css', mine('ui.css'));
files.set('lab-font.css', font());
files.set('lab-font-OFL.txt', mine('font/OFL.txt'));

/* Private extras: overlay.json lists the files to add and the edits they need. */
if (overlayDir) {
  const plan = path.join(overlayDir, 'overlay.json');
  if (!fs.existsSync(plan)) fail(`no overlay.json in ${overlayDir} (see lab/README.md).`);
  const { styles = [], scripts = [], edits = [] } = JSON.parse(fs.readFileSync(plan, 'utf8'));
  for (const file of [...styles, ...scripts]) files.set(file, fs.readFileSync(path.join(overlayDir, file), 'utf8'));
  files.set('overlay.json', fs.readFileSync(plan, 'utf8'));
  const swap = (file, find, put) => {
    const text = files.get(file);
    if (text.split(find).length !== 2) fail(`the private edit to ${file} no longer matches:\n  ${find}`);
    files.set(file, text.split(find).join(put));
  };
  swap('index.html', '  <link rel="stylesheet" href="lab-ui.css" />\n', styles.map((f) => `  <link rel="stylesheet" href="${f}" />\n`).join('') + '  <link rel="stylesheet" href="lab-ui.css" />\n');
  swap('index.html', '  <script src="league.js', scripts.map((f) => `  <script src="${f}" defer></script>\n`).join('') + '  <script src="league.js');
  for (const { file, find, put } of edits) swap(file, find, put);
}

const now = new Date();
const wall = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(now).map((p) => [p.type, p.value]));
const behind = Math.round((now - Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second)) / 36e5);
files.set('version.json', JSON.stringify({ app: 'League History', live: version, commit, lab: 1, builtAt: `${wall.year}-${wall.month}-${wall.day}T${wall.hour}:${wall.minute}:${wall.second}-${String(behind).padStart(2, '0')}:00` }) + '\n');

/* Nothing that could reach the league, or anybody else, may be left. */
for (const [file, body] of files) {
  if (typeof body !== 'string') continue;
  for (const [, host] of body.matchAll(/(?:https?:)?\/\/((?:[a-z0-9-]+\.)+(?:[a-z]{2,}))(?=[/"'`:\s)\\]|$)/gi)) if (!PRINTED.has(host.toLowerCase())) fail(`${file} still names ${host}.`);
}

if (fs.existsSync(outDir)) {
  const old = path.join(outDir, 'version.json');
  if (fs.readdirSync(outDir).length && !(fs.existsSync(old) && JSON.parse(fs.readFileSync(old, 'utf8')).lab)) fail(`${outDir} is not empty and is not a lab build.`);
  fs.rmSync(outDir, { recursive: true });
}
let bytes = 0;
for (const [file, body] of files) {
  const to = path.join(outDir, file);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, body);
  bytes += Buffer.byteLength(body);
}
console.log(`${overlayDir ? 'Private' : 'Public'} lab of ${version} (${commit.slice(0, 7)}): ${files.size} files, ${(bytes / 1024).toFixed(0)} KB, in ${outDir}`);
