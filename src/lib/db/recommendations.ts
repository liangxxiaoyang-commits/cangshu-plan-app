import { generateRecommendation, type RecommendationInput } from '@/lib/finance/recommendation'
import type { HamsterPlanDB, Recommendation, RecommendationItem } from './schema'
import { z } from 'zod'

export async function getOrCreateRecommendation(db: HamsterPlanDB, input: RecommendationInput) {
  // Web Crypto 在事务外完成，避免 IndexedDB 等待异步哈希时自动提交。
  const draft = await generateRecommendation(input)
  return db.transaction('rw', db.recommendations, async () => {
    const existing = await db.recommendations.get({ digest: draft.digest })
    if (existing) return existing
    const record: Recommendation = { ...draft, createdAt: new Date().toISOString() }
    await db.recommendations.add(record)
    return record
  })
}

export async function recordExecution(db: HamsterPlanDB, id: string, itemId: string,
  status: RecommendationItem['status'], actualFen?: number) {
  await db.transaction('rw', db.recommendations, async () => {
    const record = await db.recommendations.get(id)
    if (!record) throw new Error('建议不存在，请刷新')
    const item = record.items.find(row => row.id === itemId)
    if (!item || item.action === 'HOLD') throw new Error('该条目不可打卡')
    item.status = status
    delete item.actualFen
    delete item.executedAt
    if (status === 'CONFIRMED') item.actualFen = z.int().positive().parse(actualFen)
    if (status !== 'PENDING') item.executedAt = new Date().toISOString()
    const actions = record.items.filter(row => row.action !== 'HOLD')
    record.status = actions.some(row => row.status === 'PENDING') ? 'PROPOSED'
      : actions.every(row => row.status === 'SKIPPED') ? 'SKIPPED' : 'COMPLETED'
    await db.recommendations.put(record)
  })
}
