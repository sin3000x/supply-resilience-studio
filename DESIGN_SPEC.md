# ResilFlow · Supply Resilience Studio — Design & Engineering Specification

## 1. Product Vision
**ResilFlow (供应链韧性推演中枢)** is a unified, frontend-only interactive demo application that tells a complete end-to-end supply chain resilience story across 3 connected stages, backed by real geographic anchors, lanes, sites, chokepoints, and world GeoJSON from `/Users/jeremy/Developer/supply-network-reference/dist/`:

1. **Stage 1 · 风险洞察 (Risk Intelligence / X-Signal)**: Extract key supply-chain risk events from the past 7 days (Dec 1 – Dec 8, 2026) across news, maritime/airspace signals, weather, and market predictions — focused on a **Middle East & Red Sea Crisis** (Strait of Hormuz, Bab-el-Mandeb, Suez Canal, Middle East Airspace). Users configure news sources and keyword watchlists, inspect affected lanes on each event card, and check-select events to carry forward.
2. **Stage 2 · 供应网络影响推演 (Network Impact · MiroFish Architecture)**: Takes the checked events from Stage 1 + internal **Knowledge Graph / Ontology** (warehouses, ports, airports, chokepoints, lanes, safety stock DOS) + editable **Node Agent Personas** to run a 3-round branching multi-agent simulation (Round 1 → Multi-Party Actions → Round 2 → Multi-Party Actions → Round 3) and output an **Impact Assessment Report**.
3. **Stage 3 · 决策推演 (Decision Lab · Route & Node Optimization)**:
   - **3A. 路径推演 (Multimodal Route Optimization)**: Inspired by `multimodal-router`. Select impacted OD lanes (pre-filled from Stage 2), toggle avoided chokepoints/airspaces, compare baseline vs. multimodal alternatives (sea-land via Fujairah/Salalah, Cape of Good Hope detour, sea-air, rail/Mersin corridor) on an interactive map with `deltaDays`, `costMultiplier`, and resilience score, and adopt routes.
   - **3B. 节点推演 (Network Node & Warehouse Planning)**: New capability. Evaluate current warehouse DOS & single-chokepoint exposure, toggle candidate what-if node strategies (Oman Salalah overflow hub, Fujairah east-coast relay, Rotterdam/Amsterdam +14 DOS safety stock expansion, Mersin Mediterranean multimodal hub), and view live Before/After resilience score, SLA, and ROI deltas.
4. **Global Context-Aware Copilot AI**: Persistent collapsible right-hand drawer available on all 3 stages with Decitron-style collapsible "Thinking" trace, stage-specific quick prompts, `@entity` pills, and **real executable action buttons** that modify app state (selecting events, switching stages, re-running simulation, adopting routes/nodes).

## 2. Visual Design System & Dual Theme (Light + Dark)
- **Tech Stack**: Vite + React 19 + TypeScript + Tailwind CSS v4 (`@tailwindcss/vite`) + `lucide-react` + `d3-geo` (`@types/d3-geo`).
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

