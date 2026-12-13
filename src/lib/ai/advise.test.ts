import 'fake-indexeddb/auto'
import { vi, it, expect, beforeEach, afterEach } from 'vitest'
import { HamsterPlanDB } from '../db/schema'
import { saveMonth, localDate } from '../db/months'
import { loadFx } from '../market/fx'
import { advise, readReview, PortfolioAdviceSchema, parseReport } from './advise'

const action = {priority:'medium',title:'核对现金储备',rationale:'支出计划需要现金',
  counterArgument:'提前留现金可能错过收益',invalidationCondition:'支出计划取消'}
const report = {healthScore:82,headline:'保持计划',defaultStance:'按原计划执行',actionChecklist:[action],
  riskAlerts:['留意波动'],mindsetNote:'长期观察'}
const reply = (r:unknown)=>new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(r)}}]}))
const send = vi.fn()
let db:HamsterPlanDB
const month = localDate().slice(0,7)
beforeEach(async()=>{
  vi.stubGlobal('fetch',send.mockReset())
  db = new HamsterPlanDB(crypto.randomUUID())
  await db.open()
  await db.userSettings.update('default',{aiApiKey:'private-key',aiAdvisorModel:'text-model',webdavPassword:'web-pass',
    upcomingExpensesNote:'私人支出备注',pinHash:'private-pin'})
})
afterEach(async()=>{vi.unstubAllGlobals();await db.delete()})
async function seed(){
  await saveMonth(db,{monthKey:month, settings:(await db.userSettings.get('default'))!,fx:await loadFx(db), flow:'',contribution:'123.45',
    entries:[{id:'x',name:'秘密资产',platform:'秘密平台',currency:'CNY',categoryKey:'cash',amount:'1234.56'}]})
}

it('无当月快照不发送，已过期溢价不作为实时输入，不携带持仓名称、平台、凭据及默认关闭的备注',async()=>{
  expect(await readReview(db,month)).toBeNull()
  expect(send).not.toHaveBeenCalled()
  await seed()
  await db.qdiiWatchItems.update('513100',{premiumBp:728,dataAsof:'2020-01-01T00:00:00Z'})
  const data = (await readReview(db,month))!
  const before = await db.monthlySnapshots.toArray()
  send.mockResolvedValueOnce(reply(report))
  const log = await advise(db,data,false)
  const init = send.mock.calls[0]![1]
  expect(JSON.parse(init.body).model).toBe('text-model')
  expect(init.body).toContain('123456')
  expect(init.body).not.toMatch(/私人支出备注|秘密资产|秘密平台|private-key|private-pin|web-pass/)
  expect(init.body).toContain('stale')
  const payload = JSON.parse(JSON.parse(init.body).messages[1].content)
  expect(payload.quotes.find((q:{code:string})=>q.code==='513100').premiumBp).toBeNull()
  expect(log.monthKey).toBe(month)
  expect(parseReport(log.payloadJson)?.headline).toBe('保持计划')
  expect(log.payloadJson).not.toContain('private-key')
  expect(await db.aiAdviceLogs.count()).toBe(1)
  expect(await db.monthlySnapshots.toArray()).toEqual(before)
  expect(await db.recommendations.count()).toBe(1)
})

it('主动选择才发送备注，格式无效不存日志，不自动重试，兼容历史异常记录',async()=>{
  await seed()
  send.mockResolvedValueOnce(reply({...report,actionChecklist:[{...action,counterArgument:''}]}))
  await expect(advise(db,(await readReview(db,month))!,true)).rejects.toThrow()
  expect(send).toHaveBeenCalledTimes(1)
  expect(send.mock.calls[0]![1].body).toContain('私人支出备注')
  expect(await db.aiAdviceLogs.count()).toBe(0)
  expect(parseReport('bad')).toBeNull()
  expect(parseReport('{}')).toBeNull()
})

it('拒绝超长标题、越界评分、承诺收益、编造金额和不完整行动项',()=>{
  expect(PortfolioAdviceSchema.parse(report).disclaimer).toContain('不构成投资建议')
  for(const bad of [{headline:'甲'.repeat(26)},{healthScore:101},{headline:'保证盈利'},
    {defaultStance:'加仓5000元'},{actionChecklist:[{...action,invalidationCondition:' '}]},
    {actionChecklist:Array(5).fill(action)}]){
    expect(PortfolioAdviceSchema.safeParse({...report,...bad}).success).toBe(false)
  }
})
