# ResilFlow · Supply Resilience Studio (供应链韧性推演中枢)

An interactive end-to-end supply chain resilience workbench demo that unifies **Risk Intelligence**, **Multi-Agent Network Impact Simulation (MiroFish architecture)**, and **Multimodal Route & Node Decision Optimization** into a single cohesive workflow, powered by real geographic anchors, lanes, chokepoints, and simplified world GeoJSON from `supply-network-reference`.

## Story & Capabilities

1. **01 风险洞察 (Risk Intelligence · X-Signal)**
   - Focuses on a 7-day **Middle East & Red Sea Crisis** replay scenario (Strait of Hormuz, Bab-el-Mandeb, Suez Canal, Middle East Airspace, Arabian Sea sandstorm, War Risk Surcharge & FBX freight forecasts).
   - Canvas map with pulsing risk hotspots, airspace boundaries, sea lanes, event evidence, and the 7-day timeline.
   - Configurable **Keyword Watchlist** and **News & Signal Sources** (17 RSS/Atom feeds + maritime/weather/market prediction feeds).
   - Synthesized key event cards displaying real affected lanes & exposure levels (`must / main / shared`), with business multi-select checkboxes to carry selected events into Stage 2.

2. **02 仓网影响推演 (Network Impact · MiroFish)**
   - Consumes checked events from Stage 1 alongside an interactive **Internal Knowledge Graph / Ontology** (Origin Hubs → Departure Ports/Airports → Chokepoints & Airspace → Overseas Warehouses with Inventory DOS & Safety Stock) and **6 editable Node Agent Personas**.
   - Runs a 3-round branching multi-agent simulation (`T+48h` → `T+7d` → `T+14d`) across Most Likely, Strategic Pivoting, and Tail-Risk Disruption paths with expandable party payoffs.
   - Generates a live **Impact Assessment Report** (affected lanes, max delay, at-risk warehouses, estimated extra cost, printable full report) that hands off high-risk lanes to Stage 3.

3. **03 决策推演 (Decision Lab · Route & Node Optimization)**
   - **路径推演 (Multimodal Route Planning)**: Start with an affected OD pair or search for endpoints and via stops. Select transport modes and avoidance anchors, compare baseline and detour routes by mode or leg, and adopt a route into the decision package.
   - **节点推演 (Node & Warehouse Planning)**: Evaluate warehouse DOS & single-chokepoint exposure, toggle what-if resilience strategies (Salalah overflow hub, Fujairah east-coast relay, Rotterdam/Amsterdam +14 DOS buffer, Mersin multimodal hub), inspect live Before/After Resilience Score, SLA, and ROI deltas, and export the consolidated JSON decision package.

4. **Global Context-Aware Copilot AI**
   - Collapsible right-side AI drawer across all 3 stages with stage-specific quick prompts, collapsible reasoning traces, `@entity` chips, and executable action buttons that directly update app state.

5. **全球航网 (Network Atlas)**
   - Explore clustered nodes, search by name, code or alias, and toggle sea lanes, air routes, land and rail corridors, roads, modeled airspace boundaries, and FIRs. Use a node as a Decision Lab endpoint or add it to the shared disruption simulation.

6. **Dual Theme & Bilingual UI**
   - Full **Dark Mode** & **Light Mode** (+ System) support.
   - Instant **中文 / EN** toggle preserving international standard codes (UN/LOCODE, IATA, MRGID).

## Quick Start

Use Node.js 24 or later. The default setup expects sibling `multimodal-router` and `supply-network-reference` checkouts, with the reference repository built to `dist`.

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

## Map and reference data

`npm run reference:sync` reads the Router's compiled graph and precomputed lane snapshot. The snapshot contains route sequences and totals. During sync, the Router's local engine generates segment geometry and baseline/detour comparisons for its OD cohort and the Studio disruption scenarios. The generator uses the Router's country GeoJSON when available and the shared reference topology as a fallback. The browser loads the resulting static files from `public/data`, one OD or graph layer at a time.

Studio uses the verified `supply-network-reference` v1.5.1 data for risk exposure and Stage 2's business ontology. Both `src/data/generated` and `public/data` are generated and Git-ignored. Dev, typecheck, and build run the sync automatically.

Set `MULTIMODAL_ROUTER_DIR` to override the Router checkout, `MULTIMODAL_COMPILED_DIR` to use another matching graph and snapshot pair, or `SUPPLY_REF_DIR` to point to an installed v1.5.1 reference pack.

`src/services/multimodalDataService.ts` defines the data provider and ID mapping. For unlisted disruptions, the static provider filters saved route candidates. For unlisted OD pairs and via combinations, it displays estimates and identifies the geometry as such. The built application can be served as a static site.
