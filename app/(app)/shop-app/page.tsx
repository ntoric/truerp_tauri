'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowDown, ArrowUp, Loader2, Save, Smartphone } from 'lucide-react'
import { apiFetch, useAuth } from '@/hooks/useAuth'
import DashboardLayout from '@/components/layout/DashboardLayout'
import BrandLoader from '@/components/BrandLoader'
import ShopAppVersionsCard from '@/components/ShopAppVersionsCard'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { StatusBadge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { isSuperAdmin } from '@/lib/roles'
import { notifyError, notifySuccess } from '@/lib/notify'

interface AppSettings {
  is_enabled: boolean
  allow_store_switch: boolean
  default_store_id: string | null
  unavailable_message: string
}

interface AppStore {
  store_id: string
  name: string
  code: string
  city: string
  is_active: boolean
  included: boolean
  shop_slug: string
  shop_name: string
  shop_enabled: boolean
}

/** Why an included store won't appear in the app, or null when it will. */
function blockReason(s: AppStore): string | null {
  if (!s.is_active) return 'Store is inactive'
  if (!s.shop_slug) return 'B2B shop not set up'
  if (!s.shop_enabled) return 'B2B shop is switched off'
  return null
}

export default function ShopAppAdminPage() {
  const { user, loading: authLoading } = useAuth()
  const [settings, setSettings] = useState<AppSettings>({
    is_enabled: false,
    allow_store_switch: false,
    default_store_id: null,
    unavailable_message: '',
  })
  const [stores, setStores] = useState<AppStore[]>([])
  /** Included store ids, in app order. */
  const [included, setIncluded] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const apply = (data: { settings: AppSettings; stores: AppStore[] }) => {
    setSettings(data.settings)
    setStores(data.stores)
    setIncluded(data.stores.filter((s) => s.included).map((s) => s.store_id))
  }

  useEffect(() => {
    if (authLoading) return
    if (!user || !isSuperAdmin(user.role)) {
      setLoading(false)
      return
    }
    apiFetch('/shop-app/settings')
      .then(async (res) => {
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || 'Failed to load')
        apply(data)
      })
      .catch((e: Error) => notifyError(e.message))
      .finally(() => setLoading(false))
  }, [authLoading, user])

  const byId = useMemo(() => new Map(stores.map((s) => [s.store_id, s])), [stores])
  const others = stores.filter((s) => !included.includes(s.store_id))
  const live = included.map((id) => byId.get(id)!).filter((s) => s && !blockReason(s))
  const defaultId = settings.default_store_id && included.includes(settings.default_store_id) ? settings.default_store_id : included[0] ?? null
  const defaultStore = defaultId ? byId.get(defaultId) : undefined
  const effectiveDefault = defaultStore && !blockReason(defaultStore) ? defaultStore : live[0]
  const visible = !settings.is_enabled ? [] : settings.allow_store_switch ? live : effectiveDefault ? [effectiveDefault] : []

  const toggle = (id: string, on: boolean) =>
    setIncluded((prev) => (on ? [...prev, id] : prev.filter((x) => x !== id)))
  const move = (id: string, delta: number) =>
    setIncluded((prev) => {
      const i = prev.indexOf(id)
      const j = i + delta
      if (i < 0 || j < 0 || j >= prev.length) return prev
      const next = [...prev]
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })

  const save = async () => {
    if (settings.is_enabled && included.length === 0) {
      notifyError('Add at least one store before enabling the app')
      return
    }
    setSaving(true)
    try {
      const res = await apiFetch('/shop-app/settings', {
        method: 'PUT',
        body: JSON.stringify({ ...settings, default_store_id: defaultId, store_ids: included }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to save')
      apply(data)
      notifySuccess('Shop app settings saved')
    } catch (e: unknown) {
      notifyError(e instanceof Error ? e.message : 'Failed to save')
    } finally {
      setSaving(false)
    }
  }

  if (authLoading || loading) {
    return (
      <DashboardLayout>
        <div className="flex justify-center py-20">
          <BrandLoader />
        </div>
      </DashboardLayout>
    )
  }

  if (!user || !isSuperAdmin(user.role)) {
    return (
      <DashboardLayout>
        <Card className="max-w-lg">
          <CardHeader>
            <CardTitle>Access denied</CardTitle>
            <CardDescription>Only Super Admins can configure the shop app.</CardDescription>
          </CardHeader>
        </Card>
      </DashboardLayout>
    )
  }

  const row = (s: AppStore, idx: number | null) => {
    const isIncluded = idx !== null
    const reason = blockReason(s)
    const isDefault = isIncluded && s.store_id === defaultId
    return (
      <tr key={s.store_id} className="border-b last:border-0">
        <td className="py-3 pr-3">
          <Checkbox
            checked={isIncluded}
            onCheckedChange={(v) => toggle(s.store_id, v === true)}
            aria-label={`Show ${s.name} in the app`}
          />
        </td>
        <td className="py-3 pr-4">
          <div className="font-medium">{s.name}</div>
          <div className="text-xs text-muted-foreground">
            {[s.code, s.city].filter(Boolean).join(' · ')}
          </div>
        </td>
        <td className="py-3 pr-4">
          {s.shop_slug ? (
            <div>
              <div>{s.shop_name}</div>
              <div className="text-xs text-muted-foreground">/{s.shop_slug}/shop</div>
            </div>
          ) : (
            <span className="text-muted-foreground">—</span>
          )}
        </td>
        <td className="py-3 pr-4">
          {!isIncluded ? (
            <StatusBadge tone="neutral">Not in app</StatusBadge>
          ) : reason ? (
            <StatusBadge tone="warning">{reason}</StatusBadge>
          ) : (
            <StatusBadge tone="success">Live in app</StatusBadge>
          )}
        </td>
        <td className="py-3 pr-4">
          {isIncluded && (
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="radio"
                name="default-store"
                className="accent-primary"
                checked={isDefault}
                onChange={() => setSettings({ ...settings, default_store_id: s.store_id })}
              />
              Default
            </label>
          )}
        </td>
        <td className="py-3 text-right">
          {isIncluded && (
            <div className="inline-flex gap-1">
              <Button size="icon" variant="ghost" className="h-8 w-8" disabled={idx === 0} onClick={() => move(s.store_id, -1)} aria-label="Move up">
                <ArrowUp className="h-4 w-4" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8"
                disabled={idx === included.length - 1}
                onClick={() => move(s.store_id, 1)}
                aria-label="Move down"
              >
                <ArrowDown className="h-4 w-4" />
              </Button>
            </div>
          )}
        </td>
      </tr>
    )
  }

  return (
    <DashboardLayout>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="app-page-title">Shop App</h1>
          <p className="text-sm text-muted-foreground">
            Choose which stores buyers can order from in the TruERP Shop mobile app.
          </p>
        </div>
        <Button onClick={save} disabled={saving}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          Save settings
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">App access</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <Label>Enable the shop app</Label>
                <p className="text-sm text-muted-foreground">When off, the app shows the message below instead of a shop.</p>
              </div>
              <Switch checked={settings.is_enabled} onCheckedChange={(v) => setSettings({ ...settings, is_enabled: v })} />
            </div>
            <div className="flex items-center justify-between gap-4">
              <div>
                <Label>Allow switching between stores</Label>
                <p className="text-sm text-muted-foreground">
                  Buyers can switch between every live store below. When off, the app opens only the default store and
                  shows no store switcher.
                </p>
              </div>
              <Switch
                checked={settings.allow_store_switch}
                onCheckedChange={(v) => setSettings({ ...settings, allow_store_switch: v })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="unavailable">Message when the app is off</Label>
              <Textarea
                id="unavailable"
                rows={2}
                maxLength={500}
                value={settings.unavailable_message}
                placeholder="Ordering in the app is not available right now. Please check back later."
                onChange={(e) => setSettings({ ...settings, unavailable_message: e.target.value })}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Smartphone className="h-4 w-4" /> What buyers will see
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {!settings.is_enabled ? (
              <p className="text-muted-foreground">The app is off. Buyers see your message.</p>
            ) : visible.length === 0 ? (
              <p className="text-amber-600">
                No store is live. Include a store whose B2B shop is switched on, or buyers will see your message.
              </p>
            ) : (
              <>
                <ul className="space-y-1">
                  {visible.map((s) => (
                    <li key={s.store_id} className="flex items-center justify-between gap-2">
                      <span className="font-medium">{s.shop_name || s.name}</span>
                      {s.store_id === effectiveDefault?.store_id && <StatusBadge tone="brand">Opens first</StatusBadge>}
                    </li>
                  ))}
                </ul>
                <p className="text-muted-foreground">
                  {visible.length > 1 ? 'Buyers can switch between these stores.' : 'No store switcher is shown.'}
                </p>
              </>
            )}
            <p className="pt-2 text-xs text-muted-foreground">
              Shop settings, catalogue and prices come from each store&apos;s{' '}
              <Link href="/b2b-shop" className="underline">
                B2B Shop Manager
              </Link>
              . Saved changes reach buyers the next time they open the app.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader>
          <CardTitle className="text-base">Stores in the app</CardTitle>
          <CardDescription>Tick the stores to offer and order them as buyers should see them.</CardDescription>
        </CardHeader>
        <CardContent className="table-scroll">
          {stores.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No stores yet. Create one under Security → Stores.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="w-10 pb-2 pr-3" />
                  <th className="pb-2 pr-4">Store</th>
                  <th className="pb-2 pr-4">B2B shop</th>
                  <th className="pb-2 pr-4">Status</th>
                  <th className="pb-2 pr-4">Opens first</th>
                  <th className="pb-2 text-right">Order</th>
                </tr>
              </thead>
              <tbody>
                {included.map((id, i) => byId.get(id) && row(byId.get(id)!, i))}
                {others.map((s) => row(s, null))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      <ShopAppVersionsCard />
    </DashboardLayout>
  )
}
