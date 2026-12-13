# 03_ARCHITECTURE_SCHEMA.md - 纯本地安卓架构与数据模型

## 1. 纯本地 App 架构（零服务器）
- **开发预览**：`npm run dev` 在电脑浏览器中以移动端视口（390x844）实时调试，所有数据存在浏览器 IndexedDB。
- **打包为安卓 App**：`npm run build && npx cap sync android`，由 GitHub Actions 自动编译并输出 `hamster-plan-debug.apk`（支持配置签名输出 release APK）。
- **原生网络层封装 (`src/lib/net/http.ts`)**：
  - 在 Capacitor 安卓环境下自动调用 `CapacitorHttp.request`（**无 CORS 限制**，可直接请求国内东方财富/新浪/天天基金公开接口、坚果云 WebDAV 和任意 AI Base URL）。
  - 在电脑浏览器调试环境下自动回退到标准 `fetch`。
- **本地安全锁**：可选开启 4~6 位本地数字 PIN 锁（以 SHA-256 哈希存本地），进入 App 前校验；顶栏常驻「防窥模式」一键隐藏金额。

## 2. 本地数据模型（Dexie.js / IndexedDB: `src/lib/db/schema.ts`）

使用 Dexie.js 定义强类型本地数据库 `HamsterPlanDB`，所有表支持导出为单一版本化 JSON 文件（`schemaVersion: 1`）用于本地备份与坚果云 WebDAV 同步。

```ts
export interface UserSettings {
  id: "default";
  monthlyBudgetFen: number;           // 默认 500000 (5000元)
  monthlyExpenseFen: number;          // 默认 500000 (5000元)
  emergencyTargetMonth: number;       // 默认 6
  emergencyMode: "STRICT" | "PROPORTIONAL";
  cashOverflowStrategy: "PROPORTIONAL" | "FIXED_INCOME";
  minTradeFen: number;                // 默认 10000 (100元)
  paydayOfMonth: number;              // 默认 10
  riskMaxDrawdownBp: number;          // 默认 1500 (15%)
  upcomingExpensesNote: string;       // 未来3-5年大额用钱计划
  pinHash?: string;                   // 可选本地访问密码哈希
  // AI 可切换 Base URL 配置（仅存本地）
  aiBaseUrl: string;                  // 默认 "https://api.siliconflow.cn/v1"
  aiApiKey: string;
  aiVisionModel: string;              // 识图模型，如 "Qwen/Qwen2.5-VL-72B-Instruct"
  aiAdvisorModel: string;             // 复盘模型，如 "deepseek-ai/DeepSeek-V3"
  // 可选坚果云 WebDAV 备份配置
  webdavUrl?: string;                 // 如 "https://dav.jianguoyun.com/dav/hamster-plan/"
  webdavUsername?: string;
  webdavPassword?: string;
  lastBackupAt?: string;
  updatedAt: string;
}

export interface PolicyVersion {
  id: string;                         // cuid / uuid
  versionNumber: number;              // 自增版本号 1, 2, 3...
  reason: string;                     // 必填修改原因
  targetsBp: {
    cash: number;
    fixed_income: number;
    global_equity: number;
    gold: number;
  };
  warnBandBp: number;                 // 默认 500
  rebalanceBandBp: number;            // 默认 1000
  isActive: boolean;
  createdAt: string;
}

export interface SnapshotItem {
  id: string;
  categoryKey: "cash" | "fixed_income" | "global_equity" | "gold";
  name: string;
  platform?: string;                  // 支付宝 / 天天基金 / 招行
  currency: "CNY" | "USD" | "HKD";
  originalAmountFen: number;
  amountCNYFen: number;
}

export interface MonthlySnapshot {
  id: string;
  monthKey: string;                   // 唯一索引 "YYYY-MM"
  recordedAt: string;
  newContributionFen: number;
  totalValueFen: number;
  fxRates: { CNY: 10000; USD: number; HKD: number };
  fxAsof: string;
  note?: string;
  items: SnapshotItem[];
}

export interface RecommendationItem {
  id: string;
  categoryKey: "cash" | "fixed_income" | "global_equity" | "gold";
  action: "BUY" | "HOLD" | "REBALANCE_SELL" | "FILL_EMERGENCY";
  suggestedFen: number;
  actualFen?: number;
  driftBp: number;
  reason: string;
  status: "PENDING" | "CONFIRMED" | "SKIPPED";
  executedAt?: string;
}

export interface Recommendation {
  id: string;
  monthKey: string;
  policyVersionId: string;
  dataAsof: string;
  digest: string;                     // 唯一索引，防重复生成
  inputsJson: string;                 // 完整输入快照，保证100%可复现
  summary: string;
  status: "PROPOSED" | "COMPLETED" | "SKIPPED";
  items: RecommendationItem[];
  createdAt: string;
}

export interface QdiiWatchItem {
  code: string;                       // 主键，如 "513100"
  name: string;
  categoryKey: "global_equity" | "gold";
  lastPriceFen?: number;
  iopvFen?: number;
  premiumBp?: number;                 // 如 420 表示 4.20%
  purchaseLimit?: string;             // 如 "场外联接单日限购100元"
  sourceType: "AUTO" | "MANUAL";
  dataAsof?: string;
  updatedAt: string;
}

export interface ExchangeRateCache {
  currency: "USD" | "HKD";            // 主键
  rateScaled: number;                 // 乘 10000 的整数
  dataAsof: string;
  updatedAt: string;
}

export interface InsuranceReminder {
  id: string;
  name: string;                       // 如 "好医保·长期医疗"
  renewalMonthDay: string;            // "MM-DD"
  annualPremiumFen?: number;
  note?: string;
}

export interface AiAdviceLog {
  id: string;
  monthKey: string;
  baseUrl: string;
  model: string;
  dataAsof: string;
  headline: string;
  payloadJson: string;
  createdAt: string;
}
```

## 3. 坚果云 WebDAV 与本地备份规范 (`src/lib/backup/`)
- **导出格式**：统一打包为 `hamster-plan-backup-YYYYMMDD.json`，包含上述所有表数据与 `schemaVersion`。
- **恢复保护**：导入备份前先用 Zod 校验 JSON 结构，校验通过后在 Dexie 事务内覆盖恢复，失败时自动回滚不损坏现有数据。
- **坚果云 WebDAV**：使用 `CapacitorHttp` 发送带 Basic Auth 的 `PUT`（上传 `hamster-plan-latest.json`）与 `GET`（拉取恢复）请求；若目录不存在先发 `MKCOL`。

## 4. 安卓云端打包流水线 (`.github/workflows/build-apk.yml`)
- 触发条件：推送到 `main` 分支或手动点击 `workflow_dispatch`。
- 步骤：Checkout → Setup Node 20 & Java 21 → `npm ci` → `npm run test` → `npm run build` → `npx cap sync android` → `./gradlew assembleDebug` → 上传 `app-debug.apk` 为 GitHub Actions Artifact，用户直接在手机浏览器下载安装。
