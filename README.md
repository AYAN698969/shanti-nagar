# SHANTI NAGAR

A single-player, non-violent, story-driven open-world game set in a fictional
Dhaka-inspired district in Bangladesh. You explore on foot, talk to neighbours,
and help them through **40 missions**. Warm, funny, community tone.
Family-friendly. Made for phone, in a web browser.

> **Status: FINISHED GAME — version 1.0.0.** All 6 zones, 40 missions, 25 named
> neighbours, 8 story chapters and the finale are in and verified end to end.
> There is no APK yet: the APK step comes only after the finished game has
> been reviewed on a real phone.

![Screenshot: the tower entrance at spawn, with the শান্তি নীড় / SHANTI NEER
sign.](docs/checkpoints/P8/p8-spawn.png)

## What this is

- **World:** about 1.2 km × 1.2 km, 6 zones — Home Block (your tower), Bazaar,
  Riverside Ghat, Park and School, Station, Old Town.
- **Story:** you inherit flat 7B in the Shanti Neer tower from your late uncle,
  with a locked tin box and a list of 12 neighbours to return things to. Every
  favour you do opens one piece of a gentle mystery about who he really was.
  Main story = **8 chapters**, finale in the **Old Town (Z6)** — the whole
  neighbourhood gathers in the old courtyard in the evening.
- **Engine:** Three.js **r180** (MIT licence), plain HTML + ES modules.
  No frameworks, no bundler, no internet needed once the files are served.
- **Language:** English + Bangla (Bangla text uses a bundled Noto Sans Bengali
  font, so it reads correctly even where the phone has no Bangla font).
- **Controls:** phone only (landscape). **Size:** the whole game is about
  **5.8 MB** on disk — far under the 2,000 MB cap — so it fits in one small zip
  and there is no pack-splitting to worry about.

## Requirements

- A modern phone browser (Chrome or Safari, updated in the last 2 years).
- A computer to serve the files (or any static file host) — the game files live
  on the computer, the phone opens them over Wi-Fi.
- **Node.js** on the computer, to run the tiny local server.
  (Python 3 also works: `python3 -m http.server 8080` — but the project's own
  server script sets the right MIME types for `.glb` and font files, so use
  it when you can.)
- Free disk space: about 10 MB.

## Double-clicking index.html will NOT work

If you double-click `index.html`, the game will not load. Browsers block ES modules
and local files for security. You **must** run it through a local server
(see below). This is normal for this kind of game.

## How to run it (on a computer)

1. Unzip the game folder (`shanti-nagar-code.zip`) so `index.html` is at the
   top of that folder.
2. Double-click the start script for your computer:
   - **Windows:** `start-windows.bat`
   - **Mac / Linux:** `start-mac-linux.sh` (on a Mac, right-click → Open the
     first time; on Linux, run `sh start-mac-linux.sh` in a terminal).
   - If the script does not start, open a terminal in that folder and run
     `node tools/serve.mjs` directly.
3. Open your browser and go to: **http://localhost:8080**
4. Tap **Start** and play. Keep the terminal open while you play.
   Press `Ctrl+C` in the terminal to stop the server.

## How to test it on your phone (same Wi-Fi)

1. Make sure the computer and the phone are on the **same Wi-Fi**.
2. Find the computer's IP address:
   - **Windows:** open Command Prompt, type `ipconfig`, look for "IPv4 Address"
     (for example `192.168.1.5`).
   - **Mac:** System Settings → Wi-Fi → click your network → IP address.
   - **Linux:** run `ip addr` in a terminal, look for `192.168.x.x`.
