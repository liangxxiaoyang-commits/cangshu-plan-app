import Dexie from 'dexie'
import type { HamsterPlanDB, QdiiWatchItem } from './schema'

const watchlist: Pick<QdiiWatchItem, 'code' | 'name' | 'categoryKey'>[] = [
  { code: '513100', name: '国泰纳斯达克100ETF', categoryKey: 'global_equity' },
  { code: '513500', name: '博时标普500ETF', categoryKey: 'global_equity' },
  { code: '518880', name: '华安黄金ETF', categoryKey: 'gold' },
]

export function seed(db: HamsterPlanDB) {
  const now = new Date().toISOString()
  const settings = db.userSettings.add({
    id: 'default',
    monthlyBudgetFen: 500_000,
    monthlyExpenseFen: 500_000,
    emergencyTargetMonth: 6,
    emergencyMode: 'PROPORTIONAL',
    cashOverflowStrategy: 'PROPORTIONAL',
    minTradeFen: 10_000,
    paydayOfMonth: 10,
    riskMaxDrawdownBp: 1_500,
    upcomingExpensesNote: '',
    aiBaseUrl: 'https://api.siliconflow.cn/v1',
    aiApiKey: '',
    aiVisionModel: 'Qwen/Qwen2.5-VL-72B-Instruct',
    aiAdvisorModel: 'deepseek-ai/DeepSeek-V3',
    updatedAt: now,
  })
  const policy = db.policyVersions.add({
    id: crypto.randomUUID(),
    versionNumber: 1,
    reason: '首次启动，使用默认资产配置',
    targetsBp: { cash: 1500, fixed_income: 3500, global_equity: 3500, gold: 1500 },
    warnBandBp: 500,
    rebalanceBandBp: 1000,
    isActive: true,
    createdAt: now,
  })
  const items = db.qdiiWatchItems.bulkAdd(
    watchlist.map(item => ({ ...item, sourceType: 'AUTO', updatedAt: now })),
  )
  // populate 通过 Dexie.Promise 跟踪写入失败，避免原生异步回调在建库事务外才报错。
  return Dexie.Promise.all([settings, policy, items])
}
