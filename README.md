<div align="center">

# BattleBots: Bot Fight Arena

**Build modular Indian combat robots, brawl online with real players across 7 uniquely shaped arenas, and smash rivals to scrap with physics-driven weapons and desi arcade chaos.**

[![Play Live](https://img.shields.io/badge/Play_Live-GitHub_Pages-ffb24d?style=for-the-badge)](https://manishkhandagale.github.io/BattleBots/)
[![Server](https://img.shields.io/badge/Server-Colyseus_30Hz-2ecc71?style=for-the-badge)](https://battlebots-server.onrender.com/health)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178c6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Three.js](https://img.shields.io/badge/Three.js-0.172-000000?style=for-the-badge&logo=three.js&logoColor=white)](https://threejs.org/)

</div>

---

## Robot Roster Showcase

All modular chassis, weapons, and attachments are authored with beveled OpenPBR geometry and baked normal/roughness maps:

<table>
  <tr>
    <td align="center"><img src="packages/client/public/assets/previews/heroes/lohar.webp" width="240" alt="Lohar" /><br /><strong>Lohar</strong><br /><sub>Balanced Steel Rig</sub></td>
    <td align="center"><img src="packages/client/public/assets/previews/robowars/baagh.webp" width="240" alt="Baagh" /><br /><strong>Baagh</strong><br /><sub>Fast Razor Striker</sub></td>
    <td align="center"><img src="packages/client/public/assets/previews/heroes/gajraj.webp" width="240" alt="Gajraj" /><br /><strong>Gajraj</strong><br /><sub>Heavy Tusk Juggernaut</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="packages/client/public/assets/previews/heroes/mayura.webp" width="240" alt="Mayura" /><br /><strong>Mayura</strong><br /><sub>Full-Body Ring Spinner</sub></td>
    <td align="center"><img src="packages/client/public/assets/previews/heroes/toofan.webp" width="240" alt="Toofan" /><br /><strong>Toofan</strong><br /><sub>Ultra-Fast Drift Razor</sub></td>
    <td align="center"><img src="packages/client/public/assets/previews/heroes/indra.webp" width="240" alt="Indra" /><br /><strong>Indra</strong><br /><sub>Heavy Striker Variant</sub></td>
  </tr>
</table>

### Modular Weapon Archetypes

| <img src="packages/client/public/assets/previews/robowars/wedge.webp" width="220" alt="Wedge" /> | <img src="packages/client/public/assets/previews/robowars/saw.webp" width="220" alt="Saw" /> |
| :---: | :---: |
| **Flippers, Wedges & Crushers** | **High-RPM Saws, Bars & Drums** |
| Low-profile front ramps, hydraulic jaws, twin blasters, and shock rams | Kinetic spinners, heavy hammers, railgun lances, mortars, and BYOW custom shapes |

---

## 7 Unique SDF Stadiums

Every stadium uses an exact **2D Signed Distance Function (`sampleArenaSDF`)** shared by physics, projectiles, AI navigation, and extruded Three.js geometry — zero invisible walls and distinct combat metas:

| Stadium | Shape | Size | Terrain & Identity |
| :--- | :--- | :--- | :--- |
| **Mumbai Dockyard** | Chamfered Rectangle | `24 × 16 m` | Steel barge deck, twin gantry bridges, parallel drag boost strips |
| **Thar Scraplands** | Jagged Hexagon | `r = 22.8 m` | Desert scrap pit, open sky, crosswind gusts, ambush crates |
| **Jaipur Stepwell** | Square Courtyard | `19.5 × 19.5 m` | Terraced sandstone baori, tight dueling corners |
| **Hyderabad Neon** | Sharp Octagon | `r = 21.8 m` | Cyber esports cage, X-truss neon bridge, planar floor reflection |
| **Ladakh Glacier** | Elongated Oval | `27 × 16 m` | Glacial ice speedway, low friction drifts, twin ice cable arches |
| **Sundarbans Mud** | Wide Circle | `r = 23.0 m` | Island mud bog, timber kickplate ring, outer slow terrain |
| **Varanasi Ghat** | Rotated Diamond | `r = 24.5 m` | Festival sandstone plaza, ceremonial arch, center charge lotus |

---

## Key Features

- **Humans-Only Online Multiplayer (Colyseus, 30 Hz Authoritative)**
  - Dedicated **Lobby / Room Screen** with 4-slot live roster, room code copy, `READY` toggle, and host `START MATCH` (zero AI bots in multiplayer).
  - Global **Quick Online** matchmaking & **Private Room Codes**.
  - Client `inputSeq` buffering + server `lastAckedSeq` echo.
  - Automated **10-minute `/health` keep-alive** workflow for Render free-tier hosting.
- **Physics-Driven Combat & Balance**
  - Angular spin impulses (`spinVel`) on side-swipes & heavy hits.
  - Swept segment-vs-circle projectile collision (zero tunneling on fast railgun/rockets).
  - Anti-range-spam power-bus balance (`×1.32` cooldown & `×0.78` bonus projectile dmg when stacking 2+ ranged weapons) + `+18%` close-range melee counter.
  - Tuned TTK pacing (`0.62×` damage scale, `18%` Burst KO threshold) for longer, dramatic brawls.
  - Range-aware Utility AI (offline mode) with target lead prediction, mine avoidance, crate seeking, and flanking.
- **Modular Garage 3.0 & BYOW Forge**
  - 6-slot customization: `BODY`, `FRONT`, `UPPER`, `SIDE`, `BACK`, and `PAINT`.
  - 1-click **Quick Loadouts** (`BRAWLER`, `SNIPER`, `FLIPPER`, `FLANKER`), studio preview thumbnails, hover stat-bar deltas, and **BYOW** canvas weapon drawing.
- **Industrial-Hardware UI & Graphics**
  - Three.js **AgX tone mapping**, per-arena lighting/fog moods, half-res selective bloom, dynamic 2048px shadows, grounded contact-shadow discs, sculpted 384-fan cheering crowd, and animated scrolling-chevron boost strips.
  - Procedural **comic Web Audio SFX** (stadium air-horn, duct-tape rip, steel-pan clang, fail horn) + rotating **EN / Hinglish** banter callouts and `-8.4 dB` VO ducking.

---

## Controls

| Action | Key |
| :--- | :--- |
| Drive / Drift | `WASD` or Arrow Keys |
| Primary Attack (Tap / Hold Power Strike) | `Left Click` |
| Dash / Deflect | `Space` |
| EMP Pulse | `Q` |
| Duct-Tape Patch (Heal) | `E` |
| Side Tactical Weapon | `F` |
| Use Mystery Item | `G` |
| Yantra Overdrive | `R` |
| Switch Camera (`WIDE` / `TPP` / `FPP`) | `C` |

---

## Project Structure

```text
packages/
├── shared/   # Deterministic 30 Hz simulation, SDF arena engine, catalog & balance
├── client/   # Vite + Three.js renderer, modular bot rig builder, UI 3.0, Web Audio
└── server/   # Colyseus authoritative WebSocket server + daily leaderboard REST API
```

---

## Local Development

```bash
npm install

# Terminal 1 — Multiplayer server (ws://localhost:2567)
npm run dev:server

# Terminal 2 — Web client (http://localhost:5173)
npm run dev
```

Typecheck and production build across all workspaces:

```bash
npm run typecheck && npm run build
```

---

## Deployment

- **Client (GitHub Pages):** Deployed automatically via [deploy-pages.yml](.github/workflows/deploy-pages.yml). Set repository variable `VITE_SERVER_URL` to your deployed server URL (e.g. `https://battlebots-server.onrender.com`).
- **Server (Render / Docker):** Configured via [render.yaml](render.yaml) and [Dockerfile](Dockerfile) with `/health` check and automated 10-minute keep-alive via [keep-alive.yml](.github/workflows/keep-alive.yml).
