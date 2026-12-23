/* Lab controls: one short block at the top of the ? sheet. The LAB tag beside
   the title opens it too. Everything here switches the practice copy only. */
(function () {
  'use strict';
  const LAB = window.LAB, LH = window.LeagueHistory, Shell = window.LabShell, $ = (s) => document.querySelector(s);
  const STAGES = [['before', 'Before kickoff'], ['live', 'Live'], ['lost', 'Lost'], ['won', 'Won']];
  const SAID = {
    before: 'Nobody has kicked off. Picks are open.', live: 'All twelve are in and games are on.',
    lost: 'One leg missed on Thursday.', won: 'All twelve legs hit.',
    on: 'On. Parlay has Manage picks, Rankings has Edit, Oracle opens as Hurd\'s editor.', off: 'Off. You see what every member sees.',
  };
  const choice = (name, now, list) => `<div class="ai-sub lab-pick" role="group">${list.map(([v, label]) =>
    `<button type="button" data-lab="${name}" data-v="${v}" class="${v === now ? 'on' : ''}" aria-pressed="${v === now}">${label}</button>`).join('')}</div>`;

  LAB.controls = () => `<section class="lg-sh lab-box" id="lab-controls">
      <h3>Lab controls</h3>
      <p>This is a practice copy. Nothing you tap here reaches the league.</p>
      <div class="lab-row"><b>See it as</b><button type="button" class="lab-who" data-pickme="1">${LH.me() ? LH.name(LH.me()) : 'Pick a name'} ›</button></div>
      <div class="lab-row"><b>Organizer tools</b>${choice('organizer', LAB.organizer() ? 'on' : 'off', [['off', 'Off'], ['on', 'On']])}</div>
      <div class="lab-row lab-wide"><b>Parlay week</b>${choice('stage', LAB.stage(), STAGES)}</div>
      <p class="lab-said" role="status"></p>
      <button type="button" class="lab-over" data-lab="over">Start the lab over</button>
    </section>`;

  /* Say what changed, with the tab it changed one tap away. */
  function mark(button, text, tab) {
    button.parentElement.querySelectorAll('button').forEach((b) => { b.classList.toggle('on', b === button); b.setAttribute('aria-pressed', b === button); });
    const said = $('.lab-said');
    said.innerHTML = `${text}${tab ? ' <button type="button" data-lab="go" data-v="parlay">Open Parlay ›</button>' : ''}`;
  }
  const showing = () => !$('#lg-app').hidden;
  function open(view) {
    $('#lg-pick').hidden = true; $('#lg-app').hidden = false;
    Object.assign(Shell.S, { view, prof: null });
    Shell.closeHelp(); Shell.paint(); window.scrollTo({ top: 0 });
  }
  async function organizer(on) {
    await LAB.setOrganizer(on);
    window.LabParlay.reset();
    window.LabOracle.use(await LAB.editorSession());
    const link = $('.lg-foot a[href="power.html"]');
    if (!on && link && LH.me() !== 'McD') link.closest('p').remove(); else Shell.labLink();
    if (showing()) Shell.paint();
  }
  function startOver() {
    LAB.startOver();
    window.LabParlay.reset(true); window.LabOracle.use(null);
    LH.setMe('');
    $('.lg-foot a[href="power.html"]')?.closest('p').remove();
    Object.assign(Shell.S, { view: 'hist', sub: 'hon', prof: null, weeks: null, week: null, wkErr: null });
    Shell.closeHelp(); Shell.showPicker(false);
  }

  let sure = 0;
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-lab]');
    if (!b) return;
    const { lab, v } = b.dataset;
    if (lab === 'open') { Shell.openHelp(); return; }
    if (lab === 'go') { open(v); return; }
    if (lab === 'organizer') { mark(b, SAID[v]); await organizer(v === 'on'); return; }
    if (lab === 'stage') { mark(b, SAID[v], true); LAB.setStage(v); if (showing() && Shell.S.view === 'parlay') Shell.paint(); return; }
    if (lab === 'over') {
      if (!sure) { b.textContent = 'Tap again to start over'; sure = setTimeout(() => { sure = 0; b.textContent = 'Start the lab over'; }, 4000); return; }
      clearTimeout(sure); sure = 0; startOver();
    }
  });
})();
