# Porchlight

The game half of the smart cat house. Daily care and new photo discoveries earn hearts for the existing virtual porch and its visitors.

Landscape phone layout (844 × 390), served by the local bridge. Serving runs real motors only when connected to a physical cat house; the simulator has a separate care record and game save.

The standalone iPhone app is in [`ios/`](ios/README.md). It bundles this same game and care engine, works offline in simulator mode, and connects directly to the cat house over Wi-Fi without a computer bridge.

## The care loop

1. Open **Today → Edit care plan**. Set meal times and portions, each hopper’s actual food role (main / extra / unused), the shared daily extra-food allowance, and motor seconds per serving. The simulator starts with an example plan. A real connection requires setting a plan before the first feed.
2. Due meals and the water-bowl check appear in Today. The persistent card and optional browser notifications remind you while the page is running; there is no closed-app push service. Completed tasks stop reminding.
3. Choose food in Today and see the portion and remaining allowance before serving. Each press provides up to one configured portion, capped by the unfinished meal and food allowance. Extras cannot replace the minimum main-food target. No extras are needed for a full score.
4. The bridge records confirmed motor results. A pending/unknown result blocks another run until the original result is known or the user checks the bowl and confirms the amount. **Already served by hand** records a portion provided outside the feeder. Check/refresh the water bowl, then tap **Water checked**.
5. A completed day settles once. Partial care settles when the next day is opened. Meal completion/timing contributes 50 points, following the food plan 30, and water care 20. The first hour after a meal becomes due earns full routine points; a late serving earns 80% of that component. Every 5 points earns 1 heart, at most 20 per day. Three consecutive completed care days add 5 hearts.

Plans already used today are kept for the day; edits start tomorrow. Portions are estimates from motor running time, not measured intake or a nutritional assessment. The extra allowance and food roles follow the user’s existing feeding plan, not rotation among three hoppers.

The local bridge stores care in `bridge/config-care.json` (override with `PORCHLIGHT_CARE_FILE`). Browsers using that same bridge share serving limits, including after a browser refresh or bridge restart. The firmware’s original control page does not go through this bridge and is outside these limits. Use the game’s serving controls for the recorded loop.

## Meowdex and home

- The existing 36-slot Meowdex remains. A new slot earns 5 hearts, at most twice per day across real and game photos. Repeats do not pay; collecting continues after the reward budget is used.
- Care and discoveries share the same hearts. Meals and petting still build a virtual cat’s bond but no longer mint currency.
- **Porch** retains the blanket, deeper bowl and catnip. The first blanket costs 15 hearts; the other first upgrades cost 45. Second levels cost 45 / 100 / 100. These only affect the virtual world.
- New visitors unlock at 60 / 150 / 225 / 300 lifetime hearts. Spending does not lower lifetime progress; previously met cats remain available.
- **Porch → Virtual porch** fills only the game bowl, so you can continue attracting game cats and taking photos after real care is done. It never sends a motor command or changes the care allowance.
- Light, time and food still shape virtual visits and poses. Space takes a photo; Escape closes a sheet.
- The real cat page still uses manual photo confirmation. No cat detector, water sensor, automatic water pump or nutrition prescription has been added.
- **Neighbors** adds two social views without changing real feeding caps: **Shared home** shares the day's care ledger and Mia's Meowdex across family caregivers so nobody feeds twice, and **Friends' porches** lets you share Meowdex postcards or visit a friend's porch while physical feeding stays on your own cat house.

## Run

```bash
node bridge/server.mjs
```

Open http://127.0.0.1:5180. Needs Node 20 or later, nothing to install.

## Connect the cat house

The computer has to be on the same Wi-Fi as the board.

- The bridge looks for `http://cat-home.local` when it starts.
- Or open **Cat house** in the game and type the board's address (e.g. `192.168.0.3`; the board answers `status` with it at 921600 baud on its native USB port, and announces itself every 3 seconds on UDP port 42137). It is remembered in `bridge/config.json`.
- If the board is still set to a Wi-Fi network that is out of reach, plug it in over USB and run `python3 tools/set-wifi.py`. It asks for the new network (2.4 GHz only), backs up the board's saved settings to `~/.cache/porchlight-wifi/backup`, writes the new network, restarts the board and prints its address. `--restore FILE` writes a backup back. For the second camera board, plug in both boards and run `python3 tools/set-wifi.py --port <camera port> --copy-from <main board port> --firmware-serial`: it copies the main board's network and sends it through the camera board's own `wifi` serial command, which saves it only once the board has connected.
- Or start with `CAT_HOME_URL=http://192.168.0.3 node bridge/server.mjs`.

