const encoder = new TextEncoder()
const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')

export async function hashPin(pin: string, salt = hex(crypto.getRandomValues(new Uint8Array(16)))) {
  if (!/^\d{4,6}$/.test(pin)) throw new Error('PIN 格式不正确')
  const key = await crypto.subtle.importKey('raw', encoder.encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations: 600_000,
  }, key, 256)
  return `pbkdf2-sha256$${salt}$${hex(new Uint8Array(bits))}`
}

export async function verifyPin(pin: string, stored: string) {
  const salt = stored.split('$')[1]
  return !!salt && await hashPin(pin, salt) === stored
}
