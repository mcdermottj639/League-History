/* Parlay v2 is launch-gated. No writes to legacy Firebase; the legacy reader remains intact. */
(function(){
 'use strict';
 const legacy=window.LeagueParlay,LH=window.LeagueHistory,KEY='lh:parlay-session:v2',CACHE='lh:parlay-state:v2',ACTIVE='lh:parlay-enabled:v2';
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const read=k=>{try{return JSON.parse(localStorage.getItem(k)||'null');}catch{return null;}},write=(k,v)=>{try{v?localStorage.setItem(k,JSON.stringify(v)):localStorage.removeItem(k);}catch{}};
 let invite=null,configRequest=null,paintId=0,sharedPick=null,receipt=null;try{const m=/(?:^#|&)parlay-organizer=([A-Za-z0-9_-]{43})(?:&|$)/.exec(location.hash);if(m){invite=m[1];history.replaceState(null,'',location.pathname+location.search);}}catch{}
 const S={host:null,cr:null,config:null,data:null,tab:'picks',week:null,manualWeek:false,manage:false,target:'',draft:null,editing:false,busy:false,message:'',error:false,session:read(KEY),pending:false,authTried:false,verified:false,configError:false,refreshing:false,checking:false,props:{},fix:{}};
 window.ParlayNext={entry:!!invite};
 /* LAB: forget who is signed in when Organizer tools is switched. */
 window.LabParlay={reset(all){Object.assign(S,{session:null,verified:false,authTried:false,manage:false,target:'',draft:null,editing:false,message:'',error:false,props:{},fix:{}},all?{data:null,week:null,tab:'picks'}:{});write(KEY,null);if(all)write(CACHE,null);}};
 const money=n=>n==null?'—':n.toLocaleString(undefined,{style:'currency',currency:'USD'}),sign=n=>n==null?'—':(n>0?'+':'')+n.toLocaleString();
 const name=m=>LH?.name(m)||m,me=()=>LH?.me(),owns=()=>S.host?.dataset.view==='parlay'&&S.host?.dataset.parlayMode==='next',admin=()=>S.verified&&S.session?.role==='organizer',week=()=>S.data?.weeks.find(w=>w.week===S.week),member=()=>S.manage&&admin()?S.target:me();
 const age=t=>{if(!t)return 'No update yet';const n=Math.max(0,Math.floor((Date.now()-t)/1000));return n<60?`${n}s ago`:n<3600?`${Math.floor(n/60)}m ago`:`${Math.floor(n/3600)}h ago`;};
 const kickoff=t=>new Date(t).toLocaleString(undefined,{weekday:'short',hour:'numeric',minute:'2-digit'});
 const badge=(s)=>`<span class="pn-badge pn-${s}">${({upcoming:'Upcoming',live:'Live',hit:'Hit',miss:'Miss',push:'Push',pending:'Pending review'})[s]||esc(s)}</span>`;
 async function config(){
  if(S.config)return S.config;
  if(!configRequest)configRequest=(async()=>{
   try{const r=await fetch('parlay/config.json',{cache:'no-store',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error();const c=await r.json();if(typeof c.enabled!=='boolean'||(c.enabled&&(typeof c.api!=='string'||!Number.isInteger(c.year))))throw Error();
    if(c.enabled){write(ACTIVE,c);S.config=c;}
    else if(read(ACTIVE)?.enabled)throw Error('The upgraded parlay is temporarily unavailable.');
    else S.config=c;
    S.configError=false;return S.config;
   }catch{S.configError=true;const saved=read(ACTIVE);if(saved?.enabled){S.config=saved;return saved;}throw Error('Could not check the parlay connection. Try again when connected.');}
   finally{configRequest=null;}
  })();return configRequest;
 }
 async function api(path,body,authenticated=false,token=S.session?.token){
  const base=S.config.api||'',r=await fetch(base+'/api/parlay/'+path,{method:body?'POST':'GET',cache:'no-store',signal:AbortSignal.timeout(15000),headers:{...(body?{'Content-Type':'application/json'}:{}),...(authenticated&&token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
  let j;try{j=await r.json();}catch{throw Error('The parlay service is unavailable.');}if(!r.ok){if(r.status===401){S.session=null;S.verified=false;write(KEY,null);S.manage=false;}throw Object.assign(Error(j.error||'Could not complete that request.'),{status:r.status});}return j;
 }
 function say(message,error=false){S.message=message;S.error=error;}
 async function restore(){
  if(S.session?.api!==undefined&&(S.session.api!==S.config.api||S.session.year!==S.config.year)){S.session=null;S.verified=false;write(KEY,null);}
  if(invite){const key=invite;try{S.session={...await api('session',{key}),api:S.config.api,year:S.config.year};invite=null;S.verified=true;write(KEY,S.session);S.authTried=true;window.dispatchEvent(new CustomEvent('parlay-organizer-ready'));S.manage=true;S.target='Zach';say('Organizer access is ready on this device.');}catch(e){S.verified=false;say(e.message,true);}}
  else if(S.session&&!S.authTried){try{const auth=await api('me',null,true);S.session={...S.session,...auth,api:S.config.api,year:S.config.year};S.verified=true;S.authTried=true;write(KEY,S.session);if(admin()&&!me())window.dispatchEvent(new CustomEvent('parlay-organizer-ready'));}catch(e){S.verified=false;say(e.message,true);}}

  if(!admin()&&window.LeagueOwner?.is()){
   const key=window.LeagueOwnerLinks?.parlayKey();
   if(key)try{
    const auth=await api('session',{key});
    if(auth.role!=='organizer')throw Error('Could not verify organizer access.');
    S.session={...auth,api:S.config.api,year:S.config.year};S.verified=true;S.authTried=true;write(KEY,S.session);
    say('Your parlay management access is ready.');
   }catch(e){say(e.message,true);}
  }
 }
 async function memberSession(m){if(admin())return S.session;if(!m)throw Error('Choose your name at the top of the app first.');if(!S.session||!S.verified||S.session.member!==m){S.session={...await api('session',{member:m}),api:S.config.api,year:S.config.year};S.verified=true;write(KEY,S.session);}return S.session;}
 async function refresh(force=false){if(S.refreshing)return;S.refreshing=true;try{const data=await api('state');if(data.year!==S.config.year||!Array.isArray(data.weeks)||!Array.isArray(data.roster))throw Error('Invalid parlay state');const changed=!S.manualWeek&&S.week!==data.current;S.data=data;if(changed||!data.weeks.some(w=>w.week===S.week)){S.week=data.current;S.draft=null;S.editing=false;}write(CACHE,{api:S.config.api,at:Date.now(),data});S.pending=S.configError||data.writable===false;if(force)say(S.pending?'The parlay is temporarily read-only.':'Updated just now.');}catch(e){S.pending=true;if(force||!S.data)say('Could not refresh. Showing the last saved data; editing is unavailable.',true);}finally{S.refreshing=false;S.checking=false;if(owns()&&!S.busy&&!S.host.querySelector('input:focus,textarea:focus,select:focus'))render();}}
 const pickFor=m=>week()?.ticket.legs.find(p=>p.member===m);
 const pickLocked=()=>week().ticket.locked&&!week().replacementSlots?.[member()];
 const categoryOpen=(g,market)=>!week().ticket.legs.some(p=>p.member!==member()&&p.gameId===g.id&&(p.market==='prop')===(market==='prop'));
 const available=(g,market='spread')=>g.state==='pre'&&Date.now()<g.kick&&categoryOpen(g,market);
 const adjustedPick=p=>p?.adjustedSpread||p?.adjustedTotal;
 const canAdjust=market=>market==='spread'?S.data.supportsAdjustedSpreads:market==='total'&&S.data.supportsAdjustedTotals;
 const lineText=(d,line)=>d.market==='total'?`${d.side==='over'?'Over':'Under'} ${line}`:`${d.side} ${sign(line)}`;
 function draftHTML(g){
  const d=S.draft;if(!d||d.gameId!==g.id)return '';
  const q=available(g)&&g.markets.find(q=>q.market===d.market&&q.side===d.side),pricing=globalThis.LeagueSpreadPricing;
  const adjustable=q&&canAdjust(d.market)&&pricing?.valid(q.line,q.line,d.market),changed=d.adjustedLine!==undefined;
  const line=changed?d.adjustedLine:q?.line,price=changed?pricing?.estimate(q?.line,q?.odds,line,d.market,d.side):q?.odds,disabled=S.pending||S.busy||pickLocked();
  const kind=d.market==='total'?'total':'spread',title=kind==='total'?'Total':'Spread';
  return `<div class="pn-draft"><div class="pn-row"><b>${changed?esc(lineText(d,line)):esc(q?.label||'Selection unavailable')}</b><span aria-live="polite">${sign(price)}${changed?' · Estimated':''}</span></div>${adjustable?`<div class="pn-line-controls" role="group" aria-label="Adjust ${esc(d.side)} ${kind}"><button type="button" data-pn="line-down" aria-label="Decrease ${kind} by half a point" ${disabled||!pricing.valid(q.line,line-.5,d.market)?'disabled':''}>−0.5</button><output aria-live="polite" aria-label="Selected ${kind}">${esc(lineText(d,line))}</output><button type="button" data-pn="line-up" aria-label="Increase ${kind} by half a point" ${disabled||!pricing.valid(q.line,line+.5,d.market)?'disabled':''}>+0.5</button></div><div class="pn-row"><small>${changed?`${title} stays fixed. Odds estimated automatically.`:`Adjust ${kind} in half-point steps.`}</small>${changed?`<button type="button" class="pn-line-reset" data-pn="line-reset" ${disabled?'disabled':''}>Market ${kind==='total'?q.line:sign(q.line)}</button>`:''}</div>`:''}<button type="button" class="pn-primary" data-pn="save" ${!q||price==null||disabled?'disabled':''}>${S.busy?'Saving…':S.manage?'Save for '+esc(name(member())):'Save my pick'}</button></div>`;
 }
 function gameHTML(g,canPick){
  const cols=[['Spread','spread',[g.away,g.home]],['Total','total',['over','under']],['Moneyline','ml',[g.away,g.home]]];
  return `<article class="pn-game"><div class="pn-row"><b>${esc(g.away)} at ${esc(g.home)}</b><small>${esc(kickoff(g.kick))}</small></div>${!available(g)?'<p class="pn-note">Line already taken · prop still open</p>':`<div class="pn-markets">${cols.map(([title,market,sides])=>`<div><small>${title}</small>${sides.map(side=>{const q=g.markets.find(q=>q.market===market&&q.side===side),on=S.draft?.gameId===g.id&&S.draft?.market===market&&S.draft?.side===side;return `<button type="button" data-pn="select" data-game="${esc(g.id)}" data-market="${market}" data-side="${side}" aria-pressed="${!!on}" ${!q||S.pending||pickLocked()?'disabled':''} aria-label="${esc(q?.label||side+' unavailable')}"><b>${market==='total'?`${side==='over'?'Over':'Under'} ${q?.line??'—'}`:market==='spread'?`${esc(side)} ${sign(q?.line)}`:esc(side)}</b><span>${sign(q?.odds)}</span></button>`;}).join('')}</div>`).join('')}</div>`}${canPick?draftHTML(g)+propLineHTML(g):''}</article>`;
 }
 function propLineHTML(g){
  if(!available(g,'prop'))return '<p class="pn-prop-line pn-note">Prop already taken for this game</p>';
  const id=esc(g.id),d=S.props[g.id]||{};
  return `<div class="pn-prop-line"><small>Prop bet (write-in)</small><div class="pn-prop-row"><input data-prop-text="${id}" maxlength="120" placeholder="Player and exact bet" value="${esc(d.t||'')}" aria-label="Prop bet for ${esc(g.away)} at ${esc(g.home)}"><input data-prop-odds="${id}" inputmode="text" maxlength="8" placeholder="Odds" value="${esc(d.o||'')}" aria-label="Odds, optional"><button type="button" data-pn="prop-line" data-game="${id}" ${S.pending||S.busy||pickLocked()?'disabled':''}>Add</button></div></div>`;
 }
 function rowHTML(p){
  const g=p.game,stale=g&&Date.now()-g.seenAt>90000;
  const warnings=[p.staleQuote?'Last available pregame quote':'',p.missingQuote?'Kickoff quote unavailable':'',stale&&p.result==='live'?'Score update delayed':''].filter(Boolean);
  if(p.staleQuote&&p.quote?.observedAt)warnings.push('Quote observed '+age(p.quote.observedAt));
  return `<div class="pn-leg"><div class="pn-row"><div class="pn-member">${S.cr?S.cr(p.member,28):''}<b>${esc(name(p.member))}</b>${p.member===me()?'<span class="lg-you">YOU</span>':''}</div>${badge(p.result)}</div><p><b>${esc(p.quote?.label||p.original?.label||p.description)} · ${sign(p.quote?.odds)}</b></p>${g&&['in','post'].includes(g.state)&&Number.isFinite(g.awayScore)&&Number.isFinite(g.homeScore)?`<p>${esc(g.away)} ${g.awayScore} — ${esc(g.home)} ${g.homeScore} <small>${esc(g.detail)}</small></p>`:`<small class="pn-block">${g?esc(kickoff(g.kick)):'Matchup needs review'}${p.lockedAt?(p.trackingEntry?' · Tracking entry locked':' · Locked at kickoff'):''}</small>`}${p.progress&&(p.result==='live'||p.market==='prop')?`<p class="pn-position">${esc(p.progress)}</p>`:''}${warnings.length?`<small class="pn-block">${esc(warnings.join(' · '))}</small>`:''}${adjustedPick(p)?`<small class="pn-block">Adjusted ${p.market==='total'?'total':'spread'} · Estimated odds</small>`:''}${p.trackingEntry?'<small class="pn-block">Tracking entry · original ticket odds entered by organizer</small>':''}${p.addedBy==='organizer'?'<small class="pn-block">Added by organizer</small>':''}${p.reviewNote?`<small class="pn-block">Reviewed: ${esc(p.reviewNote)}</small>`:''}${admin()&&!S.pending&&p.lockedAt&&p.game?.state!=='in'&&(p.market==='prop'||p.result==='pending'||p.manualResult)?`<details class="pn-review" data-detail="review-${esc(p.member)}"><summary>Review result</summary><label>Outcome<select data-review="${esc(p.member)}"><option value="pending">Pending</option><option value="hit">Hit</option><option value="miss">Miss</option><option value="push">Push / void</option></select></label><button data-pn="review" data-member="${esc(p.member)}">Save result</button></details>`:''}</div>`;
 }
 function trackingHTML(w){
  const games=w.games.filter(g=>categoryOpen(g,'spread')||categoryOpen(g,'prop'));
  return `<details class="pn-card" data-detail="tracking"><summary>Add pick for tracking</summary><label>Game<select id="pn-tracking-game"><option value="">Choose a game</option>${games.map(g=>`<option value="${esc(g.id)}">${esc(g.away)} at ${esc(g.home)}${!categoryOpen(g,'spread')?' · Player prop only':!categoryOpen(g,'prop')?' · Spread / total / moneyline only':''}</option>`).join('')}</select></label><label id="pn-tracking-player-field">Player / pick<input id="pn-tracking-description" maxlength="120" placeholder="James Cook ATTD"></label><label>Odds (optional)<input id="pn-tracking-odds" inputmode="text" placeholder="Leave blank if unknown"></label><details data-detail="tracking-type"><summary>Spread, total or moneyline instead</summary><label>Bet type<select id="pn-tracking-market"><option value="prop">Player prop</option><option value="spread">Spread</option><option value="total">Total</option><option value="ml">Moneyline</option></select></label></details><label id="pn-tracking-side-field" style="display:none">Selection<select id="pn-tracking-side"><option value="away">Away team</option><option value="home">Home team</option><option value="over">Over</option><option value="under">Under</option></select></label><label id="pn-tracking-line-field" style="display:none">Line<input id="pn-tracking-line" inputmode="decimal" placeholder="e.g. -3.5 or 47.5"></label><button data-pn="tracking" ${S.pending||S.busy?'disabled':''}>Save pick</button></details>`;
 }
 function trackingFields(){
  const market=S.host.querySelector('#pn-tracking-market').value;
  S.host.querySelector('#pn-tracking-player-field').style.display=market==='prop'?'':'none';
  S.host.querySelector('#pn-tracking-side-field').style.display=market==='prop'?'none':'';
  S.host.querySelector('#pn-tracking-line-field').style.display=['spread','total'].includes(market)?'':'none';
 }
 function picksHTML(w){
  const p=pickFor(member()),unmapped=w.unmapped.find(x=>x.member===member()),closed=S.week!==S.data.current||p?.lockedAt||pickLocked(),canPick=member()&&!closed;
  let out=`<div class="pn-row"><h2 class="pn-title">${p?'Your pick is in':'Choose your pick'}</h2><b>${w.ticket.legs.length} of 12 picks in</b></div>`;
  if(S.manage&&admin())out+=`<section class="pn-card"><div class="pn-row"><b>Manage picks</b><button data-pn="manage">Close</button></div><label>Pick for<select id="pn-target">${S.data.roster.map(m=>`<option value="${m}" ${m===S.target?'selected':''}>${esc(name(m))}${pickFor(m)?' · pick saved':''}</option>`).join('')}</select></label><small>Uses this member’s pick slot and record.</small></section>`;
  if(admin()&&S.manage&&S.data.supportsTrackingEntry&&!p&&S.week===S.data.current)out+=trackingHTML(w);
  if(p)out+=`<section class="pn-card pn-saved ${['hit','miss','push'].includes(p.result)?'pn-saved-'+p.result:''}"><div>${['hit','miss','push'].includes(p.result)?`<strong class="pn-pick-outcome">${({hit:'Won',miss:'Lost',push:'Push'})[p.result]}</strong>`:''}<b>${esc(p.quote?.label)} · ${sign(p.quote?.odds)}</b><small class="pn-block">${p.lockedAt?(p.trackingEntry?'Tracking entry · locked':'Locked at kickoff'):adjustedPick(p)?`Saved · ${p.market==='total'?'total':'spread'} fixed`:'Saved · updates until kickoff'}${adjustedPick(p)?' · Estimated odds':''}${S.manage?' · '+esc(name(member())):''}</small></div><div class="pn-actions"><button data-pn="edit" ${closed?'disabled':''}>${S.editing?'Done':'Change'}</button><button data-pn="clear" ${closed||S.pending?'disabled':''}>Clear</button></div></section>`;
  if(p&&p.market==='prop'&&admin()&&S.manage&&S.data.supportsPickEdit){const f=S.fix[member()]||{};out+=`<details class="pn-card pn-fix" data-detail="fix-prop"><summary><b>Fix this prop</b><small class="pn-block">Add the odds or the player’s full name. Works after kickoff.</small></summary><label>Prop<input id="pn-fix-text" data-fix="t" type="text" maxlength="120" autocomplete="off" value="${esc(f.t??p.quote?.label??p.description??'')}" placeholder="e.g. Kyren Williams anytime TD"></label><label>Odds (optional)<input id="pn-fix-odds" data-fix="o" type="text" inputmode="text" maxlength="8" autocomplete="off" value="${esc(f.o??(p.quote?.odds??''))}" placeholder="e.g. +150"></label><p class="pn-note">Use first and last name so the box score can grade it (e.g. “Kyren Williams anytime TD”).</p><button data-pn="fix-prop" class="pn-primary" ${S.pending||S.busy?'disabled':''}>Save prop</button></details>`;}
  if(p&&admin()&&S.manage&&S.data.supportsPickReset&&S.week===S.data.current)out+=`<section class="pn-card"><b>Bet didn’t get placed?</b><p class="pn-note">Reset only ${esc(name(member()))}’s pick, even after kickoff, so they can choose an upcoming game. Other picks stay saved. Actual ticket odds will be cleared.</p><button data-pn="reset-pick" ${S.pending||S.busy?'disabled':''}>Reset this person’s pick</button></section>`;
  if(w.replacementSlots?.[member()]&&!S.manage)out+='<p class="pn-note">Your pick was reset. Choose an upcoming game.</p>';
  if(unmapped)out+=`<div class="pn-card"><b>Existing pick needs a matchup</b><p>${esc(unmapped.original?.label)}</p><small>Select its game below to keep tracking it. The original entry has been retained.</small></div>`;
  if(!member())out+='<p class="pn-note">Choose your name in the app header to save a pick. You can still view the shared ticket.</p>';
  if(pickLocked())out+='<p class="pn-note"><b>This parlay is locked.</b> A game on this ticket has started, so picks are locked.</p>';
  if((!p||S.editing)&&!(S.manage&&admin()&&S.data.supportsTrackingEntry&&!p&&(w.ticket.locked||!w.games.some(g=>g.state==='pre'&&Date.now()<g.kick)))){const games=[...w.games.filter(g=>available(g)),...w.games.filter(g=>!available(g)&&canPick&&available(g,'prop'))];out+=`<p class="pn-note">DraftKings via ESPN · Updated ${esc(age(w.updatedAt))}${w.feedError?' · Feed delayed':''}</p>`;
   out+=games.length?games.map(g=>gameHTML(g,canPick)).join(''):'<div class="pn-card">No available games with open kickoffs. Check back for the next board.</div>';

   out+='<p class="pn-note">Each game allows one spread, total or moneyline pick plus one player prop. One pick per member. Odds on a prop are optional. Anytime TDs, yards and receptions grade from the ESPN box score after the game; anything else stays pending for organizer review.</p>';
  }
  out+=`<section class="pn-card pn-members"><details data-detail="who"><summary>Who is in · ${w.ticket.legs.length} members</summary><p class="pn-note">Updated ${esc(age(w.updatedAt))}${w.feedError?' · Feed delayed':''} · Market lines update until kickoff; adjusted lines stay fixed.</p>${w.ticket.legs.map(rowHTML).join('')||'<p>Nobody has submitted yet.</p>'}</details><details data-detail="missing"><summary>Still to pick · ${12-w.ticket.legs.length} members</summary><p>${S.data.roster.filter(m=>!pickFor(m)).map(m=>esc(name(m))).join(' · ')||'Everyone is in.'}</p></details></section>`;return out;
 }
 function payerHTML(w){const p=w.payer;return `<div class="pn-payer"><small>THIS WEEK’S $10</small><p>${p?.status==='ready'?`<b>${p.members[0]==='Zach'?'Zach covers this week’s $10':esc(name(p.members[0]))+' owes Zach $10'}</b> · Week ${p.previousWeek} low: ${p.score}`:p?.status==='tie'?`Tied low score: ${p.members.map(m=>esc(name(m))).join(' / ')} · payer to be decided`:w.week===1?'Week 1 · reimbursement to be decided. No prior week’s score.':'Awaiting the prior week’s final fantasy scores.'}</p></div>`;}
 function receiptHTML(w){
  if(!admin()||!S.data.supportsTicketReceipt)return '';
  const r=receipt?.week===S.week?receipt:null;
  return `<details class="pn-card" data-detail="receipt" ${r?'open':''}><summary>Add DraftKings screenshot</summary><p class="pn-note">Read odds, wager, To Pay and pick count from a screenshot. Review before saving to Week ${S.week}. The photo stays on this device; confirmed totals are shared.</p><label>Ticket screenshot<input id="pn-receipt-file" type="file" accept="image/png,image/jpeg,image/webp" ${S.pending||S.busy?'disabled':''}></label>${r?`<img class="pn-receipt-preview" src="${esc(r.url)}" alt="Ticket screenshot for review"><p class="pn-note">${r.reading?'Reading screenshot…':r.error?esc(r.error):'Check every field against the photo.'}</p>${!r.reading?`<label>American odds<input id="pn-receipt-odds" inputmode="text" value="${esc(r.odds??'')}"></label><label>Wager ($)<input id="pn-receipt-stake" inputmode="decimal" value="${esc(r.stake??'')}"></label><label>To Pay ($) — not Cash Out<input id="pn-receipt-return" inputmode="decimal" value="${esc(r.potentialReturn??'')}"></label><label>Picks on ticket<input id="pn-receipt-count" inputmode="numeric" value="${esc(r.legCount??'')}"></label><p class="pn-note">${r.legCount===null?'Pick count needs review.':`${r.legCount} picks on photo · ${w.ticket.legs.length} tracked in app.${r.legCount!==w.ticket.legs.length?' Counts differ — review the missing or extra selections.':''}`} A collapsed screenshot cannot confirm individual legs. Check the full View Legs ticket.</p><label class="pn-check"><input id="pn-receipt-confirm" type="checkbox" ${r.legsConfirmed?'checked':''}>I checked every tracked selection against the full ticket.</label><button data-pn="save-receipt" class="pn-primary" ${S.pending||S.busy?'disabled':''}>Confirm totals and save to Week ${S.week}</button>`:''}<button data-pn="cancel-receipt" ${S.busy?'disabled':''}>Cancel</button>`:''}</details>`;
 }
 function placedOddsHTML(w){const p=w.placedTicket;
  const extended=S.data.supportsTicketReceipt;
  return `<section class="pn-placed">${p?`<p class="pn-note">${p.source==='screenshot'?'Totals confirmed from screenshot':'Odds entered by organizer'}${p.legCount?` · ${p.legCount} picks on ticket`:''}. ${p.exactReturn?'Exact To Pay saved.':'Return calculated from entered odds.'}</p>`:'<p class="pn-note">Odds and potential return update automatically from the tracked picks.</p>'}${admin()?`<details data-detail="placed-odds"><summary>${p?'Edit actual odds':'Add actual odds'}</summary><label>Combined American odds<input id="pn-placed-odds" type="text" maxlength="24" placeholder="e.g. +12500" value="${p?.odds??''}" ${S.pending?'disabled':''}></label>${extended?`<label>Wager ($)<input id="pn-placed-stake" inputmode="decimal" value="${p?.stake??w.ticket.stake??10}"></label><label>Exact To Pay ($, optional)<input id="pn-placed-return" inputmode="decimal" value="${p?.exactReturn?p.potentialReturn:''}" placeholder="From ticket, not Cash Out"></label><label>Picks on ticket (optional)<input id="pn-placed-count" inputmode="numeric" value="${p?.legCount??''}"></label><label class="pn-check"><input id="pn-placed-confirm" type="checkbox" ${p?.legsConfirmed?'checked':''}>I checked every tracked selection against the full ticket.</label>`:''}<div class="pn-actions"><button data-pn="placed-odds" class="pn-primary" ${S.pending?'disabled':''}>Save actual odds</button>${p?`<button data-pn="clear-placed-odds" ${S.pending?'disabled':''}>Clear</button>`:''}</div></details>`:''}</section>${receiptHTML(w)}`;
 }
 function ticketHTML(w){const t=globalThis.LeagueTicketValues.apply(w.ticket,w.placedTicket),heading=({lost:'Ticket lost.',won:'Every leg hit.',refunded:'Ticket refunded.',collecting:'The ticket is taking shape.',incomplete:'Incomplete ticket.',empty:'Waiting for picks.',live:'Still alive.',pending:'Ticket needs confirmation.'})[t.status];
  const group=(key,title,collapse=false)=>{const legs=t.legs.filter(l=>key.includes(l.result));if(!legs.length)return '';return collapse?`<details class="pn-card" data-detail="completed"><summary>${title} · ${legs.length} legs</summary>${legs.map(rowHTML).join('')}</details>`:`<section class="pn-card"><h3>${title} · ${legs.length}</h3>${legs.map(rowHTML).join('')}</section>`;};
  const reset=admin()&&S.week===S.data.current&&t.resetEligible?`<section class="pn-card"><b>Thursday reset available</b><p class="pn-note">A Thursday leg lost. Choose who needs to pick again. Both options clear actual ticket odds; the lost attempt stays in Season tracking.</p><button data-pn="reset-parlay" ${S.pending||S.busy?'disabled':''}>Reset everyone’s picks</button>${S.data.supportsSelectiveThursdayReset?(t.thursdayResetMembers||[]).map(m=>`<button data-pn="reset-thursday-member" data-member="${esc(m)}" ${S.pending||S.busy?'disabled':''}>Reset only ${esc(name(m))}’s pick</button>`).join(''): ''}<p class="pn-note">Resetting one person keeps everyone else’s picks unchanged.</p></section>`:'';
  const prior=w.priorTickets?.length?`<section class="pn-card"><h3>Earlier Week ${w.week} attempt${w.priorTickets.length>1?'s':''}</h3>${w.priorTickets.map((x,i)=>`<p><b>Attempt ${i+1} · ${x.ticket.hit}/${x.ticket.legs.length} hit · ${esc(x.ticket.status)}</b><small class="pn-block">Reset after a Thursday miss · retained in Season tracking</small></p>`).join('')}</section>`:'';
  return `<h2 class="pn-title">${heading}</h2><p class="pn-note">Updated ${esc(age(w.updatedAt))}${w.feedError?' · Feed delayed':''} · ${t.locked?'Ticket locked at the first selected kickoff.':'Market lines update until kickoff; adjusted lines stay fixed.'}</p><section class="pn-card pn-ticket-summary"><b>${w.placedTicket?(w.placedTicket.legCount?`${w.placedTicket.legCount}-pick placed ticket`:'Placed ticket · DraftKings'):`${t.legs.length}-leg ${t.full?'parlay':'partial ticket'}`}</b><div class="pn-stats"><div><strong>${sign(t.combinedOdds)}</strong><small>${w.placedTicket?'Placed odds · DraftKings':t.oddsEstimated?'Estimated odds':'Tracked odds'}</small></div><div><strong>${money(t.stake)}</strong><small>Weekly stake</small></div><div><strong>${money(t.returned??t.estimatedReturn)}</strong><small>${t.oddsEstimated?'Est. return':t.returned!==null?'Tracked return':w.placedTicket?'To Pay':'Est. return'}</small></div></div><p class="pn-note">${t.returned!==null?(t.oddsEstimated?'Estimated net: ':'Tracked net: ')+money(t.net):t.estimatedReturn!==null?money(t.estimatedReturn-t.stake)+' potential profit':'Waiting for complete prices'}</p><div class="pn-progress" aria-label="${t.hit} hit, ${t.miss} missed, ${t.push} pushed">${t.legs.map(l=>`<span class="pn-${l.result}"></span>`).join('')}</div><p class="pn-note">${t.hit} hit · ${t.legs.filter(l=>l.result==='live').length} live · ${t.legs.filter(l=>l.result==='upcoming').length} upcoming${t.miss?' · '+t.miss+' missed':''}${t.push?' · '+t.push+' pushed':''}${t.legs.some(l=>l.result==='pending')?' · results pending':''}</p>${t.ticketMismatch?`<p class="pn-error"><b>${t.ticketLegCount} picks on ticket · ${t.legs.length} tracked.</b> The app is not tracking the complete placed ticket yet.</p>`:t.ticketUnverified?'<p class="pn-note">Ticket totals saved. Individual legs still need confirmation.</p>':''}${t.status==='pending'&&t.push?'<p class="pn-note">Push or void — final payout needs bookmaker confirmation.</p>':''}${payerHTML(w)}${placedOddsHTML(w)}</section>${prior}${reset}${group(['live'],'Live')}${group(['upcoming'],'Upcoming')}${group(['pending'],'Pending review')}${group(['hit','miss','push'],'Completed',true)}<p class="pn-note">${w.placedTicket?'Entered DraftKings odds and To Pay are used for this ticket. Individual records use tracked picks.':t.oddsEstimated?'Adjusted-line odds and payout are estimates based on the saved market prices; actual ticket may differ.':'Tracked using kickoff lines; actual ticket may differ.'}</p>`;
 }
 /* Average equal-stake decimal returns, then convert back to American odds.
    Signed American prices are discontinuous at evens and cannot be averaged
    directly. Each locked pick counts once; prices are never multiplied. */
 const oddsOf=v=>{const n=Number(String(v??'').replace(/[−–]/g,'-'));return Number.isFinite(n)&&Math.abs(n)>=100?n:null;};
 /* Only a price the kickoff lock froze counts. An unlocked, unpriced or
    flagged leg is left OUT and its absence is counted, so the tally can name
    its own population rather than quietly running short (the v51 rule). */
 const legOdds=l=>l.lockedAt&&!l.missingQuote?oddsOf(l.quote?.odds):null;
 const tally=nums=>{const v=nums.map(oddsOf).filter(n=>n!==null);if(!v.length)return null;const profit=v.reduce((sum,n)=>sum+(n>0?n/100:100/-n),0)/v.length;return {n:v.length,avg:Math.round(profit>=1?profit*100:-100/profit)};};
 const oddsLine=(t,estimated)=>t?`${sign(t.avg)} avg${estimated?' (est.)':''}`:'—';
 /* Same record stays first. Tied rows then follow the averaged American
    number, higher first (CC -110 before McD -238). Missing prices sink. */
 const byOdds=(a,b)=>{const ao=a.odds?.avg,bo=b.odds?.avg;if(ao==null&&bo==null)return 0;if(ao==null)return 1;if(bo==null)return -1;return bo-ao;};
 function seasonHTML(){
  const weeks=S.data.weeks.filter(w=>w.ticket.legs.length||w.placedTicket||(w.priorTickets||[]).length),tickets=weeks.flatMap(w=>[...(w.priorTickets||[]).map(x=>({...globalThis.LeagueTicketValues.apply(x.ticket,x.placedTicket),week:w.week,attempt:true,placed:x.placedTicket?.odds??null})),...(w.ticket.legs.length||w.placedTicket?[{...globalThis.LeagueTicketValues.apply(w.ticket,w.placedTicket),week:w.week,attempt:false,placed:w.placedTicket?.odds??null}]:[])]),settled=tickets.filter(t=>t.settled&&t.full),
  /* v143: a ticket's money is decided the moment its outcome is — and one
     miss decides it, however many members picked that week. Counting only
     full twelve-leg tickets left every short-handed losing week out of the
     stakes and the net (8 lost tickets read as $10 staked). `returned` is
     non-null exactly when the shared ticket math has an outcome: lost (0),
     won or refunded. A WIN still needs a full, fully graded ticket — that
     gate lives in domain.mjs / ticket-values.js and is unchanged. */
  counted=tickets.filter(t=>t.returned!==null&&t.returned!==undefined),hit=tickets.reduce((n,t)=>n+t.hit,0),decided=tickets.reduce((n,t)=>n+t.hit+t.miss,0),net=counted.reduce((n,t)=>n+t.net,0);
  /* Zach's entered placed price is what the ticket actually went in at, so it
     beats the kickoff-tracked combination wherever he has recorded one. The
     note names the split rather than blending two populations in silence. */
  const weekOdds=tickets.map(t=>oddsOf(t.placed)??t.combinedOdds??null),ticketOdds=tally(weekOdds),placedCount=tickets.filter(t=>oddsOf(t.placed)!==null).length,estimatedCount=tickets.filter(t=>t.oddsEstimated&&oddsOf(t.combinedOdds)!==null).length,estimatedReturns=counted.some(t=>t.oddsEstimated&&t.returned>0);
  const records=S.data.roster.map(m=>{const legs=[...new Map(tickets.flatMap(t=>t.legs.map(l=>({...l,week:t.week}))).filter(l=>l.member===m).map(l=>[JSON.stringify([l.week,l.member,l.gameId,l.createdAt,l.revision]),l])).values()],win=legs.filter(l=>l.result==='hit').length,loss=legs.filter(l=>l.result==='miss').length,push=legs.filter(l=>l.result==='push').length;return {m,win,loss,push,total:legs.length,n:win+loss,rate:win+loss?win/(win+loss):null,odds:tally(legs.map(legOdds)),oddsEstimated:legs.some(l=>l.quote?.estimated&&legOdds(l)!==null)};}).sort((a,b)=>(b.rate??-1)-(a.rate??-1)||b.win-a.win||byOdds(a,b)||a.m.localeCompare(b.m));
  const pricedLegs=records.reduce((n,r)=>n+(r.odds?.n||0),0),allLegs=records.reduce((n,r)=>n+r.total,0),unpriced=allLegs-pricedLegs;
  const best=counted.filter(t=>t.miss).sort((a,b)=>b.hit-a.hit||a.miss-b.miss)[0];
  return `<h2 class="pn-title">${S.data.year} · The season’s story</h2>${!tickets.length?'<div class="pn-card">Your season record starts after the first ticket settles.</div>':`<section class="pn-card pn-stats"><div><strong>${tickets.length}</strong><small>Tickets tracked</small></div><div><strong>${counted.filter(t=>t.status==='won').length}</strong><small>Tracked wins</small></div><div><strong>${hit}/${decided}</strong><small>Decided legs hit</small></div><div><strong>${money(counted.reduce((n,t)=>n+t.stake,0))}</strong><small>Settled stakes</small></div><div><strong>${money(counted.reduce((n,t)=>n+t.returned,0))}</strong><small>${estimatedReturns?'Est. return':'Tracked return'}</small></div><div><strong>${money(net)}</strong><small>${estimatedReturns?'Estimated net':'Tracked net'}</small></div><div><strong>${ticketOdds?sign(ticketOdds.avg):'—'}</strong><small>Avg weekly odds${estimatedCount?' (est.)':''}</small></div></section><p class="pn-note">${ticketOdds?`${estimatedCount?'Weekly ticket prices, including estimates, across':'Weekly ticket prices as taken across'} ${ticketOdds.n} of ${tickets.length} ticket${tickets.length===1?'':'s'} · ${placedCount} from the placed ticket, ${ticketOdds.n-placedCount-estimatedCount} tracked at kickoff${estimatedCount?', '+estimatedCount+' estimated':''}. Averaged, not parlay math.`:'Weekly odds appear once a ticket locks at kickoff with its prices known.'}</p>`}<section class="pn-card"><h3>Who carries the ticket</h3>${records.some(r=>r.n||r.push||r.odds)?`<details class="pn-explain" data-detail="carry-note"><summary>How this is counted</summary><p class="pn-note">Record · hit rate, and the odds they have been taking — their locked prices averaged in decimal odds, then shown as American odds. A dash means nothing counted yet.${records.some(r=>r.oddsEstimated)?' Adjusted spreads and totals use estimated odds, marked (est.).':''}${unpriced>0?` ${unpriced} leg${unpriced===1?'':'s'} had no locked price and ${unpriced===1?'is':'are'} left out.`:''}</p></details>`:'<p class="pn-note">No picks settled yet. Records appear as games finish.</p>'}${records.map(r=>`<div class="pn-row pn-record"><b>${esc(name(r.m))}</b><span>${r.n||r.push||r.odds?`${r.n||r.push?`${r.win}–${r.loss}${r.push?'–'+r.push:''} · ${r.rate===null?'—':Math.round(r.rate*100)+'%'}`:'No settled picks'}<small class="pn-block">${r.odds?oddsLine(r.odds,r.oddsEstimated):'No locked prices'}</small>`:'<span aria-label="No settled picks or locked prices">—</span>'}</span></div>`).join('')}</section><section class="pn-card"><h3>Past tickets</h3>${tickets.map(t=>`<button class="pn-history" data-pn="history" data-week="${t.week}"><b>Week ${t.week}${t.attempt?' · reset attempt':''}</b><span>${t.hit}/${t.legs.length} hit · ${esc(t.status)} ›</span></button>`).join('')||'<p>No tickets yet.</p>'}</section>${best?`<div class="pn-card">Closest call · Week ${best.week} · ${best.hit} hits, ${best.miss} misses</div>`:''}`;
 }
 function render(){if(!owns())return;const open=[...S.host.querySelectorAll('details[open][data-detail]')].map(e=>e.dataset.detail),y=window.scrollY;
  if(!S.data){S.host.innerHTML=`<div class="ffp-card">${esc(S.message||'Loading the shared parlay…')} <button data-pn="retry">Retry</button></div>`;return;}
  const w=week();if(!w)return;
  S.host.innerHTML=`<div class="pn">${sharedPick?`<div class="pn-card"><b>Shared pick · Week ${esc(sharedPick.k)}</b><p>${esc(name(sharedPick.m))}: ${esc(sharedPick.p)} · ${sign(Number(sharedPick.o))}</p><small>Original shared entry. The current shared ticket below is authoritative.</small></div>`:''}<nav class="pn-tabs" aria-label="Parlay tabs">${['picks','ticket','season'].map(t=>`<button data-pn="tab" data-tab="${t}" aria-pressed="${S.tab===t}">${t[0].toUpperCase()+t.slice(1)}</button>`).join('')}</nav>${S.data.preview?'<p class="pn-note">Isolated preview · sample data · no live league writes</p><label>Preview scenario<select id="pn-demo"><option value="">Choose a scenario</option><option value="before">Before kickoff</option><option value="live">Games live</option><option value="lost">Final · one leg missed</option><option value="won">Final · all hit</option></select></label>':''}<div class="pn-row pn-toolbar"><label class="pn-week">${S.tab==='season'?'Season '+S.data.year:`<select id="pn-week" aria-label="Parlay week">${S.data.weeks.map(x=>`<option value="${x.week}" ${x.week===S.week?'selected':''}>Week ${x.week}</option>`).join('')}</select>`}</label><div class="pn-actions">${admin()?'<button data-pn="manage">Manage picks</button>':''}<button data-pn="refresh" aria-label="Refresh parlay">Refresh</button></div></div><p role="status" aria-live="polite" class="pn-message ${S.error?'pn-error':''}">${esc(S.message)}</p>${S.pending&&S.checking&&!S.configError?'<p class="pn-note" role="status">Checking for updates · showing saved picks.</p>':S.pending?'<p class="pn-error">Parlay is read-only. Your saved picks remain visible; reconnect or wait for setup to finish.</p>':''}${S.tab==='picks'?picksHTML(w):S.tab==='ticket'?ticketHTML(w):seasonHTML()}</div>`;
  open.forEach(id=>{const d=[...S.host.querySelectorAll('[data-detail]')].find(e=>e.dataset.detail===id);if(d)d.open=true;});window.scrollTo(0,y);
 }
 async function save(input){
  if(S.busy||S.pending)return;
  const m=member(),p=pickFor(m),selectedWeek=S.week,year=S.data.year,request={year,week:selectedWeek,member:m,revision:week()?.revisions?.[m]??p?.revision??0,...input};S.busy=true;
  try{const actor=await memberSession(m);await api('pick',request,true,actor.token);if(member()===m&&S.week===selectedWeek){S.draft=null;S.editing=false;say(input.clear?'Pick cleared.':'Saved — the league can see it.');}await refresh();}
  catch(e){say(e.message,true);await refresh();}finally{S.busy=false;render();}
 }
 document.addEventListener('click',async e=>{const b=e.target.closest?.('[data-pn]');if(!b||!owns()||b.disabled||S.busy)return;const act=b.dataset.pn;
  if(act==='tab'){S.tab=b.dataset.tab;S.draft=null;S.editing=false;S.manage=false;say('');render();}
  if(act==='manage'&&admin()){S.manage=!S.manage;S.target=S.target||me()||'Zach';S.tab='picks';S.draft=null;S.editing=false;render();}
  if(act==='edit'){
   S.editing=!S.editing;S.draft=null;const p=pickFor(member());
   if(S.editing&&p&&canAdjust(p.market))S.draft={gameId:p.gameId,market:p.market,side:p.side,...(adjustedPick(p)?{adjustedLine:p.quote.line}:{})};
   render();if(S.editing)S.host.querySelector('.pn-draft')?.scrollIntoView?.({block:'center',behavior:'smooth'});
  }
  if(act==='select'){S.draft={gameId:b.dataset.game,market:b.dataset.market,side:b.dataset.side};say('');render();}
  if(['line-up','line-down','line-reset'].includes(act)&&S.draft&&canAdjust(S.draft.market)&&!S.pending&&!pickLocked()){
   const g=week().games.find(g=>g.id===S.draft.gameId),q=g&&available(g)&&g.markets.find(q=>q.market===S.draft.market&&q.side===S.draft.side);
   if(q){const line=(S.draft.adjustedLine??q.line)+(act==='line-up'?.5:-.5);
    if(act==='line-reset'||line===q.line)delete S.draft.adjustedLine;
    else if(globalThis.LeagueSpreadPricing.valid(q.line,line,S.draft.market))S.draft.adjustedLine=line;
    render();(S.host.querySelector(`[data-pn="${act}"]`)||S.host.querySelector('[data-pn="line-up"]'))?.focus({preventScroll:true});
   }
  }
  if(act==='save'&&S.draft)await save(S.draft);
  if(act==='clear')await save({clear:true});
  if(act==='reset-pick'&&admin()&&S.manage&&S.data.supportsPickReset&&!S.pending){
   const m=member(),w=week(),p=pickFor(m);
   if(!p||S.week!==S.data.current)return;
   const request={year:S.data.year,week:S.week,member:m,revision:w.revisions?.[m]??p.revision??0,ticketOddsRevision:w.ticketOddsRevision||0,reason:'bet-not-placed'};
   if(!await window.LAB.confirm(`Confirm ${name(m)}’s bet was NOT placed. Reset only this pick and allow a replacement on an upcoming game? Actual ticket odds will be cleared; other picks stay saved.`))return;
   S.busy=true;try{await api('reset-pick',request,true);S.draft=null;S.editing=false;say('Pick reset. Choose an upcoming game.');await refresh();}catch(err){say(err.message,true);await refresh();}finally{S.busy=false;render();}
  }
  if(['reset-parlay','reset-thursday-member'].includes(act)&&admin()&&!S.pending){
   const m=act==='reset-thursday-member'?b.dataset.member:null,w=week();
   if(m&&(!S.data.supportsSelectiveThursdayReset||!w.ticket.thursdayResetMembers?.includes(m)))return;
   const request={year:S.data.year,week:S.week,mode:m?'member':'all',...(m?{member:m,revision:w.revisions?.[m]??pickFor(m)?.revision??0,ticketOddsRevision:w.ticketOddsRevision||0}:{})};
   if(!await window.LAB.confirm(m?`Reset only ${name(m)}’s Thursday pick? Everyone else’s picks stay saved. The Thursday loss stays in history; actual ticket odds will be cleared.`:'Reset everyone’s picks? This clears the current picks and actual ticket odds so everyone can build a new ticket.'))return;
   S.busy=true;try{await api('reset',request,true);S.tab='picks';S.manage=!!m;if(m)S.target=m;S.draft=null;S.editing=false;say(m?'Thursday pick reset. Everyone else’s picks are saved.':'Parlay reset. A new ticket is open.');await refresh();}catch(err){say(err.message,true);await refresh();}finally{S.busy=false;render();}
  }
  if(act==='refresh'||act==='retry'){if(S.configError||!S.config){S.config=null;await window.LeagueParlay.paint(S.host,S.cr);return;}await restore();await refresh(true);}
  if(act==='history'){S.week=Number(b.dataset.week);S.manualWeek=true;S.tab='ticket';render();}
  if(act==='tracking'&&admin()&&S.manage&&S.data.supportsTrackingEntry&&!S.pending){
   const v=id=>S.host.querySelector('#pn-tracking-'+id).value,g=week().games.find(g=>g.id===v('game')),side=v('side');
   await save({trackingEntry:true,gameId:v('game'),market:v('market'),side:['home','away'].includes(side)?g?.[side]:side,line:v('line'),description:v('description'),odds:v('odds')});
  }
  if(act==='prop-line'){const id=b.dataset.game,q=a=>[...S.host.querySelectorAll(`[${a}]`)].find(e=>e.getAttribute(a)===id),text=q('data-prop-text')?.value.trim()||'',odds=q('data-prop-odds')?.value.trim()||'';
   if(!text){say('Write the prop first, then tap Add.',true);render();return;}
   S.props[id]={t:text,o:odds};await save({gameId:id,market:'prop',description:text,odds});if(!S.error)delete S.props[id];render();}
  if(act==='cancel-receipt'){if(receipt)URL.revokeObjectURL(receipt.url);receipt=null;render();}
  if(act==='save-receipt'&&admin()&&!S.pending&&receipt?.week===S.week){
   const r=receipt,v=id=>S.host.querySelector(id).value;
   const request={year:r.year,week:r.week,revision:r.revision,odds:v('#pn-receipt-odds'),stake:v('#pn-receipt-stake'),potentialReturn:v('#pn-receipt-return'),legCount:v('#pn-receipt-count'),legsConfirmed:S.host.querySelector('#pn-receipt-confirm').checked,source:'screenshot'};
   S.busy=true;try{await api('placed-odds',request,true);URL.revokeObjectURL(r.url);receipt=null;say('Placed ticket totals saved.');await refresh();}catch(err){say(err.message,true);if(err.status===409)await refresh();}finally{S.busy=false;render();}
  }
  if(act==='placed-odds'||act==='clear-placed-odds'){
   if(!admin()||S.pending)return;const request={year:S.data.year,week:S.week,revision:week().ticketOddsRevision||0,...(act==='clear-placed-odds'?{clear:true}:{odds:S.host.querySelector('#pn-placed-odds').value,...(S.data.supportsTicketReceipt?{stake:S.host.querySelector('#pn-placed-stake').value,potentialReturn:S.host.querySelector('#pn-placed-return').value,legCount:S.host.querySelector('#pn-placed-count').value,legsConfirmed:S.host.querySelector('#pn-placed-confirm').checked}:{} )})};S.busy=true;
   try{await api('placed-odds',request,true);say(request.clear?'Actual odds cleared.':'Actual ticket odds saved.');await refresh();}catch(err){say(err.message,true);if(err.status===409)await refresh();}finally{S.busy=false;render();}
  }
  if(act==='fix-prop'&&admin()&&S.manage&&S.data.supportsPickEdit&&!S.pending){
   const m=member(),w=week(),p=pickFor(m);if(!p||p.market!=='prop')return;
   const description=S.host.querySelector('#pn-fix-text').value.trim(),odds=S.host.querySelector('#pn-fix-odds').value.trim();
   if(!description){say('Write the prop first.',true);render();return;}
   S.busy=true;try{await api('edit-pick',{year:S.data.year,week:S.week,member:m,revision:w.revisions?.[m]??p.revision??0,description,odds},true);delete S.fix[m];say(`${name(m)}’s prop saved.`);await refresh();S.host.querySelector('details[data-detail="fix-prop"]')?.removeAttribute('open');}catch(err){say(err.message,true);if(err.status===409)await refresh();}finally{S.busy=false;render();}
  }
  if(act==='review'){try{await api('review',{year:S.data.year,week:S.week,member:b.dataset.member,result:S.host.querySelector(`[data-review="${b.dataset.member}"]`).value},true);say('Result saved.');await refresh();}catch(e){say(e.message,true);render();}}
 });
 document.addEventListener('change',async e=>{if(!owns()||S.busy)return;
  if(e.target.id==='pn-tracking-game'){
   const g=week().games.find(g=>g.id===e.target.value),select=S.host.querySelector('#pn-tracking-market');
   for(const option of select.options)option.disabled=!!g&&!categoryOpen(g,option.value);
   if(select.selectedOptions[0]?.disabled)select.value=[...select.options].find(o=>!o.disabled)?.value||'';
   trackingFields();
  }
  if(e.target.id==='pn-tracking-market')trackingFields();
  if(e.target.id==='pn-receipt-file'&&admin()&&!S.pending&&S.data.supportsTicketReceipt){
   const file=e.target.files?.[0];if(!file)return;
   if(receipt)URL.revokeObjectURL(receipt.url);
   const r=receipt={year:S.data.year,week:S.week,revision:week().ticketOddsRevision||0,url:URL.createObjectURL(file),reading:true,odds:null,stake:null,potentialReturn:null,legCount:null,legsConfirmed:false};
   S.busy=true;render();try{Object.assign(r,await globalThis.LeagueTicketPhoto.read(file));}catch(err){r.error=err.message;}finally{r.reading=false;S.busy=false;render();}return;
  }
  if(e.target.id==='pn-demo'&&e.target.value){try{await api('demo',{stage:e.target.value});S.draft=null;S.editing=false;await refresh();}catch(err){say(err.message,true);}render();return;}if(e.target.id==='pn-week'){S.week=Number(e.target.value);S.manualWeek=true;S.draft=null;S.editing=false;render();}if(e.target.id==='pn-target'){S.target=e.target.value;S.draft=null;S.editing=false;render();}});
 document.addEventListener('input',e=>{if(!owns())return;const fx=e.target.getAttribute?.('data-fix');if(fx){const d=S.fix[member()]=S.fix[member()]||{};d[fx]=e.target.value;return;}const pt=e.target.getAttribute?.('data-prop-text'),po=e.target.getAttribute?.('data-prop-odds');if(pt||po){const k=pt||po,d=S.props[k]=S.props[k]||{};d[pt?'t':'o']=e.target.value;return;}if(!receipt)return;const fields={'pn-receipt-odds':'odds','pn-receipt-stake':'stake','pn-receipt-return':'potentialReturn','pn-receipt-count':'legCount'};if(fields[e.target.id])receipt[fields[e.target.id]]=e.target.value;if(e.target.id==='pn-receipt-confirm')receipt.legsConfirmed=e.target.checked;});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&owns()&&S.config?.enabled)refresh();});
 setInterval(()=>{if(owns()&&S.config?.enabled&&document.visibilityState!=='hidden'&&!S.busy&&!S.host.querySelector('details.pn-review[open],details[data-detail="prop"][open],details[data-detail="tracking"][open],details[data-detail="placed-odds"][open],details[data-detail="receipt"][open],details[data-detail="fix-prop"][open]'))refresh();},20000);
 window.LeagueParlay={...legacy,take(payload){
  const result=legacy.take(payload);try{const raw=atob(String(payload).replace(/-/g,'+').replace(/_/g,'/'));const pick=JSON.parse(new TextDecoder().decode(Uint8Array.from(raw,c=>c.charCodeAt(0))));if(['ok','dupe'].includes(result))sharedPick=pick;}catch{}return result;
 },async paint(host,cr,apiContext){
  const id=++paintId;S.manualWeek=false;if(S.data)S.week=S.data.current;S.host=host;S.cr=cr;host.dataset.parlayMode='next';S.checking=true;
  // Replace the previous view synchronously, before the first network await.
  if(S.data)render();else host.innerHTML='<div class="pn"><p class="pn-note" role="status">Loading the shared parlay…</p></div>';
  let c;try{c=await config();}catch(e){S.checking=false;say(e.message,true);render();return;}
  if(id!==paintId||host.dataset.view!=='parlay')return;
  if(!c.enabled){host.dataset.parlayMode='legacy';return legacy.paint(host,cr,apiContext);}
  const cached=read(CACHE);if(!S.data&&cached?.api===c.api&&cached.data?.year===c.year){S.data=cached.data;S.week=S.data.current;S.pending=true;}render();await restore();await refresh();
 }};
})();
