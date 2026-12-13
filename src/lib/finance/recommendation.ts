import { z } from 'zod'
import type { Recommendation } from '@/lib/db/schema'
import { rebalance, rebalanceSchema } from './rebalance'
import { fxRatesSchema } from './returns'

const asof = z.union([z.iso.datetime({ offset: true }), z.iso.date()])

// 固定对象字段顺序，应用同一套默认值，同时过滤与计算无关的设置和凭据。
const recommendationSchema = rebalanceSchema.safeExtend({
  monthKey: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  policyVersionId: z.string().min(1),
  dataAsof: asof,
  fxAsof: asof,
  fxRates: fxRatesSchema,
})

export type RecommendationInput = z.input<typeof recommendationSchema>

export async function generateRecommendation(input: RecommendationInput): Promise<Omit<Recommendation, 'createdAt'>> {
  const parsed = recommendationSchema.parse(input)
  const plan = rebalance(parsed)
  const inputsJson = JSON.stringify(parsed)
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(inputsJson))
  const digest = Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('')
  const summary = plan.status === 'NO_CONTRIBUTION' ? '本月没有新增投入'
    : plan.allocFen.cash === parsed.newContributionFen ? '优先补足应急金'
    : plan.items.some(item => item.action === 'HOLD') ? '剩余资金不足最低交易额，暂缓买入'
    : '按配置缺口分配本月新增投入'
  return {
    id: digest, digest, inputsJson, monthKey: parsed.monthKey, policyVersionId: parsed.policyVersionId,
    dataAsof: parsed.dataAsof, status: 'PROPOSED', summary, items: plan.items,
  }
}
