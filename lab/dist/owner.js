/* LAB STUB of owner.js. The live file holds the owner's passphrase hash and the
   guest passes. Neither is here: the lab has one make-believe switch (Organizer
   tools, in the ? sheet) and never asks anybody for a phrase. */
(function () {
  'use strict';
  window.LeagueOwner = {
    is: () => window.LAB.organizer(),
    mayLab: () => true,
    guest: () => null,
    lock() { window.LAB.setOrganizer(false); },
    endGuest() {},
    unlock: async () => 'no',
    hash: async () => { throw new Error('Not in the lab.'); },
    invite: () => 'practice',
    accept: () => 'bad',
  };
})();