3. On the phone browser, open: **http://192.168.1.5:8080**
   (replace `192.168.1.5` with your computer's real IP).
4. Turn the phone to **landscape** (sideways). The game is landscape only.
5. First load downloads the game (about 5.8 MB) and caches it on the phone.
   To clear the cache: phone browser settings → clear site data for that
   address, then reload.

## Controls (phone, landscape only)

| Action | How |
|---|---|
| Move | Left joystick (bottom-left) |
| Look around | Drag on the right half of the screen |
| Interact / talk | **Interact** button (bottom-right) |
| Sprint | **Sprint** button (hold) |
| Phone menu (Map, Journal, Items, Save, Settings) | **Phone** button |
| Camera mode | **C** button (when shown) |

All tap targets are at least 48 px. Block scroll/zoom is on, so the page does
not move while you play. Safe-area insets (notch) are respected.

## Debug flags (add to the address)

- `?debug=1` — debug panel: teleport to any location, set time block, give
  item/money, complete/skip a step, noclip, chunk grid, memory counters.
- `?bench=1` — benchmark mode: a ~90 second camera tour that shows FPS,
  draw calls, triangles and memory, with a "Copy results" button.
  Run it on your phone and paste the results back to us — FPS on the build
  machine is NOT real FPS (it has no graphics card), so only the phone
  numbers count.
- `?quality=low|med|high` — force a quality tier.
- `?zone=z3` — start in a zone (for example `z3` = Riverside Ghat).

## Troubleshooting

| Problem | Try this |
|---|---|
| Black screen | Check the server is still running in the terminal. Reload the page. Open the browser console and look for red errors. |
| Page loads but nothing happens | You probably opened the file directly (`file://`). Use `http://localhost:8080` instead (see above). |
| Slow / low FPS | Add `?quality=low` to the address. Close other apps on the phone. |
| No sound | Tap once on the screen first (browsers block sound until you interact). Check the phone is not on silent. |
| Missing packs / 404 errors | Make sure the whole zip was unzipped into one folder as `index.html`. Check `assets/packs/` exists. |
| Phone cannot reach the computer | Both must be on the same Wi-Fi. Check the IP address again. Some public/hotel Wi-Fi blocks this — use home Wi-Fi. |
| Mouse / keyboard do nothing | This build is phone-only. There are no PC controls in this version. |

## Credits and licences

See [`CREDITS.md`](CREDITS.md). All models are CC0 or CC-BY only. Three.js r180
is MIT licensed. The full design is in [`docs/GDD.md`](docs/GDD.md);
the full spec is in [`docs/BRIEF.md`](docs/BRIEF.md).

## How to add a mission / NPC / zone

Short version — the full guide is [`docs/ADDING_CONTENT.md`](docs/ADDING_CONTENT.md):

1. **Mission:** add one JSON file in `config/missions/` (see
   `docs/DATA_SCHEMAS.md` for the schema), then run
   `node tools/validate-missions.mjs`.
2. **NPC:** add one JSON file in `config/npcs/`, then run the same validator.
3. **Zone:** add an entry in `config/world/zones.json` plus its chunk data,
   then run `node tools/validate-world.mjs`.

## Known issues (v1.0.0)

- **FPS is unverified on a real phone.** The build machine has no GPU, so
  all performance numbers here are draw calls and memory, not FPS. Run
  `?bench=1` on the phone and send the results back.
- **Audio is wired but was never heard on the build machine.** Soundscapes,
  footsteps, lift ding and rickshaw bell are all procedural WebAudio; check
  them on the phone.
- **Flat 7B side verandas are unreachable by design** (beds block their
  doors). The dining area, bedrooms and kitchen are all reachable.
- **The north long view reads as a grey skyline at ~370 m** (art — the
  unbuilt-district silhouette). The park south view is the same kind of
  long view.
- **Interiors still read sparse from the doorway** (a few furniture pieces
  per room).
- **The Old Town lane reads plain from the east end.**
- **A seeded streamer box south of the grocery blocks the direct southern
  approach** to the grocery — a walking player slides around it; only a
  debug teleport inside the box strands the player (the test walk-bot
  escapes it). Not a player trap.
- **No `collision.json` yet** — the world validator reports this as a
  warning, not an error.
- **The uncle's letter does not name the 12 neighbours individually** — the
  finale gathers the 12 named neighbours, but there is no per-name 12/12
  counter in the letter. Naming them is a content decision for later.
- **"ভালো ছেলে" / "Good boy!"** — Dadi's praise is gendered; the player is
  never named or gendered anywhere else. Changing it needs the user's yes.
- **The full 350 m escort walk has never been walked live** — the escort
  mechanic is proven over 7 m; the full walk is for the phone test.
- **File handover over 500 MB is moot:** the finished game is about 5.8 MB,
  so one small zip (`shanti-nagar-code.zip`) is the whole handover.
