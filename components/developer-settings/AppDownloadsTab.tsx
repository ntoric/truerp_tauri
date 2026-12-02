'use client'

import { useEffect, useState } from 'react'
import { ExternalLink, FlaskConical, Loader2, Pencil, Plus, Save, Smartphone, Trash2 } from 'lucide-react'
import { apiFetch } from '@/hooks/useAuth'
import BrandLoader from '@/components/BrandLoader'
import { StatusBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { APPS, AppId, DEFAULT_SUBTITLE, DEFAULT_TITLE, DEFAULT_UNAVAILABLE, PLATFORMS, PlatformId, PublicRelease } from '@/lib/appDownloads'
import { notifyError, notifySuccess } from '@/lib/notify'

interface PageSettings {
  is_enabled: boolean
  title: string
  subtitle: string
  unavailable_message: string
}

interface UpdateSettings {
  update_check_enabled: boolean
  update_check_url: string
  update_min_version: string
}

interface OfferedUpdate {
  version: string
  download_url: string
  release_notes: string
  min_version?: string
}

const MANIFEST_EXAMPLE = `{
  "version": "1.4.0+12",
  "download_url": "https://cdn.example.com/truerp-1.4.0.apk",
  "release_notes": "Faster billing and bug fixes",
  "min_version": "1.2.0"
}`

interface Release extends PublicRelease {
  is_published: boolean
  updated_at: string
}

interface AdminDownloads {
  settings: PageSettings & Partial<UpdateSettings>
  releases: Release[]
  live_ids: string[]
}

type Draft = Omit<Release, 'id' | 'updated_at'> & { id: string | null }

const emptyDraft: Draft = {
  id: null,
  app: 'truerp',
  platform: 'windows',
  variant: '',
  version: '',
  download_url: '',
  file_size: '',
  requirements: '',
  release_notes: '',
  is_published: true,
}

const VERSION_RE = /^v?\d{1,6}\.\d{1,6}(\.\d{1,6})?(\+\d{1,9})?$/i

/** What's wrong with the draft, or null when it can be saved. */
function problem(d: Draft): string | null {
  if (!VERSION_RE.test(d.version.trim())) return 'Enter the version like 1.2.0 or 1.2.0+5'
  if (!/^https:\/\/[^/\s]+/i.test(d.download_url.trim())) return 'The download link must be a full https:// address'
  return null
}

const appName = (id: AppId) => APPS.find((a) => a.id === id)?.name ?? id
const platformName = (id: PlatformId) => PLATFORMS.find((p) => p.id === id)?.name ?? id
const releaseName = (r: Release) =>
  `${appName(r.app)} ${r.version} for ${platformName(r.platform)}${r.variant ? ` (${r.variant})` : ''}`

/** Super admin configuration of the public /downloads page. */
/** A Developer Settings tab: the page around it admits only super admins. */
export default function AppDownloadsTab() {
  const [data, setData] = useState<AdminDownloads | null>(null)
  const [settings, setSettings] = useState<PageSettings | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [draftError, setDraftError] = useState('')
  const [removing, setRemoving] = useState<Release | null>(null)
  const [update, setUpdate] = useState<UpdateSettings | null>(null)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<Record<string, OfferedUpdate | null> | null>(null)

  const request = async (path: string, init?: RequestInit) => {
    const res = await apiFetch(`/admin/downloads${path}`, init)
    const body = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(body.error || 'Something went wrong')
    setData(body)
    return body as AdminDownloads
  }

  const load = () => {
    setFailed(false)
    request('')
      .then((d) => {
        setSettings(d.settings)
        setUpdate({
          update_check_enabled: !!d.settings.update_check_enabled,
          update_check_url: d.settings.update_check_url ?? '',
          update_min_version: d.settings.update_min_version ?? '',
        })
      })
      .catch(() => setFailed(true))
  }

  useEffect(() => {
    load()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Release changes leave unsaved page settings alone.
  const run = async (path: string, method: string, body: unknown, done: string): Promise<AdminDownloads | null> => {
    setBusy(true)
    try {
      const next = await request(path, { method, body: body ? JSON.stringify(body) : undefined })
      notifySuccess(done)
      return next
    } catch (e: unknown) {
      notifyError(e instanceof Error ? e.message : 'Something went wrong')
      return null
    } finally {
      setBusy(false)
    }
  }

  const saveSettings = async () => {
    const next = await run('/settings', 'PUT', settings, 'Downloads page settings saved')
    if (next) setSettings(next.settings)
  }

  const updateProblem = (u: UpdateSettings): string | null => {
    const link = u.update_check_url.trim()
    if (link && !/^https:\/\/[^/\s]+/i.test(link)) return 'The update URL must be a full https:// address'
    const min = u.update_min_version.trim()
    if (min && !VERSION_RE.test(min)) return 'Enter the minimum version like 1.2.0 or 1.2.0+5'
    return null
  }

  const saveUpdate = async () => {
    if (!update) return
    const issue = updateProblem(update)
    if (issue) return notifyError(issue)
    const next = await run('/update-check', 'PUT', update, 'App update settings saved')
    if (next) {
      setUpdate({
        update_check_enabled: !!next.settings.update_check_enabled,
        update_check_url: next.settings.update_check_url ?? '',
        update_min_version: next.settings.update_min_version ?? '',
      })
    }
  }

  // Doesn't touch `data`: the test endpoint answers with results, not the page.
  const testUpdate = async () => {
    if (!update) return
    const issue = updateProblem(update)
    if (issue) return notifyError(issue)
    setTesting(true)
    setTestResult(null)
    try {
      const res = await apiFetch('/admin/downloads/update-check/test', { method: 'POST', body: JSON.stringify(update) })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error || 'The update check failed')
      setTestResult(body.results ?? {})
    } catch (e: unknown) {
      notifyError(e instanceof Error ? e.message : 'The update check failed')
    } finally {
      setTesting(false)
    }
  }

  const saveDraft = async () => {
    if (!draft) return
    const issue = problem(draft)
    setDraftError(issue ?? '')
    if (issue) return
    const { id, ...body } = draft
    const path = id ? `/releases/${id}` : '/releases'
    if (await run(path, id ? 'PUT' : 'POST', body, id ? 'Release updated' : 'Release added')) setDraft(null)
  }

  const open = (d: Draft) => {
    setDraftError('')
    setDraft(d)
  }

  if (failed) {
    return (
      <div className="flex flex-col items-center gap-3 py-20 text-sm text-muted-foreground">
        Couldn&apos;t load the app downloads.
        <Button size="sm" variant="outline" onClick={load}>
          Try again
        </Button>
      </div>
    )
  }

  if (!data || !settings || !update) {
    return (
      <div className="flex justify-center py-20">
        <BrandLoader />
      </div>
    )
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-heading">App Downloads</h2>
          <p className="text-sm text-muted-foreground">
            Publish the mobile and desktop apps on the public Downloads page. Visitors don&apos;t need to sign in.
          </p>
        </div>
        <Button variant="outline" asChild>
          <a href="/downloads" target="_blank" rel="noopener noreferrer">
            <ExternalLink className="mr-2 h-4 w-4" /> View page
          </a>
        </Button>
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
          <CardTitle className="text-base">Page settings</CardTitle>
          <Button size="sm" onClick={saveSettings} disabled={busy}>
            <Save className="mr-2 h-4 w-4" /> Save settings
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <Label htmlFor="dl-enabled">Show the Downloads page</Label>
              <p className="text-sm text-muted-foreground">
                When off, the home page hides its links and the page shows the message below.
              </p>
            </div>
            <Switch
              id="dl-enabled"
              checked={settings.is_enabled}
              onCheckedChange={(v) => setSettings({ ...settings, is_enabled: v })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="dl-title">Heading</Label>
            <Input
              id="dl-title"
              maxLength={120}
              placeholder={DEFAULT_TITLE}
              value={settings.title}
              onChange={(e) => setSettings({ ...settings, title: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="dl-subtitle">Introduction</Label>
            <Textarea
              id="dl-subtitle"
              rows={2}
              maxLength={500}
              placeholder={DEFAULT_SUBTITLE}
              value={settings.subtitle}
              onChange={(e) => setSettings({ ...settings, subtitle: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="dl-message">Message when the page is off</Label>
            <Textarea
              id="dl-message"
              rows={2}
              maxLength={500}
              placeholder={DEFAULT_UNAVAILABLE}
              value={settings.unavailable_message}
              onChange={(e) => setSettings({ ...settings, unavailable_message: e.target.value })}
            />
          </div>
        </CardContent>
      </Card>

      <Card className="mt-4">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
          <div className="space-y-1.5">
            <CardTitle className="flex items-center gap-2 text-base">
              <Smartphone className="h-4 w-4" /> Mobile app updates
            </CardTitle>
            <CardDescription>
              The TruERP mobile app checks for a newer version when it opens and shows a popup with a download button.
              Store builds (Play Store, App Store) don&apos;t include this check.
            </CardDescription>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={testUpdate} disabled={busy || testing}>
              {testing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FlaskConical className="mr-2 h-4 w-4" />}
              Test
            </Button>
            <Button size="sm" onClick={saveUpdate} disabled={busy}>
              <Save className="mr-2 h-4 w-4" /> Save
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <Label htmlFor="upd-enabled">Check for updates</Label>
              <p className="text-sm text-muted-foreground">When off, the app never offers an update.</p>
            </div>
            <Switch
              id="upd-enabled"
              checked={update.update_check_enabled}
              onCheckedChange={(v) => setUpdate({ ...update, update_check_enabled: v })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="upd-url">Update check URL (optional)</Label>
            <Input
              id="upd-url"
              inputMode="url"
              maxLength={2000}
              placeholder="https://cdn.example.com/truerp/latest.json"
              value={update.update_check_url}
              onChange={(e) => setUpdate({ ...update, update_check_url: e.target.value })}
            />
            <p className="text-xs text-muted-foreground">
              A JSON file like the example below. You can also use one entry per platform:{' '}
              <code>{'{"android": {…}, "ios": {…}}'}</code>. Leave it empty to offer the newest published TruERP release
              from the list below.
            </p>
            <pre className="overflow-x-auto rounded-md bg-muted px-3 py-2 text-xs">{MANIFEST_EXAMPLE}</pre>
          </div>
          <div className="space-y-2">
            <Label htmlFor="upd-min">Minimum supported version (optional)</Label>
            <Input
              id="upd-min"
              placeholder="1.2.0"
              maxLength={40}
              value={update.update_min_version}
              onChange={(e) => setUpdate({ ...update, update_min_version: e.target.value })}
            />
            <p className="text-xs text-muted-foreground">
              Older versions must update: the popup can&apos;t be dismissed. A <code>min_version</code> in the file can
              raise this, but not lower it.
            </p>
          </div>
          {testResult && (
            <div className="space-y-1 rounded-md border p-3 text-sm">
              <p className="font-medium">The app would be offered:</p>
              {(['android', 'ios'] as const).map((p) => {
                const r = testResult[p]
                return (
                  <p key={p} className="text-muted-foreground">
                    <span className="font-medium text-foreground">{p === 'android' ? 'Android' : 'iOS'}:</span>{' '}
                    {r ? (
                      <>
                        version {r.version}
                        {r.min_version ? ` (required below ${r.min_version})` : ''} —{' '}
                        <a href={r.download_url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                          download link
                        </a>
                      </>
                    ) : (
                      'nothing'
                    )}
                  </p>
                )
              })}
              {!update.update_check_enabled && (
                <p className="text-xs text-amber-600 dark:text-amber-400">Checks are switched off, so the app sees none of this yet.</p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="mt-4">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
          <div className="space-y-1.5">
            <CardTitle className="text-base">Releases</CardTitle>
            <CardDescription>
              Host the file on your CDN, or use its store page, and paste the link. Visitors get the newest published
              version for each platform and variant.
            </CardDescription>
          </div>
          <Button size="sm" onClick={() => open(emptyDraft)}>
            <Plus className="mr-2 h-4 w-4" /> Add release
          </Button>
        </CardHeader>
        <CardContent className="table-scroll">
          {data.releases.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No releases yet. Add one to offer it for download.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="pb-2 pr-4">App</th>
                  <th className="pb-2 pr-4">Platform</th>
                  <th className="pb-2 pr-4">Version</th>
                  <th className="pb-2 pr-4">Download link</th>
                  <th className="pb-2 pr-4">Status</th>
                  <th className="pb-2 pr-4">Published</th>
                  <th className="pb-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.releases.map((r) => (
                  <tr key={r.id} className="border-b last:border-0">
                    <td className="py-3 pr-4 font-medium">{appName(r.app)}</td>
                    <td className="py-3 pr-4">
                      <div>{platformName(r.platform)}</div>
                      <div className="text-xs text-muted-foreground">{r.variant}</div>
                    </td>
                    <td className="py-3 pr-4">
                      <div>{r.version}</div>
                      <div className="text-xs text-muted-foreground">
                        {new Date(r.updated_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </div>
                    </td>
                    <td className="max-w-[240px] py-3 pr-4">
                      <a
                        href={r.download_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={r.download_url}
                        className="inline-flex max-w-full items-center gap-1.5 text-primary hover:underline"
                      >
                        <span className="truncate">{r.download_url}</span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                      </a>
                    </td>
                    <td className="py-3 pr-4">
                      {!r.is_published ? (
                        <StatusBadge tone="neutral">Unpublished</StatusBadge>
                      ) : !data.live_ids.includes(r.id) ? (
                        <StatusBadge tone="neutral">Older version</StatusBadge>
                      ) : data.settings.is_enabled ? (
                        <StatusBadge tone="success">Live</StatusBadge>
                      ) : (
                        <StatusBadge tone="warning">Page is off</StatusBadge>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      <Switch
                        checked={r.is_published}
                        disabled={busy}
                        aria-label={`Publish ${releaseName(r)}`}
                        onCheckedChange={(on) =>
                          run(`/releases/${r.id}`, 'PUT', { ...r, is_published: on }, on ? 'Release published' : 'Release unpublished')
                        }
                      />
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex gap-1">
                        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => open(r)} aria-label={`Edit ${releaseName(r)}`}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setRemoving(r)} aria-label={`Delete ${releaseName(r)}`}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      <Dialog open={draft !== null} onOpenChange={(o) => !o && !busy && setDraft(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{draft?.id ? 'Edit release' : 'Add release'}</DialogTitle>
            <DialogDescription>Published releases appear on the public Downloads page.</DialogDescription>
          </DialogHeader>
          {draft && (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault()
                saveDraft()
              }}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="rel-app">App</Label>
                  <Select value={draft.app} onValueChange={(v) => setDraft({ ...draft, app: v as AppId })}>
                    <SelectTrigger id="rel-app">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {APPS.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="rel-platform">Platform</Label>
                  <Select value={draft.platform} onValueChange={(v) => setDraft({ ...draft, platform: v as PlatformId })}>
                    <SelectTrigger id="rel-platform">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PLATFORMS.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="rel-version">Version</Label>
                  <Input id="rel-version" placeholder="1.2.0" maxLength={40} value={draft.version} onChange={(e) => setDraft({ ...draft, version: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="rel-variant">Variant (optional)</Label>
                  <Input id="rel-variant" placeholder="Apple silicon" maxLength={40} value={draft.variant} onChange={(e) => setDraft({ ...draft, variant: e.target.value })} />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="rel-url">Download link</Label>
                <Input
                  id="rel-url"
                  inputMode="url"
                  placeholder="https://cdn.example.com/truerp-1.2.0-setup.exe"
                  maxLength={2000}
                  value={draft.download_url}
                  onChange={(e) => setDraft({ ...draft, download_url: e.target.value })}
                />
                <p className="text-xs text-muted-foreground">
                  A direct link to the file, or its Google Play, App Store or Microsoft Store page. It must open without a login.
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="rel-size">File size (optional)</Label>
                  <Input id="rel-size" placeholder="48 MB" maxLength={20} value={draft.file_size} onChange={(e) => setDraft({ ...draft, file_size: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="rel-req">Requirements (optional)</Label>
                  <Input id="rel-req" placeholder="Windows 10 or later" maxLength={100} value={draft.requirements} onChange={(e) => setDraft({ ...draft, requirements: e.target.value })} />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="rel-notes">What&apos;s new (optional)</Label>
                <Textarea id="rel-notes" rows={3} maxLength={2000} value={draft.release_notes} onChange={(e) => setDraft({ ...draft, release_notes: e.target.value })} />
              </div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <Label htmlFor="rel-published">Published</Label>
                  <p className="text-sm text-muted-foreground">Offer this release on the Downloads page.</p>
                </div>
                <Switch id="rel-published" checked={draft.is_published} onCheckedChange={(v) => setDraft({ ...draft, is_published: v })} />
              </div>
              {draftError && <p className="text-sm text-destructive">{draftError}</p>}
              <DialogFooter>
                <Button type="button" variant="outline" disabled={busy} onClick={() => setDraft(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Save release
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={removing ? `Delete ${releaseName(removing)}?` : ''}
        description="Visitors are offered the next newest published version, if there is one. The hosted file isn't deleted."
        onConfirm={async () => {
          if (removing && (await run(`/releases/${removing.id}`, 'DELETE', null, 'Release deleted'))) setRemoving(null)
        }}
      />
    </>
  )
}
