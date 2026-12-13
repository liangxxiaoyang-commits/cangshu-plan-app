import { createContext, useContext } from 'react'

export const Privacy = createContext(true)

export function Money({ fen }: { fen: number }) {
  const hidden = useContext(Privacy)
  if (hidden) return <span aria-label="金额已隐藏">****</span>
  const digits = Math.abs(fen).toString().padStart(3, '0')
  const yuan = digits.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return <span>{fen < 0 ? '−' : ''}{yuan}.{digits.slice(-2)}</span>
}
