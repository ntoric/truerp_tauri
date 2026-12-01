'use client'

import { useEffect, useState } from 'react'
import { ExternalLink, Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import { apiFetch } from '@/hooks/useAuth'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { StatusBadge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { notifyError, notifySuccess } from '@/lib/notify'

interface AppVersion {
  id: string
  version: string
  download_url: string
  release_notes: string
  is_published: boolean
  updated_at: string
}

interface VersionsResponse {
  versions: AppVersion[]
  live_id: string | null
}

type Draft = Pick<AppVersion, 'version' | 'download_url' | 'release_notes' | 'is_published'> & { id: string | null }

const emptyDraft: Draft = { id: null, version: '', download_url: '', release_notes: '', is_published: true }

const VERSION_RE = /^v?\d{1,6}\.\d{1,6}(\.\d{1,6})?(\+\d{1,9})?$/i

/** What's wrong with the draft, or null when it can be saved. */
function problem(d: Draft): string | null {
  if (!VERSION_RE.test(d.version.trim())) return 'Enter the version like 1.2.0 or 1.2.0+5'
  const link = d.download_url.trim()
  if (link && !/^https:\/\/[^/\s]+/i.test(link)) return 'The download link must be a full https:// address'
  return null
}

/** Releases of the TruERP Shop app, managed by super admins. */
export default function ShopAppVersionsCard() {
  const [versions, setVersions] = useState<AppVersion[]>([])
  const [liveId, setLiveId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [draftError, setDraftError] = useState('')
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState<AppVersion | null>(null)

  const request = async (path: string, init?: RequestInit) => {
    const res = await apiFetch(`/shop-app/versions${path}`, init)
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || 'Something went wrong')
    const { versions: list, live_id } = data as VersionsResponse
    setVersions(list ?? [])
    setLiveId(live_id ?? null)
  }

  const load = () => {
    setLoading(true)
    setFailed(false)
    request('')
      .catch(() => setFailed(true))
      .finally(() => setLoading(false))
  }

  useEffect(load, []) // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (path: string, method: string, body: unknown, done: string) => {
    setBusy(true)
    try {
      await request(path, { method, body: body ? JSON.stringify(body) : undefined })
      notifySuccess(done)
      return true
    } catch (e: unknown) {
      notifyError(e instanceof Error ? e.message : 'Something went wrong')
      return false
    } finally {
      setBusy(false)
    }
  }

  const save = async () => {
    if (!draft) return
    const issue = problem(draft)
    setDraftError(issue ?? '')
    if (issue) return
    const { id, ...body } = draft
    const ok = await run(id ? `/${id}` : '', id ? 'PUT' : 'POST', body, id ? 'Version updated' : 'Version added')
    if (ok) setDraft(null)
  }

  const open = (d: Draft) => {
    setDraftError('')
    setDraft(d)
  }

  const badge = (v: AppVersion) =>
    v.id === liveId ? (
      <StatusBadge tone="success">Offered to buyers</StatusBadge>
    ) : !v.is_published ? (
      <StatusBadge tone="neutral">Unpublished</StatusBadge>
    ) : !v.download_url ? (
      <StatusBadge tone="warning">No download link</StatusBadge>
    ) : (
      <StatusBadge tone="neutral">Older version</StatusBadge>
    )

  return (
    <Card className="mt-4">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div className="space-y-1.5">
          <CardTitle className="text-base">App versions</CardTitle>
          <CardDescription>
            Host the APK on your CDN and paste its link here. Phones on an older version are offered the newest
            published one.
          </CardDescription>
        </div>
        <Button size="sm" onClick={() => open(emptyDraft)}>
          <Plus className="mr-2 h-4 w-4" /> Add version
        </Button>
      </CardHeader>
      <CardContent className="table-scroll">
        {loading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : failed ? (
          <div className="flex flex-col items-center gap-3 py-6 text-sm text-muted-foreground">
            Couldn&apos;t load the app versions.
            <Button size="sm" variant="outline" onClick={load}>
              Try again
            </Button>
          </div>
        ) : versions.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No versions yet. The app doesn&apos;t offer updates until you add one.
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="pb-2 pr-4">Version</th>
                <th className="pb-2 pr-4">Download link</th>
                <th className="pb-2 pr-4">Status</th>
                <th className="pb-2 pr-4">Published</th>
                <th className="pb-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {versions.map((v) => (
                <tr key={v.id} className="border-b last:border-0">
                  <td className="py-3 pr-4">
                    <div className="font-medium">{v.version}</div>
                    <div className="text-xs text-muted-foreground">
                      {new Date(v.updated_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </div>
                  </td>
                  <td className="max-w-[280px] py-3 pr-4">
                    {v.download_url ? (
                      <a
                        href={v.download_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={v.download_url}
                        className="inline-flex max-w-full items-center gap-1.5 text-primary hover:underline"
                      >
                        <span className="truncate">{v.download_url}</span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                      </a>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="py-3 pr-4">{badge(v)}</td>
                  <td className="py-3 pr-4">
                    <Switch
                      checked={v.is_published}
                      disabled={busy}
                      aria-label={`Publish version ${v.version}`}
                      onCheckedChange={(on) =>
                        run(`/${v.id}`, 'PUT', { ...v, is_published: on }, on ? 'Version published' : 'Version unpublished')
                      }
                    />
                  </td>
                  <td className="py-3 text-right">
                    <div className="inline-flex gap-1">
                      <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => open(v)} aria-label={`Edit version ${v.version}`}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setRemoving(v)} aria-label={`Delete version ${v.version}`}>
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

      <Dialog open={draft !== null} onOpenChange={(o) => !o && !busy && setDraft(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{draft?.id ? 'Edit version' : 'Add version'}</DialogTitle>
            <DialogDescription>Use the same version the APK was built with.</DialogDescription>
          </DialogHeader>
          {draft && (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault()
                save()
              }}
            >
              <div className="space-y-2">
                <Label htmlFor="app-version">Version</Label>
                <Input
                  id="app-version"
                  placeholder="1.2.0"
                  maxLength={40}
                  value={draft.version}
                  onChange={(e) => setDraft({ ...draft, version: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="app-url">APK download link</Label>
                <Input
                  id="app-url"
                  inputMode="url"
                  placeholder="https://cdn.example.com/truerp-shop-1.2.0.apk"
                  maxLength={2000}
                  value={draft.download_url}
                  onChange={(e) => setDraft({ ...draft, download_url: e.target.value })}
                />
                <p className="text-xs text-muted-foreground">
                  Must download the APK directly. Left empty, the version isn&apos;t offered to buyers.
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="app-notes">What&apos;s new (optional)</Label>
                <Textarea
                  id="app-notes"
                  rows={3}
                  maxLength={2000}
                  value={draft.release_notes}
                  onChange={(e) => setDraft({ ...draft, release_notes: e.target.value })}
                />
              </div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <Label>Published</Label>
                  <p className="text-sm text-muted-foreground">Offer this version to buyers.</p>
                </div>
                <Switch checked={draft.is_published} onCheckedChange={(v) => setDraft({ ...draft, is_published: v })} />
              </div>
              {draftError && <p className="text-sm text-destructive">{draftError}</p>}
              <DialogFooter>
                <Button type="button" variant="outline" disabled={busy} onClick={() => setDraft(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Save version
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={`Delete version ${removing?.version ?? ''}?`}
        description="Phones that already installed it keep it. Others are offered the next newest published version, if it's newer than theirs."
        onConfirm={async () => {
          if (removing && (await run(`/${removing.id}`, 'DELETE', null, 'Version deleted'))) setRemoving(null)
        }}
      />
    </Card>
  )
}
