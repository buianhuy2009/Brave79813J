# VEX IQ Level Up — Warm Redesign & Live Events Rebuild Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:dispatching-parallel-agents / superpowers:subagent-driven-development to execute independent tasks concurrently without file collisions. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the entire VEX IQ Level Up website into a calm, warm Anthropic-themed 4-tab application (`Calculator` Quick Levels only, `Timer`, direct-manipulation SVG `Strategy`, and real-data global `Live Events`) with legacy secondary utilities rebuilt cleanly from scratch out of primary focus.

**Architecture:** CSS-variable-backed Tailwind semantic tokens (`warm.*`, `terra.*`, `status.*`) power light (warm parchment default) and dark (warm charcoal) modes across all components. Strategy is rebuilt as an interactive `<svg viewBox="0 0 1024 792">` editor over `/assets/field_levelup.jpg` backed by a pure immutable reducer (`strategyModel.js`) with chronological Undo/Redo. Live Events routes 100% of API requests through the server-side `/api/robotevents` proxy with route-aware Vercel Edge caching, zero startup prefetch, date-windowed global discovery, and unified VIQRC match/team/skills parsers (`viqrc.js`).

**Tech Stack:** React 18, Vite 6, Tailwind CSS 3, Lucide React, Vitest + happy-dom, Vercel Serverless Function (`api/robotevents.js`).

**Spec:** [docs/superpowers/specs/2026-12-25-warm-redesign-and-live-events-fix-design.md](../specs/2026-12-25-warm-redesign-and-live-events-fix-design.md)

## Global Constraints

- Primary top navigation has **4 tabs only**: `Calculator`, `Timer`, `Strategy`, `Live Events`. No `Home`, `History`, or `Manual` top-level tabs.
- Calculator has **Quick Levels only** (`L4=16` max 6, `L3=12`, `L2=6`, `L1=3`, `Floor=1`, 38-bag warning). No Detailed Red/Blue Pyramid mode.
- Warm Anthropic color tokens backed by CSS custom properties:
  - Light default: `--bg: #FAF9F5`, `--surface: #FFFFFF`, `--surface-subtle: #F2EFE9`, `--border: #E6E1D6`, `--ink: #191817`, `--ink-muted: #6B665E`, `--accent: #D97757`, `--accent-hover: #C6613F`, `--accent-text: #B8502F`, `--accent-soft: #FBF1EC`, `--accent-border: #F1D4C6`, `--positive: #2E7D5B`, `--warning: #B87522`, `--danger: #C2413B`, `--partner: #3B6EA5`.
  - Dark (`.dark`): `--bg: #191817`, `--surface: #232220`, `--surface-subtle: #2C2A27`, `--border: #35332F`, `--ink: #F5F3EE`, `--ink-muted: #A39E93`, `--accent: #E08666`, `--accent-hover: #EB987B`, `--accent-text: #E99679`, `--accent-soft: rgba(224,134,102,0.14)`, `--accent-border: rgba(224,134,102,0.32)`, `--positive: #52B788`, `--warning: #E0A44A`, `--danger: #E06C66`, `--partner: #6FA0D6`.
- Live Events MUST NOT have any Vietnam priority banner/pinning, MUST NOT have any hardcoded/benchmark/spoofed World Skills leaderboard, MUST NOT call `/seasons/203/skills`, MUST NOT expose `ROBOTEVENTS_API_KEY` or `VITE_ROBOTEVENTS_API_KEY` in client JS, and MUST NOT run startup bulk prefetch (`fetchAllInformation`).
- All browser RobotEvents requests go strictly through `/api/robotevents`.
- Preserve `localStorage` keys: `vexiq_theme`, `vexiq_lang`, `vexiq_levelup_saved_matches_v1`, `vexiq_levelup_strategy_routines_v1`, `vexiq_live_favorites`, `vexiq_live_queue_alerts`, `vexiq_live_scouting_notes`, `vexiq_live_match_notes`.
- Bilingual `en` (default) / `vi` support throughout.

## Review Focus

