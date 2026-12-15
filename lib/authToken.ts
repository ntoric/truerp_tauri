import Cookies from 'js-cookie'

const TOKEN_KEY = 'token'

/** Read auth token. Prefer localStorage — cookies are unreliable on wails://. */
export function getAuthToken(): string | undefined {
  if (typeof window !== 'undefined') {
    try {
      const fromStorage = window.localStorage.getItem(TOKEN_KEY)
      if (fromStorage) return fromStorage
    } catch {
      // ignore quota / private mode
    }
  }
  return Cookies.get(TOKEN_KEY)
}

export function setAuthToken(token: string) {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(TOKEN_KEY, token)
    } catch {
      // ignore
    }
  }
  // Keep the cookie for as long as the token itself is valid.
  const times = tokenTimes(token)
  const expires = times ? new Date(times.exp * 1000) : 1
  Cookies.set(TOKEN_KEY, token, { expires })
}

export function clearAuthToken() {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(TOKEN_KEY)
      window.localStorage.removeItem('user')
    } catch {
      // ignore
    }
  }
  Cookies.remove(TOKEN_KEY)
}

/** Issued-at and expiry (unix seconds) read from a JWT, without verifying it. */
export function tokenTimes(token: string): { iat: number; exp: number } | null {
  try {
    const part = token.split('.')[1]
    if (!part) return null
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
    const payload = JSON.parse(atob(padded)) as { iat?: number; exp?: number }
    if (typeof payload.exp !== 'number') return null
    return { iat: typeof payload.iat === 'number' ? payload.iat : payload.exp - 86400, exp: payload.exp }
  } catch {
    return null
  }
}

/**
 * True once more than half of the token's lifetime has passed while it is
 * still valid — the window in which the client should renew it.
 */
export function tokenNeedsRefresh(token: string, nowMs = Date.now()): boolean {
  const times = tokenTimes(token)
  if (!times) return false
  const now = nowMs / 1000
  if (now >= times.exp) return false // already expired; refresh would be refused
  return now >= times.iat + (times.exp - times.iat) / 2
}
