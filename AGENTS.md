# AGENTS.md — Supply Resilience Studio (ResilFlow)

本文件用于向所有协作开发或代码评审的 AI Agent 明确项目定位、已接受的工程权衡与非目标，避免对演示原型的有意取舍进行重复告警。

## 1. 项目定位

- **展示与交互演示原型**：本项目（ResilFlow / Supply Resilience Studio）是面向供应链风险传导、多智能体推演与多式联运决策的桌面端交互演示原型，**不用于生产环境部署**。

## 2. 明确的非目标与已接受权衡（AI 评审请勿反复标记）

1. **Copilot AI 面板**：仅作交互示意，采用规则/模板匹配生成上下文回复即可，不追求严格推理能力，也不要求接入真实大模型 API。
2. **移动端与窄屏适配**：仅面向桌面端演示（建议宽度 ≥1280px），不维护手机或窄屏布局。
3. **英文模式（i18n）**：以**中文界面**作为唯一维护与视觉验收标准，英文模式不做维护或截图验收要求。
4. **部署与安全边界**：
   - 不上生产环境，仅用于本地或局域网内的演示。
   - `vite.config.ts` 与 `scripts/service.sh` 中默认监听 `0.0.0.0`（及 `allowedHosts: true`）系**有意保留**，方便局域网多设备直接访问演示。
   - 无需对 `/api/lanes` 或 Vite dev server 实施生产级鉴权、随机 token 校验或严格的 Host/Origin 加固。

## 3. 常用命令与基础约定

- **数据同步**：`npm run data:sync`（`dev` / `build` / `typecheck` 会通过 `pre*` 钩子自动执行）
- **类型检查与构建**：`npm run typecheck`、`npm run build`
- **后台服务管理**：`npm run service:start` / `service:stop` / `service:restart` / `service:status` / `service:logs`
- **外部服务依赖**：部分多式联运路径对比与真实路由几何依赖同级目录的 `multimodal-router` 服务（默认代理至 `http://127.0.0.1:4180`）。
