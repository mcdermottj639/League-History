/* Built by lab/build.mjs. The live parlay modules and the live Oracle function, unedited, in one plain script. */
(function () {
'use strict';
const modules = {};
/* The lab guards nothing, so this is a scrambler, not real hashing. It also works where the browser has no crypto.subtle. */
const LAB_CRYPTO = {
  getRandomValues: (a) => window.crypto.getRandomValues(a),
  subtle: { digest: async (_, data) => {
    const bytes = new Uint8Array(data), out = new Uint32Array(8);
    for (let k = 0; k < 8; k++) { let h = 0x811c9dc5 ^ (k * 0x9e3779b1); for (const b of bytes) { h ^= b; h = Math.imul(h, 0x01000193); h ^= h >>> 13; } out[k] = h >>> 0; }
    return out.buffer;
  } },
};
/* ── server/props.mjs ── */
modules['props.mjs'] = (function (crypto) {
// Write-in prop grading from ESPN box scores. Unparsed, unmatched or incomplete
// stats stay pending — results are never invented.
const STAT_WORD='(passing|pass|rushing|rush|receiving|rec(?:eiving)?|receptions?|recs?|catches)';
const UNIT='(?:\\s*(?:yards?|yds?|tds?|touchdowns?))?';
const nameTokens=s=>String(s||'').toLowerCase().replace(/[.'’]/g,'').replace(/-/g,' ').split(/\s+/).filter(t=>t&&!['jr','sr','ii','iii','iv','the'].includes(t));
const cleanPlayer=s=>String(s||'').replace(/^(?:[A-Z]{2,3}\s+)/,'').replace(/\s+[A-Z]{2,3}$/,'').replace(/\s+/g,' ').trim();
const num=v=>{const n=Number(String(v??'').split('/')[0].replace(/[^0-9.-]/g,''));return Number.isFinite(n)?n:null;};
const groupName=g=>String(g?.name||g?.type||g?.text||'').toLowerCase().replace(/\s+/g,'');
function normStat(word,full){
 if(!word)return null;
 const w=word.toLowerCase(),t=full.toLowerCase(),td=/\btds?\b|touchdowns?/.test(t),yds=/\byards?\b|\byds?\b/.test(t);
 if(/receptions?|recs?|catches/.test(w)&&!yds&&!td)return 'receptions';
 if(/pass/.test(w))return td?'passTd':'passYds';
 if(/rush/.test(w))return td?'rushTd':'rushYds';
 if(/rec/.test(w))return td?'recTd':'recYds';
 return null;
}
function parseProp(text){
 const raw=String(text||'').replace(/\s+/g,' ').trim();if(!raw)return null;
 let m=/^(.*?)\s+(?:anytime\s+(?:td|touchdown)|a(?:ny)?t(?:ime)?td)$/i.exec(raw);
 if(m&&cleanPlayer(m[1]))return {kind:'attd',player:cleanPlayer(m[1])};
 m=/^(.*?)\s+(?:first\s+(?:td|touchdown)|ftd)$/i.exec(raw);
 if(m&&cleanPlayer(m[1]))return {kind:'first_td',player:cleanPlayer(m[1])};
 m=new RegExp(`^(.*?)\\s+(over|under)\\s+(\\d+(?:\\.\\d+)?)\\s+${STAT_WORD}${UNIT}$`,'i').exec(raw);
 if(m&&cleanPlayer(m[1])){const stat=normStat(m[4],raw);if(stat)return {kind:'ou',player:cleanPlayer(m[1]),side:m[2].toLowerCase(),line:+m[3],stat};}
 m=new RegExp(`^(.*?)\\s+(\\d+(?:\\.\\d+)?)\\+\\s+${STAT_WORD}${UNIT}$`,'i').exec(raw);
 if(m&&cleanPlayer(m[1])){const stat=normStat(m[3],raw);if(stat)return {kind:'threshold',player:cleanPlayer(m[1]),line:+m[2],stat};}
 return null;
}
function blankPlayer(id,displayName,team){return {id:id||'',displayName:displayName||'',team:team||'',passYds:0,passTd:0,rushYds:0,rushTd:0,recYds:0,recTd:0,receptions:0,returnTd:0,defTd:0,completions:0};}
function pickKey(keys,row,patterns){
 for(let i=0;i<keys.length;i++){if(patterns.some(p=>p.test(keys[i]))){const n=num(row[i]);if(n!==null)return n;}}
 return null;
}
function applyGroup(player,group,row,keys){
 const name=groupName(group);
 const yards=pickKey(keys,row,[/yard/i,/^yds?$/i]),td=pickKey(keys,row,[/touchdown/i,/^td$/i]);
 if(name.includes('pass')){const c=pickKey(keys,row,[/completion/i,/^c\//i]);if(c!==null)player.completions=c;if(yards!==null)player.passYds=yards;if(td!==null)player.passTd=td;}
 else if(name.includes('rush')){if(yards!==null)player.rushYds=yards;if(td!==null)player.rushTd=td;}
 else if(name.includes('receiv')){const rec=pickKey(keys,row,[/^rec/i,/reception/i]);if(rec!==null)player.receptions=rec;if(yards!==null)player.recYds=yards;if(td!==null)player.recTd=td;}
 else if(/kickreturn|puntreturn|return/.test(name)){if(td)player.returnTd+=td;}
 else if(name.includes('defens')){if(td)player.defTd+=td;}
}
function parseBoxscore(payload,at=Date.now(),final=false){
 const players=new Map();
 const upsert=(id,name,team)=>{const k=String(id||name);if(!players.has(k))players.set(k,blankPlayer(id,name,team));const p=players.get(k);if(name)p.displayName=name;if(team)p.team=team;return p;};
 for(const team of payload?.boxscore?.players||[]){
  const abbr=team.team?.abbreviation||'';
  for(const group of team.statistics||[]){
   const keys=group.keys?.length?group.keys:(group.names||group.labels||[]);
   for(const row of group.athletes||[]){
    const a=row.athlete||{};const p=upsert(a.id,a.displayName||a.shortName||'',abbr);
    applyGroup(p,group,row.stats||[],keys);
   }
  }
 }
 const scoringPlays=(payload?.scoringPlays||[]).map(play=>{
  const type=String(play.type?.text||play.text||'');
  const involved=play.athletesInvolved||[];
  const passing=/passing/i.test(type);
  const scorer=passing&&involved[1]?involved[1]:involved[0];
  const td=/touchdown|\btd\b/i.test(type)||/touchdown/i.test(play.scoringType?.name||'');
  return {td,passing,type,scorer:scorer?.displayName||scorer?.shortName||'',scorerId:scorer?.id||''};
 }).filter(p=>p.td);
 return {observedAt:at,final:!!final,players:[...players.values()],scoringPlays};
}
function findPlayer(query,players){
 const q=nameTokens(query);if(!q.length||!players?.length)return null;
 const matched=players.filter(p=>{
  const n=nameTokens(p.displayName);if(!n.length)return false;
  if(q.length===1)return n.at(-1)===q[0];
  return q.every(t=>n.includes(t));
 });
 const uniq=[...new Map(matched.map(p=>[p.id||p.displayName,p])).values()];
 return uniq.length===1?uniq[0]:null;
}
function actual(player,stat){
 if(stat==='passYds')return player.passYds;
 if(stat==='passTd')return player.passTd;
 if(stat==='rushYds')return player.rushYds;
 if(stat==='rushTd')return player.rushTd;
 if(stat==='recYds')return player.recYds;
 if(stat==='recTd')return player.recTd;
 if(stat==='receptions')return player.receptions;
 return null;
}
function statLabel(stat,n){
 if(stat==='passYds')return `${n} pass yards`;
 if(stat==='rushYds')return `${n} rush yards`;
 if(stat==='recYds')return `${n} rec yards`;
 if(stat==='passTd')return `${n} pass TD${n===1?'':'s'}`;
 if(stat==='rushTd')return `${n} rush TD${n===1?'':'s'}`;
 if(stat==='recTd')return `${n} rec TD${n===1?'':'s'}`;
 if(stat==='receptions')return `${n} reception${n===1?'':'s'}`;
 return String(n);
}
function shortName(player){return player.displayName||'Player';}
function finished(g){return !!(g&&g.completed&&g.status==='STATUS_FINAL');}
/* A last name alone ("Williams") can match several players in one game:
   DAL's Javonte Williams plus defenders on both sides. A yardage/TD prop is
   about the one who touched the ball, so when exactly one of the matches has
   offensive stats, grade him; otherwise stay pending and say why. */
const OFFENSE=['passYds','passTd','rushYds','rushTd','recYds','recTd','receptions','completions'];
function sameName(query,players){const q=nameTokens(query);if(!q.length)return [];return [...new Map((players||[]).filter(p=>{const n=nameTokens(p.displayName);return n.length&&(q.length===1?n.at(-1)===q[0]:q.every(t=>n.includes(t)));}).map(p=>[p.id||p.displayName,p])).values()];}
function sameNameCount(query,players){return sameName(query,players).length;}
function offensiveMatch(query,players){const m=sameName(query,players).filter(p=>OFFENSE.some(k=>Number(p[k])>0));return m.length===1?m[0]:null;}
function gradeProp(parsed,box,game={}){
 if(!parsed)return {result:'pending',progress:'Result requires review',irreversible:false};
 const final=finished(game);
 if(parsed.kind==='first_td'){
  const plays=box?.scoringPlays||[];
  if(!plays.length)return {result:final?'miss':'pending',progress:final?'No touchdowns scored':'Waiting for first TD',irreversible:final};
  const first=plays[0],hit=findPlayer(parsed.player,[{id:first.scorerId,displayName:first.scorer}]);
  if(!first.scorer)return {result:'pending',progress:'First TD scorer unavailable',irreversible:false};
  if(hit)return {result:'hit',progress:`First TD: ${first.scorer}`,irreversible:true};
  const known=findPlayer(parsed.player,box.players||[]);
  if(!known&&!final)return {result:'pending',progress:`First TD: ${first.scorer}`,irreversible:false};
  return {result:'miss',progress:`First TD: ${first.scorer}`,irreversible:true};
 }
 const players=box?.players||[],player=findPlayer(parsed.player,players)||offensiveMatch(parsed.player,players);
 if(!player){const n=sameNameCount(parsed.player,players);return {result:'pending',progress:n>1?`${parsed.player}: ${n} players match · needs full name`:`${parsed.player} not in box score`,irreversible:false};}
 if(parsed.kind==='attd'){
  const tds=(player.rushTd||0)+(player.recTd||0)+(player.returnTd||0)+(player.defTd||0);
  return {result:tds>0?'hit':final?'miss':'pending',progress:`${shortName(player)} ${tds} TD${tds===1?'':'s'}`,irreversible:tds>0||final,actual:tds};
 }
 const n=actual(player,parsed.stat);
 if(n===null)return {result:'pending',progress:`${shortName(player)} · no matching stat`,irreversible:false};
 const label=`${shortName(player)} ${statLabel(parsed.stat,n)}`;
 if(parsed.kind==='threshold'){
  const hit=n>=parsed.line;
  return {result:hit?'hit':final?'miss':'pending',progress:label,irreversible:hit||final,actual:n};
 }
 const margin=n-parsed.line;
 if(margin===0)return {result:final?'push':'pending',progress:`${label} · at the line`,irreversible:final,actual:n};
 if(parsed.side==='over'){
  if(margin>0)return {result:'hit',progress:label,irreversible:true,actual:n};
  return {result:final?'miss':'pending',progress:`${label} · needs ${Math.floor(parsed.line-n)+1} more`,irreversible:final,actual:n};
 }
 if(margin>0)return {result:'miss',progress:label,irreversible:true,actual:n};
 return {result:final?'hit':'pending',progress:label,irreversible:final,actual:n};
}
function propText(p){return p.description||p.quote?.label||p.original?.label||'';}
function gradePick(p,g){
 const parsed=parseProp(propText(p));
 if(!parsed)return {result:'pending',progress:'Result requires review',irreversible:false};
 if(!g?.boxscore)return {result:finished(g)?'pending':g?.state==='in'?'live':'pending',progress:finished(g)?'Waiting for box score':'Waiting for player stats',irreversible:false};
 const graded=gradeProp(parsed,g.boxscore,g);
 if(graded.result==='hit'||graded.result==='miss'||graded.result==='push'){
  if(!finished(g)&&!graded.irreversible)return {...graded,result:g.state==='in'?'live':'pending'};
  return graded;
 }
 return {...graded,result:finished(g)?'pending':g?.state==='in'?'live':'pending'};
}
const weekPicks=w=>[...Object.values(w.picks||{}),...(w.resets||[]).flatMap(r=>r.picks||r.ticket?.legs||[])];
function gamesNeedingBoxscore(w,now=Date.now()){
 const props=weekPicks(w).filter(p=>p.market==='prop');
 return (w.games||[]).filter(g=>{
  const mine=props.filter(p=>p.gameId===g.id);if(!mine.length)return false;
  if(g.state==='in')return true;
  if(!finished(g))return false;
  if(!g.boxscore||!g.boxscore.final)return true;
  const waiting=mine.some(p=>{if(p.manualResult&&p.manualResult!=='pending')return false;return gradePick(p,g).result==='pending'&&!!parseProp(propText(p));});
  return waiting&&now-(g.boxscore.observedAt||0)<10800000;
 });
}
const boxscoreURL=id=>`https://lab.invalid/apis/site/v2/sports/football/nfl/summary?event=${id}`;

return {parseProp, parseBoxscore, findPlayer, offensiveMatch, gradeProp, propText, gradePick, weekPicks, gamesNeedingBoxscore, boxscoreURL};
})(LAB_CRYPTO);

/* ── server/domain.mjs ── */
modules['domain.mjs'] = (function (crypto) {
// Parlay domain logic. Shared calculations never assume a missing price or result.
const {gradePick} = modules['props.mjs'];
const ROSTER = ['McD','CC','Hurd','Hyman','Christel','Woods','Zach','Buley','Wolff','Riz','Slemp','Gotch'];
const STAKE = 10;
/* 2026 NFL betting week. Week 1 opened Tue Sep 8 at 4:00 AM America/New_York.
   Later weeks open on that same clock, every Tuesday at 4 AM ET, even if ESPN
   is still showing last week's completed scoreboard. Never moves backwards. */
function nflBettingWeek(now, year=2026){
  const et=etWall(now),wall=Date.UTC(et.year,et.month-1,et.day,et.hour,et.minute),week1=Date.UTC(year,8,8,4,0);
  if(wall<week1)return 1;
  return Math.min(18,Math.max(1,1+Math.floor((wall-week1)/604800000)));
}
function etWall(now){
  const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(now)).filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));
  const hour=Number(p.hour)===24?0:Number(p.hour);
  return {year:+p.year,month:+p.month,day:+p.day,hour,minute:+p.minute};
}
const number = v => v === null || v === undefined || (typeof v==='string'&&v.trim()==='') ? null : Number.isFinite(Number(v)) ? Number(v) : null;
const odds = v => { const n=number(String(v ?? '').replace(/[−–]/g,'-')); return n!==null && Math.abs(n)>=100 ? n : null; };
const decimal = n => n>0?1+n/100:1+100/-n;
const sign = n => n>0?'+'+n:String(n);
function label(g, market, side, line) {
  if(market==='prop')return '';
  if(market==='total')return `${g.away}/${g.home} ${side==='over'?'Over':'Under'} ${line}`;
  return `${side} ${market==='ml'?'ML':sign(line)} vs ${side===g.home?g.away:g.home}`;
}
function parseScoreboard(payload, at=Date.now()) {
  if(!Array.isArray(payload?.events))throw Error('Invalid scoreboard');
  return payload.events.map(e=>{
    const c=e.competitions?.[0], competitors=c?.competitors||[];
    const a=competitors.find(t=>t.homeAway==='away'),h=competitors.find(t=>t.homeAway==='home');
    if(!a?.team?.abbreviation||!h?.team?.abbreviation||!Number.isFinite(Date.parse(e.date)))return null;
    const st=c.status||e.status||{},t=st.type||{};
    const g={id:String(e.id),away:a.team.abbreviation,home:h.team.abbreviation,kick:Date.parse(e.date),state:t.state||'unknown',status:t.name||'',completed:t.completed===true,detail:t.shortDetail||t.detail||'',clock:st.displayClock||'',period:st.period||0,awayScore:number(a.score),homeScore:number(h.score),seenAt:at,markets:[]};
    // Only DraftKings, only current ('close') quotes. Never substitute opening prices or -110.
    const dk=(c.odds||[]).find(o=>/draft\s*kings/i.test(o.provider?.name||''));
    if(dk && g.state==='pre' && at<g.kick){
      for(const [market,key,sides] of [['spread','pointSpread',['away','home']],['total','total',['over','under']],['ml','moneyline',['away','home']]]){
        for(const side of sides){const x=dk[key]?.[side]?.close;if(!x)continue;const price=odds(x.odds),line=market==='ml'?null:number(String(x.line??'').replace(/^[ou]/i,''));if(price===null||(market!=='ml'&&line===null))continue;
          const selection=market==='total'?side:g[side];g.markets.push({market,side:selection,line,odds:price,label:label(g,market,selection,line),observedAt:at,provider:'DraftKings via ESPN'});
        }
      }
    }
    return g;
  }).filter(Boolean);
}
function quoteFor(g,p){return g?.markets?.find(q=>q.market===p.market&&q.side===p.side)||null;}
function locked(g,now=Date.now()){return !g||g.state!=='pre'||now>=g.kick;}
function result(p,g){
  if(p.manualResult)return p.manualResult;
  if(!p.lockedAt)return 'upcoming';
  if(!g)return 'pending';
  if(p.missingQuote)return 'pending';
  if(p.market==='prop')return gradePick(p,g).result;
  if(!g.completed)return g.state==='in'?'live':'pending';
  if(g.status!=='STATUS_FINAL'||g.homeScore===null||g.awayScore===null)return 'pending';
  let margin;
  if(p.market==='total'){margin=(g.homeScore+g.awayScore)-p.quote.line;if(p.side==='under')margin=-margin;}
  else {margin=p.side===g.home?g.homeScore-g.awayScore:g.awayScore-g.homeScore;if(p.market==='spread')margin+=p.quote.line;}
  return margin>0?'hit':margin<0?'miss':'push';
}
function progress(p,g){
  if(p.market==='prop')return gradePick(p,g).progress||'';
  if(!g||g.homeScore===null||g.awayScore===null||!p.quote)return '';
  if(p.market==='total'){const total=g.homeScore+g.awayScore;return p.side==='over'?`${total} points · ${total>p.quote.line?'over the line':`needs ${Math.floor(p.quote.line-total)+1} more`}`:`${total} points · ${total<p.quote.line?`${p.quote.line-total} below total`:'at or above total'}`;}
  let margin=p.side===g.home?g.homeScore-g.awayScore:g.awayScore-g.homeScore;
  if(p.market==='spread'){margin+=p.quote.line;return margin>0?`Covering by ${+margin.toFixed(2)}`:margin<0?`Outside cover by ${+Math.abs(margin).toFixed(2)}`:'At the spread';}
  return margin>0?`Leading by ${margin}`:margin<0?`Trailing by ${-margin}`:'Tied';
}

function ticket(picks,games,now=Date.now(),stake=STAKE){
  const legs=picks.map(p=>{const g=games.find(g=>g.id===p.gameId);return {...p,result:result(p,g),game:g?{away:g.away,home:g.home,awayScore:g.awayScore,homeScore:g.homeScore,kick:g.kick,state:g.state,completed:g.completed,status:g.status,detail:g.detail,seenAt:g.seenAt}:null,progress:progress(p,g)};});
  const hit=legs.filter(l=>l.result==='hit').length,miss=legs.filter(l=>l.result==='miss').length,push=legs.filter(l=>l.result==='push').length;
  /* Only a game selected on this ticket can close the collection. Preserve
     a frozen leg's lock even if the feed loses or reschedules its game.
     The reset escape hatch deliberately needs a completed Thursday miss. NFL
     Thursday kickoffs cross midnight UTC, so use the league's Eastern time. */
  const ticketLocked=legs.some(l=>l.lockedAt||(l.game&&locked(l.game,now)));
  const thursdayResetMembers=legs.filter(l=>l.result==='miss'&&l.game?.kick&&new Intl.DateTimeFormat('en-US',{weekday:'long',timeZone:'America/New_York'}).format(new Date(l.game.kick))==='Thursday').map(l=>l.member);
  const settled=legs.length>0&&legs.every(l=>['hit','miss','push'].includes(l.result));
  const priced=legs.filter(l=>l.result!=='push'),known=priced.every(l=>odds(l.quote?.odds)!==null&&!l.missingQuote);
  const mult=known?priced.reduce((n,l)=>n*decimal(l.quote.odds),1):null;
  const oddsEstimated=priced.some(l=>l.quote?.estimated===true);
  const full=legs.length===ROSTER.length,status=miss?'lost':!legs.length?'empty':settled?full?(push===legs.length?'refunded':'won'):'incomplete':legs.some(l=>l.lockedAt)?'live':'collecting';
  // Incomplete collections never become a supposedly placed/winning twelve-leg ticket.
  const returned=status==='lost'?0:(status==='won'||status==='refunded')&&mult!==null?stake*mult:null;
  return {legs,hit,miss,push,locked:ticketLocked,resetEligible:ticketLocked&&thursdayResetMembers.length>0,thursdayResetMembers,settled,full,status,stake,decimal:mult,oddsEstimated,combinedOdds:mult===null||mult===1?null:mult>=2?Math.round((mult-1)*100):-Math.round(100/(mult-1)),estimatedReturn:mult===null?null:stake*mult,returned,net:returned===null?null:returned-stake,at:now};
}
function migratePick(m,row,games){
  const text=String(row.p||''),tokens=text.toUpperCase().split(/[^A-Z0-9]+/),matches=games.filter(g=>tokens.includes(g.away)||tokens.includes(g.home));
  if(matches.length!==1)return {member:m,original:{label:text,odds:odds(row.o)},unmapped:true};
  const g=matches[0];let market='prop',side='',line=null;
  const total=/^[A-Z]{2,3}\/[A-Z]{2,3}\s+(OVER|UNDER)\s+(\d+(?:\.\d+)?)$/i.exec(text.trim()),ml=/^([A-Z]{2,3})\s+(?:ML|MONEYLINE)(?:\s+(?:vs|at)\s+[A-Z]{2,3})?$/i.exec(text.trim()),spread=/^([A-Z]{2,3})\s+([+-]\d+(?:\.\d+)?)(?:\s+(?:vs|at)\s+[A-Z]{2,3})?$/i.exec(text.trim());
  if(total){market='total';side=total[1].toLowerCase();line=+total[2];}else if(ml&&[g.home,g.away].includes(ml[1].toUpperCase())){market='ml';side=ml[1].toUpperCase();}else if(spread&&[g.home,g.away].includes(spread[1].toUpperCase())){market='spread';side=spread[1].toUpperCase();line=+spread[2];}
  return {member:m,gameId:g.id,market,side,description:market==='prop'?text:'',original:{label:text,odds:odds(row.o),line},quote:{label:text,odds:odds(row.o),line,observedAt:Number(row.t)||null,provider:'Legacy saved pick'},createdAt:Number(row.t)||null,imported:true,revision:1};
}

return {ROSTER, STAKE, nflBettingWeek, number, odds, decimal, sign, label, parseScoreboard, quoteFor, locked, result, progress, ticket, migratePick};
})(LAB_CRYPTO);

/* ── server/engine.mjs ── */
modules['engine.mjs'] = (function (crypto) {


const {ROSTER,STAKE,parseScoreboard,quoteFor,locked,ticket,migratePick,odds,number,decimal,label} = modules['domain.mjs'];
const {parseBoxscore,gamesNeedingBoxscore,boxscoreURL,weekPicks} = modules['props.mjs'];

const failure=(message,status=400)=>Object.assign(new Error(message),{status});
function ensure(state,year,week){const s=state.seasons[year]??={weeks:{},current:week};return s.weeks[week]??={year,week,stake:STAKE,games:[],picks:{},revisions:{},unmapped:[],imported:false,audit:[],updatedAt:0,payer:{status:'pending'}};}
// Keep the reset-time snapshot immutable; track its selections separately.
function trackedPicks(w){for(const r of w.resets||[])r.picks??=structuredClone(r.ticket?.legs||[]);return weekPicks(w);}
const adjustedPick=p=>p.adjustedSpread||p.adjustedTotal;
function freezePick(p,kick,now){
 const source=adjustedPick(p)?p.baseQuote:p.quote;
 p.lockedAt=now;p.scheduledKick=kick;
 p.missingQuote=p.market!=='prop'&&(!source||source.provider!=='DraftKings via ESPN'||!Number.isFinite(source.observedAt)||source.observedAt>=kick);
 // Adjusted lines deliberately keep their save-time price estimate.
 p.staleQuote=!adjustedPick(p)&&!!source?.observedAt&&kick-source.observedAt>120000;
}
function ingest(store,year,week,payload,now=Date.now()){
 const incoming=parseScoreboard(payload,now);if(!incoming.length)throw failure('Empty scoreboard',502);
 return store.transact(state=>{const w=ensure(state,year,week);
  for(const game of incoming){const old=w.games.find(g=>g.id===game.id);const index=w.games.findIndex(g=>g.id===game.id);if(old&&old.seenAt>game.seenAt)continue;
   if(old?.boxscore && (!game.boxscore || (old.boxscore.observedAt||0)>=(game.boxscore.observedAt||0))) game.boxscore=old.boxscore;
   if(old?.boxError && !game.boxscore) game.boxError=old.boxError;
   if(index<0)w.games.push(game);else w.games[index]=game;
   for(const p of trackedPicks(w).filter(p=>p.gameId===game.id)){
    if(p.lockedAt)continue;
    if(locked(game,now)||(old&&locked(old,now)))freezePick(p,old?.kick||game.kick,now);
    else if(!adjustedPick(p)){const q=quoteFor(game,p);if(q)p.quote={...q};}
   }
  }
  lockDue(w,now);w.updatedAt=now;w.feedError=null;return w;
 });
}
function attachBoxscore(store,year,week,gameId,boxscore){
 return store.transact(state=>{const g=ensure(state,year,week).games.find(g=>g.id===String(gameId));if(!g)return null;
  if(g.boxscore && (g.boxscore.observedAt||0)>(boxscore.observedAt||0))return g.boxscore;
  g.boxscore=boxscore;delete g.boxError;return g.boxscore;
 });
}
async function collectBoxscores(store,year,fetchJSON,now=Date.now()){
 const season=store.read().seasons[year];if(!season)return;
 const wanted=[];
 for(const w of Object.values(season.weeks||{})){for(const g of gamesNeedingBoxscore(w,now))wanted.push({week:w.week,id:g.id,final:g.status==='STATUS_FINAL'&&g.completed});}
 const unique=[...new Map(wanted.map(x=>[x.id,x])).values()];
 await Promise.all(unique.map(async item=>{
  try{const payload=await fetchJSON(boxscoreURL(item.id));attachBoxscore(store,year,item.week,item.id,parseBoxscore(payload,now,item.final));}
  catch(e){store.transact(s=>{const g=s.seasons[year]?.weeks[item.week]?.games.find(g=>g.id===item.id);if(g&&!g.boxscore)g.boxError=String(e.message).slice(0,140);});}
 }));
}
function lockDue(w,now=Date.now()){
 for(const p of trackedPicks(w)){const g=w.games.find(g=>g.id===p.gameId);if(!p.lockedAt&&g&&locked(g,now))freezePick(p,g.kick,now);}
}
function trackingQuote(g,input,now){
 const {market,side}=input,line=number(input.line),price=odds(input.odds),description=String(input.description||'').trim();
 if(!['ml','spread','total','prop'].includes(market)||(String(input.odds??'').trim()!==''&&price===null))throw failure('Choose a market and enter valid odds or leave them blank.');
 if(market!=='prop'&&!(market==='total'?['over','under']:[g.home,g.away]).includes(side))throw failure('Choose a valid team or total side.');
 if(['spread','total'].includes(market)&&(line===null||(market==='total'&&line<=0)))throw failure('Enter the original ticket line.');
 if(market==='prop'&&(!description||description.length>120))throw failure('Enter the exact player prop.');
 const label=market==='prop'?description:market==='ml'?side+' ML':market==='total'?side+' '+line:side+' '+(line>0?'+':'')+line;
 return {label,odds:price,line:['spread','total'].includes(market)?line:null,observedAt:now,provider:'Organizer-entered ticket'};
}
function savePick(store,year,week,actor,input,now=Date.now()){
 return store.transact(state=>{const w=ensure(state,year,week);lockDue(w,now);
  const tracking=input.trackingEntry===true;
  if(tracking&&actor.role!=='organizer')throw failure('Organizer access required',403);
  const member=actor.role==='organizer'?input.member:actor.member;
  if(tracking&&(week!==state.seasons[year].current||input.clear))throw failure('Tracking entries require the current week and an empty pick slot.',409);
  if(tracking&&w.picks[member])throw failure('This member already has a pick. Reset it first if the bet was not placed.',409);
  if(!ROSTER.includes(member))throw failure('Choose a league member.');
  if(actor.role!=='organizer'&&input.member!==actor.member)throw failure('You can only edit your own pick.',403);
  if(!tracking&&ticket(Object.values(w.picks),w.games,now,w.stake).locked&&!w.replacementSlots?.[member])throw failure('The parlay is locked because a game on this ticket has started.',409);
  const old=w.picks[member];if(old?.lockedAt)throw failure('This pick is locked at kickoff.',409);
  if(Number(input.revision||0)!==Number(w.revisions?.[member]??old?.revision??0))throw failure('This pick changed on another device. Refresh before replacing it.',409);
  w.revisions??={};const revision=Number(w.revisions[member]??old?.revision??0)+1;
  if(input.clear){if(w.placedTicket?.legCount){w.placedTicket.legsConfirmed=false;w.ticketOddsRevision=(w.ticketOddsRevision||0)+1;}w.revisions[member]=revision;delete w.picks[member];w.audit.push({at:now,action:'clear',member,by:actor.role==='organizer'?'organizer':member});return {ok:true};}
  const g=w.games.find(g=>g.id===String(input.gameId));if(!g||(!tracking&&locked(g,now)))throw failure('This game is closed for picks.',409);
  if(!tracking&&(now-w.updatedAt>300000||now-g.seenAt>300000))throw failure('The board is stale. Wait for a fresh update before saving.',503);
  if(Object.values(w.picks).some(p=>p.member!==member&&p.gameId===g.id&&(p.market==='prop')===(input.market==='prop')))throw failure('That game’s bet category was just picked. Each game allows one spread/total/moneyline pick and one player prop.',409);
  const market=input.market,side=input.side,q=tracking?trackingQuote(g,input,now):market==='prop'?null:quoteFor(g,{market,side});
  if(market!=='prop'&&!q)throw failure('That DraftKings market is unavailable.',409);
  const adjusted=input.adjustedLine!==undefined;
  if(adjusted&&(tracking||!globalThis.LeagueSpreadPricing.valid(q?.line,input.adjustedLine,market)))throw failure('Adjust a spread or total in half-point steps, up to 10 points from the market line. Totals must be greater than zero.');
  const description=String(input.description||'').trim();
  if(market==='prop'&&(!description||description.length>120||(String(input.odds??'').trim()!==''&&odds(input.odds)===null)))throw failure('Enter the player prop. Odds are optional, but must be valid if supplied.');
  let quote=q?{...q}:{label:description,odds:odds(input.odds),line:null,observedAt:now,provider:'Member-entered prop'};
  if(adjusted){
   const pricing=globalThis.LeagueSpreadPricing,price=pricing.estimate(q.line,q.odds,input.adjustedLine,market,side);
   if(price===null)throw failure('This market price cannot be estimated. Refresh the board.',409);
   quote={...q,line:input.adjustedLine,odds:price,label:label(g,market,side,input.adjustedLine),provider:'Estimated from DraftKings via ESPN',estimated:true,estimateModel:market==='total'?pricing.totalModel:pricing.model};
  }
  const p={member,gameId:g.id,market,side:market==='prop'?'':side,description:market==='prop'?description:'',original:{...quote},quote,createdAt:old?.createdAt||now,updatedAt:now,revision,addedBy:actor.role==='organizer'?'organizer':member};
  if(adjusted)Object.assign(p,{[market==='total'?'adjustedTotal':'adjustedSpread']:true,baseQuote:{...q}});
  if(tracking)Object.assign(p,{trackingEntry:true,lockedAt:now,scheduledKick:g.kick,missingQuote:false,staleQuote:false});
  if(w.placedTicket?.legCount){w.placedTicket.legsConfirmed=false;w.ticketOddsRevision=(w.ticketOddsRevision||0)+1;}
  if(w.replacementSlots)delete w.replacementSlots[member];
  w.revisions[member]=revision;w.picks[member]=p;w.unmapped=w.unmapped.filter(p=>p.member!==member);w.audit.push({at:now,action:tracking?'tracking-entry':old?'replace':'save',member,by:p.addedBy});return {ok:true,pick:p};
 });
}
// Organizer correction of a write-in prop: fix the player text (so the box
// score can find them) and/or the odds, even after kickoff. Lock, game,
// category and result review are untouched; the member's first entry stays in
// p.original and the previous values go to the audit.
function editPick(store,year,week,actor,input,now=Date.now()){
 if(actor.role!=='organizer')throw failure('Organizer access required',403);
 return store.transact(state=>{
  const season=state.seasons[year],w=season?.weeks[week];
  if(!w||week>season.current)throw failure('Unknown ticket',404);
  const member=input.member;if(!ROSTER.includes(member))throw failure('Choose a league member.');
  const p=w.picks[member];if(!p)throw failure('This member has no pick to edit.',409);
  if(p.market!=='prop')throw failure('Only write-in props can be edited. Spread, total and moneyline odds come from DraftKings.',409);
  if(Number(input.revision)!==Number(w.revisions?.[member]??p.revision??0))throw failure('This pick changed on another device. Refresh before editing it.',409);
  const description=String(input.description??'').replace(/\s+/g,' ').trim(),raw=String(input.odds??'').trim().replace(/[\u2212\u2013]/g,'-'),price=raw===''?null:odds(raw);
  if(!description||description.length>120)throw failure('Enter the player prop (120 characters or less).');
  if(raw!==''&&price===null)throw failure('Enter American odds such as +150 or -110, or leave odds blank.');
  const previous={label:p.quote?.label??p.description,odds:p.quote?.odds??null};
  if(previous.label===description&&(previous.odds??null)===price)throw failure('Nothing changed.');
  p.description=description;p.quote={...(p.quote||{}),label:description,odds:price,provider:'Organizer-corrected prop'};
  w.revisions??={};const revision=Number(w.revisions[member]??p.revision??0)+1;w.revisions[member]=revision;p.revision=revision;
  p.editedAt=now;p.editedBy='organizer';p.updatedAt=now;
  w.audit.push({at:now,action:'edit-pick',member,by:'organizer',previous,label:description,odds:price});
  return {ok:true,pick:p};
 });
}
// An unplaced selection is retained for audit, never graded as a wager.
function resetPick(store,year,week,actor,input,now=Date.now()){
 if(actor.role!=='organizer')throw failure('Organizer access required',403);
 return store.transact(state=>{
  const season=state.seasons[year],w=season?.weeks[week];
  if(!w||week!==season.current)throw failure('Only the current parlay can be reset.',409);
  const member=input.member;if(!ROSTER.includes(member))throw failure('Choose a league member.');
  if(input.reason!=='bet-not-placed')throw failure('Confirm that the bet was not placed.');
  const p=w.picks[member];if(!p)throw failure('This member has no pick to reset.',409);
  if(input.revision!==Number(w.revisions?.[member]??p.revision??0)||input.ticketOddsRevision!==(w.ticketOddsRevision||0))throw failure('This pick or ticket odds changed. Refresh before resetting it.',409);
  lockDue(w,now);
  w.audit.push({at:now,action:'reset-pick',member,by:'organizer',reason:'bet-not-placed',pick:structuredClone(p),placedTicket:structuredClone(w.placedTicket||null)});
  w.revisions??={};w.revisions[member]=Number(w.revisions[member]??p.revision??0)+1;
  delete w.picks[member];w.replacementSlots??={};w.replacementSlots[member]=true;
  w.placedTicket=null;w.ticketOddsRevision=(w.ticketOddsRevision||0)+1;
  return {ok:true};
 });
}
function resetParlay(store,year,week,actor,now=Date.now(),input={}){
 if(actor.role!=='organizer')throw failure('Organizer access required',403);
 return store.transact(state=>{const w=state.seasons[year]?.weeks[week];if(!w)throw failure('Unknown ticket',404);lockDue(w,now);
  const current=ticket(Object.values(w.picks),w.games,now,w.stake);
  if(!current.resetEligible)throw failure('Reset is available only after a completed Thursday leg misses.',409);
  const mode=input.mode||'all';
  if(!['all','member'].includes(mode))throw failure('Choose a reset option.');
  if(mode==='member'&&!current.thursdayResetMembers.includes(input.member))throw failure('Choose a losing Thursday picker.',409);
  if(mode==='member'&&(input.revision!==Number(w.revisions?.[input.member]??w.picks[input.member]?.revision??0)||input.ticketOddsRevision!==(w.ticketOddsRevision||0)))throw failure('This pick or ticket odds changed. Refresh before resetting it.',409);
  const members=mode==='member'?[input.member]:Object.keys(w.picks);
  w.resets??=[];w.resets.push({at:now,by:'organizer',reason:'thursday-miss',mode,member:input.member||null,ticket:structuredClone(current),picks:structuredClone(Object.values(w.picks)),placedTicket:structuredClone(w.placedTicket||null)});
  w.revisions??={};members.forEach(member=>{w.revisions[member]=Number(w.revisions[member]??w.picks[member].revision??0)+1;});
  if(mode==='all'){w.picks={};w.replacementSlots={};}
  else {delete w.picks[input.member];w.replacementSlots??={};w.replacementSlots[input.member]='thursday-miss';}
  w.ticketOpenedAt=now;w.placedTicket=null;w.ticketOddsRevision=(w.ticketOddsRevision||0)+1;
  w.audit.push({at:now,action:'reset-parlay',by:'organizer',reason:'thursday-miss',mode,members});
  return {ok:true};
 });
}
function importLegacy(store,year,week,rows,now=Date.now()){
 return store.transact(state=>{const w=ensure(state,year,week);if(w.imported)return;w.legacyExport=structuredClone(rows||{});
  for(const [m,r]of Object.entries(rows||{})){if(!ROSTER.includes(m)||!r||w.picks[m]){w.unmapped.push({member:m,unmapped:true,original:{label:String(r?.p||'')},reason:'Unrecognized or conflicting legacy entry retained for review'});continue;}const p=migratePick(m,r,w.games);
   if(p.unmapped){w.unmapped.push(p);continue;}
   if(Object.values(w.picks).some(x=>x.gameId===p.gameId)){w.unmapped.push({...p,unmapped:true,reason:'Duplicate legacy matchup requires review'});continue;}
   const g=w.games.find(g=>g.id===p.gameId),q=quoteFor(g,p);if(!locked(g,now)&&q)p.quote={...q};w.picks[m]=p;w.revisions??={};w.revisions[m]=p.revision;
  }w.imported=true;lockDue(w,now);w.audit.push({at:now,action:'legacy-import'});
 });
}
function publicWeek(w,now=Date.now()){
 // Reset attempts are historical tickets, not discarded data. They are safe for
 // the shared Season view and keep a Thursday-loss pivot from erasing records.
 const priorTickets=(w.resets||[]).map(r=>{
  const picks=structuredClone(r.picks||r.ticket.legs),historical={games:w.games,picks};lockDue(historical,now);
  return {at:r.at,reason:r.reason,ticket:globalThis.LeagueTicketValues.apply(ticket(picks,w.games,now,r.ticket.stake),r.placedTicket),placedTicket:r.placedTicket||null};
 });
 return {year:w.year,week:w.week,updatedAt:w.updatedAt,feedError:w.feedError||null,payer:w.payer,placedTicket:w.placedTicket||null,ticketOddsRevision:w.ticketOddsRevision||0,revisions:w.revisions||{},replacementSlots:w.replacementSlots||{},games:w.games,ticket:globalThis.LeagueTicketValues.apply(ticket(Object.values(w.picks),w.games,now,w.stake),w.placedTicket),priorTickets,unmapped:w.unmapped};
}
function payerFromScores(scores,previousWeek){
 if(scores.length!==ROSTER.length||new Set(scores.map(x=>x.member)).size!==ROSTER.length||scores.some(x=>!ROSTER.includes(x.member)||number(x.score)===null))return {status:'pending'};
 const low=Math.min(...scores.map(x=>Number(x.score))),members=scores.filter(x=>Number(x.score)===low).map(x=>x.member);return {status:members.length===1?'ready':'tie',members,score:low,previousWeek};
}


// The existing current-season fantasy endpoint omits year. Accept that contract
// only during the configured NFL season, with a compatible source week and
// final outcomes for every member; explicit year mismatches always fail closed.
function payerFromFantasy(payload,year,ticketWeek,managerFor,now=Date.now()){
 const years=[payload.year,payload.season?.year].filter(x=>x!=null);
 const date=new Date(now),month=date.getUTCMonth(),currentYear=date.getUTCFullYear()-(month<2?1:0);
 if(years.some(x=>Number(x)!==year)||(!years.length&&(currentYear!==year||(month>1&&month<8))))throw Error('Wrong or unverified fantasy season');
 if(!Number.isInteger(ticketWeek)||ticketWeek<2||ticketWeek>18||!Number.isInteger(payload.week)||payload.week<ticketWeek||payload.week>18)return {status:'pending'};
 const teams=payload.teams||[],index=ticketWeek-2;
 if(teams.some(t=>!['W','L','T'].includes(t.outcomes?.[index])))return {status:'pending'};
 return payerFromScores(teams.map(t=>({member:managerFor(t.team,teams),score:t.scores?.[index]})),ticketWeek-1);
}

// A successful import alone is never permission to switch the live write store.
function activateRelease(store,year,week,proof,now=Date.now()){
 return store.transact(s=>{const season=s.seasons[year],w=season?.weeks[week];
  if(!season||season.current!==week||!w?.imported)throw failure('Import the current week before activation.');
  if(w.unmapped.length)throw failure('Resolve retained legacy entries before activation.');
  if(!proof?.legacyWritesFrozen||!proof?.migrationReconciled||!proof?.backupVerified)throw failure('Cutover requires frozen legacy writes, reconciled migration and a verified backup.');
  if(now-w.updatedAt>300000||w.feedError)throw failure('A fresh scoreboard is required.');
  season.release={cutoverWeek:week,at:now,legacyWritesFrozen:true,migrationReconciled:true,backupVerified:true};return season.release;
 });
}
function writable(season){return !!(season?.release&&season.weeks[season.release.cutoverWeek]?.imported);}

function savePlacedOdds(store,year,week,actor,input,now=Date.now()){
 if(actor.role!=='organizer')throw failure('Organizer access required',403);
 return store.transact(s=>{const w=s.seasons[year]?.weeks[week];if(!w)throw failure('Unknown ticket',404);
  if(input.revision!==(w.ticketOddsRevision||0))throw failure('The placed odds changed on another device. Refresh before editing.',409);
  const previous=w.placedTicket?.odds??null,previousTicket=structuredClone(w.placedTicket||null);let value=null;
  if(!input.clear){const text=String(input.odds??'').trim().replace(/[−–]/g,'-');
   if(!/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(text))throw failure('Enter American odds, such as +12500 or -110.');
   value=odds(text.replace(/,/g,''));if(value===null||!Number.isSafeInteger(value))throw failure('Enter valid whole-number American odds of +100 or higher, or -100 or lower.');
  }
  const money=(value,label)=>{const n=Number(value);if(value===''||value===null||!Number.isFinite(n)||n<=0||n>100000000||Math.abs(n*100-Math.round(n*100))>0.00001)throw failure('Enter a valid '+label+' with at most two decimals.');return n;};
  let stake=w.stake,potentialReturn=value===null?null:Math.round(stake*decimal(value)*100)/100,legCount=null,legsConfirmed=false,source='manual',exactReturn=false;
  if(value!==null){
   if(input.stake!==undefined)stake=money(input.stake,'stake');
   potentialReturn=Math.round(stake*decimal(value)*100)/100;
   if(input.potentialReturn!==undefined&&input.potentialReturn!==''){
    potentialReturn=money(input.potentialReturn,'To Pay amount');exactReturn=true;
    // DK displays rounded American odds. Allow cents of rounding, not a cash-out value.
    const expected=stake*decimal(value),tolerance=Math.max(0.02,stake/100+0.01);
    if(Math.abs(potentialReturn-expected)>tolerance)throw failure('To Pay does not match these odds and stake. Check the ticket totals (not Cash Out).');
   }
   if(input.legCount!==undefined&&input.legCount!==''){
    legCount=Number(input.legCount);if(!Number.isInteger(legCount)||legCount<1||legCount>99)throw failure('Enter the number of picks on the ticket.');
    legsConfirmed=input.legsConfirmed===true;
    if(legsConfirmed&&legCount!==Object.keys(w.picks).length)throw failure('Ticket pick count differs from the app. Reconcile the picks before confirming the legs.',409);
   }
   source=input.source==='screenshot'?'screenshot':'manual';
   if(source==='screenshot'&&(legCount===null||!exactReturn||input.stake===undefined))throw failure('Review odds, wager, To Pay and pick count before saving this screenshot.');
  }
  w.ticketOddsRevision=(w.ticketOddsRevision||0)+1;
  w.placedTicket=value===null?null:{odds:value,stake,potentialReturn,potentialProfit:Math.round((potentialReturn-stake)*100)/100,legCount,legsConfirmed,source,exactReturn,updatedAt:now,revision:w.ticketOddsRevision};
  w.audit.push({action:input.clear?'clear-placed-odds':'save-placed-odds',at:now,by:'organizer',previous,previousTicket,odds:value});
  return {ok:true,placedTicket:w.placedTicket,revision:w.ticketOddsRevision};
 });
}

return {gamesNeedingBoxscore, boxscoreURL, parseBoxscore, failure, ensure, ingest, attachBoxscore, collectBoxscores, lockDue, savePick, editPick, resetPick, resetParlay, importLegacy, publicWeek, payerFromScores, payerFromFantasy, activateRelease, writable, savePlacedOdds};
})(LAB_CRYPTO);

/* ── server/supabase-store.mjs ── */
modules['supabase-store.mjs'] = (function (crypto) {
// Postgres compare-and-swap keeps the existing synchronous domain operations atomic
// across independent Edge workers. No read/modify/write without a revision check.
const {failure} = modules['engine.mjs'];
class MemoryStore {
 constructor(state={v:2,seasons:{}}){this.state=structuredClone(state);}
 read(){return structuredClone(this.state);}
 transact(fn){const next=this.read(),out=fn(next);this.state=next;return out;}
}
function rpcClient(url,key,fetcher=fetch){
 return async(op,args={})=>{
  const r=await fetcher(url+'/rest/v1/rpc/league_parlay_rpc',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({op,args}),signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw failure('The parlay service is temporarily unavailable.',503);
  return r.json();
 };
}
async function transaction(rpc,fn){
 for(let i=0;i<6;i++){
  const snapshot=await rpc('read'),store=new MemoryStore(snapshot.state);
  const value=fn(store);
  if(JSON.stringify(store.state)===JSON.stringify(snapshot.state))return value;
  if(await rpc('commit',{revision:snapshot.revision,state:store.state}))return value;
 }
 throw failure('The board changed while saving. Refresh and try again.',409);
}
const digest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(String(s))))).map(x=>x.toString(16).padStart(2,'0')).join('');
function randomToken(){return Array.from(crypto.getRandomValues(new Uint8Array(32))).map(x=>x.toString(16).padStart(2,'0')).join('');}
function constantEqual(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let mismatch=0;for(let i=0;i<a.length;i++)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);return mismatch===0;}

return {MemoryStore, rpcClient, transaction, digest, randomToken, constantEqual};
})(LAB_CRYPTO);

/* The live collector reads ESPN. The lab writes its own scoreboard (backend.js). */
modules['supabase-collector.mjs'] = { collect: async () => ({ ok: true, disabled: true }) };
/* ── server/supabase-runtime.mjs ── */
modules['supabase-runtime.mjs'] = (function (crypto) {
const {ROSTER} = modules['domain.mjs'];
const {ensure,publicWeek,savePick,resetPick,resetParlay,failure,lockDue,writable,savePlacedOdds,editPick} = modules['engine.mjs'];
const {transaction,digest,randomToken,constantEqual} = modules['supabase-store.mjs'];
const {collect} = modules['supabase-collector.mjs'];

function edgeApp(rpc,{clock=Date.now,fetchJSON,managerFor}={}){
 return async req=>{
  const headers={'Content-Type':'application/json','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Allow-Methods':'GET, POST, OPTIONS'};
  const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
  try{
   const origin=req.headers.get('origin');
   if(origin&&origin!=='https://lab.invalid')throw failure('Origin not allowed',403);
   if(origin){headers['Access-Control-Allow-Origin']=origin;headers.Vary='Origin';}
   if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
   const path=new URL(req.url).pathname.replace(/^.*\/league-parlay(?=\/|$)/,'');
   if(path==='/health'&&req.method==='GET')return json({ok:true,preview:false,storage:'supabase'});
   const config=await rpc('config'),year=config.year,startWeek=1;
   if(!Number.isInteger(year)||!Number.isInteger(config.launch_week))throw failure('Parlay preparation is incomplete.',503);
   async function body(){
    if(Number(req.headers.get('content-length')||0)>16384)throw failure('Request too large',413);
    const reader=req.body?.getReader();let size=0;const chunks=[];
    if(reader){while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>16384){await reader.cancel();throw failure('Request too large',413);}chunks.push(value);}}
    const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.length;}
    try{return JSON.parse(new TextDecoder().decode(bytes)||'{}');}catch{throw failure('Invalid JSON');}
   }
   async function session(){
    const token=(req.headers.get('authorization')||'').replace(/^Bearer /,'');
    if(!token||token.length>200)throw failure('Select your name or reopen your private organizer link.',401);
    const s=await rpc('session',{hash:await digest(token)});
    if(!s||s.expires<clock()||(s.role==='organizer'&&s.version!==config.organizer_hash?.slice(0,16)))throw failure('Open your private organizer link again, or select your member name.',401);
    return s;
   }
   if(path==='/collect'&&req.method==='POST'){
    const token=(req.headers.get('authorization')||'').replace(/^Bearer /,'');
    if(!config.collector_secret||!constantEqual(token,config.collector_secret))throw failure('Not authorized',401);
    if(!config.collection_enabled)return json({ok:true,disabled:true});
    const result=await collect(rpc,config,{clock,fetchJSON,managerFor});
    return json(result,result.ok?200:502);
   }
   if(path==='/api/parlay/session'&&req.method==='POST'){
    // Persisted limit spans workers; no raw IP addresses are saved.
    const ip=req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||'unknown';
    if(!await rpc('limit',{hash:await digest(ip)}))throw failure('Too many attempts. Try again in a minute.',429);
    const b=await body();let role='member',member=b.member;
    if(b.key){if(!/^[a-f0-9]{64}$/.test(config.organizer_hash||'')||!constantEqual(await digest(b.key),config.organizer_hash))throw failure('Organizer link is invalid or has been replaced.',403);role='organizer';member='Zach';}
    else if(!ROSTER.includes(member))throw failure('Choose your name in the app.');
    const token=randomToken(),expires=clock()+365*86400000;
    await rpc('add_session',{hash:await digest(token),role,member,expires,version:config.organizer_hash?.slice(0,16)||''});
    return json({token,role,member,expires});
   }
   if(path==='/api/parlay/me'&&req.method==='GET'){const s=await session();return json({role:s.role,member:s.member,expires:s.expires});}
   if((path==='/api/parlay/state'||path==='/api/parlay/readiness')&&req.method==='GET'){
    return json(await transaction(rpc,store=>{
     store.transact(state=>{ensure(state,year,config.launch_week);for(const w of Object.values(state.seasons[year].weeks))lockDue(w,clock());});
     const s=store.read().seasons[year],w=s.weeks[s.current];
     if(path.endsWith('/readiness'))return {preview:false,year,current:s.current,collectorEnabled:config.collection_enabled,organizerConfigured:/^[a-f0-9]{64}$/.test(config.organizer_hash||''),durableStorage:true,imported:!!s.weeks[s.release?.cutoverWeek??s.current]?.imported,writable:writable(s),cutoverWeek:s.release?.cutoverWeek??null,unresolved:w.unmapped.length,lastCollection:s.collector?.lastSuccess||null};
     return {v:2,supportsPickReset:true,supportsSelectiveThursdayReset:true,supportsTrackingEntry:true,supportsTicketReceipt:true,supportsAdjustedSpreads:true,supportsAdjustedTotals:true,supportsPickEdit:true,year,current:s.current,roster:ROSTER,preview:false,writable:writable(s),weeks:Object.values(s.weeks).filter(w=>w.week>=startWeek).sort((a,b)=>b.week-a.week).map(w=>publicWeek(w,clock()))};
    }));
   }
   if(['/api/parlay/pick','/api/parlay/placed-odds','/api/parlay/review','/api/parlay/reset','/api/parlay/reset-pick','/api/parlay/edit-pick'].includes(path)&&req.method==='POST'){
    const actor=await session(),b=await body();
    if(path!=='/api/parlay/pick'&&actor.role!=='organizer')throw failure('Organizer access required',403);
    if(b.year!==year||!Number.isInteger(b.week)||b.week<1||b.week>18)throw failure('Invalid season or week');
    return json(await transaction(rpc,store=>{
     const s=store.read().seasons[year];
     if(!writable(s))throw failure('Launch migration is not complete. Picking remains on the current app.',503);
     if(path==='/api/parlay/pick'){
      if(b.week!==s.current)throw failure('Only the current week is open for picks.',409);
      return savePick(store,year,b.week,actor,b,clock());
     }
     if(b.week>s.current)throw failure('Invalid season or week');
     if(path==='/api/parlay/edit-pick')return editPick(store,year,b.week,actor,b,clock());
     if(path==='/api/parlay/reset-pick')return resetPick(store,year,b.week,actor,b,clock());
     if(path==='/api/parlay/reset'){if(b.week!==s.current)throw failure('Only the current parlay can be reset.',409);return resetParlay(store,year,b.week,actor,clock(),b);}
     if(path==='/api/parlay/placed-odds')return savePlacedOdds(store,year,b.week,actor,b,clock());
     if(!ROSTER.includes(b.member)||!['hit','miss','push','pending'].includes(b.result))throw failure('Invalid review');
     const note=String(b.note||'').trim();if(note.length>300)throw failure('Optional note must be 300 characters or less.');
     store.transact(state=>{const w=state.seasons[year].weeks[b.week],p=w?.picks[b.member];if(!p?.lockedAt)throw failure('Only locked selections can be settled manually.');const g=w.games.find(g=>g.id===p.gameId);if(g?.state==='in'||(g?.state==='pre'&&clock()<g.kick))throw failure('Wait until the game finishes.');if(p.market!=='prop'&&!p.missingQuote&&g?.status==='STATUS_FINAL')throw failure('Standard final results are calculated automatically.');p.manualResult=b.result;p.reviewNote=note;w.audit.push({at:clock(),action:'review',member:b.member,result:b.result,note,by:'organizer'});});return {ok:true};
    }));
   }
   throw failure('Not found',404);
  }catch(e){return json({error:e.status?e.message:'The parlay service could not complete that request.'},e.status||500);}
 };
}

