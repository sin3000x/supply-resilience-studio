# ResilFlow · Supply Resilience Studio — Design & Engineering Specification

## 1. Product Vision
**ResilFlow (供应链韧性推演中枢)** is a unified interactive demo application that tells a complete end-to-end supply chain resilience story across three connected stages, backed by Studio's local data and the Router's multimodal network.

1. **Stage 1 · 风险洞察 (Risk Intelligence / X-Signal)**: Extract key supply-chain risk events from the past 7 days (Dec 1 – Dec 8, 2026) across news, maritime/airspace signals, weather, and market predictions — focused on a **Middle East & Red Sea Crisis** (Strait of Hormuz, Bab-el-Mandeb, Suez Canal, Middle East Airspace). Users configure news sources and keyword watchlists, inspect affected lanes on each event card, and check-select events to carry forward.
2. **Stage 2 · 供应网络影响推演 (Network Impact · MiroFish Architecture)**: Takes the checked events from Stage 1 + internal **Knowledge Graph / Ontology** (warehouses, ports, airports, chokepoints, lanes, safety stock DOS) + editable **Node Agent Personas** to run a 3-round branching multi-agent simulation (Round 1 → Multi-Party Actions → Round 2 → Multi-Party Actions → Round 3) and output an **Impact Assessment Report**.
3. **Stage 3 · 决策推演 (Decision Lab · Route & Node Optimization)**:
   - **3A. 路径推演 (Multimodal Route Optimization)**: Inspired by `multimodal-router`. Select impacted OD lanes (pre-filled from Stage 2), toggle avoided chokepoints/airspaces, compare baseline vs. multimodal alternatives (sea-land via Fujairah/Salalah, Cape of Good Hope detour, sea-air, rail/Mersin corridor) on an interactive map with `deltaDays`, `costMultiplier`, and resilience score, and adopt routes.
   - **3B. 节点推演 (Network Node & Warehouse Planning)**: New capability. Evaluate current warehouse DOS & single-chokepoint exposure, toggle candidate what-if node strategies (Oman Salalah overflow hub, Fujairah east-coast relay, Rotterdam/Amsterdam +14 DOS safety stock expansion, Mersin Mediterranean multimodal hub), and view live Before/After resilience score, SLA, and ROI deltas.
4. **Global Context-Aware Copilot AI**: Persistent collapsible right-hand drawer available on all 3 stages with Decitron-style collapsible "Thinking" trace, stage-specific quick prompts, `@entity` pills, and **real executable action buttons** that modify app state (selecting events, switching stages, re-running simulation, adopting routes/nodes).

## 2. Visual Design System & Dual Theme (Light + Dark)
- **Tech Stack**: Vite + React 19 + TypeScript + Tailwind CSS v4 (`@tailwindcss/vite`) + `lucide-react` + HTML5 Canvas.
- **Fonts**: Inter, Noto Sans SC, JetBrains Mono (with `tabular-nums` for metrics, codes, probabilities).
- **Theme Support**: Light / Dark / System toggle in top header, persisted in `localStorage`, controlled via `data-theme="dark" | "light"` and `.dark` class on `<html>`.
  - **Dark Mode** (inspired by Decitron X-Signal):
    - Canvas `#080C14`, Surface `#0F1623`, Elevated `#151F32`, Subtle Border `rgba(148,163,184,0.16)`
    - Text primary `#F1F5F9`, secondary `#94A3B8`, muted `#64748B`
    - Accents: Primary `#38BDF8` / `#2563EB`, Critical `#F43F5E`, High `#F59E0B`, Guarded `#0EA5E9`, Resilient `#10B981`, Copilot `#818CF8`.
  - **Light Mode** (inspired by Decitron Simulation):
    - Canvas `#F6F8FB`, Surface `#FFFFFF`, Elevated `#F8FAFC`, Subtle Border `#E2E8F0`
    - Text primary `#0F172A`, secondary `#475569`, muted `#64748B`
    - Accents: Primary `#2563EB`, Critical `#E11D48` (tint `#FFF1F2`), High `#D97706` (tint `#FFFBEB`), Guarded `#0284C7` (tint `#F0F9FF`), Resilient `#059669` (tint `#ECFDF5`), Copilot `#4F46E5` (tint `#EEF2FF`).
- **Language Toggle (`中文` / `EN`)**: Chinese primary by default, preserving standard UN/LOCODE, IATA, anchor IDs, and original English news headlines; top-bar toggle switches all UI chrome, labels, and summaries cleanly between Chinese and English.

## 3. Studio Data and Router Integration

