# TRACKRUNNER

> **Welcome to the Cyberfunk World.**

TRACKRUNNER is a 3D Cyberpunk endless runner game built with vanilla HTML5, CSS3, ES6 Modules, Three.js (`r160`, bundled locally in `js/vendor/`), rigged 3D GLTF/GLB characters, Web Audio procedural sound synthesis, and persistent `localStorage` progression.

---

## Features

- **Interactive 3D Lobby & 6 Sections**: `HOME`, `PLAY`, `CHARACTERS`, `UPGRADE LAB`, `MISSIONS`, and `SETTINGS`.
- **10 Distinct Playable Characters**: `NEXUS`, `VEX`, `KIRA`, `ZERO`, `RYDER`, `AKIRA`, `GHOST`, `NOVA`, `PHANTOM`, and `CYBER-X` — unlocked via lifetime career score, each with unique 3D styling, idle behavior, animations, and gameplay abilities.
- **Upgrade Lab & Economy**: 6 Global Upgrade categories (Levels 1–5) plus individual Character Signature Mastery upgrades, Daily/Weekly Missions with claimable coin rewards, and versioned `localStorage` persistence (`trackrunner_save_v2`).
- **3-Lane Cyberpunk Endless Action**: Jumpable barriers, slide-under overhead structures, autonomous cars, maglev trains, 6 dynamic flying obstacles (with ground lane warnings), power-ups (Magnet, Shield, Hyper Boost, 2X Coins), and smooth 3-zone city transitions (`NEON DISTRICT`, `PURPLE UNDERGROUND`, `CYBER INDUSTRIAL`).
- **Responsive Desktop & Mobile Support**: Works across desktop viewports (`1920x1080`, `1280x720`, etc.) and touch devices with swipe gestures plus optional on-screen mobile controls, `Low`/`Medium`/`High`/`Ultra` graphics presets, and independent audio controls.

---

## Project Structure

```text
Trackrunner Game/
├── index.html                 # Entry HTML, importmap, lobby/HUD/modal markup
├── package.json               # Node >=18 metadata & "start": "node server.js"
├── server.js                  # Zero-dependency production Node HTTP server (0.0.0.0 + PORT)
├── render.yaml                # Optional Render Blueprint configuration
├── .gitignore                 # Excludes local backup/ and OS/editor files
├── css/
│   └── style.css              # Responsive Cyberpunk UI, typography & mobile rules
├── js/
│   ├── main.js                # App entrypoint
│   ├── config.js              # Game constants, 3 zones, upgrade curves & presets
│   ├── characters.js          # 10-character roster & stat/ability definitions
│   ├── characterLoader.js     # GLB preloader, Mixamo retargeting & per-character outfits
│   ├── characterAnimator.js   # Animation FSM & secondary motion
│   ├── player.js              # 3-lane physics, jump/slide, hitboxes & shield/phase
│   ├── environment.js         # Endless 3-zone road, neon city & tunnel transitions
│   ├── flyingObstacles.js     # 6 flying obstacle types & proximity audio cues
│   ├── obstacles.js           # Ground traffic, maglev trains, overhead & fair wave spawner
│   ├── collectibles.js        # Pooled coins & power-ups
│   ├── particles.js           # Pooled rain, trails & bursts
│   ├── audio.js               # Procedural Web Audio synth music, ambience & SFX
│   ├── controls.js            # Keyboard & mobile touch/swipe input controller
│   ├── economy.js             # Career score, unlocks & Upgrade Lab modifiers
│   ├── missions.js            # Daily & Weekly missions + reward claiming
│   ├── storage.js             # Versioned localStorage save & corruption recovery
│   ├── ui.js                  # Dashboard, HUD, modals & responsive UI bindings
│   ├── gameManager.js         # Master loop, Bloom composer, camera & game states
│   └── vendor/                # Self-hosted Three.js modules & GLTF/postprocessing addons
└── assets/
    └── models/                # Rigged Michelle.glb, Soldier.glb, Xbot.glb base models
```

---

## Controls

| Action | Desktop Keyboard | Mobile / Touch |
| --- | --- | --- |
| Move Left / Right | `ArrowLeft` / `A` and `ArrowRight` / `D` | Swipe Left/Right or Left/Right touch button |
| Jump | `Space` / `ArrowUp` / `W` | Swipe Up or Jump touch button |
| Slide / Fast-Fall | `ArrowDown` / `S` | Swipe Down or Slide touch button |
| Pause / Resume | `P` or `Esc` | On-screen HUD Pause button |

---

## Running Locally

Requirements: **Node.js >= 18** (no `npm install` needed — zero external Node dependencies).

```bash
npm start
# or
node server.js
```

Then open **http://localhost:5173/** in your browser.

Custom port example:

```bash
PORT=8080 npm start
```

---

## Uploading to GitHub

Run these commands inside your project folder (`Trackrunner Game`):

```bash
git init
git add .
git status
git commit -m "Prepare TRACKRUNNER for Render cloud deployment"
git branch -M main
git remote add origin https://github.com/<YOUR_USERNAME>/<YOUR_REPO>.git
git push -u origin main
```

> Note: `.gitignore` keeps `backup/` local so your historical backups stay safely on your machine without bloating the public repository.

---

## Deploying on Render

### Option A: Render Dashboard (Web Service — Recommended)

1. Sign in to [Render](https://render.com/) and click **New + -> Web Service**.
2. Connect your GitHub account and select your `TRACKRUNNER` repository.
3. Configure the service:
   - **Runtime / Language**: `Node`
   - **Branch**: `main`
   - **Root Directory**: leave blank (or set only if uploaded inside a subfolder)
   - **Build Command**: leave blank (or `echo "ready"` — zero npm packages to install)
   - **Start Command**: `npm start`
   - **Instance Type**: `Free` (or your preferred plan)
   - **Health Check Path** (Advanced): `/healthz`
4. Click **Create Web Service**.
5. Once live, open your `https://<your-service>.onrender.com` URL and verify the 3D Cyberfunk lobby, character models, audio, and `localStorage` persistence.

### Option B: Render Blueprint (`render.yaml`)

1. Ensure `render.yaml` is at the root of your GitHub repository.
2. In Render, click **New + -> Blueprint**, select your repository, and click **Apply**.

---

## Cloud & Compatibility Notes

- `server.js` automatically reads `process.env.PORT` (set by Render) and binds to `0.0.0.0`.
- All Three.js modules (`js/vendor/`) and 3D `.glb` models (`assets/models/`) are self-hosted via relative `./` paths, so the app has zero broken local URLs or external model dependencies.
- Text assets (`.html`, `.js`, `.css`, `.svg`, `.json`) are served with gzip compression and `ETag` revalidation; binary `.glb` assets use `model/gltf-binary` with caching headers for faster public loading.
- Player saves, high scores, coins, missions, character unlocks, and settings persist per-browser in `localStorage` under your deployed HTTPS Render origin.