1. **VIQRC `scored: false` with non-zero scores & practice/finals rounds:** RobotEvents returns `scored: false` on completed VIQRC matches (`score: 117`), mixes `round === 1` practice matches with `round === 2` quals, and uses `round === 15` for finals. Tested in Task 2 (`viqrc.test.js`, `opr.test.js`, `audioAlert.test.js`).
2. **`team.code === "MS"` / `"ES"` grade leak in Skills/Matches/ICS:** Grade strings in `team.code` must never override numeric team numbers in `team.name`. Tested in Task 2 (`viqrc.test.js`, `icsExport.test.js`).
3. **Strategy inline text edit & eraser batch undo:** Committing empty text deletes the item cleanly; dragging the eraser across multiple items produces exactly 1 Undo step; deleting waypoint #2 renumbers #3 → #2. Tested in Task 3 (`strategyModel.test.js`).
4. **Zero API key leak in built client bundle & server-side proxy safety:** `dist/` must contain zero occurrences of the JWT API key and `eventsApi.js` must only target `/api/robotevents`. Tested in Task 2 (`eventsApi.test.js`) and Task 6 (build grep check).
5. **Hash deep-linking with SKU vs numeric ID & live-window fallback:** Visiting `#events/RE-VIQRC-26-5141` resolves the numeric ID via `/events?sku[]=` instead of hitting 404 `/events/RE-VIQRC-26-5141`; empty `Live Now` falls back cleanly to `This Week`/`Upcoming`. Tested in Task 2 (`eventsApi.test.js`) and Task 5 (`LiveEvents.test.jsx`).

---

### Task 1: Warm Anthropic Design System, HTML Shell & Translations

**Files:**
- Modify: `index.html`, `public/manifest.json`, `tailwind.config.js`, `src/index.css`, `src/constants/translations.js`

**Interfaces:**
- Produces: Tailwind semantic tokens (`bg-warm-bg`, `bg-warm-surface`, `bg-warm-subtle`, `border-warm-border`, `text-warm-ink`, `text-warm-muted`, `bg-terra`, `hover:bg-terra-hover`, `text-terra-text`, `bg-terra-soft`, `border-terra-border`, `text-status-live`, `text-status-warn`, `text-status-danger`, `text-status-partner`), font classes (`font-serif`, `font-sans`, `font-mono`), native `<dialog>` scroll-containment CSS, and bilingual `translations.en` / `translations.vi`.

- [ ] **Step 1:** Update `index.html` with `<meta name="color-scheme" content="light dark">`, warm `#FAF9F5` theme-color, `Newsreader` + `Inter` + `JetBrains Mono` Google Fonts, warm favicon SVG, no hardcoded `class="dark"`, and an inline `<script>` reading `localStorage.getItem('vexiq_theme') === 'dark'` before first paint.
- [ ] **Step 2:** Update `public/manifest.json` theme/background colors to `#FAF9F5` and `#D97757`.
- [ ] **Step 3:** Update `tailwind.config.js` with `warm.*`, `terra.*`, `status.*` CSS-variable-backed color tokens and `fontFamily` (`serif: ['Newsreader', 'Georgia', 'serif']`, `sans: ['Inter', 'system-ui', 'sans-serif']`, `mono: ['JetBrains Mono', 'ui-monospace', 'monospace']`).
- [ ] **Step 4:** Rewrite `src/index.css` with `:root` / `.dark` custom properties, `color-scheme: light` / `dark`, `accent-color: var(--accent)`, `scrollbar-color` with `@supports not (scrollbar-color: auto)` WebKit fallback, `dialog:modal` + `dialog::backdrop` `overscroll-behavior: contain`, `.tabular-nums`, and accessible `:focus-visible` outlines.
- [ ] **Step 5:** Clean up `src/constants/translations.js` to cover the 4 primary tabs + secondary drawers/modals cleanly in English and Vietnamese, removing Vietnam-priority and spoofed-leaderboard strings.

---

### Task 2: Server Proxy, RobotEvents Client & VIQRC Parsers

**Files:**
- Modify: `api/robotevents.js`, `vite.config.js`, `.env.example`, `src/utils/eventsApi.js`, `src/utils/opr.js`, `src/utils/audioAlert.js`, `src/utils/icsExport.js`
- Create: `src/utils/viqrc.js`, `src/utils/viqrc.test.js`
- Modify/Test: `src/utils/eventsApi.test.js`, `src/utils/opr.test.js`, `src/utils/audioAlert.test.js`, `src/utils/icsExport.test.js`

**Interfaces:**
- Produces in `src/utils/viqrc.js`:
  - `resolveTeamNumber(teamObj, item) -> string`
  - `isMatchScored(match) -> boolean`
  - `classifyMatchRound(match) -> 'practice' | 'qual' | 'finals'`
  - `extractCooperativeMatch(match) -> { id, name, round, roundType, matchnum, instance, field, scheduled, started, isScored, isOnField, score, teams: Array<{ id, number, name, sitting }> }`
  - `normalizeEventSkills(rawSkills, teamsList) -> Array<{ id, rank, teamNumber, teamName, organization, driverScore, driverAttempts, progScore, progAttempts, totalScore }>`
  - `deriveMatchesPlayed(rankingRow, scoredQualMatches, teamNumber) -> number`