`npm run data:sync` runs `scripts/sync-data.mjs` using Studio's local data and the Router's compiled graph and precomputed snapshot. Studio sends route queries to the Router's `POST /v1/routes/compare` endpoint at runtime. The Router supplies network geometry, metrics and avoidance results.

- `data/official/` holds the static geographic baseline. `data/internal/` holds sites, lanes and custom anchors. Custom anchors are applied by ID when generating the bundle. See the [data maintenance guide](data/README.md) for ownership and update procedures.
- `public/data/` contains the country GeoJSON, the map asset index, and the Router node catalog and graph layers.
- `src/data/generated/referenceBundle.json` contains the local reference projection used for risk exposure and the Stage 2 business ontology.
- `src/services/multimodalDataService.ts` exposes the provider interface and Router/reference ID mapping.
- `data/config/newsSources.json` defines default news sources. `src/data/recentNewsSnapshot.ts` contains the demo events and snapshot sources.

## 4. Detailed Feature Requirements

### Top Command Bar (56px)
- Brand: Custom SVG resilience wave/network mark + `ResilFlow` + subtitle `供应链韧性推演中枢` (EN: `Supply Resilience Studio`).
- Center 3-Step Flow Stepper:
  1. `01 风险洞察` (shows live badge: `{n} 事件已选`)
  2. `02 仓网影响推演` (shows live badge: `MiroFish · 3/3 轮`)
  3. `03 决策推演` (shows live badge: `{n} 方案已采纳`)
- Right Controls: Language toggle (`中 / EN`), Theme toggle (`Sun / Moon`), `Copilot AI` button (with indigo pulse dot).

### Stage 1: Risk Intelligence (`src/components/stage1/`)
- **Left Sidebar (248px)**:
  - Signal Channel filters (`全部信号`, `地缘与航道`, `气象与港口`, `市场与运价预测`).
  - **My Watchlist (关键词订阅)**: Search box + `+ 添加关键词` inline input + removable/toggleable keyword chips (`Strait of Hormuz`, `Bab-el-Mandeb`, `Red Sea`, `Jebel Ali`, `Suez Canal`, `Middle East Airspace`, `War Risk Surcharge`, `Sandstorm`) with hit count badges. Clicking a chip filters/highlights events!
  - **News & Signal Sources Config** button -> opens a clean modal allowing users to toggle individual RSS/API sources on/off, filter by category (`world`, `regional`, `trade`, `shipping`, `official`, `weather`, `market`), and add a custom source.
- **Global Situation Map (Canvas)**:
  - Centered nicely on the Eurasia–Middle East–Indian Ocean corridor (`lon 15°E – 125°E, lat 5°S – 58°N`) with pointer-anchored zoom, pan, fit, and full screen.
  - Renders `countries.geojson` with crisp theme-aware land/ocean/border styling.
  - Draws key active supply corridors from South China (`CNSNZ`/`HKHKG`/`CNGGZ`) to Middle East & Europe as subtle curved paths; highlights impacted corridors in amber/rose when an event is hovered or selected!
  - Pulsing risk hotspot pins for the 6 synthesized events + chokepoint diamond markers.
  - Floating Decitron-style glassmorphic popup card when clicking a hotspot (showing severity, category, source, affected lane count, and button to toggle selection / view details).
  - Map overlay controls: time window pills (`24h`, `3d`, `7d`, `All`), legend bar, and interactive 7-day timeline scrubber (`Dec 1` – `Dec 8`).
- **Lower Section — Synthesized Events & Live Signals**:
  - Tabs: `整合关键事件 (6)` | `多源信号流 (X-Signal)` | `区域风险排行`
  - **Event Cards (6 curated Middle East & Red Sea crisis events)**:
    - Checkbox at top-left to select/deselect for Stage 2.
    - Event ID (`EVT-ME-01` .. `EVT-ME-06`), severity score (`92`, `89`, `81`, `76`, `74`, `68`), category & signal-type badges (`新闻`, `AIS/航运`, `气象`, `市场预测`), timestamp.
    - Bilingual title & concise executive summary + expandable evidence list (original English headlines with media outlet & time).
    - **Impacted Lanes Strip**: Real lane badges (`CNSNZ-AEDXB`, `CNSNZ-SARUH`, `CNSNZ-NLAMS`, etc.) with mode icons (`海`/`空`/`铁`) and exposure badge (`must` / `main` / `shared`) plus total impacted lane count from `referenceBundle.json`.
  - **Multi-Source Signal Grid** (Decitron X-Signal style 4-column card grid: Maritime & Waterways, Geopolitics & Policy, Weather & Port Ops, Freight & Prediction Markets).
  - **Sticky Bottom Selection Dock**: Displays selected events as removable chips, total impacted verified lanes, and primary CTA button **"进入仓网影响推演 (MiroFish) →"**.

