import type { HamsterPlanDB, MonthlySnapshot, UserSettings } from './schema'
import { type Entry, parseFlow, valueEntry } from '../finance/entry'
import { overview, parseHundredths } from '../finance/overview'
import { generateRecommendation } from '../finance/recommendation'
import type { Fx } from '../market/fx'

export function localDate(date = new Date()) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(v => String(v).padStart(2,'0')).join('-')
}

export async function readMonth(db: HamsterPlanDB, monthKey: string) {
  const previousKey = localDate(new Date(Number(monthKey.slice(0,4)), Number(monthKey.slice(5)) - 2, 1)).slice(0,7)
  const [existing, previous] = await Promise.all([monthKey, previousKey].map(key => db.monthlySnapshots.get({monthKey:key})))
  return { existing, previous }
}

interface Draft {
  monthKey: string
  existing?: MonthlySnapshot
  entries: Entry[]
  fx: Fx
  contribution: string
  flow: string
  settings: UserSettings
}

export async function saveMonth(db: HamsterPlanDB, draft: Draft) {
  const { monthKey, existing, fx, settings } = draft
  const policy = await db.policyVersions.filter(p => p.isActive).first()
  if (!policy) throw new Error('没有生效的配置方案')
  const items = draft.entries.map(entry => valueEntry(entry, fx.rates))
  const { totalFen, amounts, capFen } = overview(items, policy.targetsBp, settings)
  const newContributionFen = parseHundredths(draft.contribution)
  const netFlowFen = parseFlow(draft.flow)
  const now = new Date()
  const recommendation = await generateRecommendation({
    monthKey, policyVersionId: policy.id, dataAsof: localDate(now), fxRates: fx.rates, fxAsof: fx.dataAsof,
    currentFen: amounts, cashCapFen: capFen, newContributionFen, targetsBp: policy.targetsBp,
    warnBandBp: policy.warnBandBp, rebalanceBandBp: policy.rebalanceBandBp,
    emergencyMode: settings.emergencyMode, cashOverflowStrategy: settings.cashOverflowStrategy,
    minTradeFen: settings.minTradeFen,
  })
  return db.transaction('rw', [db.userSettings, db.policyVersions, db.monthlySnapshots, db.recommendations], async () => {
    const current = await db.monthlySnapshots.get({monthKey})
    if (current?.recordedAt !== existing?.recordedAt || current?.id !== existing?.id ||
        !(await db.policyVersions.get(policy.id))?.isActive ||
        (await db.userSettings.get('default'))?.updatedAt !== settings.updatedAt) {
      throw new Error('记录或设置已变更，请重新打开记一笔')
    }
    const previous = current?.recommendationId
      ? await db.recommendations.get(current.recommendationId)
      : (await db.recommendations.where('monthKey').equals(monthKey).sortBy('createdAt')).at(-1)
    if (previous && previous.digest !== recommendation.digest && previous.items.some(i => i.status !== 'PENDING')) {
      throw new Error('本月已有打卡。请先在总览撤销打卡，再更换清单。')
    }
    const match = await db.recommendations.get({digest:recommendation.digest})
    const recordedAt = now.toISOString()
    if (!match) await db.recommendations.add({ ...recommendation, createdAt: recordedAt })
    const snapshot: MonthlySnapshot = {
      ...current, id: current?.id ?? crypto.randomUUID(), monthKey, recordedAt, items, totalValueFen: totalFen,
      newContributionFen, netFlowFen, recommendationId: match?.id ?? recommendation.id,
      fxRates: fx.rates, fxAsof: fx.dataAsof, fxSource: fx.source,
    }
    if (current && match && JSON.stringify({ ...current, recordedAt }) === JSON.stringify(snapshot)) return current
    await db.monthlySnapshots.put(snapshot)
    return snapshot
  })
}
