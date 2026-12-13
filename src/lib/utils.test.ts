import { expect, it } from 'vitest'
import { cn } from '@/lib/utils'

it('组件样式支持按条件启用，并允许调用方覆盖同类 Tailwind 样式', () => {
  expect(cn('flex p-2', { hidden: false, 'items-center': true }, 'p-4'))
    .toBe('flex items-center p-4')
})
