# ResilFlow · Supply Resilience Studio — Design & Engineering Specification

## 1. Product Vision
**ResilFlow (供应链韧性推演中枢)** is a desktop-first interactive demonstration prototype (see [AGENTS.md](AGENTS.md) for non-goals and demo trade-offs) that tells an end-to-end supply chain resilience story across three connected stages, backed by Studio's local reference data and the sibling `multimodal-router` service.

1. **Stage 1 · 风险洞察 (Risk Intelligence · X-Signal)**:
   - Unifies a left **Risk Event Rail** with an interactive **Situation Map & Impacted Existing Lanes** canvas and a 4-column **Risk Propagation Flow** (`风险事件 → 受影响线路 → 枢纽/承运 → 仓网后果`) plus an optional **3D Full Graph** view.
   - Focuses on a 7-day **Middle East & Red Sea Crisis** replay scenario (Strait of Hormuz, Bab-el-Mandeb, Suez Canal, Middle East Airspace, Arabian Sea sandstorm, War Risk Surcharge & FBX freight forecasts).
   - Includes a configurable **Keyword Watchlist**, **News & Signal Sources** modal, and **Raw Signals** modal.
2. **Stage 2 · 仓网影响推演 (Network Impact · MiroFish & OASIS)**:
   - Follows a 3-step workflow: **1. 知识图谱与本体 (3D Ontology)** → **2. 节点人设 (Node Personas)** → **3. OASIS 社交模拟 (Multi-Agent Social Simulation)**, paired with a sticky right-hand **Impact Assessment Report**.
   - Powered by `three.js` (`OntologyGraph3D`, lazy-loaded via `React.lazy`) with 3 view modes (`立体分层`, `全局球体`, `俯视平面`), screen-space label collision occlusion, risk-chain isolation, and entity inspector.
   - OASIS simulation models 3 rounds (`T+48h`, `T+7d`, `T+14d`) of `POST / REPLY / ENDORSE / VETO` interactions, stance distribution bars, consensus convergence, and live Agent interviews.
3. **Stage 3 · 决策推演 (Decision Lab · Route & Node Optimization)**:
   - **3A. 路径推演 (Multimodal Route Optimization)**: Affected OD shortcuts, searchable endpoints and via stops, transport modes, avoidance filters, and objective selector. Displays multimodal leg geometry, dashed affected baselines, clipped airspace crossings, a draggable bottom-left route details card, and a collapsible mode/detail comparison table.
   - **3B. 节点推演 (Node & Warehouse Planning)**: Evaluates warehouse DOS and chokepoint exposure with 4 toggleable **What-If Node Strategies** (Salalah overflow hub, Fujairah east-coast relay, Jeddah Red Sea buffer, Durban/Johannesburg forward buffer), live Before/After resilience score, capped stockout risk reduction (`-85%` max), SLA, ROI, payback period, and an **Executive Decision Brief** modal + JSON package export.
4. **全球航网 (Network Atlas)**:
   - Full-width Canvas for exploring clustered global nodes, toggling network layers (`air`, `land`, `sea`, `road`, `airspace`, `fir`), and configuring business OD lanes (`data/internal/lanes.json` in dev mode or browser `localStorage` + JSON export in static builds).
5. **Global Copilot AI Drawer (`src/components/CopilotPanel.tsx`)**:
   - Docked right-hand drawer (`400px` wide, `340px` at `<=1440px`) across all stages with rule/template-based contextual replies, `@entity` chips, and executable UI actions.

## 2. Visual Design System & Tech Stack
- **Tech Stack**: Vite 6 + React 19 + TypeScript 5.8 + Tailwind CSS v4 + `lucide-react` + HTML5 Canvas + `three.js` (lazy-loaded) + Vitest + Prettier.
- **Themes**: Light / Dark / System toggle in `TopBar`, persisted in `localStorage`, controlled via `data-theme="dark" | "light"` and `.dark` class on `<html>`.
- **Typography**: `Inter`, `Noto Sans SC`, `JetBrains Mono` with `tabular-nums` for metrics and codes; minimum UI font size `>= 12px`.
- **Desktop Layout**: Target viewport `>= 1280px` (Chinese primary UI per [AGENTS.md](AGENTS.md)). Stage 1 retains its two-column rail + map/propagation layout at `1280px` even with Copilot open.

## 3. Data, Routing & Commands
- `npm run data:sync` (`scripts/sync-data.mjs`) builds `src/generated/referenceBundle.json` and `src/generated/mirofishBundle.json`, and publishes GeoJSON, node catalog, graph layers, and MiroFish JSONs into `public/data/`.
- `npm run typecheck` runs `tsc` on app and node configs.
- `npm test` runs Vitest unit tests (`src/services/__tests__/`).
- `npm run build` bundles the app with `three.js` / `OntologyGraph3D` split into an async chunk.
- `npm run service:start|stop|restart|status|logs` manages the background Vite server (`0.0.0.0:5178` by default).
