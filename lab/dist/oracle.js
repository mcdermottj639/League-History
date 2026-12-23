/* Hurdstradamus — public prophecies and Hurd's separately-authorized editor. */
(() => {'use strict';
  const KEY='lh:oracle-session:v1', DRAFT_KEY='lh:oracle-drafts:2026:v1', WEEK_KEY='lh:oracle-week:2026:v1', FILE='season/current.json', WRITEUP_MAX=10000, PUBLIC_KEY='lh:oracle-public:2026:v1';
  const esc=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
  let invite=null;
  try { const h=new URLSearchParams(location.hash.slice(1)); if(h.has('oracle-editor')){invite=h.get('oracle-editor');h.delete('oracle-editor');history.replaceState(null,'',location.pathname+location.search+(h.size?'#'+h:''));} }catch{}
  const S={config:null,data:null,season:null,session:read(KEY),week:null,manualWeek:false,editor:false,message:'',busy:false,host:null,crest:null,preview:null,working:read(DRAFT_KEY)||{}};
  let paintToken=0, renderToken=0, seasonFlight=null,seasonFetched=0;
  let publicData=null,publicNotice='';
  let renderedRoot=null,renderedHTML='',recoveryTimer=null,readerReady=false;
  const RESULTS_KEY='lh:oracle-results:2026:v1';
  function validSeason(d){return Array.isArray(d?.t)&&d.t.length>0;}
  function validResults(d){return validSeason(d)&&Number.isInteger(d.oracleResults?.week)&&Array.isArray(d.oracleResults?.teams)&&d.oracleResults.teams.length>0;}
  // Accept score corrections, but never replace confirmed finals with an older
  // or incomplete successful response. Failed validation does not renew freshness.
  function retainsResults(next,previous){
    if(!validResults(previous))return true;
    const a=previous.oracleResults,b=next.oracleResults;
    if(b.week<a.week)return false;
    const final=(source,id,i)=>{
      const t=source.teams.find(t=>String(t.teamId)===String(id)),o=source.teams.find(o=>String(o.teamId)===String(t?.schedule?.[i]));
      if(!t||!o||String(o.schedule?.[i])!==String(t.teamId))return false;
      const x=t.scores?.[i],y=o.scores?.[i];
      return typeof x==='number'&&Number.isFinite(x)&&typeof y==='number'&&Number.isFinite(y)&&t.outcomes?.[i]===(x===y?'T':x>y?'W':'L')&&o.outcomes?.[i]===(x===y?'T':x>y?'L':'W');
    };
    return a.teams.every(t=>Array.from({length:Math.max(0,a.week-1)},(_,i)=>i).every(i=>!final(a,t.teamId,i)||final(b,t.teamId,i)));
  }
  const savedResults=read(RESULTS_KEY);
  if(savedResults&&Date.now()-savedResults.savedAt<7*86400000&&validResults(savedResults.data))S.season=savedResults.data;
  function readerActive(){return S.host&&owns(paintToken)&&!document.hidden&&!S.editor&&!S.session&&!invite&&!S.preview;}
  function scheduleRecovery(){clearTimeout(recoveryTimer);recoveryTimer=setTimeout(refreshResults,30000);}
  async function refreshResults(){
    clearTimeout(recoveryTimer);
    if(!readerReady||!readerActive())return;
    const token=paintToken;
    try{await loadSeason();if(owns(token)&&readerActive())await render(token);}catch{}
    finally{if(owns(token)&&readerActive())scheduleRecovery();}
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(recoveryTimer);else refreshResults();});
  window.addEventListener('pageshow',refreshResults);
  window.addEventListener('online',refreshResults);
  function cachedPublic(){const c=read(PUBLIC_KEY);return c&&Date.now()-c.savedAt<86400000&&Array.isArray(c.data?.weeks)?c.data:null;}
  function loadSeason(){if(S.season&&Date.now()-seasonFetched<60000)return Promise.resolve(S.season);if(!seasonFlight)seasonFlight=fetchSeason().finally(()=>{seasonFlight=null;});return seasonFlight;}
  const owns=token=>token===paintToken&&(!S.host?.dataset.view||S.host.dataset.view==='oracle');
  function read(k){try{return JSON.parse(localStorage.getItem(k)||'null');}catch{return null;}}
  const put=(k,v)=>{try{v?localStorage.setItem(k,JSON.stringify(v)):localStorage.removeItem(k);}catch{}};
  async function config(){if(S.config)return S.config;const r=await fetch('oracle-config.json',{cache:'no-store'});if(!r.ok)throw Error('Oracle configuration is unavailable.');const c=await r.json();if(!c.enabled||typeof c.api!=='string'||!c.api)return null;S.config=c;return c;}
  async function api(path,body,auth=false){const c=await config();if(!c)throw Error('Hurdstradamus is not live yet.');const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),15000);try{const r=await fetch(c.api+'/api/oracle/'+path,{method:body?'POST':'GET',cache:'no-store',signal:ctl.signal,headers:{Accept:'application/json',...(body?{'Content-Type':'application/json'}:{}),...(auth&&S.session?{Authorization:'Bearer '+S.session.token}:{})},...(body?{body:JSON.stringify(body)}:{})});const j=await r.json().catch(()=>({}));if(!r.ok){if(r.status===401){S.editor=false;S.session=null;put(KEY,null);}throw Error(j.error||'The Oracle could not complete that request.');}return j;}finally{clearTimeout(timer);}}
  async function fetchSeason(){
    let d;
    try{
      if(window.LeagueESPN?.SEASON_URL){
        const live=await fetch(window.LeagueESPN.SEASON_URL,{cache:'no-store',signal:AbortSignal.timeout(12000)});
        if(live.ok){const p=await live.json();if(Number.isInteger(p.week)&&p.teams?.length){
          const candidate=window.LeagueESPN.toSnapshot(p);
          candidate.oracleResults={week:p.week,teams:p.teams};
          if(validResults(candidate)&&retainsResults(candidate,S.season))d=candidate;
        }}
      }
    }catch{}
    // A failed live request must neither erase good results nor mark them fresh.
    if(!d&&S.season)return S.season;
    if(!d){const r=await fetch(FILE,{cache:'no-store',signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('The league schedule is unavailable.');d=await r.json();}
    if(!validSeason(d))throw Error('The league schedule is unavailable.');
    S.season=d;
    if(validResults(d)){seasonFetched=Date.now();put(RESULTS_KEY,{savedAt:seasonFetched,data:d});}
    return d;
  }
  function recordAt(team,week){let w=0,l=0,t=0;for(let i=0;i<week-1;i++){const opp=S.season.t.find(x=>String(x.id)===String(team.sch?.[i])),a=Number(team.s?.[i]),b=Number(opp?.s?.[i]);if(i>=Number(S.season.k||0)||!Number.isFinite(a)||!Number.isFinite(b)||team.s?.[i]==null||opp?.s?.[i]==null)continue;if(a>b)w++;else if(a<b)l++;else t++;}return `${w}-${l}${t?`-${t}`:''}`;}
  function projectedRecord(record,won){const m=String(record).match(/^(\d+)-(\d+)(?:-(\d+))?$/);if(!m)return record;return `${Number(m[1])+(won?1:0)}-${Number(m[2])+(won?0:1)}${Number(m[3])?`-${m[3]}`:''}`;}
  function matchupsFor(week){const t=S.season?.t||[],at=week-1,seen=new Set(),out=[];for(const away of t){const home=t.find(x=>String(x.id)===String(away.sch?.[at]));if(!home)continue;const ids=[String(away.id),String(home.id)].sort(),id=`${week}:${ids.join('-')}`;if(seen.has(id))continue;seen.add(id);out.push({id,away:{id:String(away.id),name:String(away.n),record:recordAt(away,week)},home:{id:String(home.id),name:String(home.n),record:recordAt(home,week)}});}return out;}
  async function boot(){const c=await config();if(!c)return false;if(invite){const s=await api('session',{key:invite});S.session=s;put(KEY,s);invite=null;S.editor=true;window.dispatchEvent(new CustomEvent('oracle-editor-ready'));}else if(S.session){try{await api('me',null,true);S.editor=true;}catch(err){if(S.session)throw err;S.editor=false;}}return true;}
  function gradePrediction(p){
    const source=S.season?.oracleResults,week=p.week||S.week,i=week-1;
    if(!source||!Number.isInteger(source.week)||week>=source.week||week<1)return null;
    const a=source.teams.find(t=>String(t.teamId)===String(p.matchup?.away?.id)),h=source.teams.find(t=>String(t.teamId)===String(p.matchup?.home?.id));
    if(!a||!h||String(a.schedule?.[i])!==String(h.teamId)||String(h.schedule?.[i])!==String(a.teamId))return null;
    const actual=[a.scores?.[i],h.scores?.[i]],outcomes=[a.outcomes?.[i],h.outcomes?.[i]];
    if(!actual.every(x=>typeof x==='number'&&Number.isFinite(x)))return null;
    const expected=actual[0]===actual[1]?['T','T']:actual[0]>actual[1]?['W','L']:['L','W'];
    if(!outcomes.every((x,j)=>x===expected[j]))return null;
    const chosen=p.winner===p.matchup.away.name?0:p.winner===p.matchup.home.name?1:null;
    const result=chosen===null?null:expected[0]==='T'?'tie':expected[chosen]==='W'?'right':'wrong';
    const predicted=[p.awayScore,p.homeScore];
    const errors=predicted.map((x,j)=>typeof x==='number'&&Number.isFinite(x)?Math.abs(x-actual[j]):null);
    return {actual,errors,result};
  }
  function records(w){
    const all=(S.data?.weeks||[]).filter(x=>x.published).flatMap(x=>(x.predictions||[]).map(p=>({...p,week:x.week})));
    const count=predictions=>predictions.reduce((o,p)=>{const g=gradePrediction(p);if(!g)return o;o.matchups++;if(g.result)o[g.result]++;for(const e of g.errors)if(e!==null){o.error+=e;o.scores++;}return o;},{right:0,wrong:0,tie:0,matchups:0,error:0,scores:0});
    return {week:count(w?.published?(w.predictions||[]).map(p=>({...p,week:w.week})):[]),all:count(all)};
  }
  const points=n=>Number(n.toFixed(2)).toString();
  const pickRecord=r=>r.right+r.wrong+r.tie?`${r.right}–${r.wrong}${r.tie?'–'+r.tie:''}`:'—';
  function accuracyHTML(r){return `<section class="or-accuracy" hidden aria-label="Score prediction accuracy"><h3>Score accuracy</h3><div class="or-accuracy-grid">${[['This week',r.week],['Season',r.all]].map(([label,x])=>`<div><small>${label}</small><strong>${x.scores?points(x.error/x.scores)+' pts':'—'}</strong><span>Average score error</span><small>${x.scores} team scores · ${x.matchups} final matchups</small></div>`).join('')}</div><p>Average distance from each team's final score. Lower is better. Only confirmed, completed weeks count; ties are shown separately in the pick record.</p></section>`;}
  function scoreResultHTML(p,week){const g=gradePrediction({...p,week});if(!g)return '<p class="or-result-pending" hidden>Score accuracy awaits confirmed final results.</p>';return `<section class="or-score-result" hidden><h3>Prediction vs final</h3><table><thead><tr><th>Team</th><th>Predicted</th><th>Final</th><th>Off by</th></tr></thead><tbody>${['away','home'].map((side,j)=>`<tr><th scope="row">${esc(p.matchup[side].name)}</th><td>${esc(p[side+'Score']??'—')}</td><td>${points(g.actual[j])}</td><td>${g.errors[j]===null?'—':points(g.errors[j])}</td></tr>`).join('')}</tbody></table><b>${g.result==='right'?'Correct winner':g.result==='wrong'?'Missed winner':g.result==='tie'?'Matchup tied':'Winner pick unavailable'}</b></section>`;}
  const logo=(m,size)=>S.crest?S.crest(m,size):'';
  function teamHTML(t,recordLabel=''){const manager=window.LeagueESPN?.mgrFor?.(t.name,[])||'';return `<div class="or-team">${manager?logo(manager,34):''}<span>${esc(t.name)}<small>${recordLabel?esc(recordLabel)+' ':''}${esc(t.record||'')}</small></span></div>`;}
  function displayPrediction(p,week){
    const scheduled=matchupsFor(week).find(m=>m.id===p.id),saved=p.matchup?.away?.id&&p.matchup?.home?.id?p.matchup:scheduled;
    if(!saved)return p;
    const byId=Object.fromEntries((S.season?.t||[]).map(t=>[String(t.id),t]));
    const side=(stored,key)=>{const live=byId[String(stored.id)],name=String(stored.name||live?.n||'Team'),entering=stored.record||(live?recordAt(live,week):'');return {...stored,name,enteringRecord:entering,record:p[key]||(p.winner?projectedRecord(entering,p.winner===name):entering)};};
    const away=side(saved.away,'awayRecord'),home=side(saved.home,'homeRecord');
    return {...p,matchup:{...saved,away,home},awayRecord:away.record,homeRecord:home.record};
  }
  // Presentation-only: never rewrite stored prose, predictions, or published rows.
  function proseHTML(value){
    const lines=String(value||'No write-up yet.').split(/\r?\n/),first=lines[0]||'';
    const heading=/^.{1,180}\(\d+-\d+(?:-\d+)?\)\s+vs\.?\s+.{1,180}\(\d+-\d+(?:-\d+)?\)\s*$/i.test(first)?lines.shift():null;
    let end=lines.length-1;while(end>=0&&!lines[end].trim())end--;
    const verdict=end>=0&&/^.{1,80}\bwins?\s+\d+(?:\.\d+)?\s*[–—-]\s*\d+(?:\.\d+)?\.?\s*$/i.test(lines[end])?lines.splice(end,1)[0]:null;
    return `${heading?'<div class="or-prose-heading">'+esc(heading)+'</div>':''}<p>${esc(lines.join('\n'))}</p>${verdict?'<blockquote class="or-verdict">'+esc(verdict)+'</blockquote>':''}`;
  }
  function pickLabel(p){
    if(!p.winner)return 'Not selected';
    const a=p.awayScore,h=p.homeScore,chosen=p.winner===p.matchup.away.name?a:p.winner===p.matchup.home.name?h:null,other=p.winner===p.matchup.away.name?h:a;
    return typeof chosen==='number'&&typeof other==='number'&&Number.isFinite(chosen)&&Number.isFinite(other)&&chosen>other?p.winner+' by '+Number((chosen-other).toFixed(2)):p.winner;
  }
  function publicSide(p,side,week){
    const t=p.matchup[side],stored=t.enteringRecord||'—',manager=window.LeagueESPN?.mgrFor?.(t.name,[])||'',score=p[side+'Score'];
    return `<div class="or-side ${side==='home'?'or-side-home ':''}${p.winner===t.name?'or-side-picked':''}"><div class="or-team">${manager?logo(manager,60):'<span class="or-crest-fallback" aria-hidden="true">✦</span>'}<span class="or-team-name">${esc(t.name)}</span><span class="or-record-badge">${esc(stored)}</span><small>Entering Week ${week}</small></div><strong>${esc(score??'—')}<small>Projected score</small></strong><span class="or-projected-record">Projected record <b>${esc(t.record||'—')}</b></span></div>`;
  }
  function publicHTML(w,preview=false){
    if(!w?.published&&!preview)return '<section class="or-empty"><b>The next Hurdstradamus is waiting to be published.</b><p>Hurd’s prophecies will appear here for everyone once he releases the week.</p></section>';
    w={...w,predictions:(w.predictions||[]).map(p=>displayPrediction(p,w.week))};
    const r=records(w),notice=preview?'<p class="or-status"><b>Private preview</b> · Only Hurd can see this draft. <button data-or="edit">Back to editor</button></p>':'';
    const short=name=>String(name||'Team').split(/\s+/).map(x=>x[0]).join('').slice(0,4).toUpperCase();
    return `${notice}<section class="or-head or-editorial-hero"><div class="or-celestial" aria-hidden="true">✦</div><p class="or-kicker">The Commish Has Spoken</p><h2>Hurdstradamus</h2><span class="or-week-seal">Week ${w.week}</span><p class="or-published">${preview?'Draft preview — not published':'Published '+esc(new Date(w.publishedAt).toLocaleString())}</p><div class="or-head-stats"><b>${pickRecord(r.week)}<small>This week · picks</small></b><b>${pickRecord(r.all)}<small>Season · picks</small></b></div></section>${preview?'':accuracyHTML(r)}
    <nav class="or-matchup-nav" aria-label="Jump to a prophecy"><span>${w.predictions.length} prophecies · Find your matchup</span><div>${w.predictions.map((p,i)=>`<button type="button" data-or-jump="${i}" aria-label="Game ${i+1}: ${esc(p.matchup.away.name)} versus ${esc(p.matchup.home.name)}"><b>${String(i+1).padStart(2,'0')}</b> ${esc(short(p.matchup.away.name))} · ${esc(short(p.matchup.home.name))}</button>`).join('')}</div></nav>
    ${w.predictions.map((p,i)=>`<article class="or-card or-editorial-card" id="oracle-game-${w.week}-${i}" tabindex="-1"><div class="or-card-kicker"><span>The Prophecy / ${String(i+1).padStart(2,'0')}</span><span>${p.upset?'Upset Watch':'Week '+w.week}</span></div><section class="or-matchup" aria-label="Projected matchup"><div class="or-versus">${publicSide(p,'away',w.week)}<b class="or-vs">VS</b>${publicSide(p,'home',w.week)}</div><div class="or-call"><span>Hurd’s pick</span><b>${esc(pickLabel(p))}</b></div></section>${preview?'':scoreResultHTML(p,w.week)}<section class="or-analysis"><b>Hurd’s breakdown</b>${proseHTML(p.writeup)}</section><footer><span>✧ The prophecy is set. Let the games decide.</span></footer></article>`).join('')}`;
  }
  function editorHTML(w){const all=matchupsFor(S.week),draft=Object.fromEntries((w?.predictions||[]).map(p=>[p.id,p])),complete=all.filter(m=>completePrediction(draft[m.id])).length;return `<section class="or-head"><p class="or-kicker">Commissioner mode · Week ${S.week}</p><h2>Craft the Prophecy</h2><p>${complete} of ${all.length} complete · drafts are private until published.</p><div class="or-progress"><i style="width:${all.length?complete/all.length*100:0}%"></i></div></section><p class="or-status" role="status">${esc(S.message)}</p>${all.map((m,i)=>{const p={matchup:m,...draft[m.id]};return `<article class="or-edit" data-or-id="${esc(m.id)}"><p class="or-edit-kicker">Matchup ${i+1} of ${all.length}</p><div class="or-edit-teams">${teamHTML(m.away)}<label>Projected score<input data-f="awayScore" type="number" step="any" inputmode="decimal" min="0" max="300" value="${esc(p.awayScore??'')}"></label>${teamHTML(m.home)}<label>Projected score<input data-f="homeScore" type="number" step="any" inputmode="decimal" min="0" max="300" value="${esc(p.homeScore??'')}"></label></div><div class="or-fields"><label>${esc(m.away.name)} projected record<input data-f="awayRecord" readonly aria-readonly="true" value="${esc(p.winner?projectedRecord(m.away.record,p.winner===m.away.name):m.away.record)}"></label><label>${esc(m.home.name)} projected record<input data-f="homeRecord" readonly aria-readonly="true" value="${esc(p.winner?projectedRecord(m.home.record,p.winner===m.home.name):m.home.record)}"></label></div><fieldset><legend>Predicted winner</legend>${[m.away.name,m.home.name].map(n=>`<label class="or-winner"><input data-f="winner" type="radio" name="${esc(m.id)}" value="${esc(n)}" ${p.winner===n?'checked':''}> ${esc(n)}</label>`).join('')}</fieldset><label>Hurd’s write-up<textarea data-f="writeup" maxlength="${WRITEUP_MAX}" placeholder="The crystal ball sees…">${esc(p.writeup??'')}</textarea><small data-count>0 / ${WRITEUP_MAX.toLocaleString()}</small></label><div class="or-fields"><label class="or-check"><input data-f="upset" type="checkbox" ${p.upset?'checked':''}> Upset Watch</label></div><p class="or-errors" hidden></p></article>`;}).join('')}<div class="or-actions"><button data-or="preview" ${S.busy?'disabled':''}>Preview</button><button data-or="save" ${S.busy?'disabled':''}>${S.busy?'Saving…':'Save draft'}</button><button data-or="publish" ${S.busy||all.length!==6||complete!==all.length?'disabled':''}>Publish Week ${S.week}</button></div><p class="or-lock" aria-live="polite"></p>`;}
  function predictionProblems(p){
    const problems=[],score=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=300;
    if(!p?.winner||![p.matchup?.away?.name,p.matchup?.home?.name].includes(p.winner))problems.push('choose a winner');
    if(!score(p?.awayScore))problems.push('away score (0–300; decimals allowed)');
    if(!score(p?.homeScore))problems.push('home score (0–300; decimals allowed)');
    if(!p?.writeup?.trim())problems.push('write-up');
    else if(p.writeup.length>WRITEUP_MAX)problems.push('write-up under 10,001 characters');
    return problems;
  }
  function completePrediction(p){return predictionProblems(p).length===0;}
  function readEditor(){return [...S.host.querySelectorAll('[data-or-id]')].map(el=>{const m=matchupsFor(S.week).find(x=>x.id===el.dataset.orId),v=f=>el.querySelector(`[data-f="${f}"]`)?.value.trim()||'',n=f=>{const x=v(f);return x===''?null:Number(x);},winner=el.querySelector('[data-f="winner"]:checked')?.value||'';return {id:m.id,matchup:m,winner,awayScore:n('awayScore'),homeScore:n('homeScore'),awayRecord:v('awayRecord'),homeRecord:v('homeRecord'),writeup:el.querySelector('[data-f="writeup"]').value,upset:el.querySelector('[data-f="upset"]').checked};});}
  function backupEditor(){
    if(S.preview||!S.host?.querySelector('[data-or-id]'))return;
    S.working[S.week]=readEditor();put(WEEK_KEY,S.week);
    try{localStorage.setItem(DRAFT_KEY,JSON.stringify(S.working));setStatus('Backed up on this device · Save draft to sync online.');}
    catch{setStatus('Device backup unavailable — use Save draft before leaving.');}
  }
  function setStatus(message){S.message=message;const status=S.host?.querySelector('.or-status');if(status)status.textContent=message;}
  function syncEditorControls(){
    if(!S.host?.querySelector('[data-or-id]'))return;
    const all=matchupsFor(S.week);
    for(const el of S.host.querySelectorAll('[data-or-id]')){
      const m=all.find(x=>x.id===el.dataset.orId),winner=el.querySelector('[data-f="winner"]:checked')?.value||'';
      el.querySelector('[data-f="awayRecord"]').value=winner?projectedRecord(m.away.record,winner===m.away.name):m.away.record;
      el.querySelector('[data-f="homeRecord"]').value=winner?projectedRecord(m.home.record,winner===m.home.name):m.home.record;
    }
    const predictions=readEditor(),total=all.length,complete=predictions.filter(completePrediction).length,missing=[];
    [...S.host.querySelectorAll('[data-or-id]')].forEach((el,i)=>{
      const problems=predictionProblems(predictions[i]),notice=el.querySelector('.or-errors');
      if(notice){notice.hidden=!problems.length;notice.textContent=problems.length?'Needs: '+problems.join('; ')+'.':'';}
      if(problems.length)missing.push(i+1);
    });
    const publish=S.host.querySelector('[data-or="publish"]'),lock=S.host.querySelector('.or-lock'),bar=S.host.querySelector('.or-progress i'),head=S.host.querySelector('.or-head>p:not(.or-kicker)');
    S.host.querySelectorAll('[data-or], [data-or-week]').forEach(el=>el.disabled=S.busy);
    if(publish)publish.disabled=S.busy||total!==6||complete!==total;
    if(lock)lock.textContent=total!==6?'The full six-matchup schedule must load before publishing.':missing.length?'Finish matchup'+(missing.length===1?' ':'s ')+missing.join(', ')+'. Each card lists exactly what is missing. Records fill in automatically.':'All six matchups are ready. Publish makes this week visible to the league.';
    if(bar)bar.style.width=(total?complete/total*100:0)+'%';
    if(head)head.textContent=`${complete} of ${total} complete · drafts are private until published.`;
  }
  async function render(token,refresh=false){
    const turn=++renderToken;
    let data=S.data;
    if(refresh||!data||S.editor){[data]=await Promise.all([(refresh||!data)?api('state'+(S.editor?'?editor=1':''),null,S.editor):Promise.resolve(data),S.editor?loadSeason():Promise.resolve()]);}
    if(!owns(token)||turn!==renderToken)return false;
    S.data=data;
    if(!S.editor&&refresh){publicData=data;put(PUBLIC_KEY,{savedAt:Date.now(),data});publicNotice='';}
    if(!S.week||(!S.manualWeek&&(!S.editor||S.week<S.data.current))){
      const remembered=S.editor?read(WEEK_KEY):null;
      const draftWeeks=S.editor?S.data.weeks.filter(w=>(S.working[w.week]||w.predictions||[]).some(p=>p.writeup?.trim()||p.winner)).map(w=>w.week):[];
      const latestPublished=Math.max(0,...S.data.weeks.filter(w=>w.published).map(w=>w.week));
      // Hurd opens on the new drafting week. Readers open on the latest
      // published prophecy and may select an unpublished week in the picker.
      S.week=S.editor?(S.data.weeks.some(w=>w.week===remembered&&w.week>=S.data.current)?remembered:(draftWeeks.filter(w=>w>=S.data.current).at(-1)||S.data.current||1)):(latestPublished||S.data.current||1);
    }
    const saved=S.data.weeks.find(x=>x.week===S.week)||{week:S.week,predictions:[]};
    const current={...saved,predictions:(S.editor&&S.working[S.week])||saved.predictions};
    const w=S.preview?{...saved,published:true,predictions:S.preview}:current;
    const html=`<div class="oracle"><nav class="or-nav"><label>Week <select data-or-week>${S.data.weeks.map(x=>`<option value="${x.week}" ${x.week===S.week?'selected':''}>${x.week}</option>`).join('')}</select></label>${S.editor?'<b>Hurd editor</b>':'<small data-or-notice role="status"></small>'}</nav>${S.preview?publicHTML(w,true):(S.editor?editorHTML(w):publicHTML(w))}</div>`;
    // A successful refresh with the same content keeps the existing cards,
    // loaded images, focus and horizontal matchup scroll in place.
    if(!S.editor&&renderedRoot?.parentNode===S.host&&html===renderedHTML){const notice=S.host.querySelector('[data-or-notice]');if(notice)notice.textContent=publicNotice;return true;}
    S.host.innerHTML=html;renderedHTML=html;renderedRoot=S.host.firstElementChild;
    const notice=S.host.querySelector('[data-or-notice]');if(notice)notice.textContent=publicNotice;
    S.host.querySelectorAll('textarea[data-f="writeup"]').forEach(t=>{const c=t.parentElement.querySelector('[data-count]'),sync=()=>c.textContent=`${t.value.length.toLocaleString()} / ${WRITEUP_MAX.toLocaleString()}`;t.addEventListener('input',sync);sync();});
    if(S.editor&&!S.preview){S.host.querySelectorAll('[data-or-id] input,[data-or-id] textarea').forEach(el=>{el.addEventListener('input',()=>{syncEditorControls();backupEditor();});el.addEventListener('change',()=>{syncEditorControls();backupEditor();});});syncEditorControls();}
    return true;
  }
  async function paint(host,crest){
    clearTimeout(recoveryTimer);readerReady=false;
    const token=++paintToken,reader=!invite&&!S.session;
    try{
      S.host=host;S.crest=crest;S.preview=null;S.week=null;S.manualWeek=false;
      if(reader)publicData=publicData||cachedPublic();
      if(!reader||!publicData)host.innerHTML='<div class="oracle"><section class="or-empty"><b>Opening Hurdstradamus…</b><p>Loading this week’s prophecies.</p></section></div>';
      host.onclick=async e=>{
        const jump=e.target.closest('[data-or-jump]');
        if(jump&&owns(token)){const card=host.querySelector('#oracle-game-'+S.week+'-'+jump.dataset.orJump);if(card){card.focus({preventScroll:true});card.scrollIntoView({behavior:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});}return;}
        const b=e.target.closest('[data-or]');if(!b||b.disabled||S.busy||!owns(token))return;
        const action=b.dataset.or;
        if(action==='preview'){backupEditor();S.preview=S.working[S.week];await render(token);return;}
        if(action==='edit'){S.preview=null;await render(token);return;}
        if(!['save','publish'].includes(action))return;
        syncEditorControls();const week=S.week,predictions=readEditor();
        if(action==='publish'&&(predictions.length!==6||!predictions.every(completePrediction)))return;
        backupEditor();S.busy=true;syncEditorControls();setStatus(action==='publish'?'Publishing…':'Saving private draft…');
        let message;
        try{
          await api(action,{week,predictions},true);
          const saved=S.data.weeks.find(w=>w.week===week);
          if(saved){saved.predictions=predictions;if(action==='publish'){saved.published=true;saved.publishedAt=new Date().toISOString();}}
          message=action==='publish'?'Week published to the league.':'Private draft saved online.';
          if(owns(token)&&S.week===week&&JSON.stringify(readEditor())!==JSON.stringify(predictions))message+=' Newer edits remain on this device — save again to sync them.';
        }catch(err){message=err.message+' Your writing is still here. Keep this page open and try again.';}
        finally{S.busy=false;if(owns(token)&&S.week===week){setStatus(message);syncEditorControls();}}
      };
      host.onchange=e=>{
        if(!e.target.matches('[data-or-week]')||S.busy||!owns(token))return;
        if(S.editor&&!S.preview)backupEditor();
        S.week=Number(e.target.value);S.manualWeek=true;if(S.editor)put(WEEK_KEY,S.week);S.preview=null;S.message='';
        render(token).catch(err=>{if(owns(token))setStatus(err.message);});
      };
      // Reader cache contains only the unauthenticated public response, never editor data.
      if(reader){S.editor=false;publicData=publicData||cachedPublic();if(publicData){S.data=publicData;publicNotice='Saved copy · checking updates…';await render(token);}}
      const seasonReady=loadSeason().catch(()=>null);
      // Attach recovery before public API work so its failure cannot strand records.
      seasonReady.then(()=>{if(owns(token)&&readerActive())scheduleRecovery();});
      if(!await boot()||!owns(token))return;
      if(!await render(token,true)||!owns(token))return;
      readerReady=true;if(readerActive())scheduleRecovery();
      // A slow season feed cannot delay published writing or repaint an editor's form.
      seasonReady.then(()=>{if(owns(token)&&!S.editor&&!S.preview)render(token).catch(()=>{});});
    }catch(e){if(reader&&publicData&&owns(token)){S.data=publicData;publicNotice='Saved copy · refresh unavailable';await render(token);readerReady=true;if(readerActive())scheduleRecovery();return;}if(owns(token))host.innerHTML=`<section class="or-empty"><b>The Oracle cannot open right now.</b><p>${esc(e.message)}</p><p>Your saved device backups have not been removed.</p></section>`;}
  }
  /* LAB: swap between reading and Hurd's editor. */
  window.LabOracle={use(session){Object.assign(S,{session,editor:false,data:null,week:null,manualWeek:false,preview:null,message:'',busy:false,working:{}});publicData=null;publicNotice='';put(KEY,session);put(DRAFT_KEY,null);put(WEEK_KEY,null);}};
  window.LeagueOracle={paint,get entry(){return !!invite;},get available(){return true;}};
})();