## 3. Real Data Grounding (`supply-network-reference`)
Create a build-time or static data extraction script (`scripts/extract-reference.mjs`) that reads `/Users/jeremy/Developer/supply-network-reference/dist/` and `/Users/jeremy/Developer/supply-chain-risk-radar/data/news-sources.json` to emit compact, self-contained JSON/TS modules inside `src/data/` so the repo runs standalone anywhere (including after pushing to GitHub):
- `src/data/worldGeo.json`: simplified `countries.geojson` copied from `/Users/jeremy/Developer/supply-network-reference/dist/geo/countries.geojson`.
- `src/data/referenceBundle.json`:
  - Key anchors (all 34 sites' anchors + all chokepoints + Middle East/Europe/Asia ports, airports, rail terminals referenced by verified & Middle East/Red Sea lanes) with exact `id`, `kind`, `name.zh`, `name.en`, `lon`, `lat`, `region`, `codes`.
  - All 64 lanes affected by Hormuz / Bab-el-Mandeb / Suez / Red Sea / Middle East Airspace (prioritizing all 28 `verified` lanes like `CNSNZ-AEDXB`, `CNSNZ-SARUH`, `CNSNZ-EGCAI`, `CNSNZ-KWKWI`, `CNSNZ-QADOH`, `HKHKG-AEDXB`, `CNGGZ-AEDXB`, `CNSNZ-NLAMS`, `CNSNZ-GBLON`, `CNSNZ-TRIST`, `CNSNZ-PLWAW`) with their `modes`, `paths`, and `anchor_exposure`.
  - Watchlist exposure stats for key chokepoints & ports.
  - Default news sources from `supply-chain-risk-radar/data/news-sources.json` + maritime/weather/market prediction feeds.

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
- **Global Situation Interactive Map (d3-geo SVG)**:
  - Centered nicely on the Eurasia–Middle East–Indian Ocean corridor (`lon 15°E – 125°E, lat 5°S – 58°N`) with zoom (`+`/`-`/reset) and pan, plus a toggle for full World view.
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
- **Top Control Strip**:
  - Active Event Input chips (carried from Stage 1, removable or click `+ 返回修改事件`).
  - Simulation status pill: `2026-12-08 (Round 0) · Completed 3/3 rounds · 6 Agents`.
  - Sub-view tabs: `推演画布 (Simulation)` | `知识图谱与本体 (Ontology)` | `节点人设 (Personas)`.
  - **"重新推演 (Run Simulation)"** button with realistic animated 3-round execution progress bar.
- **Sub-view A: MiroFish Multi-Round Branching Canvas**:
  - Directly inspired by Decitron Simulation: horizontal 3-round flow (`Round 1: T+48h 首轮冲击` → `Multi-Party Actions` → `Round 2: T+7d 级联传导` → `Multi-Party Actions` → `Round 3: T+14d 终局演化`).
  - 3 branching tracks with SVG dashed connectors and path labels (`最可能路径 62%`, `战略转向路径 26%`, `极端断链尾部 12%`) — probabilities dynamically recalculate based on which Stage 1 events are selected and the risk-appetite settings of the Personas!
  - Cards have soft top status tints (emerald / amber / rose), date range, probability pill, narrative summary, bulleted party impacts, and expandable **"查看各方博弈收益 (View payoffs by party)"**.
  - Clicking any card selects that scenario branch and syncs the right-hand Impact Report!
- **Sub-view B: Knowledge Graph & Ontology Explorer**:
  - Interactive SVG layered network graph mapping `Origin Hubs` → `Departure Ports/Airports` → `Chokepoints & Airspace` → `Destination Hubs / Overseas Warehouses` with color-coded impact heat.
  - Clicking any node opens an Ontology Detail Card (Entity Type, Standard Code, Current Inventory DOS, Safety Stock Threshold, Daily Outbound Volume, Affected Lanes).
- **Sub-view C: Node Agent Personas (MiroFish Roles)**:
  - 6 rich interactive persona cards representing internal & ecosystem nodes (华南总仓计划总监, 迪拜中东区仓运营官, 欧线海运订舱代理, 中东空域全货机调度官, 欧洲阿姆斯特丹仓清关官, 供应链财务风控官).
  - Each card has editable **风险偏好滑块 (Conservative ↔ Aggressive)**, **核心目标权重**, and **启用开关**; edits show an "人设已变更，点击重新推演生效" banner.
- **Right Docked Panel (340px) — Impact Assessment Report**:
  - Tabs: `推演摘要` | `受影响线路` | `仓网水位`
  - Key metrics grid (Impacted Lanes, Max Delay Days, At-Risk Warehouses, Est. Extra Cost).
  - Structured takeaways (`01 关键转折点`, `02 替代路径窗口`, `03 残余风险`).
  - Buttons: `查看完整报告` (opens clean printable report modal) and primary CTA **`携带高危线路进入决策推演 →`**.

### Stage 3: Decision Simulation (`src/components/stage3/`)
- Segmented Sub-Nav: `路径推演 (Multimodal Router)` | `节点推演 (Node & Warehouse Planning)` + Adopted Decision Package badge.
- **3A. 路径推演 (Route Optimization)**:
  - Left panel: OD Lane selector (pre-selected from Stage 2's top impacted lanes, e.g., `CNSNZ-AEDXB 深圳 → 迪拜`, plus `CNSNZ-SARUH`, `CNSNZ-NLAMS`, `HKHKG-GBLON`, `CNGGZ-TRIST`, `CNSNZ-EGCAI`), interactive **避让咽喉/空域 (Avoid)** toggles (`chokepoint:strait-of-hormuz`, `chokepoint:bab-el-mandeb`, `chokepoint:suez-canal`, `airspace:middle-east`), and objective selector (`均衡推荐` / `时效优先` / `成本优先`).
  - Interactive Map: Plots Baseline Route (rose dashed, with X marker on blocked chokepoint) vs. Active Alternative Route (cyan/emerald solid with animated dashed flow and labeled intermediate hub dots using exact coordinates from `referenceBundle.json`).
  - Alternative Route Comparison Cards (3–4 realistic options per lane, dynamically reflecting avoided chokepoints):
    - Mode badges (`海陆联运`, `海空联运`, `海运绕行`, `全货机绕飞`, `中欧陆铁`), exact leg-by-leg anchor chips (`port:CNYTN → port:AEFJR → city:AEDXB`), Lead Time (`+2.5d`), Cost Multiplier (`1.18x`), Resilience Score (`91/100`), and **"采纳方案 / 已采纳"** button.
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

### Global Copilot AI Drawer (`src/components/CopilotPanel.tsx`)
- Always accessible from top bar; smooth slide/dock layout (`360px` wide) that does not crush main workspace.
- Context pill at top showing active stage, selected events count, and current OD lane.
- Quick-prompt chips tailored to the current stage (3–4 chips per stage).
- Supports typing freeform questions in Chinese or English with intelligent context-aware responses, collapsible "Thinking complete · 1.8s" trace, `@entity` inline chips, and **clickable action buttons** (e.g., "一键勾选3个核心高危事件", "切换到影响推演", "采纳富查伊拉海陆联运", "开启塞拉莱前置仓推演") that directly execute state updates!

## 5. Quality & Verification Criteria
- `npm run build` and `npx tsc --noEmit` must pass with 0 errors.
- No external network tile dependencies (map uses local `worldGeo.json`).
- Works seamlessly in both **Dark Mode** and **Light Mode** with high contrast, crisp typography, no overflowing layouts, and clean responsive desktop sizing (`1280px` – `1920px`).
- All 3 stages share unified state so checking events in Stage 1 visibly updates Stage 2 simulation inputs/probabilities and Stage 3 avoided chokepoints & impacted lanes.
