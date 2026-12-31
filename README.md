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
   - **路径推演 (Multimodal Route Planning)**: Start with an affected OD pair or search for endpoints and via stops. Select transport modes and avoidance anchors, compare baseline and detour routes by mode or leg, and adopt a route for the current scenario.
   - **节点推演 (Node & Warehouse Planning)**: Evaluate warehouse DOS & single-chokepoint exposure, toggle what-if resilience strategies (Salalah overflow hub, Fujairah east-coast relay, Rotterdam/Amsterdam +14 DOS buffer, Mersin multimodal hub), inspect live Before/After Resilience Score, SLA, and ROI deltas, and export simulation inputs, adopted routes, and estimated results as JSON.

4. **Global Context-Aware Copilot AI**
   - Collapsible right-side AI drawer across all 3 stages with stage-specific quick prompts, collapsible reasoning traces, `@entity` chips, and executable action buttons that directly update app state.

5. **全球航网 (Network Atlas)**
   - Explore clustered nodes, search by name, code or alias, and toggle sea lanes, air routes, land and rail corridors, roads, modeled airspace boundaries, and FIRs. Use a node as a Decision Lab endpoint or add it to the shared disruption simulation.

6. **Dual Theme & Bilingual UI**
   - Full **Dark Mode** & **Light Mode** (+ System) support.
   - Instant **中文 / EN** toggle preserving international standard codes (UN/LOCODE, IATA, MRGID).

## Quick Start

Use Node.js 24 or later (Node 22 also works for local dev). See [AGENTS.md](AGENTS.md) for the demo prototype positioning and accepted trade-offs.

The default setup expects a sibling `multimodal-router` checkout with compiled graph data (`var/compiled/graph.json` preferred, then `data/compiled/graph.json`):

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

### 数据来源和内网接入

**内网升级前先看[文件和 .env.local 迁移清单](data/MIGRATION.md)**，尤其是旧目录中的航线和 MiroFish 三文件。

`data/official/` 放公共基准，`data/mock/` 放仓库样例，`data/local/` 放内网数据。本地 MiroFish 三份 JSON 可保留导出文件名。外网零配置启动，内网在 [环境配置](.env.example) 中为所需组明确选择 `local`。

| 数据组 | 来源变量 |
| --- | --- |
| 站点、航线、自定义锚点 | `CATALOG_SOURCE` |
| 风险快照、新闻来源 | `RISK_SOURCE` |
| 情景、库存和策略 | `SCENARIO_SOURCE` |
| 证据、图谱、人设、可选映射和报告 | `MIROFISH_DATA_SOURCE` |

每组只接受 `local` 和 `mock`，默认 `mock`。详见[数据目录与切换规则](data/README.md)。运行 `npm run doctor` 检查文件、引用和航线写入路径，加 `-- --online` 可探测上游。

| 维护内容 | 入口 |
| --- | --- |
| Node 路径、环境、代理 | `server/config.mjs`、`vite.config.ts` |
| 公开配置和服务选择 | `src/app/config.ts`、`src/app/providers.ts` |
| 共享数据结构、存档角色和接口 | `src/contracts/` |
| 文件、推演网关与 Router 请求 | `src/adapters/` |
| 演示推演规则和 OASIS 帖子 | `src/mocks/simulation/` |
| 报告问答及访谈 | `src/services/mirofishAgentApi.ts`、`scripts/mirofish-mock-api.ts` |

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

Studio uses `GET /v1/nodes` and `GET /v1/model/params` for search and parameters. The route lab calls `POST /v1/routes`; impact assessment and rechecks use `POST /v1/routes/compare`. Ordered `via` stops can include one `segmentModes` entry per segment. Switching between fastest (default) and lowest cost sorts the existing results locally.

Vite proxies these paths under `/api/router` to `http://127.0.0.1:4180` by default. Set `MULTIMODAL_ROUTER_URL` to change the upstream. For static hosting, forward these paths without the prefix or set `VITE_MULTIMODAL_ROUTER_BASE_URL` at build time.

The [data maintenance guide](data/README.md) describes the geographic baseline and the four independently selectable input groups.

`npm run data:sync` generates the business reference and scenario bundles in `src/generated/` and publishes the country GeoJSON, Router node catalog, map layers, and MiroFish JSONs under `public/data/`. Both output directories are Git-ignored. Dev, typecheck, and build run the sync automatically. The sync reads local files, so the Router service only needs to run for live node search and route queries.

Sync requires the matching Router checkout (default `../multimodal-router`, override with `MULTIMODAL_ROUTER_DIR`). It copies the Router scoring modules into `src/generated/router/` for both catalog generation and browser recalculation. After pricing changes, restart Router and sync Studio before building. Studio rejects mismatched pricing versions. Changing trial parameters marks earlier route selections as pending confirmation. JSON exports retain both the original and current parameters. `MULTIMODAL_COMPILED_DIR` overrides only the graph location. Catalog estimates use their own distances and endpoint countries when road crossing details are unavailable.

Studio reads and writes `data/<CATALOG_SOURCE>/catalog/lanes.json`. Use Network Atlas to review an OD, edit ordered anchors and path roles, or add a Router candidate. Saving in Vite dev mode writes the catalog and refreshes Risk Intelligence. In a static build, saved edits stay in the current browser and can be exported as `lanes.json`.

### MiroFish simulation provider

Without a gateway, the mock simulation engine runs three rounds against the active file catalog. Its scenario rules and OASIS posts are demo-specific even when the input files are local. Set `VITE_MIROFISH_BASE_URL` in Vite to point to a MiroFish gateway implementing the DTOs in `src/contracts/simulation.ts` and `src/types.ts`. By default the gateway supplies ontology and personas. Use `VITE_MIROFISH_CATALOG_SOURCE=files` to send file-based personas to the gateway and retain the local graph and optional report. The gateway must understand those entity IDs. The browser only sends the simulation request DTO.

| Method | Gateway path | Contract |
| --- | --- | --- |
| GET | `/ontology` | `OntologyGraph` with stable entity IDs |
| GET | `/personas` | `AgentPersona[]` referencing those IDs |
| POST | `/simulations` | `SimulationRequest` → `SimulationJobCreated` |
| GET | `/simulations/{sessionId}` | `SimulationJobStatus` with completed rounds and the normalized result on completion |
| POST | `/simulations/{sessionId}/agents/{agentId}/interview` | `AgentInterviewRequest` → `AgentInterview` |

The gateway is responsible for calling upstream MiroFish project/graph, simulation preparation, start, status and interview APIs, and normalizing their outputs into three rounds and three tracks. The frontend polls for progress and aborts superseded requests locally. Configure CORS on the gateway if it runs on a separate origin.

The Cape diversion range uses the [OECD/ITF transit estimate](https://www.oecd.org/en/publications/risks-and-resilience-in-global-trade_1c66c439-en/full-report/component-6.html) as a reference. Compounded delays and other corridors use demo assumptions for waiting, transshipment and clearance. See the [upstream MiroFish simulation API](https://github.com/666ghj/MiroFish/blob/main/backend/app/api/simulation.py) for the endpoints the gateway wraps.
