'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { apiFetch, useAuth } from '@/hooks/useAuth'
import {
  activeTaxFromResponse,
  getActiveTax,
  setActiveTax,
  type ActiveTax,
  type TaxSettingsResponse,
} from '@/lib/tax'

interface TaxContextType {
  /** Presentation + maths state for the business's regime. */
  tax: ActiveTax
  /** Full settings payload (null until loaded or when offline). */
  data: TaxSettingsResponse | null
  loading: boolean
  refresh: () => Promise<void>
  /** Apply a fresh settings response (e.g. right after saving). */
  apply: (res: TaxSettingsResponse) => void
}

const TaxContext = createContext<TaxContextType | undefined>(undefined)

export function TaxProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth()
  const [tax, setTax] = useState<ActiveTax>(() => getActiveTax())
  const [data, setData] = useState<TaxSettingsResponse | null>(null)
  const [loading, setLoading] = useState(true)

  const apply = useCallback((res: TaxSettingsResponse) => {
    const next = activeTaxFromResponse(res)
    setActiveTax(next)
    setTax(next)
    setData(res)
  }, [])

  const refresh = useCallback(async () => {
    if (!user) {
      setLoading(false)
      return
    }
    try {
      const res = await apiFetch('/tax/settings')
      if (res.ok) apply((await res.json()) as TaxSettingsResponse)
    } catch {
      // Offline: keep the cached regime so POS keeps billing correctly.
    } finally {
      setLoading(false)
    }
  }, [user, apply])

  useEffect(() => {
    if (authLoading) return
    setLoading(true)
    refresh()
  }, [authLoading, refresh])

  const value = useMemo(() => ({ tax, data, loading, refresh, apply }), [tax, data, loading, refresh, apply])
  return <TaxContext.Provider value={value}>{children}</TaxContext.Provider>
}

export function useTax(): TaxContextType {
  const ctx = useContext(TaxContext)
  if (!ctx) throw new Error('useTax must be used within a TaxProvider')
  return ctx
}
