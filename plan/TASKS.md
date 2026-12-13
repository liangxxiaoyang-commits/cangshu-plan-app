# plan/TASKS.md - 仓鼠计划原子化执行清单

> 给 Agent 的规则：按顺序每次只执行 1~2 个任务。每完成一个任务必须跑通 `npm run typecheck && npm run test`，更新本文件勾选 `[x]` 并同步 `STATUS.md`。遇到 `[需人类操作]` 时暂停等待用户回复。

## Milestone 0：工程脚手架与本地数据库初始化
- [x] **T0.1** 初始化 Vite + React 19 + TypeScript + Tailwind CSS 项目（项目名 `hamster-plan`，显示名「仓鼠计划」），安装 `shadcn/ui`、`lucide-react`、`recharts`、`dexie`、`dexie-react-hooks`、`zod`、`vitest`、`react-router-dom`。
- [x] **T0.2** 集成 Capacitor (`@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `@capacitor/local-notifications`, `@capacitor/filesystem`, `@capacitor/share`)，初始化 `capacitor.config.ts`（`appId: "com.hamsterplan.app"`, `appName: "仓鼠计划"`, 开启 `CapacitorHttp: { enabled: true }`）。
- [x] **T0.3** 实现 `src/lib/db/schema.ts`（Dexie.js 本地数据库及全部表结构）与 `src/lib/db/seed.ts`（首次启动自动初始化默认 `UserSettings`、v1 初始 `PolicyVersion` 及常用 QDII 监控项）。
- [x] **T0.4** 编写 `.github/workflows/build-apk.yml`（GitHub Actions 自动跑测试 + 构建前端 + 同步 Capacitor + 编译上传 `hamster-plan-debug.apk`）。

## Milestone 1：核心金融计算引擎（TDD 先行）
- [x] **T1.1** 实现 `src/lib/finance/rebalance.ts`（整数分/bp 计算、应急金 STRICT/PROPORTIONAL 封顶、缺口优先分配、10元取整、最小交易额归并、偏离度分级、SHA-256 `digest` 幂等指纹）。
- [x] **T1.2** 实现 `src/lib/finance/returns.ts`、`src/lib/finance/stress-test.ts`、`src/lib/finance/lump-sum.ts`（多币种折算、Modified Dietz 收益率、大跌压力测试、年终奖分批建仓）。
- [x] **T1.3** 严格按 `plan/ACCEPTANCE_TESTS.md` 编写 Vitest 单元测试，确保所有边界用例 100% 通过。

## Milestone 2：移动端外壳、防窥模式与核心总览看板
- [x] **T2.1** 实现移动端单手布局（顶部品牌栏 + 全局「防窥模式」小眼睛开关 + 底部 5 Tab 栏：总览/记一笔/工具/复盘/AI）及可选本地 PIN 锁屏页。
- [x] **T2.2** 实现「总览首页 (`/`)」：应急金水位条、总资产与占比环形图、**「本月该买啥」决策卡片 + 执行打卡勾选框**（打卡后实时更新状态与实际金额）。
- [x] **T2.3** 实现「设置页 (`/settings`)」：基础参数配置、**政策版本化管理**（校验 `10000 bp` + 必填修改原因 + 修改前后压力测试对比预演）、年度保险续保提醒列表。

## Milestone 3：30 秒月度快照 + 汇率 + 可切换 Base URL 截图识图
- [x] **T3.1** 实现无 CORS 网络封装 (`src/lib/net/http.ts`) 与汇率服务 (`src/lib/market/fx.ts`)，支持 48 小时过期保护、离线兜底与手动覆写。
- [x] **T3.2** 实现「记一笔页 (`/record`)」：一键复制上月持仓、多币种实时折算 CNY、提交后自动生成幂等月度建议。
- [x] **T3.3** 实现通用 OpenAI 兼容客户端 (`src/lib/ai/client.ts`)（在设置页提供硅基流动/百炼/DeepSeek/OpenRouter 一键预设与「测试连通性」按钮）及持仓截图识别 (`src/lib/ai/parse-screenshot.ts`) + 前端压缩与可编辑核对弹窗。

## Milestone 4：QDII 监控 + 实用工具箱 + 历史复盘与备份
- [x] **T4.1** 实现 `src/lib/market/qdii-fetcher.ts`（直连国内公开行情、5s 超时降级、72h 过期保护与手动编辑限购金额），溢价率 `>= 300 bp` 时在首页加仓卡片弹出预警。
- [x] **T4.2** 实现「工具页 (`/tools`)」：QDII 监控列表、交互式**市场大跌压力测试模拟器**、**年终奖/大额资金分批建仓计算器**。
- [x] **T4.3** 实现「复盘页 (`/analytics`)」：Recharts 双曲线图（总资产 vs 累计本金）、占比堆叠面积图、月度明细与打卡率表、CSV 导出。
- [x] **T4.4** 实现数据备份模块 (`src/lib/backup/`)：全量 JSON 本地导出/分享与校验恢复 + **坚果云 WebDAV** 一键上传/拉取恢复。

## Milestone 5：AI 配置顾问 + 安卓双保险提醒 + 云端出包验收
- [x] **T5.1** 实现 AI 诊断服务 (`src/lib/ai/advise.ts`) 与「AI 顾问页 (`/advisor`)」，完整渲染健康分、默认不操作立场、带**反方观点与失效条件**的行动清单，并保存本地日志。
- [x] **T5.2** 实现安卓双保险提醒 (`src/lib/notify/reminders.ts`)：注册本地定时通知 + **一键导出 `.ics` 日程写入手机系统日历**（覆盖每月发薪日与保险到期前 15 天提醒）。
- [x] **T5.3** `[需人类操作]` 编写 `README.md`（含 GitHub Actions 云端一键打包 APK 教程、国内 AI Key 申请指引、坚果云 WebDAV 配置指引），推送至 GitHub 下载 APK 在安卓真机完成终验。
  - [x] 已完成说明、预览分支推送、云端构建、下载和 SHA-256 核验。
  - [x] 用户于 2026-12-13 确认已完成预览版[真机验收](../README.md#真机验收清单)。
  - [x] 对照文档复查验收用例，补测汇率刷新失败与备份中负计划投入的处理。
  - [x] 替换安卓桌面图标、启动画面和浏览器图标，更新 main 构建指引并验证打包资源。
  - [x] 为 APK 工作流启用 Gradle 缓存，限制并发，针对 Maven Central 429 增加一次镜像重试并验证失败处理。
