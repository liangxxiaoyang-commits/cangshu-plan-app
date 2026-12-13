import { z } from 'zod'
import { BP, nonNegativeInt } from '@/lib/finance/integer'
import { emergencyCap } from '@/lib/finance/overview'
import { rebalanceSchema } from '@/lib/finance/rebalance'
import type { HamsterPlanDB, InsuranceReminder, PolicyVersion } from './schema'

const rules = rebalanceSchema.shape
export const basicSchema = z.object({
  monthlyBudgetFen: nonNegativeInt,
  monthlyExpenseFen: nonNegativeInt,
  emergencyTargetMonth: z.int().positive(),
  emergencyMode: rules.emergencyMode,
  cashOverflowStrategy: rules.cashOverflowStrategy,
  minTradeFen: nonNegativeInt,
  paydayOfMonth: z.int().min(1).max(31),
  riskMaxDrawdownBp: nonNegativeInt.max(BP),
  upcomingExpensesNote: z.string(),
})

export const policyFields = {
  targetsBp: rules.targetsBp,
  warnBandBp: z.int().positive().max(BP),
  rebalanceBandBp: z.int().positive().max(BP),
  reason: z.string().regex(/\S/),
}
const policySchema = z.object(policyFields).refine(p => p.warnBandBp < p.rebalanceBandBp)
export type PolicyDraft = z.infer<typeof policySchema>

export const insuranceSchema = z.strictObject({
  id: z.string().min(1), name: z.string().regex(/\S/),
  renewalMonthDay: z.string().refine(day => z.iso.date().safeParse('2000-' + day).success),
  annualPremiumFen: nonNegativeInt.optional(), note: z.string().optional(),
})

export async function saveBasics(db: HamsterPlanDB, input: unknown) {
  const values = basicSchema.parse(input)
  emergencyCap(values)
  const count = await db.userSettings.update('default', { ...values, updatedAt: new Date().toISOString() })
  if (!count) throw new Error('本机设置不存在')
}

export async function savePolicy(db: HamsterPlanDB, expectedId: string, input: PolicyDraft) {
  const values = policySchema.parse(input)
  return db.transaction('rw', db.policyVersions, async () => {
    const active = await db.policyVersions.get(expectedId)
    if (!active?.isActive) throw new Error('方案已变更，请重新核对')
    const latest = await db.policyVersions.orderBy('versionNumber').last()
    const next: PolicyVersion = {
      ...values, reason: values.reason.trim(), id: crypto.randomUUID(),
      versionNumber: z.int().parse(latest!.versionNumber + 1),
      createdAt: new Date().toISOString(), isActive: true,
    }
    await db.policyVersions.update(expectedId, { isActive: false })
    await db.policyVersions.add(next)
    return next
  })
}

export async function saveInsurance(db: HamsterPlanDB, input: InsuranceReminder) {
  return db.insuranceReminders.put(insuranceSchema.parse(input))
}