- Produces in `src/utils/eventsApi.js`:
  - `ROBOTEVENTS_BASE_URL = '/api/robotevents'`, `DEFAULT_PROGRAM_ID = 41`, `DEFAULT_SEASON_ID = 203`
  - `ApiError`, `clearCache()`, `invalidateCache(pattern)`, `getCacheStats()`, `serializeParams(params)`, `fetchWithCache(endpoint, params, options)`
  - `getEvents(params, options)`, `getEventsByWindow(windowKey, options)`, `getEventsBySku(sku, options)`, `getSeasonEventIndex(options)`, `resolveEventByIdOrSku(idOrSku, options)`
  - `getEvent(eventId, options)`, `getEventDivisions(eventId, options)`, `getEventMatches(eventId, divisionId, params, options)`, `getEventRankings(eventId, divisionId, params, options)`, `getEventSkills(eventId, params, options)`, `getEventAwards(eventId, options)`, `getEventTeams(eventId, params, options)`
  - `getTeam(teamNumberOrId, options)`, `getTeamEvents(teamId, seasonId, options)`, `getTeamMatches(teamId, params, options)`, `getTeamSkills(teamId, seasonId, options)`

- [ ] **Step 1:** Update `api/robotevents.js` with route-aware Edge CDN `Cache-Control` (`s-maxage=30, stale-while-revalidate=60` for matches/rankings/skills/awards; `s-maxage=300, stale-while-revalidate=600` for events/teams/seasons/programs). Remove `VITE_ROBOTEVENTS_API_KEY` from `vite.config.js` `define` block and `.env.example` (keep proxy server-side using `ROBOTEVENTS_API_KEY`).
- [ ] **Step 2:** Write `src/utils/viqrc.test.js` covering real VIQRC payloads (`scored: false` + `score: 117`, `round: 1` practice, `round: 2` qual, `round: 15` finals, `team.code: "MS"`, `normalizeEventSkills` tiebreakers, `deriveMatchesPlayed`), verify it fails, then implement `src/utils/viqrc.js` and verify green.
- [ ] **Step 3:** Rewrite `src/utils/eventsApi.js` strictly on `/api/robotevents` with zero client API key, zero `fetchAllInformation`, zero Vietnam helper, zero `/seasons/203/skills`, date-windowed discovery (`live`, `this_week`, `upcoming`, `recent`), pagination helper (`per_page=250`, max 5 pages), team-event lookup, lazy full-season search index (cached 10 min), and `resolveEventByIdOrSku`. Update `src/utils/eventsApi.test.js` and verify green.
- [ ] **Step 4:** Update `src/utils/opr.js`, `src/utils/audioAlert.js`, and `src/utils/icsExport.js` to consume `viqrc.js` (`isMatchScored`, `resolveTeamNumber`, `classifyMatchRound`). Update their unit tests and verify `npx vitest run src/utils/` passes 100%.

---

### Task 3: Direct-Manipulation Interactive SVG Strategy Board

**Files:**
- Create: `src/components/strategy/strategyModel.js`, `src/components/strategy/strategyModel.test.js`
- Rewrite: `src/components/StrategyBoard.jsx`

**Interfaces:**
- Produces in `src/components/strategy/strategyModel.js`:
  - `FIELD_WIDTH = 1024`, `FIELD_HEIGHT = 792`, `STRATEGY_COLORS`, `STROKE_SIZES`
  - `createInitialScene()`, `createHistoryState(scene)`
  - `historyReducer(state, action)` supporting `COMMIT` (push snapshot, cap 50, clear future), `PREVIEW` (live drag/draw without pushing history), `UNDO`, `REDO`, `RESET`
  - Pure scene helpers: `addRobot`, `addArrow`, `addPath`, `addWaypoint`, `addText`, `updateItem`, `moveItem`, `deleteItems`, `getWaypointNumberMap`, `normalizeRoutine` (migrates legacy v1 `{ paths, waypoints, textBoxes, robotStamp }` routines seamlessly!)
  - `exportStrategySvgToPng(svgElement, imageSrc, filename)` (pure SVG `<rect>`/`<text>` rendering so canvas export never taints)
- Produces in `src/components/StrategyBoard.jsx`: default export `StrategyBoard({ lang })`.