return {edgeApp};
})(LAB_CRYPTO);

/* ── supabase/functions/league-oracle/index.ts ── */
modules.oracle = function (createClient, Deno, Date, crypto) {
const enc=new TextEncoder(), hex=(b           )=>[...b].map(x=>x.toString(16).padStart(2,'0')).join('');
const hash=async(s       )=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s))));
const token=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const baseHeaders={'Content-Type':'application/json','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Allow-Methods':'GET, POST, OPTIONS'};
const validScore=(v        )=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=300;
// The league opens a new editorial week every Tuesday at 4 AM Eastern.
// Use wall-clock parts so daylight saving changes do not shift the cutoff.
const bettingWeek=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));const wall=Date.UTC(+p.year,+p.month-1,+p.day,+p.hour);return Math.min(18,Math.max(1,1+Math.floor((wall-Date.UTC(2026,8,8,4))/604800000)));};
const fail=(m       ,n=400)=>Object.assign(Error(m),{status:n});
Deno.serve(async req=>{const origin=req.headers.get('origin'),headers={...baseHeaders,...(origin==='https://lab.invalid'?{'Access-Control-Allow-Origin':origin,Vary:'Origin'}:{})};const json=(x        ,n=200)=>new Response(JSON.stringify(x),{status:n,headers});try{
 if(origin&&origin!=='https://lab.invalid')throw fail('Origin not allowed',403); if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 const path=new URL(req.url).pathname.replace(/^.*\/league-oracle(?=\/|$)/,'');
 const db=createClient(Deno.env.get('SUPABASE_URL') ,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') );
 const body=async()=>{const x=await req.json().catch(()=>{throw fail('Invalid JSON')});if(JSON.stringify(x).length>100000)throw fail('Request too large',413);return x};
 const session=async()=>{const t=(req.headers.get('authorization')||'').replace(/^Bearer /,'');if(!/^[a-f0-9]{64}$/.test(t))throw fail('Reopen your private Hurdstradamus link.',401);const {data}=await db.from('oracle_editor_sessions').select('*').eq('token_hash',await hash(t)).gt('expires_at',new Date().toISOString()).maybeSingle();if(!data)throw fail('Reopen your private Hurdstradamus link.',401);return data};
 if(path==='/health')return json({ok:true,storage:'supabase',release:'v105',decimalScores:true});
 if(path==='/api/oracle/session'&&req.method==='POST'){const b=await body();if(typeof b.key!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(b.key))throw fail('Invalid editor link.',403);const {data:cap,error}=await db.from('oracle_capabilities').select('*').eq('capability_hash',await hash(b.key)).eq('active',true).maybeSingle();if(error)throw fail('Oracle storage is unavailable.',503);if(!cap)throw fail('Editor link is invalid or inactive.',403);const raw=token(),expires=new Date(Date.now()+365*864e5).toISOString(),{error:insertError}=await db.from('oracle_editor_sessions').insert({token_hash:await hash(raw),expires_at:expires,capability_id:cap.id});if(insertError)throw fail('Could not create editor session.',503);return json({token:raw,role:'oracle_editor',member:'Hurd',expires});}
 if(path==='/api/oracle/me'){await session();return json({role:'oracle_editor',member:'Hurd'});}
 if(path==='/api/oracle/state'){const editor=new URL(req.url).searchParams.get('editor')==='1';if(editor)await session();const {data,error}=await db.from('oracle_weeks').select('week,published_at,published,predictions,draft_predictions').order('week');if(error)throw fail('Oracle storage is unavailable.',503);const weeks=(data||[]).map((w    )=>({week:w.week,published:w.published,publishedAt:w.published_at,predictions:editor?(w.draft_predictions||[]):(w.published?(w.predictions||[]):[])}));const current=bettingWeek();if(!weeks.some(w=>w.week===current))weeks.push({week:current,published:false,publishedAt:null,predictions:[]});weeks.sort((a,b)=>a.week-b.week);return json({year:2026,current,weeks});}
 if(['/api/oracle/save','/api/oracle/publish'].includes(path)&&req.method==='POST'){await session();const b    =await body(),publish=path.endsWith('/publish');if(!Number.isInteger(b.week)||b.week<1||b.week>18||!Array.isArray(b.predictions)||b.predictions.length<1||b.predictions.length>8)throw fail('Add the scheduled matchups before saving.');for(const [index,p] of b.predictions.entries()){if(p?.awayScore!==null&&!validScore(p?.awayScore))throw fail(`Matchup ${index+1}: enter an away score from 0 to 300; decimals are allowed.`);if(p?.homeScore!==null&&!validScore(p?.homeScore))throw fail(`Matchup ${index+1}: enter a home score from 0 to 300; decimals are allowed.`);if(!p?.id||!p.matchup?.away?.id||!p.matchup?.home?.id||typeof p.winner!=='string'||typeof p.awayRecord!=='string'||typeof p.homeRecord!=='string'||typeof p.writeup!=='string'||p.writeup.length>10000||(p.awayScore!==null&&!validScore(p.awayScore))||(p.homeScore!==null&&!validScore(p.homeScore)))throw fail('The draft contains an invalid matchup.');}if(publish&&(b.predictions.length!==6||b.predictions.some((p    )=>!p.winner||!validScore(p.awayScore)||!validScore(p.homeScore)||p.awayScore<0||p.homeScore<0||!p.awayRecord.trim()||!p.homeRecord.trim()||!p.writeup.trim())))throw fail('Complete all six predictions with valid scores, records, and write-up before publishing.');
 const ids=new Set        ();for(const p of b.predictions){if(typeof p.id!=='string'||ids.has(p.id))throw fail('Each scheduled matchup must appear once.');ids.add(p.id);}const row={week:b.week,draft_predictions:b.predictions,updated_at:new Date().toISOString(),...(publish?{published:true,published_at:new Date().toISOString(),predictions:b.predictions}:{})};const {error}=await db.from('oracle_weeks').upsert(row,{onConflict:'week'});if(error)throw fail('Could not save the Oracle.',503);return json({ok:true,published:publish});}
 throw fail('Not found',404);
}catch(e){return new Response(JSON.stringify({error:(e       ).message||'The Oracle could not complete that request.'}),{status:(e       ).status||500,headers});}});

};
modules.crypto = LAB_CRYPTO;
window.LAB_ENGINE = modules;
})();
