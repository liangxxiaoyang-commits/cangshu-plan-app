# AGENTS.md - 仓鼠计划 (Hamster Plan) 开发总控规范

> 本文件同时兼容 **Antigravity** 与 **Codex**（若使用 Claude Code，可复制一份命名为 `CLAUDE.md`）。每次新会话开始前，Agent 必须先阅读本文件、`STATUS.md` 和 `plan/TASKS.md`。

## 1. 项目定位
**仓鼠计划（Hamster Plan）** 是一款**纯本地、零服务器、个人自用/开源的安卓资产配置 App**。
基于「货币基金封顶 + 债券 + 黄金 + 全球权益（美股宽基/纳指 + 红利）」模型，帮助普通人每月发薪日用 30 秒记录资产快照、算出确定性的本月加仓清单，并通过可自由切换 Base URL 的 OpenAI 兼容接口（国内免梯子直连硅基流动/百炼/DeepSeek，或随时切 OpenRouter）完成持仓截图识别与带反方观点的配置复盘。

## 2. 强制技术栈（严禁私自更换）
- **核心前端**: Vite + React 19 + TypeScript (strict) + Tailwind CSS + shadcn/ui + React Router (HashRouter，适配 Capacitor 本地文件加载)
- **图表**: Recharts
- **本地数据库**: **Dexie.js (IndexedDB)**（浏览器预览与安卓 WebView 100% 通用，零原生编译坑，支持结构化表与事务）
- **安卓原生外壳**: **Capacitor 7 (`@capacitor/core`, `@capacitor/android`)**
  - 原生网络无 CORS：`CapacitorHttp`（直接请求国内汇率、QDII 行情、坚果云 WebDAV 与 AI 接口）
  - 本地提醒：`@capacitor/local-notifications` + 系统日历 `.ics` 导出（防国产安卓杀后台）
  - 文件导出/分享：`@capacitor/filesystem` + `@capacitor/share`
- **AI 接入**: 标准 OpenAI 兼容协议（自定义 `Base URL` + `API Key` + 独立的识图/复盘模型名）+ `Zod` 强校验结构化输出
- **云端打包**: GitHub Actions (`.github/workflows/build-apk.yml`) 自动编译输出可安装的 Android `.apk`（零代码用户无需在本地安装 Android Studio）
- **测试**: Vitest（核心金融计算与边界用例必须 100% 覆盖）

## 3. 核心工程铁律（不可违背）
1. **彻底纯本地、零后端依赖**：
   - 严禁引入 Next.js 服务端、Supabase、Prisma、Vercel 或任何需要自建服务器/域名的依赖。
   - 所有用户数据（持仓、政策、建议、AI Key、WebDAV 密码）100% 存储在手机本地，除用户主动点击“坚果云备份”或“调用 AI”外，不上传任何云端。
2. **消灭浮点数误差**：
   - 所有金额统一使用 **整数分 (`number` 必须为安全整数，单位: `fen`)**，`100.00 元 = 10000`。
   - 所有配置比例、偏离度、溢价率、收益率统一使用 **基点 (`number` 整数，单位: `bp`)**，`1% = 100 bp`，配置总和必须严格等于 `10000 bp`。
   - 前端展示时统一格式化为元或百分比，严禁使用浮点数累加金额。
3. **数学与 AI 严格分离**：
   - 所有汇率折算、货基封顶、缺口加仓、偏离度、压力测试、年终奖分批、历史收益率必须由 `src/lib/finance/` 下的纯函数计算。
   - **严禁交给大模型心算任何金额或比例**；AI 只能读取确定性计算结果并输出带反方观点的复盘建议，严禁直接修改政策、快照或持仓。
4. **建议可复现与幂等**：
   - 相同输入（持仓快照 + 政策版本 + 汇率快照 + 数据截止日）必须生成完全相同的建议，并通过 `digest` 指纹去重。
5. **先测试后写页面**：
   - 未通过 `plan/ACCEPTANCE_TESTS.md` 对应的全部 Vitest 单元测试前，不得进入 UI 页面开发。
6. **进度同步与保守原则**：
   - 每次只执行 `plan/TASKS.md` 中的 **1~2 个原子任务**。
   - 每个任务结束前必须运行：`npm run typecheck && npm run test`（涉及构建时加跑 `npm run build`）。
   - 验证通过后，更新 `plan/TASKS.md` 勾选 `[x]` 并在 `STATUS.md` 记录变更摘要。
   - **遇到产品规则不明确时，选择保守方案并在 `STATUS.md` 记录待确认项，严禁自行扩大范围。**
7. **外部请求容错**：
   - 所有外部请求（汇率、QDII 行情、AI 接口、WebDAV）必须带超时（行情 5s / AI 45s）、时间戳（`dataAsof`）与优雅降级提示，断网时 App 核心记账与计算功能必须 100% 离线可用。
