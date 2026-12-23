/* The pretend league service. It runs inside the page, before the app, and
   answers every request the app makes from lab data. Anything it does not know
   is refused, so the page never talks to the league or to anybody else.

   The rules are the live ones: lab-engine.js holds the live parlay modules and
   the live Oracle function, unedited. This file only supplies what they would
   normally get from outside: a database, a scoreboard and a clock. */
(function () {
  'use strict';
  const SEED = window.LAB_SEED, HOST = 'https://lab.invalid', YEAR = 2026, WEEK = SEED.season.week;
  const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
  const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
  const rules = () => window.LAB_ENGINE;   // the live modules, once they have loaded

  /* ══ STORAGE ═════════════════════════════════════════════════════════════
     Everything is saved under `lab:`, the app's own keys included, so the lab
     can never read or overwrite what the real app keeps on the same phone. A
     frame that blocks storage gets memory instead. */
  const PRE = 'lab:';
  let disk = null;
  try { const s = window.localStorage; s.setItem(PRE + 'probe', '1'); s.removeItem(PRE + 'probe'); disk = s; } catch (_) { /* blocked */ }
  const memory = new Map();
  const box = {
    getItem(k) { k = PRE + k; if (memory.has(k)) return memory.get(k); return disk ? disk.getItem(k) : null; },
    setItem(k, v) { k = PRE + k; v = String(v); memory.delete(k); try { if (disk) { disk.setItem(k, v); return; } } catch (_) { /* full */ } memory.set(k, v); },
    removeItem(k) { k = PRE + k; memory.delete(k); if (disk) disk.removeItem(k); },
    clear() { memory.clear(); if (disk) Object.keys(disk).filter((k) => k.startsWith(PRE)).forEach((k) => disk.removeItem(k)); },
    key(i) { return this.keys()[i] ?? null; },
    keys() { return [...new Set([...(disk ? Object.keys(disk) : []), ...memory.keys()])].filter((k) => k.startsWith(PRE)).map((k) => k.slice(PRE.length)); },
    get length() { return this.keys().length; },
  };
  Object.defineProperty(window, 'localStorage', { configurable: true, get: () => box });

  const fresh = () => ({ v: 1, organizer: false, key: '', hash: '', stage: 'before', mine: {}, sessions: {}, parlay: null, games: null, revision: 0, oracle: null, editors: [], rankings: null, edits: 0 });
  let db = fresh();
  try { const saved = JSON.parse(box.getItem('db')); if (saved && saved.v === 1) db = Object.assign(db, saved); } catch (_) { /* start clean */ }
  const save = () => box.setItem('db', JSON.stringify(db));

  /* ══ A CLOCK IN NEW YORK ═════════════════════════════════════════════════ */
  const NY = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const wall = (t) => { const p = Object.fromEntries(NY.formatToParts(new Date(t)).map((x) => [x.type, x.value])); return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute); };
  const newYork = (midnight, h, m) => { const want = midnight + h * HOUR + m * MIN, guess = want + 5 * HOUR; return guess + want - wall(guess); };
  /* 8:15 PM Eastern on the Thursday nearest after `t`. */
  function thursday(t) {
    const w = wall(t), midnight = w - (w % DAY), away = (4 - new Date(midnight).getUTCDay() + 7) % 7;
    const kick = newYork(midnight + away * DAY, 20, 15);
    return kick > t ? kick : newYork(midnight + (away + 7) * DAY, 20, 15);
  }
  const later = (thu, days, h, m) => { const w = wall(thu); return newYork(w - (w % DAY) + days * DAY, h, m); };
  const tidy = (t) => Math.ceil(t / (5 * MIN)) * 5 * MIN;

  /* ══ A MADE-UP SCOREBOARD ════════════════════════════════════════════════
     Written the way ESPN writes it, so the live code reads it as it reads the
     real one. A game is data (kickoff, prices, final score); what the board
     says about it depends only on the time. */
  const LENGTH = 195 * MIN;
  const over = (g, t) => t >= g.kick + LENGTH;
  const on = (g, t) => t >= g.kick && !over(g, t);
  const POINTS = [0, 3, 6, 7, 10, 13, 14, 16, 17, 20, 21, 23, 24, 27, 28];
  const part = (n, share) => POINTS.filter((p) => p <= n * share).pop() || 0;
  const clockOf = (share) => {
    if (share > .46 && share < .54) return 'Halftime';
    const quarter = Math.min(3, Math.floor((share < .5 ? share / .46 : (share - .54) / .46 + 1) * 2)), into = ((share < .5 ? share / .46 : (share - .54) / .46) * 2) % 1;
    const left = Math.max(1, Math.round((1 - into) * 900));
    return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} - ${['1st', '2nd', '3rd', '4th'][quarter]}`;
  };
  function event(g, t) {
    /* `ahead` keeps games that kicked off together from showing the same clock. */
    const state = over(g, t) ? 'post' : on(g, t) ? 'in' : 'pre', share = Math.min(.99, (t - g.kick) / LENGTH + (g.ahead || 0));
    const score = (n) => String(state === 'post' ? n : state === 'in' ? part(n, Math.min(1, share * 1.15)) : 0);
    const at = (line, odds) => ({ close: { ...(line === null ? {} : { line }), odds: String(odds) } }), signed = (n) => (n > 0 ? '+' : '') + n;
    return { id: g.id, date: new Date(g.kick).toISOString(), competitions: [{
      competitors: [{ homeAway: 'home', score: score(g.final[1]), team: { abbreviation: g.home } }, { homeAway: 'away', score: score(g.final[0]), team: { abbreviation: g.away } }],
      status: { type: { state, completed: state === 'post', name: { pre: 'STATUS_SCHEDULED', in: 'STATUS_IN_PROGRESS', post: 'STATUS_FINAL' }[state], shortDetail: { pre: 'Scheduled', in: clockOf(share), post: 'Final' }[state] } },
      odds: [{ provider: { name: 'DraftKings' },
        pointSpread: { away: at(signed(-g.line), g.vig[0]), home: at(signed(g.line), g.vig[1]) },
        total: { over: at('o' + g.total, g.vig[1]), under: at('u' + g.total, g.vig[0]) },
        moneyline: { away: at(null, signed(g.ml[0])), home: at(null, signed(g.ml[1])) } }],
    }] };
  }
  const VIG = [[-110, -110], [-105, -115], [-112, -108], [-108, -112]];
  const game = (id, [away, home, line, total, awayML, homeML], kick, i) => ({ id, away, home, line, total, ml: [awayML, homeML], vig: VIG[i % VIG.length], ahead: (i % 5) * .05, kick, final: null });

  /* A box score with one line in it: the player a prop names, and the number
     that makes it land or miss. The live parser and the live grader decide. */
  const STAT = { passYds: ['passing', 'passingYards'], passTd: ['passing', 'passingTouchdowns'], rushYds: ['rushing', 'rushingYards'], rushTd: ['rushing', 'rushingTouchdowns'], recYds: ['receiving', 'receivingYards'], recTd: ['receiving', 'receivingTouchdowns'], receptions: ['receiving', 'receptions'] };
  function boxscore(g, pick, want, t) {
    const X = rules()['props.mjs'], prop = X.parseProp(X.propText(pick)), done = over(g, t);
    if (!prop) return null;
    let stat = prop.stat || 'rushTd', n = want === 'hit' ? 1 : 0;
    if (prop.kind === 'ou' || prop.kind === 'threshold') {
      const step = Math.max(1, Math.round(prop.line * .14)), up = (want === 'hit') === (prop.side !== 'under');
      n = up ? Math.ceil(prop.line) + (prop.line < 3 ? 0 : step) : Math.max(0, Math.floor(prop.line) - step + (prop.line < 3 ? 1 : 0));
      if (prop.kind === 'threshold' && !up) n = Math.max(0, Math.ceil(prop.line) - step);
      if (!done) n = Math.round(n * .7);
    }
    const [group, key] = STAT[stat], scored = prop.kind === 'first_td' && want === 'hit';
    const payload = {
      boxscore: { players: [{ team: { abbreviation: g.home }, statistics: [{ name: group, keys: [key], athletes: [{ athlete: { id: 'lab-1', displayName: prop.player }, stats: [String(n)] }] }] }] },
      scoringPlays: prop.kind === 'first_td' ? [{ type: { text: 'Rushing Touchdown' }, athletesInvolved: [scored ? { id: 'lab-1', displayName: prop.player } : { id: 'lab-2', displayName: 'Another player' }] }] : [],
    };
    return X.parseBoxscore(payload, t, done);
  }

  /* The final score that gives a pick the result the lab wants, judged by the
     live `result()` rather than worked out here. */
  const FINALS = [[24, 20], [27, 17], [31, 28], [20, 17], [23, 16], [34, 24], [17, 13], [28, 21], [30, 27], [26, 23], [21, 14], [38, 31], [13, 10], [41, 20], [35, 10], [24, 3], [45, 38], [16, 14]].flatMap(([a, b]) => [[a, b], [b, a]]);
  function finalFor(g, pick, want, turn) {
    const D = rules()['domain.mjs'];
    const gives = ([a, h]) => D.result({ ...pick, lockedAt: 1, missingQuote: false }, { ...g, state: 'post', completed: true, status: 'STATUS_FINAL', awayScore: a, homeScore: h }) === want;
    const list = [...FINALS.slice(turn % FINALS.length), ...FINALS.slice(0, turn % FINALS.length)];
    if (!pick) return list[0];
    for (let a = 0; a <= 70; a++) for (let h = 0; h <= 70; h++) if (a !== 1 && h !== 1) list.push([a, h]);
    return list.find(gives) || list[0];
  }

  /* ══ PLAYING A WEEK ══════════════════════════════════════════════════════
     Board up, picks in, kickoffs, scores: each step goes through the live
     engine at the time it would have happened. */
  const props = (w) => Object.values(w.picks).filter((p) => p.market === 'prop');
  function feed(store, week, games, t, want) {
    const G = rules()['engine.mjs'], w = G.ingest(store, YEAR, week, { events: games.map((g) => event(g, t)) }, t);
    for (const p of props(w)) { const g = games.find((x) => x.id === p.gameId); if (g && t >= g.kick) { const b = boxscore(g, p, want(p), t); if (b) G.attachBoxscore(store, YEAR, week, g.id, b); } }
  }
  function play({ week, games, picks, now, want }) {
    const { MemoryStore } = rules()['supabase-store.mjs'], G = rules()['engine.mjs'];
    const store = new MemoryStore({ v: 2, seasons: { [YEAR]: { current: week, weeks: {} } } }), kicks = [...new Set(games.map((g) => g.kick))].sort((a, b) => a - b);
    const open = Math.min(now, kicks[0] - 2 * HOUR), taken = (id, prop) => Object.values(store.read().seasons[YEAR].weeks[week].picks).some((p) => p.gameId === id && (p.market === 'prop') === prop);
    feed(store, week, games, open, want);
    picks.forEach(([member, input], i) => {
      /* A made-up pick gives way when somebody has that game already. */
      if (taken(input.gameId, input.market === 'prop')) { const g = games.find((x) => !taken(x.id, false)); if (!g) return; input = { gameId: g.id, market: 'spread', side: g.home }; }
      G.savePick(store, YEAR, week, { role: 'member', member }, { ...input, member }, open + i * 1000);
    });
    for (const k of kicks.filter((k) => k <= now)) { feed(store, week, games, k - 30000, want); feed(store, week, games, k + 30000, want); }
    return { store, end: () => { feed(store, week, games, now, want); return store.state.seasons[YEAR].weeks[week]; } };
  }

  /* ══ THIS WEEK ═══════════════════════════════════════════════════════════
     Matchups, prices and everybody's picks are made up. */
  const BOARD = [
    ['thu', 'MIN', 'DET', -3.5, 47.5, 150, -180], ['sat', 'BAL', 'WSH', 3.5, 45.5, -175, 145],
    ['early', 'BUF', 'CLE', 6.5, 43.5, -280, 225], ['early', 'CIN', 'PIT', -1.5, 44.5, 105, -125], ['early', 'NYG', 'DAL', -6.5, 45.5, 240, -300], ['early', 'ATL', 'NO', 1.5, 43.5, -125, 105],
    ['early', 'TB', 'CAR', 2.5, 46.5, -140, 120], ['early', 'NE', 'NYJ', 2.5, 40.5, -140, 120], ['early', 'HOU', 'TEN', 7.5, 41.5, -380, 300], ['early', 'JAX', 'IND', -2.5, 45.5, 125, -145],
    ['late', 'LV', 'LAC', -7.5, 42.5, 310, -395], ['late', 'SF', 'SEA', -1.5, 48.5, 100, -120], ['late', 'GB', 'CHI', 1.5, 45.5, -120, 100], ['late', 'ARI', 'LAR', -5.5, 47.5, 205, -250],
    ['snf', 'KC', 'DEN', 2.5, 44.5, -145, 122], ['mnf', 'PHI', 'MIA', 3.5, 46.5, -180, 150],
  ];
  const idOf = (home) => `lab-${WEEK}-${home}`;
  const pick = (home, market, side, more) => ({ gameId: idOf(home), market, side, ...more });
  const CREW = {
    Hurd: pick('DET', 'spread', 'DET'), CC: pick('CLE', 'ml', 'BUF'), Wolff: pick('PIT', 'total', 'over'), Gotch: pick('DAL', 'spread', 'DAL'),
    Christel: pick('NO', 'prop', '', { description: 'Bijan Robinson anytime TD', odds: '-150' }), Hyman: pick('LAC', 'spread', 'LAC'), Slemp: pick('CHI', 'spread', 'GB'),
    Buley: pick('WSH', 'spread', 'BAL'), Riz: pick('SEA', 'total', 'under'), Woods: pick('DEN', 'ml', 'KC'), Zach: pick('MIA', 'spread', 'MIA'), McD: pick('LAR', 'spread', 'LAR'),
  };
  const IN_EARLY = ['Hurd', 'CC', 'Wolff', 'Gotch', 'Christel', 'Hyman', 'Slemp'];
  const STAGES = ['before', 'live', 'lost', 'won'];

  function kickoffs(stage, now, played) {
    if (stage === 'before') { const thu = thursday(now + HOUR); return { thu, sat: later(thu, 2, 16, 30), early: later(thu, 3, 13, 0), late: later(thu, 3, 16, 25), snf: later(thu, 3, 20, 20), mnf: later(thu, 4, 20, 15) }; }
    const thu = thursday(now - 9 * DAY);
    if (stage === 'live') return { thu, sat: now - 26 * HOUR, early: now - 105 * MIN, late: tidy(now + 70 * MIN), snf: tidy(now + 5 * HOUR), mnf: tidy(now + 28 * HOUR) };
    const done = { thu, sat: now - 50 * HOUR, early: now - 29 * HOUR, late: now - 26 * HOUR, snf: now - 22 * HOUR, mnf: now - 5 * HOUR };
    /* Lost: the games nobody took are still to come, so a reset has somewhere to go. */
    return played || stage === 'won' ? done : { ...done, early: tidy(now + 3 * HOUR), late: tidy(now + 6 * HOUR), snf: tidy(now + 7 * HOUR), mnf: tidy(now + 27 * HOUR) };
  }

  function thisWeek(stage, now) {
    const { ROSTER } = rules()['domain.mjs'], asked = ROSTER.filter((m) => db.mine[m]);
    const made = ROSTER.filter((m) => !asked.includes(m) && (stage === 'before' ? IN_EARLY.includes(m) && db.mine[m] !== null : true));
    const picks = [...asked.map((m) => [m, db.mine[m]]), ...made.map((m) => [m, CREW[m]])];
    const slots = kickoffs(stage, now, false), taken = kickoffs(stage, now, true);
    const games = BOARD.map(([slot, ...row], i) => ({ ...game(idOf(row[1]), row, slots[slot], i), slot, final: FINALS[(i * 5 + 3) % FINALS.length] }));
    /* Which leg loses in `lost`: Thursday's, so the organizer's reset can be tried. */
    let loser = null;
    const want = (p) => (stage === 'lost' && p.member === loser ? 'miss' : 'hit');
    /* The picks are saved against the board first, so the scores can be chosen to suit them. */
    const early = play({ week: WEEK, games: games.map((g) => ({ ...g, kick: now + DAY })), picks, now, want }).store.read().seasons[YEAR].weeks[WEEK];
    const saved = Object.values(early.picks), at = (g, prop) => saved.find((p) => p.gameId === g.id && (p.market === 'prop') === prop);
    const thu = games.find((g) => g.slot === 'thu');
    loser = (at(thu, false) || at(thu, true) || saved.find((p) => p.market !== 'prop') || {}).member || null;
    games.forEach((g, i) => {
      const line = at(g, false);
      if (line || at(g, true)) g.kick = taken[g.slot];
      if (line) g.final = finalFor(g, line, want(line), i * 5 + 3);
      if (line && line.member === loser && stage === 'lost') g.kick = taken.thu;
    });
    const order = (m) => saved.findIndex((p) => p.member === m), input = Object.fromEntries(saved.map((p) => [p.member, asInput(p)]));
    const week = play({ week: WEEK, games, now, want, picks: saved.map((p) => p.member).sort((a, b) => order(a) - order(b)).map((m) => [m, input[m]]) }).end();
    db.games = games; db.loser = loser; db.stage = stage;
    return week;
  }
  /* A saved pick, as the request that would make it again. */
  function asInput(p) {
    const same = { gameId: p.gameId, market: p.market, side: p.side };
    if (p.market === 'prop') return { ...same, description: p.quote?.label || p.description, odds: p.quote?.odds == null ? '' : String(p.quote.odds) };
    return p.adjustedSpread || p.adjustedTotal ? { ...same, adjustedLine: p.quote.line } : same;
  }

  /* ══ THE WEEKS BEFORE ════════════════════════════════════════════════════
     Made-up tickets, the same on every phone, so Season has a story to tell. */
  const TEAMS = 'ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LAC LAR LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WSH'.split(' ');
  const STARS = { ATL: 'Bijan Robinson anytime TD', BUF: 'Josh Allen anytime TD', DET: 'Jahmyr Gibbs anytime TD', PHI: 'Jalen Hurts anytime TD', KC: 'Patrick Mahomes over 249.5 passing yards', CIN: 'Ja\'Marr Chase over 74.5 receiving yards', DAL: 'CeeDee Lamb over 5.5 receptions', MIN: 'Justin Jefferson over 79.5 receiving yards', LAR: 'Puka Nacua over 6.5 receptions', BAL: 'Lamar Jackson over 49.5 rushing yards' };
  const LINES = [[1.5, -120, 100], [2.5, -140, 120], [3.5, -175, 145], [4.5, -205, 170], [5.5, -235, 190], [6.5, -290, 235], [7.5, -360, 285], [9.5, -480, 370]];
  const dice = (n) => () => { n = (n + 0x6D2B79F5) | 0; let t = Math.imul(n ^ (n >>> 15), 1 | n); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  function pastWeek(k, thu) {
    const { ROSTER } = rules()['domain.mjs'], G = rules()['engine.mjs'], r = dice(5000 + k * 97), any = (list) => list[Math.floor(r() * list.length)];
    const mix = (list) => list.map((x) => [r(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]), bell = () => (r() + r() + r() - 1.5) / 1.5;
    const teams = mix(TEAMS), count = k > 4 && k < 14 ? 14 : 16, mnf = later(thu, 4, 20, 15);
    const games = Array.from({ length: count }, (_, i) => {
      const [line, fav, dog] = any(LINES), home = r() < .6, total = 38.5 + Math.floor(r() * 13);
      const kick = i === 0 ? thu : i < 9 ? later(thu, 3, 13, 0) : i < count - 2 ? later(thu, 3, 16, 25) : i < count - 1 ? later(thu, 3, 20, 20) : mnf;
      const g = game(`lab-${k}-${i}`, [teams[2 * i], teams[2 * i + 1], home ? -line : line, total, home ? dog : fav, home ? fav : dog], kick, i);
      const sum = total + bell() * 17, margin = -g.line + bell() * 20, fix = (n) => (n < 2 ? 3 : n);
      let h = fix(Math.round((sum + margin) / 2)); const a = fix(Math.round((sum - margin) / 2)); if (a === h) h += 3;
      return { ...g, final: [a, h] };
    });
    const lands = {}, free = new Set(games), stars = games.flatMap((g) => [g.away, g.home].filter((t) => STARS[t]).map((t) => [g, STARS[t]]));
    const picks = mix(ROSTER).slice(0, 9 + Math.floor(r() * 4)).map((member) => {
      if (r() < .22 && stars.length) { const [g, description] = stars.splice(Math.floor(r() * stars.length), 1)[0]; for (let i = stars.length; i--;) if (stars[i][0] === g) stars.splice(i, 1); lands[member] = r() < .5; return [member, { gameId: g.id, market: 'prop', side: '', description, odds: any(['+105', '-115', '-135', '-150', '']) }]; }
      const g = any([...free]), roll = r(); free.delete(g);
      const side = roll < .55 ? any([g.away, g.home]) : roll < .78 ? (g.line < 0 ? g.home : g.away) : any(['over', 'under']);
      return [member, { gameId: g.id, market: roll < .55 ? 'spread' : roll < .78 ? 'ml' : 'total', side }];
    });
    const { store, end } = play({ week: k, games, picks, now: mnf + 4 * HOUR, want: (p) => (lands[p.member] ? 'hit' : 'miss') });
    const week = end();
    /* Some weeks the organizer typed in what the ticket really paid. */
    const odds = rules()['domain.mjs'].ticket(Object.values(week.picks), week.games, mnf + 4 * HOUR).combinedOdds;
    if (k % 3 === 2 && odds) G.savePlacedOdds(store, YEAR, k, { role: 'organizer' }, { revision: 0, odds: '+' + Math.round(odds * 1.04), stake: k > 8 ? '20' : '10' }, mnf);
    return store.state.seasons[YEAR].weeks[k];
  }

  function season(now) {
    const G = rules()['engine.mjs'], E = window.LeagueESPN, weeks = {};
    /* Last week's Monday game is over, whatever day the lab is opened. */
    let last = thursday(now - 11.5 * DAY); if (last + 4 * DAY + 4 * HOUR > now) last -= 7 * DAY;
    for (let k = 2; k < WEEK; k++) weeks[k] = pastWeek(k, later(last, -7 * (WEEK - 1 - k), 20, 15));
    weeks[WEEK] = thisWeek(db.stage, now);
    for (const w of Object.values(weeks)) who(w, G, E);
    weeks[2].imported = true;
    db.parlay = { v: 2, seasons: { [YEAR]: { current: WEEK, weeks, release: { cutoverWeek: 2, at: weeks[2].updatedAt, legacyWritesFrozen: true, migrationReconciled: true, backupVerified: true } } } };
  }
  /* Who pays the $10 is real: the live rule, on this season's real scores. */
  function who(w, G = rules()['engine.mjs'], E = window.LeagueESPN) {
    const at = Date.parse(SEED.capturedAt);
    w.payer = w.week < 2 ? { status: 'pending' } : { ...G.payerFromFantasy(SEED.season, YEAR, w.week, E.mgrFor, at), observedAt: at };
  }

  function setStage(stage, now = Date.now()) {
    if (!STAGES.includes(stage)) return;
    if (!db.parlay) { db.stage = stage; season(now); } else { const w = thisWeek(stage, now); who(w); db.parlay.seasons[YEAR].weeks[WEEK] = w; }
    db.revision++; save();
  }

  /* What the live collector does every minute: read the board again. If the
     scene has run out (kickoff passed, or no game left on), set it up again. */
  function tick(now = Date.now()) {
    if (!db.parlay || !db.games) { setStage(db.stage, now); return; }
    const w = db.parlay.seasons[YEAR].weeks[WEEK], picked = new Set(Object.values(w.picks).map((p) => p.gameId));
    if (db.stage === 'before' ? db.games.some((g) => g.kick <= now && (picked.has(g.id) || g.slot === 'thu')) : db.stage === 'live' && !db.games.some((g) => on(g, now))) { setStage(db.stage, now); return; }
    if (now - w.updatedAt < 15000) return;
    const { MemoryStore } = rules()['supabase-store.mjs'], store = new MemoryStore({ v: 2, seasons: { [YEAR]: { current: WEEK, weeks: { [WEEK]: w } } } });
    feed(store, WEEK, db.games, now, (p) => (db.stage === 'lost' && p.member === db.loser ? 'miss' : 'hit'));
    db.parlay.seasons[YEAR].weeks[WEEK] = store.state.seasons[YEAR].weeks[WEEK];
    db.revision++;
  }

  /* ══ THE DATABASES THE LIVE CODE EXPECTS ═════════════════════════════════ */
  const print = async () => (db.organizer ? db.hash || (db.hash = await rules()['supabase-store.mjs'].digest(db.key)) : '');
  const rpc = async (op, args = {}) => {
    if (op === 'config') return { year: YEAR, launch_week: 2, organizer_hash: await print(), collection_enabled: false };
    if (op === 'limit') return true;
    if (op === 'session') return db.sessions[args.hash] || null;
    if (op === 'add_session') { const { hash, ...s } = args; db.sessions = Object.fromEntries([...Object.entries(db.sessions).slice(-30), [hash, s]]); return true; }
    if (op === 'read') return { revision: db.revision, state: clone(db.parlay) };
    if (op === 'commit') { if (args.revision !== db.revision) return false; db.parlay = args.state; db.revision++; return true; }
    throw new Error('Not in the lab: ' + op);
  };
  let parlayApp = null;
  async function parlay(url, method, headers, body) {
    parlayApp = parlayApp || rules()['supabase-runtime.mjs'].edgeApp(rpc);
    tick();
    const res = await parlayApp(request(url, method, headers, body));
    if (method === 'POST' && res.ok) {
      /* Remember a pick, so it is still there, and graded, in the other scenes. */
      if (/\/(pick|edit-pick)$/.test(url.pathname)) { const { member, trackingEntry } = JSON.parse(body), p = db.parlay.seasons[YEAR].weeks[WEEK].picks[member]; if (!trackingEntry) db.mine[member] = p ? asInput(p) : null; }
      save();
    }
    return res;
  }
  /* The live handlers read a request's address, method, headers and body only. */
  function request(url, method, headers, body) {
    const bytes = body == null ? null : new TextEncoder().encode(body); let sent = false;
    return { url: url.href, method, headers: { get: (k) => headers.get(k) }, json: async () => JSON.parse(body),
      body: bytes && { getReader: () => ({ read: async () => (sent ? { done: true } : (sent = true, { done: false, value: bytes })), cancel: async () => {} }) } };
  }

  /* The Oracle: the live function on a small pretend table. Its week is held at
     the lab's week, because there is no schedule on file past it. */
  let oracleApp = null;
  const captured = Date.parse(SEED.capturedAt);
  const oracleNow = () => { const t = Date.now(); return rules()['domain.mjs'].nflBettingWeek(t, YEAR) === WEEK ? t : captured; };
  class LabDate extends Date { constructor(...a) { super(...(a.length ? a : [oracleNow()])); } static now() { return oracleNow(); } }
  const table = (name) => (name === 'oracle_weeks' ? db.oracle : name === 'oracle_editor_sessions' ? db.editors : db.organizer ? [{ id: 'lab', capability_hash: db.hash, active: true }] : []);
  const from = (name) => {
    const tests = [], q = {
      select: () => q, eq: (k, v) => (tests.push((r) => r[k] === v), q), gt: (k, v) => (tests.push((r) => r[k] > v), q),
      maybeSingle: async () => ({ data: clone(table(name).find((r) => tests.every((t) => t(r))) || null), error: null }),
      order: async (k) => ({ data: clone([...table(name)].sort((a, b) => a[k] - b[k])), error: null }),
      insert: async (row) => { db.editors = [...db.editors.slice(-5), clone(row)]; return { error: null }; },
      upsert: async (row) => { const next = clone(row); if (next.published_at) next.published_at = new Date().toISOString(); db.oracle = [...db.oracle.filter((r) => r.week !== row.week), { published: false, published_at: null, predictions: [], ...db.oracle.find((r) => r.week === row.week), ...next }]; return { error: null }; },
    };
    return q;
  };
  async function oracle(url, method, headers, body) {
    if (!oracleApp) rules().oracle(() => ({ from }), { env: { get: () => '' }, serve: (fn) => { oracleApp = fn; } }, LabDate, rules().crypto);
    if (!db.oracle) { db.oracle = prophecies(); save(); }
    const res = await oracleApp(request(url, method, headers, body));
    if (method === 'POST' && res.ok) save();
    return res;
  }

  /* Three made-up weeks of Hurdstradamus. The matchups, records and averages in
     them are real; the calls and the words are not Hurd's, and say so. */
  function prophecies() {
    const teams = SEED.season.teams, one = (n) => (Math.round(n * 10) / 10).toFixed(1), mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    const card = (t, week) => {
      const n = Math.min(week - 1, SEED.season.regularSeasonWeeks), out = t.outcomes.slice(0, n), count = (x) => out.filter((o) => o === x).length, s = t.scores.slice(0, week - 1), hi = Math.max(...s);   // records and averages are regular season
      return { id: String(t.teamId), name: t.team.trim(), record: `${count('W')}-${count('L')}${count('T') ? '-' + count('T') : ''}`, avg: mean(s.slice(0, n)), form: mean(s.slice(-3)), hi, hiWeek: s.indexOf(hi) + 1 };
    };
    const bump = (rec, won) => { const [w, l, t] = rec.split('-').map(Number); return `${w + (won ? 1 : 0)}-${l + (won ? 0 : 1)}${t ? '-' + t : ''}`; };
    const week = (k) => {
      const seen = new Set(), out = [];
      for (const t of teams) {
        const o = teams.find((x) => String(x.teamId) === String(t.schedule[k - 1])); if (!o || o === t || seen.has(t.teamId) || seen.has(o.teamId)) continue;
        seen.add(t.teamId); seen.add(o.teamId);
        const a = card(t, k), h = card(o, k), i = out.length, score = (c, d) => Math.round((c.avg * .6 + c.form * .4 + (d.avg - 105) * .05) * 10) / 10;
        let sa = score(a, h), sh = score(h, a); if (sa === sh) sa += .3;
        const [w, l, sw, sl] = sa > sh ? [a, h, sa, sh] : [h, a, sh, sa], wins = (c) => parseInt(c.record, 10);
        const lines = [
          `${w.name} averages ${one(w.avg)} a game this season. ${l.name} averages ${one(l.avg)}.`,
          `${w.name} is at ${one(w.form)} over the last three weeks, ${l.name} at ${one(l.form)}.`,
          `The path for ${l.name}: a week like Week ${l.hiWeek}, when it scored ${one(l.hi)}.`,
        ];
        out.push({ id: `${k}:${[a.id, h.id].sort().join('-')}`, matchup: { away: { id: a.id, name: a.name, record: a.record }, home: { id: h.id, name: h.name, record: h.record } },
          winner: w.name, awayScore: sa, homeScore: sh, awayRecord: bump(a.record, w === a), homeRecord: bump(h.record, w === h), upset: wins(w) < wins(l),
          writeup: `${a.name} (${a.record}) vs. ${h.name} (${h.record})\n\n${[...lines.slice(i % 3), ...lines.slice(0, i % 3)].join('\n\n')}\n\nSample words, written for the lab. Hurd did not write this.\n\n${w.name} wins ${one(sw)}–${one(sl)}.` });
      }
      return out;
    };
    return [WEEK - 3, WEEK - 2, WEEK].map((k) => { const p = week(k); return { week: k, published: true, published_at: new Date(Date.now() - (WEEK - k) * 7 * DAY - 20 * HOUR).toISOString(), predictions: p, draft_predictions: clone(p) }; });
  }

  /* Rankings: the weeks that were really published, kept the way Firebase keeps
     them, with the version check the app relies on. */
  const shelf = () => db.rankings || SEED.rankings;
  const stamp = (week) => (week ? `lab-${week.k}-${JSON.stringify(week).length}-${db.edits}` : 'null_etag');
  function rankings(url, method, headers, body) {
    const one = /^\/rankings\/(\d{4})\/(\d{1,2})\.json$/.exec(url.pathname);
    if (!one) return method === 'GET' && url.pathname === '/rankings.json' ? reply(shelf()) : null;
    const [, year, k] = one, now = (shelf()[year] || {})[k] || null;
    if (method === 'GET') return reply(now, 200, { etag: stamp(now) });
    if (method !== 'PUT') return null;
    if (!db.organizer || url.searchParams.get('auth') !== 'lab') return reply({ error: 'Permission denied' }, 401);
    if (headers.get('if-match') !== stamp(now)) return reply({ error: 'ETag mismatch' }, 412);
    const next = clone(shelf()), week = JSON.parse(body);
    next[year] = next[year] || {}; if (week) next[year][k] = week; else delete next[year][k];
    db.rankings = next; db.edits++; save();
    return reply(week);
  }

  /* ══ EVERY REQUEST THE PAGE MAKES ════════════════════════════════════════ */
  const refused = [];
  const reply = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...headers } });
  async function answer(url, method, headers, body) {
    for (const [name, data] of Object.entries(SEED.files)) if (method === 'GET' && url.href.split(/[?#]/)[0].endsWith('/' + name)) return reply(data);
    if (url.origin !== HOST) return null;
    const p = url.pathname;
    if (p === '/api/fantasy/football/season') return reply(SEED.season);
    if (p.startsWith('/functions/v1/league-parlay/')) return parlay(url, method, headers, body);
    if (p.startsWith('/functions/v1/league-oracle/')) return oracle(url, method, headers, body);
    if (p.startsWith('/rankings')) return rankings(url, method, headers, body);
    if (p === '/v1/token') return db.organizer ? reply({ user_id: 'lab-publisher', id_token: 'lab', refresh_token: 'lab', expires_in: '3600' }) : reply({ error: 'Signed out' }, 400);
    return null;
  }
  window.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url || String(input), document.baseURI), method = (init.method || 'GET').toUpperCase();
    if (init.signal && init.signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const res = await answer(url, method, new Headers(init.headers || {}), init.body);
    if (!res) { refused.push(method + ' ' + url.href); throw new TypeError('The lab is not connected to anything.'); }
    return res;
  };

  /* ══ WHAT THE LAB CONTROLS AND THE STUBS CAN ASK FOR ═════════════════════ */
  const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const PUBLISHER = 'lh:publisher-session';
  async function setOrganizer(yes) {
    db.organizer = !!yes;
    db.sessions = Object.fromEntries(Object.entries(db.sessions).filter(([, s]) => s.role !== 'organizer'));
    db.editors = [];
    if (yes) {
      db.key = Array.from(window.crypto.getRandomValues(new Uint8Array(43)), (b) => LETTERS[b & 63]).join('');
      db.hash = '';
      box.setItem(PUBLISHER, JSON.stringify({ uid: 'lab-publisher', refresh: 'lab', apiKey: 'AIzaLab' }));
    } else { db.key = db.hash = ''; box.removeItem(PUBLISHER); }
    save();
    /* ranking-store.js listens for this to pick up a sign-in made elsewhere. */
    window.dispatchEvent(new StorageEvent('storage', { key: PUBLISHER }));
  }
  /* Hurd's editor, opened the way his own link opens it. */
  async function editorSession() {
    if (!db.organizer) return null;
    await print();
    const url = new URL(HOST + '/functions/v1/league-oracle/api/oracle/session');
    return (await oracle(url, 'POST', new Headers(), JSON.stringify({ key: db.key }))).json();
  }
  function ask(message) {
    const d = document.createElement('dialog');
    if (!d.showModal) return Promise.resolve(window.confirm(message));
    d.className = 'lab-ask';
    d.innerHTML = '<form method="dialog"><p></p><div><button value="no">Cancel</button><button value="yes" class="yes">OK</button></div></form>';
    d.querySelector('p').textContent = message;
    document.body.append(d); d.showModal();
    return new Promise((done) => d.addEventListener('close', () => { d.remove(); done(d.returnValue === 'yes'); }));
  }

  window.LAB = {
    version: SEED.live, refused,
    organizer: () => db.organizer, setOrganizer, editorSession, parlayKey: () => (db.organizer ? db.key : null),
    stage: () => db.stage, setStage,
    confirm: ask,
    signInForm(host, onDone) {
      host.innerHTML = '<p class="pr-note">The real app asks for your publisher sign-in here. The lab does not.</p><button type="button" class="pr-btn primary">Sign in to the practice copy</button>';
      host.querySelector('button').onclick = async () => { await setOrganizer(true); host.textContent = 'Signed in on this device.'; await onDone(); };
    },
    startOver() { box.clear(); db = fresh(); window.dispatchEvent(new StorageEvent('storage', { key: PUBLISHER })); },
    controls: () => '',
  };
})();