A board at the edge of Wi-Fi range drops single requests. The bridge calls it unreachable only after 12 seconds with no answer to anything, and keeps using the second camera's last known address meanwhile. Both boards report their signal at `/api/wifi` (`rssi`); below about -80 dBm, move the cat house or the router.

With no board found the game runs a simulated one and says so under the Cat house button. A typed address stays selected when the board is off: serving is refused rather than quietly simulated.

**Motor seconds per serving** in **Today → Edit care plan** is how long a hopper motor runs per tap (default 6 s, the original page's 1.2 s/turn × 5). Calibrate it to the actual hopper. Use the simulator for repeated demos.

## Why there is a bridge

The firmware only accepts writes from its own page (`Origin` must equal `Host`, header `X-Cat-Home: 1`, no CORS). A game served from anywhere else cannot call it from the browser, so `bridge/server.mjs` serves the game and forwards `/api/*` to the main board and `/cam2/*` to the second camera, whose address it reads from `/api/device`. It only forwards to private-network addresses.

## What the hardware does and does not know

| In the game | On the cat house |
| --- | --- |
| Kibble, Freeze-dried, Treats | Feeder channels 1, 2, 3 (`POST /api/feed`), one at a time |
| A serving enters the care record | After `/api/feed/status` confirms completion; stopped runs record the observed fraction |
| Stop | `POST /api/feed/stop` |
| Light switch with **Inside** selected | Light 1, the strip inside the nest at the top |
| Light switch with **Bowl** selected | Light 2, the strip over the feeding bowl |
| Temperature line, more naps under 16°C | AHT20 via `/api/environment` |
| Viewfinder, **Bowl** | Camera 1, facing the cat at the bowl |
| Viewfinder, **Inside** | Camera 2, inside the nest (the picture is turned 180°) |

The board has no sensor for a cat or for how full the bowl or hoppers are. So the cats in the Meowdex are the game's own, the illustrated bowl level belongs to the virtual game, and each hopper is counted down from 12 servings until you tap **Refilled**. A photo taken when no game cat is in view is kept in the camera roll as the camera saw it. If it fits an empty slot on your cat's page, the roll shows **Add to Meowdex** under it. That is how the page fills today, since nothing detects the real cat yet.

### Real cat detection

Not built yet. The existing game hook is available: when a detector sees a cat at the bowl camera, call

```js
window.porchlight.sighting()
```

The game announces it, shows the bowl camera, and keeps one picture in the camera roll in case nobody is watching. A photo taken during the sighting goes straight onto your cat's page if it fits an empty slot. A sighting lasts 20 seconds; `sighting('bowl', ms)` gives another length. Call it again while the cat is still there to keep it going.

### Simulator

With no board found, the bridge serves pretend motors, lights and camera pictures (`bridge/frames/`, redrawn by `tools/make-frames.mjs`). **Cat house** then also has:

- **Time of day**, to play day, dusk or night without waiting for the clock
- **Skip to tomorrow**, to settle the simulated care day and open the next plan
- **Walk a stand-in cat past the bowl camera**, which puts a cat in the picture for 20 seconds and reports it the way a detector would

## Layout

- `public/src/care.js` care plan, tasks, limits and settlement rules
- `public/src/care-view.js` Today and plan editor
- `bridge/care-store.mjs` persisted care records and pending serving reconciliation
- `public/src/game.js` virtual game and growth rules, no DOM or network
- `public/src/device.js` the board's API as the game uses it
- `public/src/copy.js` every sentence the player reads
- `public/src/art.js` the drawings
- `public/src/main.js` screen and wiring
- `bridge/` the local server and the simulated board
- `tests/` `node --test tests/*.test.mjs`
- `tools/make-frames.mjs` redraws the simulator's camera pictures (macOS)

Add `?hour=14` to the address to play at a fixed hour. Game saves use `porchlight.v2:<connection>` in local storage; the legacy `porchlight.v2` save is imported once and retained. Simulator and physical connections do not share game progress. Restarting the game keeps physical care records and already credited reward totals, so it cannot reopen the feeding allowance or repay settled care. The care clock uses the bridge computer’s local day.
