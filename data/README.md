# Studio 数据资产与运维

`data/official/` 迁自 `supply-network-reference v1.5.2`，已停止上游同步。企业站点初始映射来自同一版本，后续由 Studio 维护。许可与来源声明随快照保留在 [LICENSE](official/LICENSE) 和 [NOTICE](official/NOTICE)。

下表的路径均相对于仓库根目录。

| 目录或文件 | 归属分类 | 更新频率 | 当前维护方式 | 产品化建议 |
| --- | --- | --- | --- | --- |
| `data/official/` | 官方静态 | 极低频 | 固定版本的基准快照，变更经 Git 审核 | 作为带版本的基准数据包管理，保留来源与许可 |
| `data/official/anchors.json` | 官方静态 | 极低频 | 保留标准节点 ID、名称、坐标和编码 | 导入只读基础地理维表，保持节点 ID 稳定 |
| `data/official/regions.json` | 官方静态 | 极低频 | 随基准快照维护区域 ID 和名称 | 导入区域维表并维护节点的区域引用 |
| `data/official/countries.geojson` | 官方静态 | 极低频 | Git 维护边界快照，构建时复制到 `public/data/` | 发布到静态资源 CDN，按版本缓存 |
| `data/official/LICENSE`、`data/official/NOTICE` | 官方静态 | 随许可、归属或基准版本变更 | 保留原始声明 | 纳入数据许可台账，发布时随数据分发 |
| `data/internal/` | 内部主数据 | 中高频 | 当前以 Git 中的 JSON 为主数据 | 由内部主数据服务提供版本、审批和审计 |
| `data/internal/sites.json` | 内部主数据 | 中频 | 审核变更后提交发货地和目的仓的节点映射 | 从 ERP 或仓网主数据系统同步站点及外部编码映射 |
| `data/internal/lanes.json` | 内部主数据 | 中高频 | Network Atlas 在 Vite 开发模式下通过 `/api/lanes` 写入文件 | 对接 TMS 或航线主数据表，记录生效区间和审核历史 |
| `data/internal/custom-anchors.json` | 内部主数据 | 按需，随节点变更 | 用 Git 管理与标准节点同结构的扩展记录，初始为空 | 迁入内部设施表，记录覆盖来源与稳定节点 ID |
| `data/config/` | 运营配置 | 高频 | Git 维护默认运营配置 | 接入配置中心，支持按环境发布和回滚 |
| `data/config/newsSources.json` | 运营配置 | 高频 | 在 JSON 中维护新闻与信号源的默认配置 | 由配置中心管理来源、开关与频道 |
| `data/demo/` | 演示场景 | 随演示版本 | 收口全量演示种子、新闻回放与 MiroFish 三文件（A/B/C） | 内网可通过 `data/demo/mirofish/local/` 或环境变量替换 |
| `data/demo/mirofish/local/` | 本地覆盖（Git 忽略） | 按需 | 放置内网真实三份 JSON（文件名任意，按结构自动识别）及可选影响评估报告（文件名含 `report` 的 `.md` 文件） | 内网构建或本地开发零代码替换 |
| `src/generated/referenceBundle.json`、`mirofishBundle.json` | 自动生成 | 随本地数据和 Router 版本 | 由 `npm run data:sync` 生成，Git 忽略 | 用构建流水线发布版本化的业务数据投影 |
| `public/data/countries.geojson`、`country-shapes.json` | 自动生成 | 随官方边界快照 | 保留原始 GeoJSON，地图加载仅含几何数据的 JSON，Git 忽略 | 随静态资源发布并缓存 |
| `public/data/graph/*`、`public/data/mirofish/*`、`public/data/index.json` | 自动生成 | 随 Router 编译图与 MiroFish 数据 | 同步脚本导出，Git 忽略 | 支持静态部署下直接覆盖 `dist/data/mirofish/*.json` |

## 更新流程

1. 更新对应的数据源。自定义节点与 `anchors.json` 使用同一记录结构。同一 `id` 的自定义记录覆盖整条基准记录，新 `id` 则追加到构建产物。
2. 运行 `npm run data:sync`。脚本使用本仓库的数据以及 Router 的编译图和预计算快照生成产物，并记录输入修订号。通过 `MULTIMODAL_ROUTER_DIR` 或 `MULTIMODAL_COMPILED_DIR` 指定 Router 数据位置。
3. 提交源数据变更。上线前按各来源条款确认使用和分发范围，原始快照的研究用途与第三方条款见随附声明。

## 内网 MiroFish 三文件（A/B/C）对接方式

支持以下三种零代码改动的替换方式（均自动按 JSON 字段结构识别事件 A、图谱 B、人设快照 C；同时支持覆盖真实影响评估报告 Markdown）：

1. **本地/服务模式（推荐）**：将内网三份 JSON 直接放入 `data/demo/mirofish/local/`（已加入 `.gitignore`，文件名无需固定），如需覆盖影响评估报告，将文件名包含 `report`（不区分大小写）的 `.md` 文件一并放入该目录（多个匹配时取最新修改的文件），运行 `npm run data:sync` 或 `npm run service:restart` 即可自动识别并校验对齐关系。
2. **环境变量指定**：设置 `MIROFISH_DATA_DIR=/path/to/dir`，或分别指定 `MIROFISH_EVIDENCE_FILE`、`MIROFISH_GRAPH_FILE`、`MIROFISH_SNAPSHOT_FILE`、`MIROFISH_REPORT_FILE` 后执行 `npm run data:sync` / `npm run build`。
3. **纯静态 `dist/` 替换（无需 Node 重新构建）**：直接覆盖部署目录中的 `dist/data/mirofish/evidence.json`、`graph.json`、`snapshot.json`，以及可选的 `report.md`（与 `report-meta.json`），刷新浏览器即可生效。
