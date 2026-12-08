# ResilFlow · Supply Resilience Studio (供应链韧性推演中枢)

An interactive end-to-end supply chain resilience workbench demo that unifies **Risk Intelligence**, **Multi-Agent Network Impact Simulation (MiroFish architecture)**, and **Multimodal Route & Node Decision Optimization** into a single cohesive workflow, powered by real geographic anchors, lanes, chokepoints, and simplified world GeoJSON from `supply-network-reference`.

## Story & Capabilities

1. **01 风险洞察 (Risk Intelligence · X-Signal)**
   - Focuses on a 7-day **Middle East & Red Sea Crisis** replay scenario (Strait of Hormuz, Bab-el-Mandeb, Suez Canal, Middle East Airspace, Arabian Sea sandstorm, War Risk Surcharge & FBX freight forecasts).
   - Interactive `d3-geo` world map (`worldGeo.json`) with pulsing risk pins, active supply corridors, time-window toggles (`24h / 3d / 7d / All`), and a 7-day timeline scrubber.
   - Configurable **Keyword Watchlist** and **News & Signal Sources** (17 RSS/Atom feeds + maritime/weather/market prediction feeds).
   - Synthesized key event cards displaying real affected lanes & exposure levels (`must / main / shared`), with business multi-select checkboxes to carry selected events into Stage 2.

2. **02 仓网影响推演 (Network Impact · MiroFish)**
   - Consumes checked events from Stage 1 alongside an interactive **Internal Knowledge Graph / Ontology** (Origin Hubs → Departure Ports/Airports → Chokepoints & Airspace → Overseas Warehouses with Inventory DOS & Safety Stock) and **6 editable Node Agent Personas**.
   - Runs a 3-round branching multi-agent simulation (`T+48h` → `T+7d` → `T+14d`) across Most Likely, Strategic Pivoting, and Tail-Risk Disruption paths with expandable party payoffs.
   - Generates a live **Impact Assessment Report** (affected lanes, max delay, at-risk warehouses, estimated extra cost, printable full report) that hands off high-risk lanes to Stage 3.

3. **03 决策推演 (Decision Lab · Route & Node Optimization)**
   - **路径推演 (Multimodal Route Optimization)**: Select impacted OD lanes (e.g., `CNSNZ-AEDXB`, `CNSNZ-SARUH`, `CNSNZ-NLAMS`), toggle avoided chokepoints/airspaces, compare baseline vs. multimodal alternatives (sea-land via Fujairah/Salalah, Cape detour, sea-air, rail/Mersin) on an interactive route map, and adopt routes.
   - **节点推演 (Node & Warehouse Planning)**: Evaluate warehouse DOS & single-chokepoint exposure, toggle what-if resilience strategies (Salalah overflow hub, Fujairah east-coast relay, Rotterdam/Amsterdam +14 DOS buffer, Mersin multimodal hub), inspect live Before/After Resilience Score, SLA, and ROI deltas, and export the consolidated JSON decision package.

4. **Global Context-Aware Copilot AI**
   - Collapsible right-side AI drawer across all 3 stages with stage-specific quick prompts, collapsible reasoning traces, `@entity` chips, and executable action buttons that directly update app state.

5. **Dual Theme & Bilingual UI**
   - Full **Dark Mode** & **Light Mode** (+ System) support.
   - Instant **中文 / EN** toggle preserving international standard codes (UN/LOCODE, IATA, MRGID).

## Quick Start

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5178`.

## Build & Typecheck

```bash
npm run typecheck
npm run build
```

## Refreshing Reference Data (Optional)

If you have `supply-network-reference` and `supply-chain-risk-radar` locally:

```bash
SUPPLY_REF_DIR=../supply-network-reference/dist node scripts/extract-reference.mjs
```