- [ ] **Step 1:** Write `src/components/strategy/strategyModel.test.js` asserting chronological Undo/Redo across mixed object types, 2-robot slot placement/rotation, arrow endpoint edits, waypoint auto-renumbering after delete, batched eraser undo (multiple items erased in one drag = 1 undo step), empty text deletion, and legacy v1 routine migration. Verify failing.
- [ ] **Step 2:** Implement `src/components/strategy/strategyModel.js` and verify `npx vitest run src/components/strategy/strategyModel.test.js` passes.
- [ ] **Step 3:** Rewrite `src/components/StrategyBoard.jsx` as an interactive `<svg viewBox="0 0 1024 792">` over `/assets/field_levelup.jpg` with unified Pointer Events (`setPointerCapture`), single clean warm toolbar (`Select V`, `Pen P`, `Arrow A`, `Waypoint W`, `Text T`, `Robot R`, `Eraser E`, colors, `S/M/L`, Undo/Redo, Clear, Plans menu, Export PNG, Fullscreen `F`), inline on-field HTML `<input>` overlay positioned at SVG coordinates for creating & double-click editing text boxes (no modal), draggable robots with drag-to-rotate handle, draggable arrow start/end handles, draggable waypoints, click-or-drag eraser with hover highlight, and contextual floating selection bar.

---

### Task 4: Calculator (Quick Levels Only), Saved Scores Drawer, Timer & Rules Quick Reference

**Files:**
- Rewrite: `src/components/ScoreCalculator.jsx`, `src/components/MatchTimer.jsx`, `src/components/RulesModal.jsx`
- Create: `src/components/SavedScoresDrawer.jsx`, `src/components/CalculatorTimer.test.jsx`

**Interfaces:**
- Consumes: `src/constants/rules.js` (`GAME_INFO`, `INITIAL_QUICK_STATE`, `calculateQuickScore`), `src/utils/storage.js` (`getSavedMatches`, `saveMatch`, `deleteSavedMatch`, `clearAllSavedMatches`, `calculateStats`), `src/constants/translations.js`.
- Produces:
  - `ScoreCalculator({ skillsStopTime, setSkillsStopTime, lang })` — Quick Levels ONLY (`L4`, `L3`, `L2`, `L1`, `Floor`), bag quota `X / 38`, Reset, Copy, Max (480), inline Save popover, and quiet `Saved (N)` button opening `SavedScoresDrawer`.
  - `SavedScoresDrawer({ isOpen, onClose, onLoadQuickState, lang })` — native `<dialog>` slide-over rebuilt cleanly in warm style with saved runs list, filter, stats summary, Load, Delete, JSON Export/Import.
  - `MatchTimer({ onRecordStopTime, lang })` — warm editorial timer wrapping `/assets/timer.mp4`, phase badge, 35s–25s driver-switch alert, stop-time sync, keyboard shortcuts (`Space`, `0`, `←`, `→`, `F`), fullscreen.
  - `RulesModal({ isOpen, onClose, lang })` — native `<dialog>` quick-reference summary of Level Up rules + direct open/download link for `/assets/LevelUp-2.1.pdf`.

- [ ] **Step 1:** Rewrite `ScoreCalculator.jsx` (Quick Levels only, no Detailed mode, warm Anthropic cards, 44px touch targets) and create `SavedScoresDrawer.jsx` (native `<dialog>`).
- [ ] **Step 2:** Rewrite `MatchTimer.jsx` and `RulesModal.jsx` (native `<dialog>` + PDF link) in the warm Anthropic palette.
- [ ] **Step 3:** Write `src/components/CalculatorTimer.test.jsx` testing Quick Levels scoring math (`L4` max 6, `>38` bag warning, Max preset = 480, Reset, no Detailed toggle present, Save & Load via SavedScoresDrawer, Timer phase labels & Stop Time sync). Run `npx vitest run src/components/CalculatorTimer.test.jsx` and verify pass.

---

### Task 5: Live Events UI Rebuild From Scratch (Zero Vietnam Priority, Zero Spoofed Leaderboards)

**Files:**
- Rewrite/Create:
  - `src/components/events/LiveEvents.jsx`
  - `src/components/events/EventList.jsx`
  - `src/components/events/EventHub.jsx`
  - `src/components/events/MatchesTab.jsx`
  - `src/components/events/RankingsTab.jsx`
  - `src/components/events/SkillsTab.jsx`
  - `src/components/events/TeamsTab.jsx`
  - `src/components/events/AwardsTab.jsx`
  - `src/components/events/TeamProfileDrawer.jsx`
  - `src/components/events/TeamCompareModal.jsx`
  - `src/components/events/LiveEvents.test.jsx`

