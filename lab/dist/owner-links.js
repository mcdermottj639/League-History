/* LAB STUB of owner-links.js. The live file is the owner's private address book
   (Zach's organizer link, Hurd's editor link). The lab has no links to keep. */
(function () {
  'use strict';
  window.LeagueOwnerLinks = {
    setupRequested: false,
    setupLabel: 'private',
    /* A made-up key, new on every phone, that only the pretend service knows. */
    parlayKey: () => window.LAB.parlayKey(),
    mount(host) {
      if (host) host.innerHTML = '<section class="lg-sh"><h3>Links to share · owner only</h3><p>Your private links stay in the real app. There are none in the lab.</p></section>';
    },
  };
})();
