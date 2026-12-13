import { z } from 'zod'
import type { HamsterPlanDB, UserSettings } from '@/lib/db/schema'
import { nonNegativeInt as fen, sum } from '@/lib/finance/integer'
import { basicSchema, policyFields, insuranceSchema } from '@/lib/db/settings'
import { emergencyCap } from '@/lib/finance/overview'
import { convertToCnyFen, fxRatesSchema } from '@/lib/finance/returns'

const text = z.string()
const id = text.min(1)
const date = z.iso.datetime({ offset: true })
const asof = z.union([date, z.iso.date()])
const monthKey = text.regex(/^\d{4}-(0[1-9]|1[0-2])$/)
const categoryKey = z.enum(['cash', 'fixed_income', 'global_equity', 'gold'])
const settings = z.strictObject({
  id: z.literal('default'), ...basicSchema.shape,
  aiBaseUrl: text, aiVisionModel: text, aiAdvisorModel: text, hideAmounts: z.boolean().optional(),
  webdavUrl: text.optional(), webdavUsername: text.optional(), lastBackupAt: date.optional(), updatedAt: date,
})

const policy = z.strictObject({
  id, versionNumber: z.int().positive(), ...policyFields, isActive: z.boolean(), createdAt: date,
}).refine(row => row.warnBandBp < row.rebalanceBandBp)

const snapshot = z.strictObject({
  recommendationId: id.optional(), netFlowFen: z.int().optional(),
  fxSource: z.enum(['AUTO', 'MANUAL', 'DEFAULT']).optional(),
  id, monthKey, recordedAt: date, newContributionFen: z.int(), totalValueFen: fen,
  fxRates: fxRatesSchema, fxAsof: asof, note: text.optional(),
  items: z.array(z.strictObject({
    id, categoryKey, name: id, platform: text.optional(), currency: z.enum(['CNY', 'USD', 'HKD']),
    originalAmountFen: fen, amountCNYFen: fen,
  })),
}).refine(row => sum(row.items.map(item => item.amountCNYFen)) === row.totalValueFen, '快照总额与明细不符')
  .refine(row=>row.items.every(item=>convertToCnyFen(item.originalAmountFen,item.currency,row.fxRates)===item.amountCNYFen),
    '原币与人民币折算结果不符')

const recommendation = z.strictObject({
  id, monthKey, policyVersionId: id, dataAsof: asof, digest: text.regex(/^[0-9a-f]{64}$/),
  inputsJson: id, summary: text, status: z.enum(['PROPOSED', 'COMPLETED', 'SKIPPED']), createdAt: date,
  items: z.array(z.strictObject({
    id, categoryKey, action: z.enum(['BUY', 'HOLD', 'REBALANCE_SELL', 'FILL_EMERGENCY']),
    suggestedFen: fen, actualFen: fen.optional(), driftBp: z.int().min(-10000).max(10000), reason: text,
    status: z.enum(['PENDING', 'CONFIRMED', 'SKIPPED']), executedAt: date.optional(),
  })),
})

const tables = {
  userSettings: z.array(settings).length(1),
  policyVersions: z.array(policy).refine(rows => rows.filter(p => p.isActive).length === 1),
  monthlySnapshots: z.array(snapshot),
  recommendations: z.array(recommendation),
  qdiiWatchItems: z.array(z.strictObject({
    code: id, name: id, categoryKey: z.enum(['global_equity', 'gold']), lastPriceFen: fen.optional(),
    iopvFen: fen.optional(), premiumBp: z.int().optional(), purchaseLimit: text.optional(),
    purchaseLimitFen: fen.optional(), limitUpdatedAt: date.optional(),
    sourceType: z.enum(['AUTO', 'MANUAL']), dataAsof: asof.optional(), updatedAt: date,
  })),
  exchangeRateCache: z.array(z.strictObject({
    source: z.enum(['MANUAL', 'AUTO']).optional(),
    currency: z.enum(['USD', 'HKD']), rateScaled: z.int().positive(), dataAsof: asof, updatedAt: date,
  })),
  insuranceReminders: z.array(insuranceSchema),
  aiAdviceLogs: z.array(z.strictObject({
    id, monthKey, baseUrl: text, model: text, dataAsof: asof, headline: text, payloadJson: id, createdAt: date,
  })),
}
const names = Object.keys(tables) as (keyof typeof tables)[]
const backup = z.strictObject({ schemaVersion: z.literal(1), ...tables }).refine(data => {
  const policies = new Set(data.policyVersions.map(p => p.id))
  return data.recommendations.every(row => policies.has(row.policyVersionId))
}, '建议引用的政策不存在')
  .refine(data=>{
    const months = new Map(data.recommendations.map(row=>[row.id,row.monthKey]))
    return data.monthlySnapshots.every(s=>!s.recommendationId || months.get(s.recommendationId)===s.monthKey)
  }, '快照与建议不匹配')

function readBackup(json:string) {
  const data = backup.parse(JSON.parse(json.replace(/^\uFEFF/,'')))
  emergencyCap(data.userSettings[0]!)
  function unique(keys:(string|number)[]) {
    if (new Set(keys).size!==keys.length) throw new Error('备份含重复记录')
  }
  for (const rows of [data.policyVersions,data.monthlySnapshots,data.recommendations,data.insuranceReminders,data.aiAdviceLogs]) {
    unique(rows.map(row=>row.id))
  }
  unique(data.monthlySnapshots.map(row=>row.monthKey))
  unique(data.policyVersions.map(row=>row.versionNumber))
  unique(data.recommendations.map(row=>row.digest))
  unique(data.exchangeRateCache.map(row=>row.currency))
  unique(data.qdiiWatchItems.map(row=>row.code))
  for (const row of [...data.monthlySnapshots,...data.recommendations]) unique(row.items.map(item=>item.id))
  return data
}

export function previewBackup(json:string) {
  const data = readBackup(json)
  return {
    months:data.monthlySnapshots.length, latest:data.monthlySnapshots.map(s=>s.monthKey).sort().at(-1),
    policies:data.policyVersions.length, reminders:data.insuranceReminders.length,
  }
}

export async function exportBackup(db: HamsterPlanDB) {
  return db.transaction('r', names, async () => {
    const data: Record<string, unknown> = { schemaVersion: 1 }
    for (const name of names) data[name] = await db[name].toArray()
    // 只允许便携的设置字段出现在外部文件中。
    data.userSettings = z.array(settings.strip()).parse(data.userSettings)
    return JSON.stringify(backup.parse(data))
  })
}

export async function restoreBackup(db: HamsterPlanDB, json: string) {
  const data = readBackup(json)
  await db.transaction('rw', names, async () => {
    const local = await db.userSettings.get('default')
    const imported = data.userSettings[0]!
    const restored: UserSettings = { ...imported, aiApiKey: '' }
    if (local) {
      if (local.pinHash) restored.pinHash = local.pinHash
      if (local.notificationsEnabled) restored.notificationsEnabled = true
      if (local.aiBaseUrl === imported.aiBaseUrl) restored.aiApiKey = local.aiApiKey
      if (local.webdavUrl === imported.webdavUrl && local.webdavUsername === imported.webdavUsername
        && local.webdavPassword) restored.webdavPassword = local.webdavPassword
    }
    for (const name of names) {
      await db[name].clear()
      // 用 add 保证主键或唯一索引冲突时中止整个事务。
      if (name === 'userSettings') await db.userSettings.add(restored)
      else await db.table(name).bulkAdd(data[name])
    }
  })
}
