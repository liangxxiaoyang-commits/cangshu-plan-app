import type { QdiiWatchItem } from '../db/schema'
import { marketFreshness } from './freshness'
import { scaled, BP } from './integer'
import { parseRate } from './rates'

export function quoteValues(price: number, iopv: number) {
  // 行情精度为万分之一元，先计算价差，最后再按表结构保留整数分。
  const last = parseRate(String(price))
  const reference = parseRate(String(iopv))
  return {
    lastPriceFen:scaled(last,100), iopvFen:scaled(reference,100),
    premiumBp:scaled(last-reference,BP,reference),
  }
}

export function premiumStatus(item: Pick<QdiiWatchItem,'premiumBp'|'dataAsof'>, now: number) {
  if (item.premiumBp == null) return 'empty'
  if (marketFreshness(now,[],item.dataAsof).qdiiStale) return 'stale'
  return item.premiumBp >= 300 ? 'high' : 'normal'
}
