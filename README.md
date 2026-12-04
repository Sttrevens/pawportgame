# Pawport

A daily cat-care game paired with a physical smart cat house. Real feeding, water checks, and camera discoveries drive a calm virtual porch, a shared family care ledger, and friend porch visits—without ever pushing extra real-world feeding.

![Pawport — Real smart cat house to virtual porch](video/assets/preview_hero.jpg)

## 90-Second Showcase Film

- Final 1080p30 BT.709 master: [`video/Pawport_Game_90s_Final.mp4`](video/Pawport_Game_90s_Final.mp4) (90.000 s, 1920×1080, 30 fps, stereo AAC)
- Direct download: [Releases `v1.0`](https://github.com/Sttrevens/pawportgame/releases/tag/v1.0)
- Audio attribution: [`video/CREDITS.md`](video/CREDITS.md)

## Repository Layout

```text
pawport/
├── porchlight/     # Web game, local hardware bridge, simulator, standalone iOS app, 43 tests
├── firmware/       # ESP32 smart cat house main board + nest camera firmware, on-device UI, wiring docs
└── video/          # Final 90s portfolio film, all source clips, audio stems, and build scripts
```

## Core Game & Hardware Loop (`porchlight/`)

- **Daily care plan (`Today`)**: Configure meal schedules, main-food targets, separate extra-food allowances, and motor seconds per serving. Real motor feeds are confirmed before entering the ledger; water checks and completed care earn up to 20 hearts per day (plus a 5-heart 3-day streak bonus).
- **Safe virtual porch (`Porch`)**: Once the real daily feeding allowance is reached, real feeding locks while play continues in the virtual porch. Spend earned hearts on a soft blanket, deeper bowl, or catnip pot to attract virtual visitors and unlock new poses—none of which raise real feeding limits.
- **Camera & collection (`Meowdex`)**: Dual-camera views (bowl + nest) with interior LED toggles. Real cat sightings and virtual cat photos fill a 36-slot Meowdex (up to 2 rewarded new discoveries per day at 5 hearts each).
- **Family ledger & social (`Neighbors`)**:
  - **Shared home**: Caregivers share one care ledger (`Recorded by Mom` / `Recorded by you`) and a synced Meowdex so nobody feeds the cat twice.
  - **Friends' porches**: Share real Meowdex postcards and visit friends' porches (such as dusk scenes with their cats) while keeping physical feeding limits strictly on your own cat house.

![Pawport — Friends' porch visit](video/assets/preview_social.jpg)

## Quick Start

### 1. Run the Web Game & Simulator (Node 20+, zero dependencies)

```bash
cd porchlight
node bridge/server.mjs
```

Open `http://127.0.0.1:5180`. With no physical cat house on the network, Porchlight runs in simulator mode.

### 2. Run Automated Tests

```bash
cd porchlight
npm test
```

Runs all 43 automated tests covering the care engine, virtual game rules, local bridge contract, and iOS transport.

### 3. Build the Standalone iOS App (`porchlight/ios/`)

1. Sync web assets if modified: `cd porchlight && npm run ios:sync`
2. Open `porchlight/ios/Porchlight.xcodeproj` in Xcode 15+ (iOS 17+ target), select your own Development Team under Signing & Capabilities, and run on a connected iPhone.

See [`porchlight/README.md`](porchlight/README.md) and [`porchlight/ios/README.md`](porchlight/ios/README.md) for bridge configuration and hardware networking details.

### 4. Smart Cat House Firmware (`firmware/`)

Contains Arduino/ESP32 source and prebuilt binaries for the main feeder/lighting/AHT20 board (`firmware/main-board/`) and the secondary nest camera (`firmware/remote-camera/`), along with wiring and flashing guides in `firmware/docs/`.

### 5. Rebuilding the 90s Video (`video/`)

All final live-action SDR clips, hardware shots, phone macro clips, deterministic 1080p gameplay captures, Mia bowl frames, audio stems, and relative-path scripts live in `video/`:

```bash
# Optional: re-mix the 90s master audio (requires ffmpeg)
node video/scripts/mix-audio.mjs

# Optional: re-assemble the 90s BT.709 film (requires ffmpeg, Chrome, and puppeteer-core)
node video/scripts/assemble-90s.mjs
```

## Credits & Licenses

- Game, hardware prototype, and video direction: Rongze Xie (Pawport)
- Background music: *"Wholesome"* by Kevin MacLeod (incompetech.com), licensed under Creative Commons: By Attribution 4.0 ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/))
- Physical foley recordings: Freesound (`Daniel-Cabanas`, `roachpowder`) and Kenney (`Casino Audio`), licensed under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)
- Fonts bundled in `porchlight/public/fonts/`: Fraunces and Nunito (SIL Open Font License 1.1)
