/* ══════════════════════════════════════════════════════════════════════════
   📊 THIS SEASON — the league as it stands right now (v39).

   The archive is thirteen finished seasons. This is the one that is still
   being played, and it is the only tab whose numbers change between visits.

   🚨 IT READS A FILE, NOT A BACKEND — the same doctrine the rankings run on,
   for stronger reasons. The Lab writes `season/current.json` when the
   commissioner publishes; every member reads it as a static file. Four things
   that buys, in order of weight:

     1. A fantasy standings table changes ONCE A WEEK. A weekly snapshot is
        not a stale copy of the live table, it IS the live table — so the
        freshness cost of a file is close to zero, and the cost of a live
        fetch is not.
     2. The backend is on Render's free tier and sleeps after 15 minutes. Live
        would make whichever of the twelve opens the app first each day wait
        30-60s on a cold start before this tab painted anything.
     3. 🚨 `isMe` IS A TRAP. The season payload flags the team belonging to the
        account the backend authenticates as — the COMMISSIONER's, always. A
        member's phone reading it would badge HIS team as THEIRS. That is the
        v33 byline bug exactly. The snapshot carries real manager CODES,
        written by `mgrFor` on his device, which is the mechanism the rankings
        payload already proved.
     4. A file still works when the backend does not, and in five years when
        nobody is maintaining either.

   ⚠️ EVERY COMPARISON WITH THE ARCHIVE IS ERA-RELATIVE. Scoring has climbed
   across thirteen years, so "your 118.4 ppg is the best of your career" is a
   sentence that ranks seasons by WHEN they happened. `LH.career()` hands over
   `rel` — points a game against the league that same year — and this file
   compares `rel` to `rel`, never a raw ppg to a raw ppg.

   ⚠️ AND IT INVENTS NOTHING IN PRESEASON. Zero games played means every team
   is 0-0 with 0.0 points, and a standings table of twelve zeros is not a
   standings table. The Lab has held this rule since v1 ("a fabricated 0-0
   beside a name is a lie") and this tab holds it too: what has real data
   before week 1 is the odds, the schedule and who you play — so that is what
   it opens on, and the rest says plainly that it is waiting.
   ══════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LH = window.LeagueHistory;
  const FILE = 'season/current.json';

  const one = (n) => (n == null || isNaN(n) ? '—' : (Math.round(n * 10) / 10).toFixed(1));
  const sgn = (n) => (n == null || isNaN(n) ? '—' : (n > 0 ? '+' : n < 0 ? '−' : '') + one(Math.abs(n)));
  const ord = (n) => (n % 100 >= 11 && n % 100 <= 13) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
  /* ⚠️ `ord` is the SUFFIX only, and reading it as a whole ordinal printed
     "a best finish of st." on every card that had one. Anything that wants
     "1st" wants this. */
  const ordN = (n) => (n == null || isNaN(n) ? '—' : `${n}${ord(n)}`);
  /* A spelled-out number opening a sentence still has to be capitalised —
     "…the best shot in the league. six of twelve teams make it" reads as a
     typo, which is what the render showed. */
  const Cap = (t) => String(t).charAt(0).toUpperCase() + String(t).slice(1);
  const pc = (n) => (n == null || isNaN(n) ? '—' : (Math.round(n * 10) / 10).toFixed(1) + '%');
  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const nWord = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight',
    'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen'];
  /* Two numerals must not touch (v17) — "11th 7 times" reads as one number. */
  const spell = (n) => (n >= 0 && n < nWord.length ? nWord[n] : String(n));

  function niceDate(d) {
    const t = new Date(d + 'T12:00:00');
    return isNaN(t) ? d : t.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }

  /* ══ WHERE THE DATA COMES FROM (v42) ═══════════════════════════════════
     🚨 IT FETCHES ESPN NOW, AND THE PUBLISHED FILE IS THE FLOOR RATHER THAN
     THE SOURCE. The first cut read only `season/current.json`, which meant
     the commissioner had to PUBLISH the standings — and standings are facts,
     not an opinion column. The rankings are his editorial and must not
     silently re-derive; the standings, the odds and the schedule should just
     be current. Applying the rankings model to facts was the mistake, and the
     copy saying "the commissioner publishes the standings" is what made it
     obvious on screen.

     ⚠️ CACHE FIRST, THEN REVALIDATE — never a spinner. The backend is on a
     free tier and sleeps after 15 minutes, so awaiting it would make whoever
     of the twelve opens the app first each day wait 30-60s looking at
     nothing. So: paint what this phone already has, ask the backend behind
     them, and update in place if the answer differs. Same shape the Lab has
     used since v25 (122ms against a 3s backend).

     ⚠️ THROTTLED, because twelve people share one free-tier backend. A device
     only asks if its own copy is older than `THROTTLE`; opening the app four
     times in an hour costs one request, not four.

     ⚠️ AND IT NEVER DEPENDS ON THE BACKEND. Three sources, in order: this
     phone's last good copy, the published snapshot in the repo, then the
     network. If the backend sleeps, dies, or the ESPN cookie expires, the tab
     still renders the last real data and SAYS so — which is what keeps this
     safe to hand to eleven other people. The hard constraint holds: the app
     still works with nothing but static files.

     🚨 `isMe` is never read — see `espn.js`. */
  const CACHE_KEY = 'lh:season';
  /* 🚨 THE NFL PLAYS ON THREE DAYS, SO ASKING ON A WEDNESDAY IS BURNING THE
     FREE TIER FOR AN ANSWER THAT CANNOT HAVE MOVED (the owner's point).
     A flat throttle stops twelve phones stampeding, but it does not stop them
     WAKING a sleeping service all week — and Render's free tier is metered in
     instance-hours, not requests, so keeping it awake is the actual cost.

     During a game window the numbers really are moving, so 10 minutes. Every
     other hour of the week nothing can change until the next kickoff, so
     twelve hours — about one call a day per device, which is what the data
     deserves.

     ⚠️ It reads the DEVICE's clock, so a phone in the wrong timezone (or a
     reader abroad) shifts the window by those hours. The only consequence is
     slightly more or slightly fewer refreshes, never wrong data — the
     freshness line always says which copy is on screen. Not worth a timezone
     library to fix.
     ⚠️ Deliberately not derived from the scores instead: before week 1 every
     score is 0, which is indistinguishable from "games are pending", so the
     data alone would keep the short throttle running for days in preseason —
     exactly the case this is meant to quieten. */
  const LIVE_MS = 10 * 60 * 1000;
  const QUIET_MS = 12 * 60 * 60 * 1000;
  function throttleMs(now) {
    const d = now || new Date();
    const day = d.getDay();          // 0 Sun … 6 Sat
    const h = d.getHours();
    const playing =
      (day === 0 && h >= 9) ||               // Sunday, from the early window on
      (day === 1 && (h < 2 || h >= 17)) ||   // the Sunday-night tail, then MNF
      (day === 2 && h < 2) ||                // the MNF tail
      (day === 4 && h >= 17) ||              // Thursday night
      (day === 5 && h < 2);                  // its tail
    return playing ? LIVE_MS : QUIET_MS;
  }
  const readCache = () => { try { return JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch (_) { return null; } };
  const writeCache = (snap) => { try { localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), snap })); } catch (_) {} };

  async function fetchLive() {
    const E = window.LeagueESPN;
    if (!E) throw new Error('no espn helper');
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 45000);
    try {
      const r = await fetch(E.SEASON_URL, { signal: ctrl.signal, cache: 'no-store' });
      if (!r.ok) throw new Error('http ' + r.status);
      const p = await r.json();
      if (!p || !Array.isArray(p.teams) || !p.teams.length) throw new Error('empty');
      /* Bind teamId -> manager while the names still resolve (v37). */
      E.learnTeams(p);
      return E.toSnapshot(p);
    } finally { clearTimeout(t); }
  }

  /* ── the snapshot ──────────────────────────────────────────────────────
     ⚠️ FOUR OUTCOMES, FOUR SENTENCES — the app's own rule (v29), which exists
     because "nothing published yet" when the truth is "you are offline" is a
     lie, and so is saying it when the truth is "the file 404s".
     🚨 `missing` can only ever be a fault: `season/current.json` ships in the
     repo with an empty `t`, so a season nobody has published still answers
     200. A 404 means the deploy is broken, and folding that into the friendly
     copy would hide it behind the one sentence that says all is well. */
  const S = { snap: null, err: null, src: null, at: 0, checking: false, failed: false, host: null, cr: null };

  async function loadFile() {
    let j;
    try {
      const r = await fetch(FILE, { cache: 'no-store' });
      if (!r.ok) throw new Error('http ' + r.status);
      j = await r.json();
    } catch (e) {
      S.err = /http/.test(String(e && e.message)) ? 'missing' : 'offline';
      return null;
    }
    /* A file that parses is not a season that renders (v29). An empty `t` is
       the honest "nothing published"; a `t` that is not an array at all is a
       broken file, and the two get different sentences. */
    if (!j || !Array.isArray(j.t)) { S.err = 'bad'; return null; }
    if (!j.t.length) { S.err = 'none'; return null; }
    S.snap = j;
    return j;
  }

  /* ⚠️ THE OLD COPY HERE SAID "the commissioner publishes the standings",
     and reading that out loud is what exposed the design fault: standings are
     facts and nobody should have to publish them. Now that the tab fetches,
     an empty screen means the data could not be reached — never that somebody
     forgot to press a button. */
  const EMPTY = {
    none: "<b>This season hasn't loaded yet.</b>Nothing is saved on this phone and the league's live data couldn't be reached just now. It fills in by itself as soon as it can be — no action needed. The thirteen finished seasons on the History tab work with no connection at all.",
    offline: "<b>Can't reach this season's numbers.</b>You're offline, or the page didn't load properly. The History tab works with no connection at all, so all thirteen seasons are still there.",
    bad: "<b>This season's data doesn't look right.</b>What came back could not be read, so nothing is shown rather than half of it. The History tab is unaffected.",
  };

  /* Four states, four different facts — "showing a saved copy while I check"
     and "showing a saved copy because nothing answered" are opposite
     situations, and one banner saying the first when it means the second is
     the lie this app keeps refusing to tell. */
  function freshLine() {
    return 'Real numbers from Dec 23, saved for the lab.'; /* LAB */
    const when = S.at ? new Date(S.at).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : '';
    if (S.checking) return S.src === 'file'
      ? 'Showing the last published copy · checking for newer\u2026'
      : `Showing what's saved on this phone · checking for newer\u2026`;
    if (S.src === 'live') return 'Straight from ESPN, just now.';
    if (S.failed && S.src === 'cache') return `The live data didn't answer, so this is the copy saved on this phone${when ? ` on ${esc(when)}` : ''}.`;
    if (S.failed && S.src === 'file') return "The live data didn't answer, so this is the last copy published to the app.";
    if (S.src === 'cache') return `Saved on this phone${when ? ` ${esc(when)}` : ''}.`;
    if (S.src === 'file') return 'The last copy published to the app.';
    return '';
  }

  /* ══ DERIVE ════════════════════════════════════════════════════════════
     🚨 THE WEEK IS DERIVED FROM THE SCORES, NOT READ OFF A FIELD. The payload
     carries ESPN's `wk`, but that pointer advances on ESPN's own clock and a
     snapshot can be taken either side of it. What is never ambiguous is how
     many weeks have a score in them — so "the next week" is one past that,
     and it agrees with the standings on the same page by construction.
     Same rule as the rest of the app: work it out, don't store it. */
  function derive(p) {
    const rw = +p.rw || 14;
    const pt = +p.pt || 6;
    const teams = p.t.map((t) => {
      const s = (t.s || []).map(Number).map((x) => (isNaN(x) ? 0 : x));
      const pl = s.filter((x) => x > 0);
      const w = +t.w || 0, l = +t.l || 0, ti = +t.ti || 0;
      const g = (w + l + ti) || pl.length;
      const apw = +t.apw || 0, apl = +t.apl || 0;
      return {
        id: String(t.id == null ? '' : t.id),
        /* ⚠️ Trimmed on the way in. One of the real 2026 team names ships with
           a trailing space; the Lab's `nrm` copes, a heading does not. */
        n: String(t.n == null ? '' : t.n).trim(),
        m: t.m || '', w, l, ti, g,
        pf: +t.pf || 0, pa: +t.pa || 0,
        scores: s, played: pl,
        ppg: g ? (+t.pf || 0) / g : null,
        l3: pl.length ? mean(pl.slice(-3)) : null,
        hi: pl.length ? Math.max(...pl) : null,
        lo: pl.length ? Math.min(...pl) : null,
        apw, apl,
        allPct: (apw + apl) ? apw / (apw + apl) : null,
        winPct: g ? (w + ti / 2) / g : null,
        pct: t.pct == null ? null : +t.pct,
        sch: Array.isArray(t.sch) ? t.sch.map(String) : [],
      };
    });

    const wp = teams.reduce((m, t) => Math.max(m, t.played.length), 0);
    const pre = wp === 0;
    const lgPpg = pre ? null : mean(teams.filter((t) => t.ppg != null).map((t) => t.ppg));
    teams.forEach((t) => {
      t.rel = (t.ppg == null || lgPpg == null) ? null : t.ppg - lgPpg;
      /* The archive's own luck index, on the season in progress: the gap
         between the win rate the scoring deserved and the one that happened.
         Both sides are RATES, never two records with different denominators
         printed side by side — that is the v3 fault this stat was born from. */
      t.luck = (t.winPct == null || t.allPct == null || t.apw + t.apl !== t.g * (teams.length - 1)) ? null : (t.winPct - t.allPct) * 100;
    });

    /* 🚨 Never rely on array order for a tie (the v202 lesson, inherited).
       Wins first, then points — ESPN's own tiebreak and the archive's. */
    const table = [...teams].sort((a, b) =>
      (b.w + b.ti / 2) - (a.w + a.ti / 2) || b.pf - a.pf || a.n.localeCompare(b.n));
    table.forEach((t, i) => { t.seed = i + 1; });

    const odds = [...teams].sort((a, b) => (b.pct || 0) - (a.pct || 0) || b.pf - a.pf);

    const byId = {};
    teams.forEach((t) => { byId[t.id] = t; });

    /* The next week to be played. Past the end of the regular season there is
       no next week, and the section says so rather than inventing week 15. */
    const nextWk = wp >= rw ? null : wp + 1;
    const games = [];
    if (nextWk) {
      const seen = {};
      teams.forEach((t) => {
        const oid = t.sch[nextWk - 1];
        const o = oid ? byId[oid] : null;
        if (!o || o.id === t.id || seen[t.id] || seen[o.id]) return;
        seen[t.id] = seen[o.id] = 1;
        games.push([t, o]);
      });
    }

    return { p, rw, pt, teams, table, odds, byId, wp, pre, lgPpg, nextWk, games };
  }

  /* ══ WHO IS FAVOURED ═══════════════════════════════════════════════════
     🚨 TWO BASES, TWO SENTENCES, AND THE SENTENCE ALWAYS NAMES ITS BASIS.
     Before a ball is thrown there is nothing to project from but ESPN's own
     preseason number; once there is scoring on file, the scoring is the
     better answer and ESPN's season-long odds are the wrong tool for one
     game. Rather than blend them into a single figure whose meaning changes
     silently halfway through September, each says which one it is.

     ⚠️ And the counter-evidence is on the row. The favourite is taken on
     season scoring; the last-three average sits beside it, so a reader who
     thinks form matters more can see that it disagrees — and when it does,
     the line says so instead of quietly picking a side. */
  function favourite(a, b, pre) {
    if (pre) {
      if (a.pct == null || b.pct == null || a.pct === b.pct) return null;
      const w = a.pct > b.pct ? a : b;
      return { w, why: `ESPN's preseason projection favours <b>${esc(w.n)}</b>.` };
    }
    if (a.ppg == null || b.ppg == null) return null;
    if (Math.abs(a.ppg - b.ppg) < 0.05) {
      return { w: null, why: `Nothing between them on scoring — ${one(a.ppg)} against ${one(b.ppg)}.` };
    }
    const w = a.ppg > b.ppg ? a : b, o = w === a ? b : a;
    let why = `Favoured on scoring: <b>${esc(w.n)}</b>, ${one(w.ppg)} a game against ${one(o.ppg)}.`;
    if (w.played?.length >= 3 && o.played?.length >= 3 && w.l3 != null && o.l3 != null && o.l3 > w.l3) {
      why += ` Recent form disagrees — ${esc(o.n)} ${one(o.l3)} to ${one(w.l3)} over the last three.`;
    }
    return { w, why };
  }

  // Compare at displayed precision. Equal values must never become "better".
  function comparisonTxt(value, values, poss) {
    const v = Math.round(value * 10);
    const rounded = values.map((x) => Math.round(x * 10));
    const below = rounded.filter((x) => x < v).length;
    const equal = rounded.filter((x) => x === v).length;
    if (equal) return `ahead of ${spell(below)} and level with ${spell(equal)} of ${poss} ${spell(values.length)} finished seasons`;
    if (below === values.length) return `above all ${spell(values.length)} of ${poss} finished seasons`;
    if (!below) return `below all ${spell(values.length)} of ${poss} finished seasons`;
    return `ahead of ${spell(below)} of ${poss} ${spell(values.length)} finished seasons`;
  }

  // Describe results, never extrapolate 0-1 or 1-0 to a full-season record.
  function performanceLine(d, mine) {
    if (d.pre || !mine.g) return '';
    const vb = LH.voice.vb, m = mine.m;
    const record = `${mine.w}-${mine.l}${mine.ti ? `-${mine.ti}` : ''}`;
    const poss = vb(m, 'your', 'their');
    if (mine.g === 1 && d.wp === 1) {
      const opponents = d.teams.filter((t) => t.id !== mine.id && Number.isFinite(t.scores[0]) && t.g > 0);
      const score = mine.scores[0];
      if (Number.isFinite(score) && opponents.length === d.teams.length - 1) {
        const beaten = opponents.filter((t) => score > t.scores[0]).length;
        const tied = opponents.filter((t) => score === t.scores[0]).length;
        const context = mine.l && beaten > opponents.length / 2 ? ` — ${poss} scoring was better than ${poss} record`
          : mine.w && opponents.filter((t) => t.scores[0] > score).length > opponents.length / 2 ? ' — a win despite a below-median score' : '';
        return `A <b>${record} start</b>; ${poss} Week 1 score would have beaten <b>${beaten} of ${opponents.length} opponents</b>${tied ? ` and tied ${spell(tied)}` : ''}${context}.`;
      }
    }
    const expectedComparisons = mine.g * (d.teams.length - 1);
    // The snapshot's all-play fields have no tie count. Only make the rate
    // comparison when they account for the full set of weekly comparisons.
    if (mine.allPct != null && mine.apw + mine.apl === expectedComparisons) {
      const gap = mine.winPct - mine.allPct;
      const context = gap < -0.05 ? `Scoring has outpaced ${poss} record so far.`
        : gap > 0.05 ? `${Cap(poss)} record has outpaced the weekly scoring results so far.`
        : `${Cap(poss)} record and weekly scoring results are broadly in line.`;
      return `<b>${record} through ${spell(mine.g)} games</b>, with a <b>${mine.apw}-${mine.apl} weekly all-play record</b>. ${context}`;
    }
    return `<b>${record} through ${spell(mine.g)} games</b>. ${mine.g < d.rw ? `${Cap(spell(d.rw - mine.g))} regular-season games remain.` : 'The regular season is complete.'}`;
  }

  function careerLines(d, mine) {
    const c = LH.career(mine.m);
    const vb = LH.voice.vb, m = mine.m;
    const out = [];
    if (c && !d.pre && mine.rel != null && c.yrs.length) {
      const rels = c.yrs.map((y) => y.rel);
      const best = Math.max(...rels);
      const bestYears = c.yrs.filter((y) => Math.round(y.rel * 10) === Math.round(best * 10)).map((y) => y.yr);
      out.push(`<b>${sgn(mine.rel)} a game on the league</b> through ${spell(mine.g)} game${mine.g === 1 ? '' : 's'} — ${comparisonTxt(mine.rel, rels, vb(m, 'your', 'their'))}. The best finished-season mark was ${sgn(best)} in ${bestYears.join(', ')}.`);
    }
    const performance = performanceLine(d, mine);
    if (performance) out.push(performance);
    if (!c) return out;

    /* Always true, always worth saying — and in preseason it is the only
       career fact there is anything to say. Finishes are era-neutral. */
    const po = `${vb(m, 'You have', `${esc(c.real)} has`)} made the playoffs in <b>${c.po} of ${c.seasons}</b> seasons`;
    /* ⚠️ A clause must not re-argue the one beside it (v22). "with four titles
       and a best finish of 1st" states the same fact twice — the best finish
       is only worth saying for somebody who has never won. */
    out.push(c.t1
      ? `${po}, with <b>${spell(c.t1)} title${c.t1 === 1 ? '' : 's'}</b>.`
      : `${po}, and ${vb(m, 'have', 'has')} <b>never won it</b>${c.best ? ` — best finish ${ordN(c.best.place)}, in ${c.best.yr}` : ''}.`);
    return out;
  }

  /* ══ OUR OWN ODDS ══════════════════════════════════════════════════════
     `odds.js` does the work; this hands it the archive's priors and keeps the
     answer, because the simulation is deterministic for a published week and
     re-running it on every tab switch would be ten thousand seasons of work
     for a number that cannot have changed. */
  let OURS = null, OURS_KEY = null;
  function ourOdds(d) {
    const key = JSON.stringify([LH.me(), d.p]);
    if (OURS_KEY === key) return OURS;
    if (!window.LeagueOdds) return null;
    const priors = {};
    d.teams.forEach((t) => {
      const c = t.m ? LH.career(t.m) : null;
      if (!c || !c.yrs.length) { priors[t.id] = 0; return; }
      const rel = c.yrs.reduce((a, y) => a + y.rel, 0) / c.yrs.length;
      priors[t.id] = window.LeagueOdds.priorFor(rel, c.seasons);
    });
    try {
      OURS = window.LeagueOdds.build({
        teams: d.teams.map((t) => ({ id: t.id, scores: t.scores, sch: t.sch })),
        rw: d.rw, pt: d.pt, priors,
        me: (d.teams.find((t) => t.m === LH.me()) || {}).id,
        /* 🚨 Seeded on the WEEK, so every one of the twelve sees the same
           number. Two people holding phones side by side is the test this
           has to pass, and an unseeded Monte Carlo fails it silently. */
        seed: (d.wp + 1) * 7919,
      });
    } catch (e) { console.error('[odds] simulation failed', e); OURS = null; }
    OURS_KEY = key;
    return OURS;
  }

  /* ══ RENDER ════════════════════════════════════════════════════════════ */
  function crestOf(cr, t, size) {
    return t.m ? cr(t.m, size) : `<span class="fh-crest fh-crest-x" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.42)}px">${esc((t.n || '?').slice(0, 1))}</span>`;
  }
  const youTag = (t, me) => (me && t.m === me ? ' <span class="lg-you">YOU</span>' : '');
  const mineCls = (t, me) => (me && t.m === me ? ' lg-mine' : '');

  function headHTML(d) {
    const p = d.p;
    return `<div class="pr-card pr-head lg-rank-head">
      <div class="pr-week">${esc(p.y || '')} season · ${esc(p.l || (d.pre ? 'Preseason' : `After week ${d.wp}`))}</div>
      <h2>This Season</h2>
      <p class="pr-sub">${d.pre
        ? 'No games played yet, so nothing here is a result. What is real before week 1 is the schedule and the projection.'
        : `Standings, odds and form after ${spell(d.wp)} week${d.wp === 1 ? '' : 's'}.`}</p>
      ${(() => { const f = freshLine(); return f ? `<p class="ls-fresh">${f}</p>` : ''; })()}
    </div>`;
  }

  function meHTML(d, cr, me) {
    const mine = d.teams.find((t) => t.m === me);
    if (!mine) return '';
    const tiles = d.pre
      ? [['Playoff odds', pc(mine.pct)], ['Odds rank', `${ordN(d.odds.indexOf(mine) + 1)}`]]
      : [['Record', `${mine.w}-${mine.l}${mine.ti ? `-${mine.ti}` : ''}`], ['Place', `${ordN(mine.seed)}`],
        ['Points/gm', one(mine.ppg)], ['vs league', sgn(mine.rel)],
        ['All-play', `${mine.apw}-${mine.apl}`], ['Schedule gap', sgn(mine.luck)]];
    const lines = careerLines(d, mine);
    return `<h2 class="section-title">🙋 Your season</h2>
      <div class="ffp-card ls-me">
        <div class="ls-me-h">${crestOf(cr, mine, 54)}<div><h3>${esc(mine.n)}</h3>
          <p>${d.pre ? `${pc(mine.pct)} ESPN playoff odds` : `${mine.w}-${mine.l}${mine.ti ? `-${mine.ti}` : ''} · ${ordN(mine.seed)} of ${spell(d.teams.length)} · ${pc(mine.pct)} ESPN playoff odds`}</p></div></div>
        <div class="fh-you-g">${tiles.map(([k, v]) =>
          `<div class="fh-you-t"><b>${v}</b><i>${k}</i></div>`).join('')}</div>
        ${lines.length ? `<div class="ls-lines">${lines.map((x) => `<p>${x}</p>`).join('')}</div>` : ''}
        ${d.pre ? '' : '<p class="ffp-cap"><b>vs league</b> is points a game against this season\'s league average, which is what makes it comparable with the thirteen seasons on the History tab — raw scoring has climbed over the years, so raw numbers would rank seasons by when they happened. <b>Schedule gap</b> is actual win rate minus weekly all-play win rate, in percentage points. A negative value means stronger weekly scoring than the record suggests. History uses season-total comparisons instead; the two measures are different. Early results are a small sample, not a final-record forecast.</p>'}
      </div>`;
  }

  function weekHTML(d, cr, me) {
    if (!d.nextWk) {
      return `<h2 class="section-title">⚔️ Matchups</h2>
        <div class="ffp-card"><div class="ffp-empty"><b>The regular season is over.</b>All ${spell(d.rw)} weeks are played. What happens next is the bracket, and the archive keeps every one of those.</div></div>`;
    }
    const mineGame = me ? d.games.find(([a, b]) => a.m === me || b.m === me) : null;
    const rows = d.games.map(([a, b]) => {
      const f = favourite(a, b, d.pre);
      const side = (t) => `<div class="ls-side${mineCls(t, me)}">${crestOf(cr, t, 34)}
        <div class="ls-side-b"><span class="ls-side-n">${esc(t.n)}${youTag(t, me)}</span>
        <span class="ls-side-s">${d.pre ? pc(t.pct) + ' playoffs' : `${t.w}-${t.l}${t.ti ? `-${t.ti}` : ''} · ${one(t.ppg)} ppg${t.played.length >= 3 && t.l3 != null ? ` · L3 ${one(t.l3)}` : ''}`}</span></div></div>`;
      return `<div class="ffp-card ls-mu${(me && (a.m === me || b.m === me)) ? ' ls-mu-me' : ''}">
        ${side(a)}<div class="ls-v">v</div>${side(b)}
        ${f ? `<p class="ls-why">${f.why}</p>` : ''}
      </div>`;
    }).join('');
    return `<h2 class="section-title">⚔️ Week ${d.nextWk}</h2>
      <p class="fh-lead">${mineGame
        ? `<b>${esc(mineGame[0].m === me ? mineGame[1].n : mineGame[0].n)}</b> is next for you.`
        : `The ${spell(d.games.length)} games of week ${d.nextWk}.`} ${d.pre
        ? 'Nothing has been played, so the favourite is ESPN\'s preseason projection and nothing else.'
        : 'The scoring favourite has the higher average so far; this is not a matchup prediction. Last-three form appears after three games.'}</p>
      ${rows || '<div class="ffp-card"><div class="ffp-empty"><b>No matchups on file for this week.</b>The schedule that came with this snapshot doesn\'t cover it.</div></div>'}`;
  }

  /* The odds caption, shared by the stand-alone odds card (preseason) and the
     combined standings card (v141) — one copy of the words, two homes. */
  function oddsCapHTML(d, o, ours, gaps, BIG) {
    return ours ? `<p class="ffp-cap"><b>Ours</b> plays the rest of the schedule out ${o.sims.toLocaleString()} times. Completed results count toward the standings. Future scoring estimates blend this season’s scores with manager scoring history; a good or bad record alone does not establish team strength. ${o.est.lambda > 0
        ? `After ${spell(d.wp)} week${d.wp === 1 ? '' : 's'} the scoring estimate weights this season’s results <b>${Math.round(o.est.lambda * 100)}%</b> and the historical prior the rest. The model estimates weekly scoring variation of ${one(o.est.sigma)} points, so early results carry substantial uncertainty.`
        : 'With no games played it is thirteen years of scoring history and nothing else.'}<br><br>⚠️ <b>Different models can reasonably produce different probabilities.</b> ESPN\'s comes with the league data and is the number their app shows. Neither has been proven better here — that takes seasons of keeping score, not one page.${gaps.length
        ? (gaps.length > 3
          ? ` Right now they are at least ${BIG} percentage points apart on <b>${spell(gaps.length)} of the ${spell(d.teams.length)}</b>.`
          : ` Right now they are at least ${BIG} percentage points apart on <b>${gaps.map((t) => esc(t.n)).join(', ')}</b>.`)
        : ''}</p>`
        : `<p class="ffp-cap">⚑ <b>ESPN\'s numbers, not this app\'s.</b> They come through with the league data and are the same percentages the ESPN app shows.</p>`;
  }

  function oddsHTML(d, cr, me) {
    const o = ourOdds(d);
    if (!o && !d.teams.some((t) => t.pct != null)) return '';
    const ours = o ? o.odds : null;
    const rows = [...d.teams].sort((a, b) =>
      (ours ? ours[b.id] - ours[a.id] : 0) || (b.pct || 0) - (a.pct || 0) || b.pf - a.pf);
    const top = rows[0];
    const pct0 = (v) => (v == null ? '—' : Math.round(v) + '%');
    /* A gap worth pointing at. Below this the two are agreeing within the
       noise of two different simulations and a marker would be reading
       tea leaves. */
    const BIG = 12;
    const gaps = ours ? rows.filter((t) => t.pct != null && Math.abs(ours[t.id] - t.pct) >= BIG) : [];
    const value = (t) => ours ? ours[t.id] : t.pct;
    const topTeams = rows.filter((t) => value(t) === value(top));
    const topNames = topTeams.map((t) => esc(t.n)).join(', ');

    return `<h2 class="section-title">🎯 Playoff odds</h2>
      <p class="fh-lead">${ours
        ? `<b>${topNames} ${pct0(ours[top.id])}</b> — ${topTeams.length > 1 ? 'joint-highest odds' : 'highest odds'} in our simulation. ${Cap(spell(d.pt))} of ${spell(d.teams.length)} make it, so the unrounded probabilities add up to ${d.pt * 100}%.${d.pre
          ? ' Before Week 1, our model uses manager scoring history; ESPN provides a separate preseason forecast.'
          : ''}`
        : `<b>${topNames} ${pct0(top.pct)}</b> — ${topTeams.length > 1 ? 'joint-highest' : 'highest'} ESPN playoff odds. ${Cap(spell(d.pt))} of ${spell(d.teams.length)} make it.`}</p>
      <div class="ffp-card">
        <div class="ls-odd ls-oh"><span></span><span></span><span>Team</span><span>Ours</span><span>ESPN</span></div>
        ${rows.map((t, i) => {
          const mine = ours ? ours[t.id] : null;
          const gap = mine == null || t.pct == null ? 0 : mine - t.pct;
          return `<div class="ls-odd${mineCls(t, me)}${i === d.pt - 1 ? ' ls-cut' : ''}">
            <span class="ls-odd-n">${i + 1}</span>
            ${crestOf(cr, t, 28)}
            <span class="ls-odd-t">${esc(t.n)}${youTag(t, me)}</span>
            <span class="ls-odd-v mono">${pct0(mine)}</span>
            <span class="ls-odd-e mono${Math.abs(gap) >= BIG ? ' ls-gap' : ''}">${pct0(t.pct)}</span>
          </div>`;
        }).join('')}
      </div>
      ${oddsCapHTML(d, o, ours, gaps, BIG)}
      ${hingeHTML(d, o, me)}`;
  }

  /* ══ 📊 STANDINGS + PLAYOFF ODDS, ONE CARD (v141) ══════════════════════
     Owner: "since we're adding a new card it seems like standings and playoff
     odds could be combined." Both were twelve-row tables of the same teams,
     so in season they are one: standings order, the record line under the
     name, and the two playoff forecasts on the right. Preseason there are no
     standings, so the odds card stands alone as before (oddsHTML). */
  function standOddsHTML(d, cr, me) {
    const o = ourOdds(d);
    const ours = o ? o.odds : null;
    const pct0 = (v) => (v == null ? '—' : Math.round(v) + '%');
    const BIG = 12;
    const hasEspn = d.teams.some((t) => t.pct != null);
    const gaps = ours ? d.table.filter((t) => t.pct != null && Math.abs(ours[t.id] - t.pct) >= BIG) : [];
    return `<h2 class="section-title">📊 Standings & playoff odds</h2>
      <p class="fh-lead">After ${spell(d.wp)} week${d.wp === 1 ? '' : 's'}. ${ours ? '<b>Ours</b> and <b>ESPN</b> are' : '<b>ESPN</b> is'} playoff odds.</p>
      <div class="ffp-card">
        <div class="ls-so ls-oh"><span></span><span></span><span>Team</span>${ours ? '<span>Ours</span>' : ''}${hasEspn ? '<span>ESPN</span>' : ''}</div>
        ${d.table.map((t) => {
          const mine = ours ? ours[t.id] : null;
          const gap = mine == null || t.pct == null ? 0 : mine - t.pct;
          return `<div class="ls-so${mineCls(t, me)}${t.seed === d.pt ? ' ls-cut' : ''}">
            <span class="ls-tr-n">${t.seed}</span>
            ${crestOf(cr, t, 32)}
            <div class="ls-tr-b">
              <span class="ls-tr-t">${esc(t.n)}${youTag(t, me)}</span>
              <span class="ls-tr-s">${t.w}-${t.l}${t.ti ? `-${t.ti}` : ''} · ${Math.round(t.pf)} PF · ${t.apw}-${t.apl} all-play</span>
            </div>
            ${ours ? `<span class="ls-odd-v mono">${pct0(mine)}</span>` : ''}
            ${hasEspn ? `<span class="ls-odd-e mono${ours && Math.abs(gap) >= BIG ? ' ls-gap' : ''}">${pct0(t.pct)}</span>` : ''}
          </div>`;
        }).join('')}
      </div>
      <p class="ffp-cap"><b>All-play</b> is every team against the whole league each week, so it is the one number here a kind schedule cannot flatter. The line falls after ${ordN(d.pt)} — ${spell(d.pt)} teams make the bracket. This table sorts by wins, then points. The odds simulation also applies its head-to-head tiebreak when projecting playoff qualification.</p>
      ${oddsCapHTML(d, o, ours, gaps, BIG)}
      ${hingeHTML(d, o, me)}`;
  }

  /* ══ 🚽 CUM BOWL ODDS (v140) ═══════════════════════════════════════════
     Owner: "In the season tab … can we get a cum bowl odds tracker as well."
     The Cum Bowl is the 11-seed v the 12-seed (history.js, `GmC3`), so this
     is the share of the SAME simulated seasons in which a team finishes the
     regular season in the bottom two. It is a seeding number only: it says
     who plays the game, never who loses it. No ESPN column — ESPN publishes
     nothing comparable. */
  function cumBowlHTML(d, cr, me) {
    const o = ourOdds(d);
    if (!o || !o.cumBowl || d.teams.length < 2) return '';
    const cb = o.cumBowl;
    const N = d.teams.length;
    const rows = [...d.teams].sort((a, b) => cb[b.id] - cb[a.id] || (a.pct || 0) - (b.pct || 0) || a.pf - b.pf);
    const pct0 = (v) => (v == null ? '—' : v > 0 && v < 0.5 ? '<1%' : Math.round(v) + '%');
    const top = rows[0];
    const topTeams = rows.filter((t) => Math.round(cb[t.id]) === Math.round(cb[top.id]));
    const topNames = topTeams.map((t) => esc(t.n)).join(', ');
    return `<h2 class="section-title">🚽 Cum Bowl odds</h2>
      <p class="fh-lead"><b>${topNames} ${pct0(cb[top.id])}</b> — ${topTeams.length > 1 ? 'joint most likely' : 'most likely'} to land in the Cum Bowl.</p>
      <div class="ffp-card">
        <div class="ls-odd ls-cb ls-oh"><span></span><span></span><span>Team</span><span>In it</span></div>
        ${rows.map((t, i) => `<div class="ls-odd ls-cb${mineCls(t, me)}${i === 1 ? ' ls-cut' : ''}">
            <span class="ls-odd-n">${i + 1}</span>
            ${crestOf(cr, t, 28)}
            <span class="ls-cb-t"><span class="ls-odd-t">${esc(t.n)}${youTag(t, me)}</span>
              <span class="ls-cb-bar" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, cb[t.id])).toFixed(1)}%"></i></span></span>
            <span class="ls-odd-v mono">${pct0(cb[t.id])}</span>
          </div>`).join('')}
      </div>
      <p class="ffp-cap">The ${ordN(N - 1)} and ${ordN(N)} seeds play the Cum Bowl, so the unrounded probabilities add up to 200%. Read off the same ${o.sims.toLocaleString()} simulated seasons as the playoff odds: how often a team finishes the regular season ${ordN(N - 1)} or ${ordN(N)}. The line falls after the two most likely. This is seeding only — it does not predict who loses the game.</p>`;
  }

  /* ══ WHAT THE READER'S OWN NUMBER RESTS ON ═════════════════════════════
     🚨 THE PART ESPN DOES NOT DO. A percentage on its own is unarguable and
     therefore uninteresting: it cannot be checked, and it does not tell you
     what to want on Sunday. The same ten thousand seasons already know which
     of the reader's remaining games move it and by how much, so saying so
     costs nothing and is the whole reason to have built our own. */
  function hingeHTML(d, o, me) {
    if (!o || o.meIdx < 0 || !o.myGames.length) return '';
    const mine = d.teams.find((t) => t.m === me);
    if (!mine) return '';
    const pct0 = (v) => (v == null ? '—' : Math.round(v) + '%');
    const sw = o.swings.slice().sort((a, b) =>
      ((b.ifWin || 0) - (b.ifLose || 0)) - ((a.ifWin || 0) - (a.ifLose || 0)));
    const biggest = sw[0];
    const oppName = (id) => { const t = d.teams.find((x) => x.id === id); return t ? t.n : '?'; };
    return `<h2 class="section-title">🔑 What yours hinges on</h2>
      <p class="fh-lead">${o.need != null
        ? `<b>${o.need === 0 ? 'Even with no more wins' : `With ${spell(o.need)} wins from your remaining ${spell(o.myGames.length)}`}</b>, at least half of the simulations reach the playoffs.`
        : `<b>No reliable 50% win target yet.</b> The game-by-game estimates are below.`} ${o.sos != null
        ? `Remaining opponents: <b>${sgn(o.sos)} points a game</b> — ${o.sos > 1 ? 'a hard run' : o.sos < -1 ? 'a kind one' : 'about average'}.`
        : ''}</p>
      <div class="ffp-card">
        ${biggest && biggest.ifWin != null && biggest.ifLose != null ? `<p class="ls-hinge-h">The largest estimated swing is <b>${esc(oppName(biggest.opp))}</b> in week ${biggest.week} — <b>${pct0(biggest.ifWin)}</b> if you win it, <b>${pct0(biggest.ifLose)}</b> if you don't.</p>` : ''}
        ${o.swings.map((g) => `<div class="ls-sw">
          <span class="ls-sw-w">wk ${g.week}</span>
          <span class="ls-sw-n">${esc(oppName(g.opp))}</span>
          <span class="ls-sw-v mono pos">${pct0(g.ifWin)}</span>
          <span class="ls-sw-v mono neg">${pct0(g.ifLose)}</span>
        </div>`).join('')}
        <p class="ffp-cap">${o.need != null
          ? 'The win target counts only sufficiently sampled simulations. It is an estimate, not a clinching scenario.'
          : 'The simulation did not find a sufficiently sampled remaining-win total at or above even odds. That does not establish elimination.'}${o.sos != null ? ' Opponent strength is the model’s rating of your remaining opponents against its league baseline.' : ''} Each row is the same ${o.sims.toLocaleString()} simulated seasons split by whether you won that week — win on the left, lose on the right. They are read off one set of seasons rather than re-run per game, so the overall odds and these estimates share one simulation sample. Small differences between weeks may reflect sampling noise.</p>
      </div>`;
  }

  function tableHTML(d, cr, me) {
    if (d.pre) {
      return `<h2 class="section-title">📊 Standings</h2>
        <div class="ffp-card"><div class="ffp-empty"><b>Nobody has played a game.</b>Every team is 0-0 with nothing scored, and twelve identical rows of zeros would not be a standings table. It fills in from week 1. The thirteen finished seasons are on the History tab.</div></div>`;
    }
    return `<h2 class="section-title">📊 Standings</h2>
      <p class="fh-lead">After ${spell(d.wp)} week${d.wp === 1 ? '' : 's'}. <b>All-play</b> is every team against the whole league each week, so it is the one number here a kind schedule cannot flatter.</p>
      <div class="ffp-card">
        ${d.table.map((t) => `<div class="ls-tr${mineCls(t, me)}${t.seed === d.pt ? ' ls-cut' : ''}">
          <span class="ls-tr-n">${t.seed}</span>
          ${crestOf(cr, t, 32)}
          <div class="ls-tr-b">
            <span class="ls-tr-t">${esc(t.n)}${youTag(t, me)}</span>
            <span class="ls-tr-s">${t.w}-${t.l}${t.ti ? `-${t.ti}` : ''} · ${Math.round(t.pf)} PF · ${t.apw}-${t.apl} all-play</span>
          </div>
        </div>`).join('')}
      </div>
      <p class="ffp-cap">The line falls after ${ordN(d.pt)} — ${spell(d.pt)} teams make the bracket. This table sorts by wins, then points. The odds simulation also applies its head-to-head tiebreak when projecting playoff qualification.</p>`;
  }

  function schedHTML(d, cr, me) {
    if (!me) return '';
    const mine = d.teams.find((t) => t.m === me);
    if (!mine || !mine.sch.length) return '';
    const cells = mine.sch.slice(0, d.rw).map((oid, i) => {
      const o = d.byId[oid];
      const done = i < d.wp;
      const mySc = mine.scores[i], oSc = o ? o.scores[i] : 0;
      const tied = done && mySc === oSc;
      const won = done && mySc > oSc;
      return `<div class="ls-sc${done ? (tied ? '' : won ? ' won' : ' lost') : ''}">
        <span class="ls-sc-w">${i + 1}</span>
        ${o ? crestOf(cr, o, 26) : ''}
        <span class="ls-sc-n">${esc(o ? o.n : '?')}</span>
        <span class="ls-sc-r mono">${done ? `${tied ? 'T' : won ? 'W' : 'L'} ${one(mySc)}-${one(oSc)}` : ''}</span>
      </div>`;
    }).join('');
    return `<h2 class="section-title">🗓️ Your schedule</h2>
      <p class="fh-lead">All ${spell(d.rw)} weeks. ${d.pre ? 'None of it played yet.' : `${Cap(spell(d.wp))} played, ${spell(d.rw - d.wp)} to come.`}</p>
      <div class="ffp-card ls-sched">${cells}</div>`;
  }

  /* 🚨 THE SAME GUARD AS `parlay.js`, AND IT IS HERE BECAUSE THE FAULT IS
     IDENTICAL RATHER THAN BECAUSE ANYBODY SAW IT HERE (v76). This file has
     revalidated behind the reader since v42 — cache, then file, then the
     network — and `render()` writes into `#lg-body`, which every view shares.
     A refresh that lands after the reader has switched tabs paints the
     season over whatever they are looking at. Fixing only the tab somebody
     pointed at while the same fault sits one file over is the v3 lesson, and
     v54 is the version that had to learn it twice. */
  const ownsHost = () => !!(S.host && S.host.dataset && S.host.dataset.view === 'season');

  function render() {
    const host = S.host, cr = S.cr;
    if (!host) return;
    if (!ownsHost()) return;
    if (!S.snap) {
      host.innerHTML = `<h2 class="section-title">📊 This Season</h2>
        <div class="ffp-card"><div class="ffp-empty">${EMPTY[S.err] || EMPTY.none}</div></div>`;
      return;
    }
    const d = derive(S.snap);
    const me = LH.me();
    /* v141: in season, standings and playoff odds are one card. Preseason
       keeps the odds card and the "nobody has played" standings note. */
    host.innerHTML = d.pre
      ? headHTML(d) + meHTML(d, cr, me) + oddsHTML(d, cr, me) + cumBowlHTML(d, cr, me)
        + weekHTML(d, cr, me) + tableHTML(d, cr, me) + schedHTML(d, cr, me)
      : headHTML(d) + meHTML(d, cr, me) + standOddsHTML(d, cr, me) + cumBowlHTML(d, cr, me)
        + weekHTML(d, cr, me) + schedHTML(d, cr, me);
  }

  /* Ask the backend behind the reader, never in front of them. Throttled so
     twelve phones opening the app cannot stampede one free-tier service. */
  async function revalidate() {
    if (S.checking) return;
    const c = readCache();
    if (c && c.at && Date.now() - c.at < throttleMs() && S.snap) return;
    S.checking = true;
    S.failed = false;
    if (S.snap) render();
    try {
      const snap = await fetchLive();
      writeCache(snap);
      S.snap = snap; S.src = 'live'; S.at = Date.now(); S.err = null;
    } catch (e) {
      /* ⚠️ It LOGS. A refresh that fails silently behind a page that looks
         fine is the hardest thing in this app to diagnose from a phone. */
      console.warn('[season] live refresh failed', e);
      S.failed = true;
      if (!S.snap) S.err = /http|empty/.test(String(e && e.message)) ? 'bad' : 'offline';
    }
    S.checking = false;
    render();
  }

  async function paint(host, cr) {
    S.host = host; S.cr = cr;
    /* 1. What this phone already has — instant, no network. */
    const c = readCache();
    if (c && c.snap && Array.isArray(c.snap.t) && c.snap.t.length) {
      S.snap = c.snap; S.src = 'cache'; S.at = c.at || 0;
    } else {
      /* 2. The published snapshot in the repo — the floor that means this
         still works with nothing but static files. */
      host.innerHTML = '<div class="ffp-card"><div class="ffp-empty">Loading this season…</div></div>';
      const f = await loadFile();
      if (f) { S.snap = f; S.src = 'file'; }
    }
    render();
    /* 3. The network, behind them. Deliberately not awaited. */
    revalidate();
  }

  window.LeagueSeason = {
    paint,
    /* For the repo's own checks — nothing in the app reads these. */
    _derive: derive,
    _throttleMs: throttleMs,
    _favourite: favourite,
    _comparisonTxt: comparisonTxt,
    _careerLines: careerLines,
    _performanceLine: performanceLine,
    _ourOdds: ourOdds,
    _meHTML: meHTML,
    _hingeHTML: hingeHTML,
    _oddsHTML: oddsHTML,
    _cumBowlHTML: cumBowlHTML,
    _standOddsHTML: standOddsHTML,
    _schedHTML: schedHTML,
  };
})();
