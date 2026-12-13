import type { InsuranceReminder } from '../db/schema'

interface Occurrence {
  id: string
  kind: 'pay' | 'insurance'
  at: Date
  name: string
}

function morning(year: number, month: number, day: number) {
  const last = new Date(year, month + 1, 0, 9)
  last.setDate(Math.min(day, last.getDate()))
  return last
}

function insuranceDate(year: number, renewal: string) {
  const at = morning(year, Number(renewal.slice(0, 2)) - 1, Number(renewal.slice(3)))
  at.setDate(at.getDate() - 15)
  return at
}

function localDate(date: Date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(n => String(n).padStart(2, '0')).join('')
}

export function occurrences(payday: number, insurance: InsuranceReminder[], now: Date, months: number) {
  const events: Occurrence[] = []
  const year = now.getFullYear()
  const month = now.getMonth()
  const end = morning(year, month + months, now.getDate())
  end.setHours(now.getHours(), now.getMinutes(), now.getSeconds(), now.getMilliseconds())
  for (let i = 0; i <= months; i++) {
    const at = morning(year, month + i, payday)
    if (at > now && at <= end) {
      events.push({ id: 'pay-' + localDate(at), kind: 'pay', at, name: '发薪日' })
    }
  }
  for (const row of insurance) {
    // 次年一月到期的保单可能在本年十二月提醒。
    for (let y = year; y <= end.getFullYear() + 1; y++) {
      const at = insuranceDate(y, row.renewalMonthDay)
      if (at > now && at <= end) {
        events.push({ id: `insurance-${localDate(at)}-${row.id}`, kind: 'insurance', at, name: row.name })
      }
    }
  }
  return events.sort((a, b) => a.at.getTime() - b.at.getTime() || (a.id < b.id ? -1 : 1))
}

function escapeText(text: string) {
  return text.replace(/[\\,;]/g, '\\$&').replace(/\r\n?|\n/g, '\\n')
    .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '')
}

// RFC 5545 限制每行 75 字节，续行的前导空格也计入长度。
function foldLine(line: string) {
  const encoder = new TextEncoder()
  let folded = ''
  let bytes = 0
  for (const char of line) {
    const size = encoder.encode(char).length
    if (bytes + size > 75) {
      folded += '\r\n '
      bytes = 1
    }
    folded += char
    bytes += size
  }
  return folded
}

export function makeCalendar(payday: number, insurance: InsuranceReminder[], now: Date): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Hamster Plan//Reminders//ZH']
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
  function addEvent(id: string, title: string, at: Date, rule: string) {
    lines.push(
      'BEGIN:VEVENT', 'UID:' + escapeText(id) + '@com.hamsterplan.app', 'DTSTAMP:' + stamp,
      'DTSTART:' + localDate(at) + 'T090000', 'RRULE:' + rule,
      'DURATION:PT15M', 'TRANSP:TRANSPARENT', 'SUMMARY:' + escapeText(title),
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0S', 'DESCRIPTION:' + escapeText(title),
      'END:VALARM', 'END:VEVENT',
    )
  }

  const year = now.getFullYear()
  const month = now.getMonth()
  const current = morning(year, month, payday)
  const next = current > now ? current : morning(year, month + 1, payday)
  // 每月在指定日期与月末之间取较早的一天。
  const dayRule = payday <= 28 ? String(payday) : payday === 31 ? '-1' : payday + ',-1;BYSETPOS=1'
  addEvent('pay', '仓鼠计划 · 发薪日记账', next, 'FREQ=MONTHLY;BYMONTHDAY=' + dayRule)

  for (const row of insurance) {
    let y = year
    let at = insuranceDate(y, row.renewalMonthDay)
    while (at <= now) at = insuranceDate(++y, row.renewalMonthDay)
    // 2 月 29 日或 3 月上半月到期，提醒日随闰年变化，按 2 月末倒数。
    let day = at.getDate()
    if (row.renewalMonthDay === '02-29') day = -16
    else if (row.renewalMonthDay.startsWith('03-') && at.getMonth() === 1) {
      day = Number(row.renewalMonthDay.slice(3)) - 16
    }
    const rule = 'FREQ=YEARLY;BYMONTH=' + (at.getMonth() + 1) + ';BYMONTHDAY=' + day
    addEvent('insurance-' + row.id, '续保提醒 · ' + row.name + ' 将于 15 天后到期', at, rule)
  }
  return [...lines, 'END:VCALENDAR', ''].map(foldLine).join('\r\n')
}
