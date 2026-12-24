# League History lab

A practice copy of the live app. Open `dist/index.html` from any web server, or publish the `dist` folder. It never goes on `main`.

- **Same as live:** all five tabs, the Power Rankings page, every rule and word of the version named in `dist/version.json`. The parlay and Oracle rules are the live ones, unedited.
- **Real:** the public archive, the standings of the day named on the Season tab, and the rankings that were already published.
- **Made up:** every parlay pick, every price and game, the past parlay weeks and the Oracle's calls.
- **Not in this copy:** any address, key or sign-in of the league, the service worker and the update check. A pretend league service inside the page (`backend.js`) answers every request. Anything it does not know is refused.
- **Lab controls:** tap the LAB tag beside the title. See it as anyone, turn the organizer tools on, and put the parlay week before kickoff, live, lost or won. "Start the lab over" resets it.
- What you do stays on the device, under its own names. A frame that blocks storage keeps it until it closes.

## Rebuild when the live app moves

1. `git merge origin/main`
2. `node lab/build.mjs` (Node 22.13 or newer). It stops if a live file differs from `main`, if one of its edits no longer matches, or if an outside address is left.
3. `PLAYWRIGHT_MODULE=<playwright index.mjs> node lab/test.mjs`. It uses every tab at 320, 390, 466 and 960 wide, and once in a sandboxed frame, with nothing but the build's own files allowed through. Add `--shots <folder>` for pictures.

`data/season.json` is the season as it was captured, and `data/rankings.json` holds the published weeks. Replace them to move the lab to a newer week.

## Private extras

`node lab/build.mjs --overlay <folder outside this repo>` adds files that must not be public and writes to `<folder>/dist-private`. The folder needs an `overlay.json`:

```json
{ "styles": ["a.css"], "scripts": ["a.js"], "edits": [{ "file": "season.js", "find": "exact text", "put": "new text" }] }
```

Never commit those files, or name them here: this repo is public.

The live app is used by twelve people. Nothing here goes to `main`, and nothing on `main` changes without Jack's yes for that change.
