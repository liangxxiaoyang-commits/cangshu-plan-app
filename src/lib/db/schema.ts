import Dexie, { type Table } from 'dexie'
import { seed } from './seed'

export type CategoryKey = 'cash' | 'fixed_income' | 'global_equity' | 'gold'
export type Currency = 'CNY' | 'USD' | 'HKD'

export interface UserSettings {
  id: 'default'
  monthlyBudgetFen: number
  monthlyExpenseFen: number
  emergencyTargetMonth: number
  emergencyMode: 'STRICT' | 'PROPORTIONAL'
  cashOverflowStrategy: 'PROPORTIONAL' | 'FIXED_INCOME'
  minTradeFen: number
  paydayOfMonth: number
  notificationsEnabled?: boolean
  riskMaxDrawdownBp: number
  upcomingExpensesNote: string
  pinHash?: string
  hideAmounts?: boolean
  aiBaseUrl: string
  aiApiKey: string
  aiVisionModel: string
  aiAdvisorModel: string
  webdavUrl?: string
  webdavUsername?: string
  webdavPassword?: string
  lastBackupAt?: string
  updatedAt: string
}

export interface PolicyVersion {
  id: string
  versionNumber: number
  reason: string
  targetsBp: Record<CategoryKey, number>
  warnBandBp: number
  rebalanceBandBp: number
  isActive: boolean
  createdAt: string
}

export interface SnapshotItem {
  id: string
  categoryKey: CategoryKey
  name: string
  platform?: string
  currency: Currency
  originalAmountFen: number
  amountCNYFen: number
}

export interface MonthlySnapshot {
  recommendationId?: string
  netFlowFen?: number
  fxSource?: 'AUTO' | 'MANUAL' | 'DEFAULT'
  id: string
  monthKey: string
  recordedAt: string
  newContributionFen: number
  totalValueFen: number
  fxRates: { CNY: 10000; USD: number; HKD: number }
  fxAsof: string
  note?: string
  items: SnapshotItem[]
}

export interface RecommendationItem {
  id: string
  categoryKey: CategoryKey
  action: 'BUY' | 'HOLD' | 'REBALANCE_SELL' | 'FILL_EMERGENCY'
  suggestedFen: number
  actualFen?: number
  driftBp: number
  reason: string
  status: 'PENDING' | 'CONFIRMED' | 'SKIPPED'
  executedAt?: string
}

export interface Recommendation {
  id: string
  monthKey: string
  policyVersionId: string
  dataAsof: string
  digest: string
  inputsJson: string
  summary: string
  status: 'PROPOSED' | 'COMPLETED' | 'SKIPPED'
  items: RecommendationItem[]
  createdAt: string
}

export interface QdiiWatchItem {
  code: string
  name: string
  categoryKey: 'global_equity' | 'gold'
  lastPriceFen?: number
  iopvFen?: number
  premiumBp?: number
  purchaseLimit?: string
  purchaseLimitFen?: number
  limitUpdatedAt?: string
  sourceType: 'AUTO' | 'MANUAL'
  dataAsof?: string
  updatedAt: string
}

export interface ExchangeRateCache {
  source?: 'MANUAL' | 'AUTO'
  currency: Exclude<Currency, 'CNY'>
  rateScaled: number
  dataAsof: string
  updatedAt: string
}

export interface InsuranceReminder {
  id: string
  name: string
  renewalMonthDay: string
  annualPremiumFen?: number
  note?: string
}

export interface AiAdviceLog {
  id: string
  monthKey: string
  baseUrl: string
  model: string
  dataAsof: string
  headline: string
  payloadJson: string
  createdAt: string
}

export class HamsterPlanDB extends Dexie {
  declare userSettings: Table<UserSettings, UserSettings['id']>
  declare policyVersions: Table<PolicyVersion, string>
  declare monthlySnapshots: Table<MonthlySnapshot, string>
  declare recommendations: Table<Recommendation, string>
  declare qdiiWatchItems: Table<QdiiWatchItem, string>
  declare exchangeRateCache: Table<ExchangeRateCache, ExchangeRateCache['currency']>
  declare insuranceReminders: Table<InsuranceReminder, string>
  declare aiAdviceLogs: Table<AiAdviceLog, string>

  constructor(name = 'HamsterPlanDB') {
    super(name)
    this.version(1).stores({
      userSettings: 'id',
      policyVersions: 'id, &versionNumber',
      monthlySnapshots: 'id, &monthKey',
      recommendations: 'id, &digest, monthKey, policyVersionId',
      qdiiWatchItems: 'code',
      exchangeRateCache: 'currency',
      insuranceReminders: 'id, renewalMonthDay',
      aiAdviceLogs: 'id, monthKey, createdAt',
    })
    // populate 只在新建库时执行，所有初始写入共享建库事务。
    this.on('populate', () => seed(this))
  }
}

export const db = new HamsterPlanDB()
