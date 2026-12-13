import { expect, it } from 'vitest'
import type { InsuranceReminder } from '../db/schema'
import { makeCalendar, occurrences } from './dates'

function policy(id: string, renewalMonthDay: string): InsuranceReminder {
  return { id, name: '医疗险', renewalMonthDay }
}

it('按本地时间九点滚动安排，发薪日遇短月提前至月末，不重复刚到点的提醒', () => {
  const now = new Date(2028, 0, 31, 9)
  const events = occurrences(31, [], now, 3)
  expect(events.map(event => event.at)).toEqual([
    new Date(2028, 1, 29, 9), new Date(2028, 2, 31, 9), new Date(2028, 3, 30, 9),
  ])
  expect(now).toEqual(new Date(2028, 0, 31, 9))
  expect(occurrences(30, [], new Date(2027, 1, 28, 8, 59), 1).map(event => event.at))
    .toEqual([new Date(2027, 1, 28, 9)])
})

it('按自然日提前十五天，覆盖跨年、闰日续保及三月初到期', () => {
  const rows = [policy('a', '01-01'), policy('b', '02-29'), policy('c', '03-01')]
  const events = occurrences(10, rows, new Date(2026, 11, 16), 15)
  expect(events.filter(event => event.kind === 'insurance').map(event => event.at)).toEqual([
    new Date(2026, 11, 17, 9), new Date(2027, 1, 13, 9), new Date(2027, 1, 14, 9),
    new Date(2027, 11, 17, 9), new Date(2028, 1, 14, 9), new Date(2028, 1, 15, 9),
  ])
  expect(events).toHaveLength(21)
})

it('同日同名保单和发薪提醒各自独立，列表顺序和起算时间变化时保留编号', () => {
  const rows = [policy('a', '01-01'), policy('b', '01-01')]
  const events = occurrences(17, rows, new Date(2026, 11, 1), 1)
  expect(new Set(events.map(event => event.id)).size).toBe(3)
  expect(occurrences(17, rows.reverse(), new Date(2026, 11, 8), 1)).toEqual(events)
})

it('生成本地时间循环日程，发薪和每份保单都附有提醒且重复导出保留 UID', () => {
  const rows = [policy('a', '01-01'), policy('b', '02-29'), policy('c', '03-15'), policy('d', '02-28')]
  const calendar = makeCalendar(30, rows, new Date(2027, 11, 31))
  expect(calendar).toMatch(/^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n/)
  expect(calendar.endsWith('END:VCALENDAR\r\n')).toBe(true)
  expect(calendar.match(/TRIGGER:PT0S/g)).toHaveLength(5)
  const ids = calendar.match(/^UID:.+/gm)
  expect(new Set(ids).size).toBe(5)
  expect(makeCalendar(30, rows, new Date(2028, 2, 1)).match(/^UID:.+/gm)).toEqual(ids)
  expect(calendar).toContain('DTSTART:20280130T090000\r\nRRULE:FREQ=MONTHLY;BYMONTHDAY=30,-1;BYSETPOS=1')
  expect(calendar).toContain('DTSTART:20281217T090000\r\nRRULE:FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=17')
  expect(calendar).toContain('DTSTART:20280214T090000\r\nRRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-16')
  expect(calendar).toContain('DTSTART:20280229T090000\r\nRRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1')
  expect(calendar).toContain('DTSTART:20280213T090000\r\nRRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=13')
  expect(makeCalendar(31, [], new Date(2027, 0, 31, 9)))
    .toContain('DTSTART:20270228T090000\r\nRRULE:FREQ=MONTHLY;BYMONTHDAY=-1')
})

it('日历按 UTF-8 字节折行，转义名称，禁止泄露保费和备注', () => {
  const name = '保险🌟'.repeat(20) + '\\,;\r\nEND:VEVENT'
  const row = { ...policy('alpha', '10-01'), name, note: '隐私', annualPremiumFen: 7654321 }
  const calendar = makeCalendar(10, [row], new Date(2026, 9, 1))
  expect(calendar).not.toMatch(/7654321|隐私/)
  expect(calendar.match(/^END:VEVENT/gm)).toHaveLength(2)
  expect(calendar.replaceAll('\r\n ', '')).toContain('保险🌟'.repeat(20) + '\\\\\\,\\;\\nEND:VEVENT')
  for (const line of calendar.split('\r\n')) {
    expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
  }
})