### Stage 2: Network Impact Simulation (`src/components/stage2/`)
- Removable Stage 1 event inputs, run status, and asynchronous progress across three rounds.
- **Simulation** shows baseline evolution, proactive response and compound shock at T+48h, T+7d and T+14d. Cards show qualitative likelihood, lead-time ranges and cost pressure. Expanded cards show agent actions, red lines, operational constraints and negotiated outcomes.
- **Ontology** shows supply and delivery centers, warehouse types, carriers, clearance resources, hubs and bottlenecks as a freely movable SVG network. Use drag, pan, zoom, fit, reset, entity filtering and relationship highlighting. The selected entity exposes its one-hop connections, country, operating capabilities, constraints, related lanes, exposure and attached agents.
- **Agent personas** have bilingual historical basis, red lines, constraints and action spaces. Edit the conservative, balanced or aggressive stance and participation before running a what-if.
- **Impact assessment** follows the selected branch and includes the lead-time basis, cost pressure, exposed lanes, inventory levels and an expanded printable report. Stage 3 Node Planning maps inventory levels and delay ranges onto documented planning assumptions.

### Stage 3: Decision Simulation (`src/components/stage3/`)
- Segmented Sub-Nav: `路径推演 (Multimodal Router)` | `节点推演 (Node & Warehouse Planning)` + Adopted Decision Package badge.
- **3A. 路径推演 (Route Optimization)**:
  - Affected OD shortcuts, searchable endpoints and via stops, transport modes, search and filters for avoidance anchors, and the route objective.
  - Multimodal leg geometry, dashed affected baselines, clipped airspace crossings, and a draggable route card with segment details and adoption.
  - Collapsible baseline/detour comparison by mode or path, with synchronized map selection and layer controls.
- **3B. 节点推演 (Node & Warehouse Planning)**:
  - Interactive Resilience Map showing existing hubs (green/amber/rose by DOS) and candidate resilience nodes (dashed rings that turn solid glowing emerald when activated).
  - 4 toggleable **What-If Node Strategies**:
    1. 启用阿曼塞拉莱 (`port:OMSLL`) 中东外溢前置仓 (Bypass Hormuz)
    2. 启用阿联酋富查伊拉 (`port:AEFJR`) 东岸应急接驳仓 (24h Overland to Dubai)
    3. 扩充荷兰鹿特丹/阿姆斯特丹保税仓安全库存 (+14 DOS)
    4. 增设土耳其梅尔辛 (`port:TRMER`) 地中海多式联运中转节点
  - Live Before/After Resilience Dashboard:
    - Overall Network Resilience Score (e.g., `54 → 89`), Avg Delay Reduction (`-6.8 天`), Stockout Risk Reduction (`-78%`), Net Quarterly ROI & Payback Period.
    - Warehouse DOS bar chart comparing Baseline vs. With Selected Node Strategies.
    - **"导出综合韧性决策包"** button (downloads JSON summary + opens Executive Decision Brief modal).

### Network Atlas
- The top-bar tool opens a full-width Canvas with searchable and clustered nodes, gateway filters, and on-demand network layers.
- Node details show aliases, metrics, connections, and actions for routing endpoints and shared disruption simulation.

### Global Copilot AI Drawer (`src/components/CopilotPanel.tsx`)
- Always accessible from top bar; smooth slide/dock layout (`360px` wide) that does not crush main workspace.
- Context pill at top showing active stage, selected events count, and current OD lane.
- Quick-prompt chips tailored to the current stage (3–4 chips per stage).
- Supports typing freeform questions in Chinese or English with intelligent context-aware responses, collapsible "Thinking complete · 1.8s" trace, `@entity` inline chips, and **clickable action buttons** (e.g., "一键勾选3个核心高危事件", "切换到影响推演", "采纳富查伊拉海陆联运", "开启塞拉莱前置仓推演") that directly execute state updates!

## 5. Quality & Verification Criteria
- `npm run build` and `npm run typecheck` must pass with 0 errors.
- The map uses local `countries.geojson` and static graph assets.
- Works seamlessly in both **Dark Mode** and **Light Mode** with high contrast, crisp typography, no overflowing layouts, and clean responsive desktop sizing (`1280px` – `1920px`).
- All 3 stages share unified state so checking events in Stage 1 visibly updates Stage 2 simulation inputs/probabilities and Stage 3 avoided chokepoints & impacted lanes.
