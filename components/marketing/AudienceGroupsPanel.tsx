'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Allow from '@/components/Allow'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Layers, Loader2, MoreHorizontal, Pencil, Plus, Search, Shuffle, Star, Trash2, UserPlus, Users } from 'lucide-react'
import { apiFetch } from '@/hooks/useAuth'
import { useConfirmDialog } from '@/hooks/useConfirmDialog'
import { notifyError, notifySuccess } from '@/lib/notify'
import { marketingApi, type AudienceGroup, type AudienceGroupsResponse } from '@/lib/marketing'

interface PartyLite {
  id: string
  name: string
  phone: string
  email: string
  party_type: string
  category: string
}

const errMsg = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback)

/**
 * Marketing → Audience: non-overlapping batches of parties that campaigns can
 * target, plus the store's "always include" list (parties that get every
 * campaign and are therefore never in a batch).
 */
export default function AudienceGroupsPanel() {
  const { confirm, confirmDialog } = useConfirmDialog()
  const [data, setData] = useState<AudienceGroupsResponse | null>(null)
  const [parties, setParties] = useState<PartyLite[]>([])
  const [categories, setCategories] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedId, setSelectedId] = useState<string>('')
  const [busy, setBusy] = useState<string | null>(null)

  const [memberSearch, setMemberSearch] = useState('')
  const [checked, setChecked] = useState<string[]>([])

  // Dialogs
  const [groupDialog, setGroupDialog] = useState<{
    id?: string
    name: string
    description: string
    /** New batch only: fill it with this many parties in no group ('' = start empty). */
    fill: string
    party_type: 'customer' | 'all'
    category: string
  } | null>(null)
  const newGroupDialog = () => setGroupDialog({ name: '', description: '', fill: '', party_type: 'customer', category: '' })
  const [splitOpen, setSplitOpen] = useState(false)
  const [split, setSplit] = useState({
    by: 'count' as 'count' | 'size',
    count: '2',
    batch_size: '50',
    name_prefix: 'Batch',
    party_type: 'customer' as 'customer' | 'all',
    category: '',
    include_assigned: false,
  })
  const [addOpen, setAddOpen] = useState(false)
  const [addSearch, setAddSearch] = useState('')
  const [addPicked, setAddPicked] = useState<string[]>([])

  const load = useCallback(async () => {
    try {
      const res = await marketingApi.audienceGroups()
      setData(res)
      setSelectedId((cur) => (cur && (cur === res.always.id || res.groups.some((g) => g.id === cur)) ? cur : res.always.id))
    } catch (e) {
      notifyError(errMsg(e, 'Failed to load audience groups'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
    apiFetch('/parties?page=1&per_page=0')
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (!body) return
        setParties(body.parties ?? [])
        setCategories(body.categories ?? [])
      })
      .catch(() => undefined)
  }, [load])

  useEffect(() => {
    setChecked([])
    setMemberSearch('')
  }, [selectedId])

  const groupsById = useMemo(() => {
    const m: Record<string, AudienceGroup> = {}
    if (data) {
      m[data.always.id] = data.always
      data.groups.forEach((g) => (m[g.id] = g))
    }
    return m
  }, [data])

  const selected = groupsById[selectedId]
  const isAlways = selected?.kind === 'always'
  const groupOf = (partyId: string) => groupsById[data?.assignments[partyId] ?? '']

  const match = (p: PartyLite, q: string) => !q || [p.name, p.phone, p.email].some((s) => (s || '').toLowerCase().includes(q))

  const members = useMemo(() => {
    if (!data || !selectedId) return []
    const q = memberSearch.trim().toLowerCase()
    return parties.filter((p) => data.assignments[p.id] === selectedId && match(p, q))
  }, [data, parties, selectedId, memberSearch])

  const candidates = useMemo(() => {
    if (!data) return []
    const q = addSearch.trim().toLowerCase()
    return parties.filter((p) => data.assignments[p.id] !== selectedId && match(p, q)).slice(0, 300)
  }, [data, parties, selectedId, addSearch])

  // ---------------------------------------------------------------------------

  const saveGroup = async () => {
    if (!groupDialog) return
    const name = groupDialog.name.trim()
    if (!name) return notifyError('Enter a group name')
    setBusy('group')
    try {
      if (groupDialog.id) {
        await marketingApi.updateGroup(groupDialog.id, name, groupDialog.description)
        notifySuccess('Group renamed')
      } else {
        const fill = groupDialog.fill.trim() ? Number(groupDialog.fill) : 0
        if (!Number.isInteger(fill) || fill < 0) return notifyError('Number of parties must be a whole number')
        const res = await marketingApi.createGroup(
          name,
          groupDialog.description,
          fill ? { count: fill, party_type: groupDialog.party_type, category: groupDialog.category } : undefined,
        )
        setSelectedId(res.group.id)
        if (!fill) notifySuccess('Batch created. Add parties to it.')
        else if (res.added < fill) notifySuccess(`Batch created with ${res.added} parties (only ${res.added} were not in a group)`)
        else notifySuccess(`Batch created with ${res.added} parties`)
      }
      setGroupDialog(null)
      load()
    } catch (e) {
      notifyError(errMsg(e, 'Failed to save group'))
    } finally {
      setBusy(null)
    }
  }

  const deleteGroup = async (g: AudienceGroup) => {
    const ok = await confirm({
      title: `Delete "${g.name}"?`,
      description: `Its ${g.member_count} ${g.member_count === 1 ? 'party moves' : 'parties move'} to "not in any batch". Parties and past campaigns are not affected.`,
      variant: 'destructive',
      confirmLabel: 'Delete',
    })
    if (!ok) return
    setBusy(g.id)
    try {
      await marketingApi.deleteGroup(g.id)
      notifySuccess('Group deleted')
      load()
    } catch (e) {
      notifyError(errMsg(e, 'Failed to delete group'))
    } finally {
      setBusy(null)
    }
  }

  const runSplit = async () => {
    const count = Number(split.count)
    const size = Number(split.batch_size)
    if (split.by === 'count' && (!Number.isInteger(count) || count < 2 || count > 100)) return notifyError('Number of batches must be between 2 and 100')
    if (split.by === 'size' && (!Number.isInteger(size) || size < 1)) return notifyError('Parties per batch must be at least 1')
    setBusy('split')
    try {
      const res = await marketingApi.splitAudience({
        ...(split.by === 'size' ? { batch_size: size } : { count }),
        name_prefix: split.name_prefix,
        party_type: split.party_type,
        category: split.category,
        include_assigned: split.include_assigned,
      })
      notifySuccess(`${res.assigned} parties split into ${res.groups.length} batches`)
      setSplitOpen(false)
      if (res.groups[0]) setSelectedId(res.groups[0].id)
      load()
    } catch (e) {
      notifyError(errMsg(e, 'Failed to split the audience'))
    } finally {
      setBusy(null)
    }
  }

  const distribute = async () => {
    setBusy('distribute')
    try {
      const res = await marketingApi.distributeAudience()
      notifySuccess(res.assigned ? `${res.assigned} customers added to the smallest batches` : 'Every customer is already in a group')
      load()
    } catch (e) {
      notifyError(errMsg(e, 'Failed to assign customers'))
    } finally {
      setBusy(null)
    }
  }

  const addMembers = async () => {
    if (!selected || addPicked.length === 0) return
    setBusy('add')
    try {
      const res = await marketingApi.addGroupMembers(selected.id, addPicked)
      const parts = [`${res.added + res.moved} added to ${selected.name}`]
      if (res.moved) parts.push(`${res.moved} moved from ${isAlways ? 'their batch' : 'another batch'}`)
      if (res.skipped_always_include) parts.push(`${res.skipped_always_include} skipped (on the always-include list)`)
      notifySuccess(parts.join(' · '))
      setAddOpen(false)
      setAddPicked([])
      setAddSearch('')
      load()
    } catch (e) {
      notifyError(errMsg(e, 'Failed to add parties'))
    } finally {
      setBusy(null)
    }
  }

  const removeMembers = async () => {
    if (!selected || checked.length === 0) return
    setBusy('remove')
    try {
      const res = await marketingApi.removeGroupMembers(selected.id, checked)
      notifySuccess(`${res.removed} removed from ${selected.name}`)
      setChecked([])
      load()
    } catch (e) {
      notifyError(errMsg(e, 'Failed to remove parties'))
    } finally {
      setBusy(null)
    }
  }

  // ---------------------------------------------------------------------------

  if (loading) {
    return (
      <div className="flex justify-center py-10">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    )
  }
  if (!data) return null

  const groupRow = (g: AudienceGroup) => {
    const active = g.id === selectedId
    return (
      <button
        key={g.id}
        type="button"
        onClick={() => setSelectedId(g.id)}
        className={`flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors ${
          active ? 'bg-primary/10 font-medium text-primary' : 'hover:bg-muted/60'
        }`}
      >
        {g.kind === 'always' ? <Star className="h-4 w-4 shrink-0 text-amber-500" /> : <Layers className="h-4 w-4 shrink-0 text-muted-foreground" />}
        <span className="min-w-0 flex-1 truncate">{g.name}</span>
        <span className="text-xs tabular-nums text-muted-foreground">{g.member_count}</span>
      </button>
    )
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="space-y-3 pt-5">
          <div className="flex flex-wrap items-start gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-500/10">
              <Users className="h-5 w-5 text-indigo-600" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="font-semibold">Audience groups</div>
              <p className="text-sm text-muted-foreground">
                Split customers into batches and send each campaign to one batch, e.g. Batch 1 on Monday and Batch 2 on Thursday, or one
                batch a day through the month with a daily repeating campaign. A party is in only one batch, so nobody gets the same
                promotion twice. Parties on the <b>Always include</b> list get every campaign and are kept out of batches.
              </p>
            </div>
            <Allow any="marketing.send">
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={newGroupDialog}>
                  <Plus className="mr-1.5 h-4 w-4" /> New batch
                </Button>
                <Button onClick={() => setSplitOpen(true)}>
                  <Shuffle className="mr-1.5 h-4 w-4" /> Split into batches
                </Button>
              </div>
            </Allow>
          </div>
          {data.unassigned_customers > 0 && data.groups.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
              <span className="flex-1">
                <b>{data.unassigned_customers}</b> {data.unassigned_customers === 1 ? 'customer is' : 'customers are'} not in any batch (e.g.
                added after the last split) and won&apos;t get batch campaigns.
              </span>
              <Allow any="marketing.send">
                <Button size="sm" variant="outline" onClick={distribute} disabled={busy === 'distribute'}>
                  {busy === 'distribute' && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                  Add them to the smallest batches
                </Button>
              </Allow>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-[260px_1fr]">
        <Card>
          <CardContent className="space-y-1 p-2">
            {groupRow(data.always)}
            <div className="px-3 pb-1 pt-3 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Batches</div>
            {data.groups.length === 0 ? (
              <p className="px-3 py-2 text-sm text-muted-foreground">No batches yet. Use “Split into batches” to create them.</p>
            ) : (
              data.groups.map(groupRow)
            )}
          </CardContent>
        </Card>

        {selected && (
          <Card>
            <CardContent className="space-y-3 pt-5">
              <div className="flex flex-wrap items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 font-semibold">
                    {isAlways && <Star className="h-4 w-4 text-amber-500" />}
                    {selected.name}
                    <span className="text-sm font-normal text-muted-foreground">
                      · {selected.member_count} {selected.member_count === 1 ? 'party' : 'parties'}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {isAlways
                      ? 'Added to every campaign, whatever its audience (a campaign can opt out). Adding a party here takes it out of its batch so it is never messaged twice.'
                      : selected.description || 'Pick this batch as the audience of a campaign. Adding a party that is in another batch moves it here.'}
                  </p>
                </div>
                <Allow any="marketing.send">
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => setAddOpen(true)}>
                      <UserPlus className="mr-1.5 h-4 w-4" /> Add parties
                    </Button>
                    {!isAlways && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button size="sm" variant="ghost" aria-label="Group actions" disabled={busy === selected.id}>
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() =>
                              setGroupDialog({ id: selected.id, name: selected.name, description: selected.description, fill: '', party_type: 'customer', category: '' })
                            }>
                            <Pencil className="mr-2 h-4 w-4" /> Rename
                          </DropdownMenuItem>
                          <DropdownMenuItem className="text-destructive" onClick={() => deleteGroup(selected)}>
                            <Trash2 className="mr-2 h-4 w-4" /> Delete batch
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                </Allow>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[200px] flex-1">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input className="pl-8" placeholder="Search members" value={memberSearch} onChange={(e) => setMemberSearch(e.target.value)} />
                </div>
                {checked.length > 0 && (
                  <Allow any="marketing.send">
                    <Button variant="outline" size="sm" onClick={removeMembers} disabled={busy === 'remove'}>
                      {busy === 'remove' && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                      Remove {checked.length}
                    </Button>
                  </Allow>
                )}
              </div>

              <div className="max-h-[28rem] overflow-y-auto rounded-md border">
                {members.length === 0 ? (
                  <p className="px-3 py-6 text-center text-sm text-muted-foreground">{memberSearch ? 'No match.' : 'No parties in this group yet.'}</p>
                ) : (
                  members.map((p) => (
                    <label key={p.id} className="flex cursor-pointer items-center gap-3 border-b px-3 py-2 text-sm last:border-b-0 hover:bg-muted/40">
                      <Checkbox
                        checked={checked.includes(p.id)}
                        onCheckedChange={(v) => setChecked((c) => (v === true ? [...c, p.id] : c.filter((x) => x !== p.id)))}
                      />
                      <span className="min-w-0 flex-1 truncate">{p.name}</span>
                      <span className="hidden truncate text-xs text-muted-foreground sm:inline">{p.phone || p.email || 'no contact'}</span>
                      <span className="text-[11px] capitalize text-muted-foreground">{p.party_type}</span>
                    </label>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {/* New / rename batch */}
      <Dialog open={groupDialog != null} onOpenChange={(o) => !o && setGroupDialog(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{groupDialog?.id ? 'Rename batch' : 'New batch'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Name</Label>
              <Input
                autoFocus
                value={groupDialog?.name ?? ''}
                onChange={(e) => setGroupDialog((g) => g && { ...g, name: e.target.value })}
                placeholder="e.g. Monday batch"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Description (optional)</Label>
              <Input value={groupDialog?.description ?? ''} onChange={(e) => setGroupDialog((g) => g && { ...g, description: e.target.value })} />
            </div>
            {groupDialog && !groupDialog.id && (
              <div className="space-y-3 rounded-md border p-3">
                <div className="space-y-1.5">
                  <Label>Number of parties to include (optional)</Label>
                  <Input
                    type="number"
                    min={1}
                    value={groupDialog.fill}
                    onChange={(e) => setGroupDialog((g) => g && { ...g, fill: e.target.value })}
                    placeholder="Leave empty to start with an empty batch"
                  />
                  <p className="text-xs text-muted-foreground">
                    Filled alphabetically with parties that are not in any batch or on the Always include list
                    {data.unassigned_customers > 0 && <> ({data.unassigned_customers} customers free now)</>}.
                  </p>
                </div>
                {groupDialog.fill.trim() !== '' && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Parties</Label>
                      <Select value={groupDialog.party_type} onValueChange={(v) => setGroupDialog((g) => g && { ...g, party_type: v as 'customer' | 'all' })}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="customer">Customers</SelectItem>
                          <SelectItem value="all">All parties</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Category</Label>
                      <Select
                        value={groupDialog.category || 'any'}
                        onValueChange={(v) => setGroupDialog((g) => g && { ...g, category: v === 'any' ? '' : v })}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="any">Any category</SelectItem>
                          {categories.map((c) => (
                            <SelectItem key={c} value={c}>
                              {c}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setGroupDialog(null)}>
              Cancel
            </Button>
            <Button onClick={saveGroup} disabled={busy === 'group'}>
              {busy === 'group' && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Auto split */}
      <Dialog open={splitOpen} onOpenChange={setSplitOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Split into batches</DialogTitle>
            <DialogDescription>
              Creates new batches and spreads parties evenly across them. Parties on the Always include list are left out.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Split by</Label>
              <Select value={split.by} onValueChange={(v) => setSplit((s) => ({ ...s, by: v as 'count' | 'size' }))}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="count">Number of batches</SelectItem>
                  <SelectItem value="size">Parties per batch</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {split.by === 'count' ? (
              <div className="space-y-1.5">
                <Label>Number of batches</Label>
                <Input type="number" min={2} max={100} value={split.count} onChange={(e) => setSplit((s) => ({ ...s, count: e.target.value }))} />
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label>Parties per batch</Label>
                <Input type="number" min={1} value={split.batch_size} onChange={(e) => setSplit((s) => ({ ...s, batch_size: e.target.value }))} />
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Name</Label>
              <Input value={split.name_prefix} onChange={(e) => setSplit((s) => ({ ...s, name_prefix: e.target.value }))} placeholder="Batch" />
            </div>
            <div className="space-y-1.5">
              <Label>Parties</Label>
              <Select value={split.party_type} onValueChange={(v) => setSplit((s) => ({ ...s, party_type: v as 'customer' | 'all' }))}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="customer">Customers</SelectItem>
                  <SelectItem value="all">All parties</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Category</Label>
              <Select value={split.category || 'any'} onValueChange={(v) => setSplit((s) => ({ ...s, category: v === 'any' ? '' : v }))}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">Any category</SelectItem>
                  {categories.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Batches are named “{split.name_prefix.trim() || 'Batch'} 1”, “{split.name_prefix.trim() || 'Batch'} 2”…{' '}
            {split.by === 'size'
              ? 'Each batch gets this many parties; the last one gets the rest. Up to 100 batches.'
              : 'Parties are spread evenly. For one batch a day through the month, use 30 batches with a daily repeating campaign that rotates through them.'}
          </p>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox
              className="mt-0.5"
              checked={split.include_assigned}
              onCheckedChange={(v) => setSplit((s) => ({ ...s, include_assigned: v === true }))}
            />
            <span>
              Also move parties already in a batch
              <span className="block text-xs text-muted-foreground">
                Off: only parties in no batch are split. On: a fresh split of everyone (old batches are kept, but emptied).
              </span>
            </span>
          </label>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setSplitOpen(false)}>
              Cancel
            </Button>
            <Button onClick={runSplit} disabled={busy === 'split'}>
              {busy === 'split' && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              Split
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add parties */}
      <Dialog open={addOpen} onOpenChange={(o) => (setAddOpen(o), o || setAddPicked([]))}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add parties to {selected?.name}</DialogTitle>
            <DialogDescription>
              {isAlways
                ? 'These parties will get every campaign. Any that are in a batch are taken out of it.'
                : 'Parties in another batch are moved here. Parties on the Always include list can’t be added to a batch.'}
            </DialogDescription>
          </DialogHeader>
          <Input value={addSearch} onChange={(e) => setAddSearch(e.target.value)} placeholder="Search name, phone or email" />
          <div className="max-h-80 overflow-y-auto rounded-md border">
            {candidates.length === 0 && <p className="px-3 py-4 text-sm text-muted-foreground">No parties found.</p>}
            {candidates.map((p) => {
              const current = groupOf(p.id)
              const blocked = !isAlways && current?.kind === 'always'
              return (
                <label
                  key={p.id}
                  className={`flex items-center gap-3 border-b px-3 py-2 text-sm last:border-b-0 ${blocked ? 'opacity-50' : 'cursor-pointer hover:bg-muted/40'}`}
                >
                  <Checkbox
                    disabled={blocked}
                    checked={addPicked.includes(p.id)}
                    onCheckedChange={(v) => setAddPicked((c) => (v === true ? [...c, p.id] : c.filter((x) => x !== p.id)))}
                  />
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <span className="hidden truncate text-xs text-muted-foreground sm:inline">{p.phone || p.email}</span>
                  {current && (
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                      {current.kind === 'always' ? 'Always include' : current.name}
                    </span>
                  )}
                </label>
              )
            })}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button onClick={addMembers} disabled={busy === 'add' || addPicked.length === 0}>
              {busy === 'add' && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              Add {addPicked.length || ''}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {confirmDialog}
    </div>
  )
}
