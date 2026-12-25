# VEX IQ Level Up — Warm Redesign & Live Events Rebuild

**Date:** 2026-12-25  
**Project:** Level Up VEX IQ Calculator Online (`brave79813j`)  
**Status:** Draft (pending review & approval)

---

## 1. Intent & Why

The current web app has grown into a crowded 7-tab interface (`Home`, `Calculator`, `Timer`, `Live Events`, `History`, `Manual`, `Strategy`) with neon-cyan styling, a Strategy board that is very frustrating to edit (broken text boxes, unmovable/uneditable items, wrong Undo order, single robot), and a Live Events tab that is fundamentally broken (hitting RobotEvents' 100 req/min rate limit on load, leaking/misrouting API auth, treating finished VIQRC matches as unscored, showing fake/spoofed World Skills leaderboards, and forcing a Vietnam-priority banner).

This redesign strips the site back to a **calm, simple, warm Anthropic-inspired interface** focused strictly on the **4 core features**:

1. **Calculator** — Quick Levels only (`L4`, `L3`, `L2`, `L1`, `Floor`).
2. **Timer** — Official 60-second VEX IQ match timer synced with Calculator stop time.
3. **Strategy** — Direct-manipulation SVG field editor where text boxes, robots, arrows, waypoints, and strokes are effortless to create, move, edit, rotate, erase, and undo/redo.
4. **Live Events** — An honest, reliable, real-data global VEX IQ Level Up tournament tracker powered through the server-side `/api/robotevents` proxy.

Older secondary capabilities (Queue Alerts, Team Profile + Pit Notes, Team Compare, Favorites, `.ics` / CSV export, Calculator Saved Scores, and Rules/Manual reference) are **rebuilt cleanly from scratch** and tucked away as understated secondary controls so they support tournament-day use without competing with the 4 primary workspaces.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **4-tab primary navigation only:** `Calculator` (default view), `Timer`, `Strategy`, `Live Events`.
- **Warm Anthropic aesthetic:** Parchment/cream light mode (default), warm charcoal dark mode toggle, terracotta signature accent, crisp warm stone borders, generous spacing, refined editorial headings + tabular monospace numbers, and subtle EN/VI language toggle.
- **Effortless Strategy editing:** Inline on-canvas text editing (no modal popup), draggable/rotatable robots (1–2 alliance robots), adjustable arrow endpoints, draggable auto-renumbering waypoints, freehand drawing, click/drag eraser, and true chronological Undo/Redo.
- **100% real, working Live Events:** All requests routed through `/api/robotevents`, staying well within RobotEvents' 100 req/min rate limit, date-windowed global event discovery, accurate VIQRC match/ranking/skills/OPR parsing, working Queue Alerts, and zero region bias.
- **Clean secondary tools:** Rebuilt from scratch in the same warm visual language, tucked behind drawers/popovers/quiet buttons rather than occupying primary tabs or banners.

### Non-Goals
- No Detailed Red/Blue Pyramid calculator mode.
- No marketing `Home` landing page or team bio section.
- No standalone `History` or `Game Manual` primary navigation tabs.
- No backend database or user authentication; client persistence stays in `localStorage` with in-memory fallback.

### Anti-Goals (Failure Conditions)
- **No Vietnam priority:** No active-Vietnam banner, no Vietnam spotlight chip, no hardcoded Vietnam default country or pin-to-top sorting.
- **No spoofed or benchmark leaderboards:** Zero hardcoded rankings (`WORLD_SKILLS_LEADERS`, `KNOWN_TEAMS`, `BENCHMARK_SKILLS_DISTRIBUTION`), zero `WorldSkillsSimulator`, zero calls to non-existent `/seasons/203/skills` (404). Every displayed score, rank, and team must come directly from RobotEvents API v2.
- **No client-exposed API key or bulk startup prefetch:** `ROBOTEVENTS_API_KEY` must remain server-side only (never bundled into client JS via `VITE_*` / `define`), and the app must never run `fetchAllInformation()` on load.
- **No broken VIQRC parsing:** Never rely solely on `match.scored` (RobotEvents returns `scored: false` on scored VIQRC matches), never treat `team.code` (`"MS"`/`"ES"`) as a team number, and never show meaningless `0-0-0` W-L-T columns for cooperative VIQRC rankings.

---

## 3. Approaches Considered

| Approach | Summary | Trade-offs |
|---|---|---|
| **1. Clean 4-Tab Rebuild (Lean Live Events)** | Warm Anthropic 4-tab shell, interactive SVG Strategy Board, rewritten `/api/robotevents` Live Events with Matches/Rankings/Skills/Teams/Awards only. | Simplest codebase, but drops tournament-day helpers (Queue Alerts, Team Profile/Notes, Team Compare, CSV/ICS, Saved Scores). |
| **2. Clean 4-Tab Rebuild + Rebuilt Secondary Features (Selected)** | Same clean 4-tab warm shell, interactive SVG Strategy Board, and fixed `/api/robotevents` Live Events engine—plus rebuilding the useful old features (Queue Alerts, Team Profile + Pit Notes, Team Compare, Favorites, CSV/ICS export, Saved Scores drawer, Rules/Manual quick link) from scratch as quiet secondary controls outside the primary visual focus. | Keeps full real-world utility while preserving a calm, uncluttered primary UI and eliminating ~12,000 lines of legacy bloat and every spoofed/biased widget. |
| **3. Patch & Reskin Existing Components in Place** | Keep existing ~11k-line Live Events components and `<canvas>` Strategy Board, strip banners/tabs, fix API bugs, add canvas hit-testing, and swap Tailwind colors. | Retains heavy nested modals, cramped layouts, and brittle `<canvas>` text-editing workarounds. |

**Picked:** **Approach 2** — clean rebuild from scratch of both the 4 primary workspaces and the quiet secondary tools, with zero Vietnam bias and zero spoofed leaderboards.

---

## 4. Constraints & Verified Platform Facts

Verified directly against the live codebase, Vercel project (`brave79813j`), and `https://events.vex.com/api/v2`:

1. **Stack:** React 18, Vite 6, Tailwind CSS 3, Lucide icons, Vitest + happy-dom, Vercel Serverless Function (`api/robotevents.js`). Build on the existing stack with no new heavyweight drawing/state libraries.
2. **Server-side API proxy already works:** `ROBOTEVENTS_API_KEY` is configured in `.env.local` (verified matching the provided key) and in Vercel Production/Preview/Development environments. `/api/robotevents/:path*` rewrites cleanly via `vercel.json` in production and via Vite's `server.proxy` in local dev.
3. **RobotEvents API v2 verified behavior (Program `41` VIQRC, Season `203` Level Up):**
   - Rate limit: **100 requests / minute** (`x-ratelimit-remaining`).
   - `/events?program[]=41&season[]=203` has 1,416+ events ordered chronologically from June 2026; date filtering via `start=YYYY-MM-DD` and `end=YYYY-MM-DD` works server-side.
   - `country[]` is ignored by `/events`; `region=<name>`, `sku[]=<sku>`, `start`, and `end` work. Team lookup via `/teams?number[]=<num>&program[]=41` and `/teams/<id>/events?season[]=203` works globally.
   - `/seasons/203/skills` returns **404** and must not be called.
   - `/events/<id>` requires a **numeric event ID**, not a SKU string.
   - Match payloads have `scored: false` even on finished matches with non-zero scores (`score: 117`). Practice matches are `round === 1`, Qualifications are `round === 2`, and Finals are `round >= 3` (including `round === 15`).
   - Skills payloads put the team number in `team.name` (e.g. `"62626V"`) and grade level in `team.code` (e.g. `"MS"`).
   - Rankings payloads report `rank`, `average_points`, `high_score`, `total_points`; `wins`, `losses`, `ties` are `0` and `played` is omitted.
4. **Static assets:** Keep and reuse `/assets/timer.mp4`, `/assets/field_levelup.jpg` (`1024 × 792`), and `/assets/LevelUp-2.1.pdf`.
5. **Local persistence compatibility:** Preserve existing `localStorage` keys (`vexiq_theme`, `vexiq_lang`, `vexiq_levelup_saved_matches_v1`, `vexiq_levelup_strategy_routines_v1`, `vexiq_live_favorites`, `vexiq_live_queue_alerts`, `vexiq_live_scouting_notes`, `vexiq_live_match_notes`) so existing saved data degrades gracefully or migrates cleanly.

---

## 5. Design System — Warm Anthropic Aesthetic

### Color Tokens (CSS Variables + Tailwind Theme)

| Role | Light Mode (Default) | Dark Mode |
|---|---|---|
| Canvas background | `#FAF9F5` (warm parchment) | `#191817` (warm charcoal) |
| Elevated surface / card | `#FFFFFF` | `#232220` |
| Sunken surface / control track | `#F2EFE9` | `#2C2A27` |
| Border / hairline divider | `#E6E1D6` | `#35332F` |
| Primary text (ink) | `#191817` | `#F5F3EE` |
| Secondary text (muted) | `#6B665E` | `#A39E93` |
| Primary accent (terracotta) | `#D97757` (borders/icons/fills), `#B8502F` (text/buttons ≥4.5:1 WCAG AA) | `#E08666` (hover `#EB987B`) |
| Accent soft tint | `#FBF1EC` (border `#F1D4C6`) | `rgba(224,134,102,0.14)` |
| Positive / Live green | `#2E7D5B` | `#52B788` |
| Warning / L4 amber | `#B87522` | `#E0A44A` |
| Danger / Alert crimson | `#C2413B` | `#E06C66` |
| Secondary robot / partner blue | `#3B6EA5` | `#6FA0D6` |

### Typography & Chrome
- **Headings / Display:** `Newsreader` (or `Georgia` fallback) for calm editorial titles; `Inter` for UI controls; `JetBrains Mono` (`tabular-nums`) for scores, countdowns, team numbers, SKUs, and stats.
- **Header:** Single sticky bar (`h-14` / `h-16`, warm translucent parchment with subtle hairline border):
  - Left: Minimal wordmark `Level Up` + muted `2026–27`.
  - Center: 4-tab segmented bar — **Calculator**, **Timer**, **Strategy**, **Live Events**. (On mobile `< 640px`, show a clean 4-item bottom tab bar or compact single-line top strip with 44px touch targets.)
  - Right: Compact `EN / VI` button and Light/Dark theme icon button.
- **Footer (hidden in Strategy workspace):** One quiet single line with rules quick-reference trigger (`Rules & Manual v2.1`), open-source GitHub link, and minimal attribution.
- **No flash of wrong theme:** Inline theme init or remove hardcoded `class="dark"` in `index.html`; default to warm light mode unless `localStorage.vexiq_theme === 'dark'`.

---

## 6. Feature Designs

### 6.1 Calculator (Quick Levels Only)
- **Layout:** Centered single-column workspace (`max-w-3xl`).
- **Hero Score Card:**
  - Large tabular Total Score (`0`–`480`), bag count badge (`X / 38 bags`) with warm crimson alert if `> 38`.
  - If Timer recorded a Stop Time (`> 0s`), display an inline editable `Stop Time: Xs` pill (with clear `×`).
  - Primary actions: **Reset** (no blocking confirm if score is 0; lightweight inline reset), **Copy Summary**.
  - Quiet secondary actions (subtle ghost buttons): **Save Score** (lightweight inline/popover save with match type + optional note) and **Saved (N)** button opening a clean slide-over **Saved Scores Drawer** (view saved runs, filter by Teamwork/Driver/Auto, load quick score back into Calculator, delete, or export JSON/text).
- **Quick Level Controls (5 cards, responsive grid):**
  - `L4 · Yellow` (`16 pts`, max `6`), `L3` (`12 pts`), `L2` (`6 pts`), `L1` (`3 pts`), `Floor` (`1 pt`).
  - Each card shows level name, point value, subtotal points, and large touch-friendly `−` / count / `+` stepper buttons (min `44×44px`).
  - Subtle **Max (480)** quick-fill text link below or beside the reset controls for fast testing.
- **Zero Detailed Mode:** No Red/Blue pyramid toggle, no per-color pyramid steppers.

### 6.2 Timer
- **Layout:** Centered single-column workspace (`max-w-3xl`).
- **Video & HUD Card:**
  - Reuses `/assets/timer.mp4` (`5.0s` countdown offset + `60.0s` match length).
  - Clean phase badge (`Countdown`, `Driver 1`, `Switch Drivers (35s–25s)`, `Driver 2`, `Final 10s`, `Complete`) and crisp tabular seconds-remaining overlay.
  - Warm amber driver-switch banner during `35s–25s` remaining.
- **Controls:**
  - Range scrubber, primary **Start / Pause** button (terracotta when ready, warm amber when playing), **Reset (`0`)**, `-5s`, `+5s`, **Record Stop Time (`Xs`)** (pauses video and sends remaining seconds to Calculator with subtle confirmation toast), Mute/Volume, and Fullscreen (`F`).
  - Keyboard shortcuts: `Space` (play/pause), `0` (reset), `←`/`→` (±5s), `F` (fullscreen).

### 6.3 Strategy Board (Direct-Manipulation SVG Editor)
- **Core Architecture:** Interactive `<svg viewBox="0 0 1024 792">` layered directly over `<image href="/assets/field_levelup.jpg" width="1024" height="792" />` inside a full-viewport fit container (`object-contain` behavior, zero page scrolling, fullscreen toggle). All interactions use Pointer Events (`setPointerCapture`) so mouse, trackpad, stylus, and touch behave identically.
- **Unified Scene Model & True Undo/Redo:**
  - Scene state: `{ items: SceneItem[] }` where every item has a unique `id` and `type`:
    - `robot`: `{ id, type: 'robot', slot: 1 | 2, label: 'R1' | 'R2', x, y, angle, color }` (scaled ~`72×72` in 1024px space with directional heading arrow + wheel accents).
    - `arrow`: `{ id, type: 'arrow', x1, y1, x2, y2, color, width, dashed: boolean }`.
    - `path`: `{ id, type: 'path', points: Array<{x,y}>, color, width }`.
    - `waypoint`: `{ id, type: 'waypoint', x, y, color }` (displayed number is derived dynamically from the waypoint's 1-based index among all waypoints so deleting waypoint #2 automatically renumbers #3 → #2).
    - `text`: `{ id, type: 'text', x, y, text, color, fontSize }`.
  - **Chronological History Stack:** Every completed mutation (drop, drag-end, edit commit, rotate-end, erase, clear) pushes a snapshot onto `past[]` and clears `future[]` (capped at 50 entries). `Undo` (`⌘/Ctrl+Z`) and `Redo` (`⌘/Ctrl+Shift+Z` or `Ctrl+Y`) always follow exact user action order.
- **Clean Single-Row Toolbar:**
  - **Tools:** `Select (V)`, `Pen (P)`, `Arrow (A)`, `Waypoint (W)`, `Text (T)`, `Robot (R)`, `Eraser (E)`.
  - **Style controls:** 5 high-contrast ink swatches (Terracotta `#D97757`, Charcoal `#191817`, Cobalt `#2563EB`, Amber `#D97706`, Forest `#15803D`) + 3 stroke/text sizes (`S`, `M`, `L`).
  - **Actions:** `Undo`, `Redo`, `Clear`, compact **Plans** dropdown (name/save/load/new/delete routines in `localStorage`), **Export PNG**, and **Fullscreen (`F`)**.
- **Direct Manipulation Behaviors (Fixing Every Reported Pain Point):**
  - **Text Boxes (fixing the broken modal):**
    - With **Text (`T`)** tool: click empty space on the field to immediately spawn an **inline HTML `<input>` overlay positioned directly at those exact SVG coordinates**—type right on the field, press `Enter` or blur to commit, `Escape` to cancel. Empty text auto-deletes.
    - Clicking an existing text box with `Text` or **double-clicking** it with `Select` opens the same inline editor right in place to edit its wording.
    - With **Select (`V`)**: drag any text box anywhere on the field, change its color/size from the floating selection bar, or delete it.
    - Rendered text pills compute exact bounding box width cleanly (`foreignObject` or measured SVG `<text>` + `<rect>` padding) so background and text are always crisp and aligned, including in PNG exports.
  - **Robots:**
    - Supports **up to 2 alliance robots** (`R1` terracotta, `R2` slate-blue) for VIQRC Teamwork planning. Clicking the field with `Robot (R)` places R1 first, then R2; clicking again moves/selects.
    - Selecting a robot reveals a **drag-to-rotate handle** extending above its heading indicator (snaps to 15° increments, smooth drag) plus quick `-45° / +45°` rotate and delete buttons in the contextual selection pill. Dragging the robot body moves it smoothly anywhere on the field.
  - **Arrows:**
    - Drag with `Arrow (A)` to draw with live preview.
    - Selecting an arrow reveals **two draggable endpoint handles** (start and head) so you can adjust either end freely, or drag the arrow shaft to move the whole arrow; contextual pill lets you toggle solid/dashed, recolor, resize, or delete.
  - **Waypoints:**
    - Click with `Waypoint (W)` to drop numbered pins (`1`, `2`, `3`...).
    - Drag any waypoint with `Select` to reposition; deleting automatically renumbers the remaining pins.
  - **Freehand Paths:**
    - Smooth polyline/quadratic path; selectable to drag-move, recolor, or delete.
  - **Eraser (`E`):**
    - Click OR drag across any item (path, arrow, waypoint, text box, robot) to erase it immediately; dragging a single erase stroke groups all removed items into **one** Undo step so accidental swipes undo cleanly.
  - **Keyboard Shortcuts:** `V`, `P`, `A`, `W`, `T`, `R`, `E`, `Delete`/`Backspace` (delete selected), `⌘/Ctrl+Z`, `⌘/Ctrl+Shift+Z`, `F`, `Escape` (deselect / cancel inline edit). (All disabled while typing in any input.)
- **PNG Export:** Composites `field_levelup.jpg` + serialized SVG (with pure SVG `<rect>`/`<text>` pills so `canvas.toDataURL` is never tainted by `foreignObject`!) onto an offscreen `1024×792` canvas and downloads `VEXIQ_LevelUp_<plan>.png`.

### 6.4 Live Events (Rebuilt Real-Data Global Tracker)

#### API & Data Layer (`api/robotevents.js`, `vite.config.js`, `src/utils/eventsApi.js`, `src/utils/opr.js`, `src/utils/audioAlert.js`, `src/utils/icsExport.js`)
1. **Strict Server-Side Proxy + Shared Vercel Edge Caching:**
   - `ROBOTEVENTS_BASE_URL = '/api/robotevents'` always.
   - Remove `VITE_ROBOTEVENTS_API_KEY` from `vite.config.js` `define` block and remove client-side Bearer header injection from `eventsApi.js`.
   - `api/robotevents.js` reads `process.env.ROBOTEVENTS_API_KEY` (already set on Vercel) and Vite dev proxy reads `env.ROBOTEVENTS_API_KEY` from `.env.local`.
   - Forward `X-RateLimit-Remaining` and `Retry-After` headers transparently.
   - **Shared Edge CDN Cache (`api/robotevents.js`):** Apply route-aware `Cache-Control` headers (`public, s-maxage=30, stale-while-revalidate=60` for matches/rankings/skills/awards; `public, s-maxage=300, stale-while-revalidate=600` for `/events` lists, event metadata, and `/teams`) so multiple teams at the same tournament share the Vercel edge cache and never burst past RobotEvents' `100 req/min` ceiling. Explicit Refresh clears the *client* in-memory cache without sending cache-busting query params to the edge.
2. **Rate-Limit-Safe On-Demand Fetching:**
   - Delete `fetchAllInformation()` completely (no startup prefetch in `App.jsx` or `EventList.jsx`).
   - Cache TTLs: Event list queries = `5 min`, Event metadata = `5 min`, Live division matches/rankings/skills/teams/awards = `30 s` (bypassed on explicit Refresh click).
   - Coalesce identical inflight requests; paginate multi-page match/team/skills endpoints (`per_page=250`, capped at 5 pages) only when the user actually opens that event.
   - Gentle auto-refresh inside `EventHub` every `60 s` (only for ongoing/live events, paused when browser tab is hidden or after 15 min inactivity; completed events do not auto-poll!).
3. **Global Date-Windowed Discovery (No Vietnam Priority):**
   - Filter presets fetch real windows from `/events?program[]=41&season[]=203`:
     - **Live Now:** `start = today - 3d`, `end = today + 1d`, `per_page = 100` → filtered to `event.ongoing || (now within start-12h..end+12h)`.
     - **This Week:** `start = mondayOfWeek`, `end = sundayOfWeek`, `per_page = 100`.
     - **Upcoming:** `start = today`, `end = today + 60d`, `per_page = 100`.
     - **Recent:** `start = today - 30d`, `end = today`, `per_page = 100`, sorted newest first.
     - **Favorites:** Resolves favorited event IDs/SKUs cleanly (from cache or targeted `/events?sku[]=...` / `/events/<id>` lookup).
   - **Unified Global Search:**
     - Instant client filtering across the currently loaded window (event name, city, region, country, SKU) with zero extra API calls while typing.
     - Pressing Enter or clicking **Search All Season** triggers smart server lookup:
       - Matches SKU pattern (`RE-`/`VE-`) → 1 request (`/events?sku[]=<query>`).
       - Matches Team # pattern (e.g. `79813J`, `62626V`, `1234A`) → 2 requests (`/teams?number[]=<query>&program[]=41` then `/teams/<id>/events?season[]=203`), showing all Level Up tournaments that team is registered in.
       - Free-text name/city/region search → lazily fetches the Season 203 event index (`per_page=250`, batched 2 pages at a time, cached 10 min in client memory + 5 min on Vercel Edge CDN) and filters across all Season 203 events globally so any tournament by name or city can be found without hurting initial load or rate limits.
   - **Country filter:** Alphabetical dropdown populated dynamically from fetched events (`All Countries` default, zero Vietnam pinning or banner).
4. **VIQRC Parsing & Bug Fixes:**
   - **Shared helpers** (`resolveTeamNumber`, `isMatchScored`, `classifyMatchRound`, `extractCooperativeMatch`) used consistently across `opr.js`, `audioAlert.js`, `icsExport.js`, and all Live Events UI components:
     - `resolveTeamNumber(teamObj, item)`: prefers digit-containing `number` → `name` → `code`, explicitly ignoring grade/program tokens (`MS`, `ES`, `HS`, `VRC`, `VIQRC`, `VEXU`).
     - `isMatchScored(match)`: returns `true` if `match.scored === true` OR any alliance in `match.alliances` has `score > 0` OR `match.score > 0`.
     - `classifyMatchRound(match)`: `round === 1` → `'practice'`, `round === 2` → `'qual'`, `round >= 3` → `'finals'` (correctly handling `round === 15` VIQRC finals!).
   - **Cooperative OPR (`opr.js`):** Compute regularized least-squares OPR strictly over **scored non-practice matches** (`round !== 1 && isMatchScored(m)`).
   - **Rankings:** Show VIQRC-accurate columns: `Rank`, `Team`, `Avg Score` (`average_points`), `High Score` (`high_score`), `Total` (`total_points`), `Played` (derived from `Math.round(total_points / average_points)` when `average_points > 0` or scored Qual match count), and `OPR`. Drop meaningless `0-0-0` W-L-T.
   - **Skills:** Group separate `driver` and `programming` records per team using `resolveTeamNumber`, apply official VIQRC tiebreakers (`total` → `programming` → `driver`), show attempts `X/3` cleanly.
   - **URL Hash Routing:** Use `#events/<numericId>` (and if someone visits `#events/<SKU>`, resolve numeric ID via `/events?sku[]=<SKU>` before calling `/events/<id>`).
   - **Queue Alerts (`audioAlert.js`):** Update `getCurrentOrNextMatch` and `findUpcomingTeamMatch` to use `isMatchScored(m)` (excluding finished matches even when `m.scored === false`) and wire live division `matches` directly from `EventHub` so alerts and the Web Audio chime actually trigger!

#### Live Events UI Layout (Primary Focus vs Quiet Secondary Tools)
- **Event Discovery View:**
  - Clean search input (supports event name, city, SKU, or Team #) + country filter + temporal pills (`Live Now`, `This Week`, `Upcoming`, `Recent`, `Favorites`).
  - Clean responsive card grid (Status badge, Event Name, Date range, Location, SKU, Star icon). **Zero Vietnam banner, zero Top-5 World Skills showcase.**
- **Event Hub View:**
  - Clean header: `← All Events`, Event Name, status pill, date/location/SKU, Division selector (if multiple divisions), subtle Refresh button (+ auto-refresh indicator on live events only), and quiet secondary icon buttons: `Star` (Favorite), `Compare` (Team Compare modal), and `.ics` (Calendar download).
  - Compact 4-stat summary strip: `Teams`, `Quals Played`, `Avg Score`, `High Score`.
  - **5 Primary Tabs:**
    1. **Matches** (default when event is Live/Upcoming; Rankings or Matches clearly accessible): Cooperative 2-team alliance list with status (`On Field` / `Played` / `Upcoming`), filter pills (`All`, `Upcoming`, `Played`, `Finals`, plus toggle for `Practice`), team filter input, match scouting note popover (subtle icon), and a **compact Queue Alert bar** (`Team #`, `1/2/3 matches ahead`, `Test Chime`, `On/Off`).
    2. **Rankings:** Sortable VIQRC table (`Rank`, `Team`, `Avg`, `High`, `Total`, `Played`, `OPR`), search, quiet `CSV` export.
    3. **Skills:** Sortable table (`Rank`, `Team`, `Total`, `Driver (X/3)`, `Auto (X/3)`), run filter (`All`, `Both`, `Driver`, `Auto`), search, quiet `CSV` export.
    4. **Teams:** Searchable registered teams list (`#`, Name, Organization, Location, Grade, Favorite star).
    5. **Awards:** Published awards & winning teams (clean empty state if not finalized).
- **Quiet Secondary Drawers/Modals (rebuilt cleanly from scratch, warm Anthropic style):**
  - **Team Profile Slide-Over:** Opens when clicking any team number in Matches, Rankings, Skills, Teams, or Awards. Shows real event performance (Rank, Avg, High, OPR, Skills breakdown, Awards, Match History with clickable partner links), Favorite toggle, `Set Queue Alert` shortcut, `Compare` shortcut, and **Pit Scouting Notes** (`localStorage`). Zero fake world rankings.
  - **Team Compare Modal:** Pick 2–3 teams from the current event to compare real Rank, Avg Score, High Score, OPR, Driver Skills, Auto Skills, and Total Skills side-by-side.
  - **Active Queue Alert Banner:** Compact warm terracotta/amber strip at the top of the Event Hub whenever the tracked team is within `N` matches (with Mute and Dismiss).

### 6.5 Quiet Secondary Website Features (Rebuilt From Scratch, Out of Main Focus)
- **Calculator Saved Scores Drawer:** Rebuilt cleanly as a slide-over triggered by a quiet `Saved (N)` button on the Calculator—supports saving Quick Level runs (match type, tag, stop time, optional team/notes), viewing summary stats (High / Avg / Count), loading a saved run back into the Calculator, deleting entries, and exporting/importing JSON backup.
- **Rules & Official Manual Quick Reference:** Triggered from a subtle footer link (`Game Manual v2.1 & Rules`)—opens a clean warm modal summarizing Level Up scoring values (`L4=16`, `L3=12`, `L2=6`, `L1=3`, `Floor=1`), 38-bag inventory, 60s match / 35s–25s switch window, key rule reminders, and a direct button to open/download `/assets/LevelUp-2.1.pdf`.

---

## 7. Builder Calls & What's Left to the Builder

### Calls Made in This Spec (for your review)
- **Default landing tab:** Open directly on **Calculator** (since `Home` is removed), with deep-link support for `#events` / `#events/<id>` so Live Events links open straight to Live Events.
- **Default Live Events filter:** Default to **Live Now**, and if zero tournaments are live at that exact moment, automatically fall back to **This Week** (or **Upcoming** if This Week is also empty) with a subtle notice—so users never land on an empty screen!
- **Auto-refresh cadence:** `60 s` polling on Live/Ongoing events only (and `0` auto-polling on Completed/Upcoming events), cutting API usage dramatically below RobotEvents' `100 req/min` cap.
- **Strategy robot limit:** Up to **2 robots (`R1`, `R2`)** matching VIQRC 2-robot Teamwork alliances.
- **Shared Edge CDN caching (builder call):** Keep Vercel Edge CDN `Cache-Control` caching in `api/robotevents.js` (`30s` live division data, `5m` event lists/metadata) so multiple teams at the same tournament share cache and stay well under `100 req/min`.
- **Full-season name/city search (builder call):** Typing filters the active date window instantly (0 requests); submitting a non-SKU, non-Team-# query lazily loads & caches the full Season 203 index (`per_page=250`, ~6 edge-cached pages) so any event worldwide can be found by name or city.
- **Accessible warm terracotta contrast (builder call):** Use `#D97757` for fills, borders, and icons, and deeper terracotta `#B8502F` for light-mode text/buttons so contrast passes WCAG AA (`≥ 4.5:1`), plus standard `color-scheme: light dark` and native `<dialog>` overlays.
- **Legacy code cleanup:** Delete obsolete components (`Home.jsx`, `GameManual.jsx`, `MatchHistory.jsx`, `NotebookReportModal.jsx`, `ShareMatchesModal.jsx`, `WorldSkillsSimulator.jsx`, `charts/*`) and old bloated event files once replaced cleanly, and replace outdated tests with focused tests covering the rebuilt modules.

### Left to the Builder
- Exact file/module breakdown within `src/components/`, `src/components/strategy/`, and `src/components/events/`.
- Exact Tailwind config extensions, Google Font `<link>` tags, PWA manifest warm-theme colors, and responsive breakpoint fine-tuning.
- Vitest test structure for the rebuilt API client, VIQRC parsers (`opr.js`, `audioAlert.js`, `icsExport.js`), Strategy SVG state/history engine, and core UI components.
- Final verification via local dev server + `npm test` + `npm run build` + Vercel deployment and live `/api/robotevents` health check.
