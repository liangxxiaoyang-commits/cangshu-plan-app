import { safeNumber } from './integer'

export function parseRate(input: string, perHundred = false) {
  const match = /^(\d{1,14})(?:\.(\d{1,4}))?$/.exec(input.trim())
  const places = perHundred ? 2 : 4
  const fraction = match?.[2] ?? ''
  if (!match || fraction.length > places) throw new Error('汇率格式有误')
  const value = safeNumber(BigInt(match[1]! + fraction.padEnd(places, '0')))
  if (!value) throw new Error('汇率须大于零')
  return value
}

export function rateText(rate: number) {
  const digits = String(rate).padStart(5, '0')
  return digits.slice(0, -4) + '.' + digits.slice(-4)
}