**Interfaces:**
- Consumes: `src/utils/eventsApi.js`, `src/utils/viqrc.js`, `src/utils/opr.js`, `src/utils/audioAlert.js`, `src/utils/icsExport.js`, `src/utils/eventsStorage.js`.
- Produces: `LiveEvents({ lang })` handling `#events` / `#events/<id-or-sku>` hash sync, global discovery (`Live Now` with auto-fallback to `This Week`/`Upcoming`, `This Week`, `Upcoming`, `Recent`, `Favorites`), global Search (instant filter + Enter for SKU, Team #, or lazy full-season search), Event Hub (`Matches`, `Rankings`, `Skills`, `Teams`, `Awards`), compact working Queue Alert bar + banner + Web Audio chime, quiet Team Profile slide-over (with real event stats + Pit Notes), quiet Team Compare modal (real event data only), Favorites, and CSV/ICS exports.

- [ ] **Step 1:** Build `EventList.jsx` (zero Vietnam banner, zero World Skills Top-5, clean warm cards, date-window tabs with Live Now → This Week/Upcoming auto-fallback, global SKU/Team #/season search, alphabetical country filter, Favorites).
- [ ] **Step 2:** Build `MatchesTab.jsx`, `RankingsTab.jsx`, `SkillsTab.jsx`, `TeamsTab.jsx`, `AwardsTab.jsx` consuming `viqrc.js` (cooperative 2-team cards, VIQRC rankings without W-L-T, accurate Skills tiebreakers & attempts, inline compact Queue Alert controls, match scouting notes popover, CSV/ICS exports).
- [ ] **Step 3:** Build `TeamProfileDrawer.jsx` (native `<dialog>` slide-over with real event stats, match history, clickable partners, Pit Notes) and `TeamCompareModal.jsx` (native `<dialog>`, 2–3 teams side-by-side real event comparison).
- [ ] **Step 4:** Build `EventHub.jsx` (60s auto-refresh ONLY for live events, paused on hidden tab or 15m inactivity, live Queue Alert evaluation wired to actual division matches, clean 5-tab bar) and `LiveEvents.jsx` (URL hash routing with SKU resolution).
- [ ] **Step 5:** Write `src/components/events/LiveEvents.test.jsx` verifying no Vietnam banner/spoofed leaderboard, Live Now fallback, real `scored: false` match display, VIQRC rankings + OPR, `team.code === "MS"` handling, Queue Alert chime trigger, Team Profile drawer, and Team Compare. Run `npx vitest run src/components/events/LiveEvents.test.jsx` and verify pass.

---

### Task 6: App Shell Integration, Legacy Cleanup, Full Verification & Production Deploy

**Files:**
- Rewrite: `src/App.jsx`
- Delete obsolete files: `src/components/Home.jsx`, `src/components/GameManual.jsx`, `src/components/MatchHistory.jsx`, `src/components/NotebookReportModal.jsx`, `src/components/ShareMatchesModal.jsx`, `src/components/events/WorldSkillsSimulator.jsx`, `src/components/events/MatchSchedule.jsx`, `src/components/events/RankingsTable.jsx`, `src/components/events/SkillsStandings.jsx`, `src/components/events/TeamsList.jsx`, `src/components/events/AwardsList.jsx`, `src/components/events/TeamProfileModal.jsx`, `src/components/events/QueueAlertModal.jsx`, `src/components/events/charts/` directory, and obsolete test files referencing deleted components.

- [ ] **Step 1:** Rewrite `src/App.jsx` with the calm 4-tab warm Anthropic header (`Calculator`, `Timer`, `Strategy`, `Live Events`), mobile-friendly nav, `#events` deep-link support, `EN / VI` and Light/Dark toggles, quiet footer (`Rules & Manual v2.1` opening `RulesModal` + GitHub link), and zero startup `fetchAllInformation()`.
- [ ] **Step 2:** Remove obsolete legacy components and obsolete tests referencing deleted files.
- [ ] **Step 3:** Run `npm test` and `npm run build`; verify 0 test failures, clean production build, and verify `grep` finds zero occurrences of the RobotEvents JWT in `dist/`.
- [ ] **Step 4:** Start local Vite dev server and verify all 4 tabs interactively in the browser (including live RobotEvents data via `/api/robotevents`, Strategy inline text/drag/rotate/erase/undo, Quick Levels Calculator, and Timer).
- [ ] **Step 5:** Commit cleanly, push to GitHub (`origin/main`), deploy to Vercel, and verify production site & `/api/robotevents` health.
