import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { HamsterPlanDB } from '@/lib/db/schema'
import { savePolicy, saveBasics, saveInsurance } from '@/lib/db/settings'
import { policyShockBp } from './policy'

const current = { cash: 1500, fixed_income: 3500, global_equity: 3500, gold: 1500 }
const targetsBp = { ...current, fixed_income: 4000, global_equity: 3000 }
const draft = { targetsBp, reason: '调整权益比例', warnBandBp: 400, rebalanceBandBp: 1100 }
let db: HamsterPlanDB

beforeEach(async () => { db = new HamsterPlanDB(crypto.randomUUID()); await db.open() })
afterEach(async () => { await db.delete() })

it('同一权益跌幅下按调整前后目标进行压力测试', () => {
  expect(policyShockBp(current)).toBe(-1050)
  expect(policyShockBp(targetsBp)).toBe(-900)
})

it('拒绝 9900 bp、无原因和错误阈值，旧版不受影响', async () => {
  const before = await db.policyVersions.toArray()
  for (const change of [{ targetsBp: { ...targetsBp, gold: 1400 } }, { reason: '  ' },
    { warnBandBp: 1100 }, { rebalanceBandBp: 10001 }]) {
    await expect(savePolicy(db, before[0]!.id, { ...draft, ...change })).rejects.toThrow()
  }
  expect(await db.policyVersions.toArray()).toEqual(before)
})

it('同时基于同一版本保存只允许一个成功，保留历史及唯一活跃版本', async () => {
  const first = (await db.policyVersions.toArray())[0]!
  const save = () => savePolicy(db, first.id, draft)
  const attempts = await Promise.allSettled([save(), save()])
  expect(attempts.filter(r => r.status === 'fulfilled')).toHaveLength(1)
  const versions = await db.policyVersions.orderBy('versionNumber').toArray()
  expect(versions).toEqual([{ ...first, isActive: false },
    { ...draft, id: expect.any(String), createdAt: expect.any(String), isActive: true, versionNumber: 2 }])
})

it('基础设置不覆盖设备密钥和 PIN，拒绝无效日期、应急金乘积溢出', async () => {
  const original = (await db.userSettings.get('default'))!
  await db.userSettings.update('default', { aiApiKey: 'protected', pinHash: 'pin' })
  await saveBasics(db, { ...original, monthlyBudgetFen: 321_001, aiApiKey: 'other' })
  for (const patch of [{ paydayOfMonth: 32 }, { monthlyExpenseFen: Number.MAX_SAFE_INTEGER }]) {
    await expect(saveBasics(db, { ...original, ...patch })).rejects.toThrow()
  }
  expect(await db.userSettings.get('default')).toMatchObject({
    monthlyBudgetFen: 321_001, pinHash: 'pin', aiApiKey: 'protected',
  })
})

it('续保记录支持闰日，不允许不存在的日期与小数分', async () => {
  const row = { id: 'one', name: '医疗', renewalMonthDay: '02-29', annualPremiumFen: 12345 }
  await saveInsurance(db, row)
  await expect(saveInsurance(db, { ...row, renewalMonthDay: '02-30' })).rejects.toThrow()
  await expect(saveInsurance(db, { ...row, annualPremiumFen: 0.1 })).rejects.toThrow()
  expect(await db.insuranceReminders.toArray()).toEqual([row])
})
