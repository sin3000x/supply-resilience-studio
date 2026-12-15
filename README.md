# ResilFlow · Supply Resilience Studio (供应链韧性推演中枢)

An interactive end-to-end supply chain resilience workbench demo that unifies **Risk Intelligence**, **Multi-Agent Network Impact Simulation (MiroFish architecture)**, and **Multimodal Route & Node Decision Optimization** using Studio's local reference and business data and the Router's multimodal network.

## Story & Capabilities

1. **01 风险洞察 (Risk Intelligence · X-Signal)**
   - Focuses on a 7-day **Middle East & Red Sea Crisis** replay scenario (Strait of Hormuz, Bab-el-Mandeb, Suez Canal, Middle East Airspace, Arabian Sea sandstorm, War Risk Surcharge & FBX freight forecasts).
   - Canvas map with pulsing risk hotspots, airspace boundaries, sea lanes, event evidence, and the 7-day timeline.
   - Configurable **Keyword Watchlist** and **News & Signal Sources** (17 RSS/Atom feeds + maritime/weather/market prediction feeds).
   - Synthesized key event cards displaying real affected lanes & exposure levels (`must / main / shared`), with business multi-select checkboxes to carry selected events into Stage 2.

2. **02 仓网影响推演 (Network Impact · MiroFish)**
   - Connects selected events to an interactive **3D Knowledge Graph / Ontology** (`three.js` + `CSS2DRenderer`, lazy-loaded) with layered, sphere, and top-down views, covering factories, ports, hubs, warehouses, logistics services, products, chokepoints, and airspaces.
   - Attached **Node Agent Personas** have bilingual histories, red lines, constraints, and action spaces. Edit stances or participation and run a 3-round **OASIS Multi-Agent Social Simulation** (`POST / REPLY / ENDORSE / VETO` + live Agent interview).
   - The printable impact assessment and Copilot read the selected scenario. Node Planning converts lead-time ranges and inventory levels to explicit planning assumptions for its numeric comparison.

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

Use Node.js 24 or later (Node 22 also works for local dev). See [AGENTS.md](AGENTS.md) for the demo prototype positioning and accepted trade-offs.

The default setup expects a sibling `multimodal-router` checkout with compiled graph data (`data/compiled/graph.json` and `data/compiled/precomputed.json`):

1. **Prepare Router data** (first-time setup in `../multimodal-router`):

```bash
cd ../multimodal-router
npm install
npm run fetch:data
```

2. **Start the Router** in a separate terminal:

```bash
npm start
```

3. **Start the Studio** from this checkout:

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5178` (listens on `0.0.0.0:5178` by default for LAN demo access; see `.env.example` for optional overrides).

### Background Service Management

Manage the background server (PID and logs stored under `.run/`):

```bash
./scripts/service.sh start    # or: npm run service:start
./scripts/service.sh status
./scripts/service.sh logs
./scripts/service.sh restart
./scripts/service.sh stop
```

Configure via `STUDIO_MODE=dev|preview` (default `dev`, which enables `/api/lanes` persistence), `STUDIO_HOST` (default `0.0.0.0`), and `STUDIO_PORT` (default `5178`).

## Build, Test & Typecheck

```bash
npm run typecheck
npm test
npm run build
npm run format
```

## Map and reference data

Node pickers use the Router’s `GET /v1/nodes` search. Studio sends route queries to `POST /v1/routes/compare` on multimodal-router. The Router calculates the baseline, alternatives, land substitutions and ordered via itineraries. Studio displays the response and records decisions. If the Router is unavailable, Studio reports a request error.

Vite dev and preview forward `/api/router/v1/nodes` and `/api/router/v1/routes/compare` to `http://127.0.0.1:4180` by default. Set `MULTIMODAL_ROUTER_URL` in the Studio server environment or its Vite `.env` file to use another upstream. When serving `dist` on a static host, forward both paths to the Router with the `/api/router` prefix removed, or build with `VITE_MULTIMODAL_ROUTER_BASE_URL` set to a browser-accessible Router base URL. Use HTTPS for a cross-origin Router when serving Studio over HTTPS.

`data/official/` holds the static geographic baseline, `data/internal/` holds sites, lanes and custom anchors, and `data/config/` holds news source defaults. See the [data maintenance guide](data/README.md) for asset ownership and production integration.

`npm run data:sync` generates the business reference and MiroFish bundles in `src/generated/` and publishes the country GeoJSON, Router node catalog, map layers, and MiroFish JSONs under `public/data/`. Both output directories are Git-ignored. Dev, typecheck, and build run the sync automatically. The sync reads local files, so the Router service only needs to run for live node search and route queries.

Set `MULTIMODAL_ROUTER_DIR` to override the Router checkout or `MULTIMODAL_COMPILED_DIR` to use the compiled graph and snapshot matching the deployed Router.

Studio maintains its business lanes in `data/internal/lanes.json`. Use Network Atlas to review an OD, edit ordered anchors and path roles, or add a Router candidate. Saving in Vite dev mode writes the catalog and refreshes Risk Intelligence. In a static build, saved edits stay in the current browser and can be exported as `lanes.json`.

### MiroFish simulation provider

The default provider is offline and uses demo personas, supplied event anchors, ontology relationships, and commitments from preceding rounds. Persona histories describe the demo's assumptions. Set `VITE_MIROFISH_BASE_URL` in Vite to point to a MiroFish gateway implementing the DTOs in `src/services/mirofishSimulationService.ts` and `src/types.ts`. The base URL can be a same-origin API prefix, such as `/api/mirofish`.

| Method | Gateway path | Contract |
| --- | --- | --- |
| GET | `/ontology` | `OntologyGraph` with stable entity IDs |
| GET | `/personas` | `AgentPersona[]` referencing those IDs |
| POST | `/simulations` | `SimulationRequest` → `SimulationJobCreated` |
| GET | `/simulations/{sessionId}` | `SimulationJobStatus` with completed rounds and the normalized result on completion |
| POST | `/simulations/{sessionId}/agents/{agentId}/interview` | `AgentInterviewRequest` → `AgentInterview` |

The gateway is responsible for calling upstream MiroFish project/graph, simulation preparation, start, status and interview APIs, and normalizing their outputs into three rounds and three tracks. The frontend polls for progress and aborts superseded requests locally. Configure CORS on the gateway if it runs on a separate origin.

The Cape diversion range uses the [OECD/ITF transit estimate](https://www.oecd.org/en/publications/risks-and-resilience-in-global-trade_1c66c439-en/full-report/component-6.html) as a reference. Compounded delays and other corridors use demo assumptions for waiting, transshipment and clearance. See the [upstream MiroFish simulation API](https://github.com/666ghj/MiroFish/blob/main/backend/app/api/simulation.py) for the endpoints the gateway wraps.
