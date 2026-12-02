'use client'

import { useEffect, useState } from 'react'
import { apiFetch } from '@/hooks/useAuth'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { SearchableSelect } from '@/components/ui/searchable-select'
import { notifyError, notifySuccess } from '@/lib/notify'

interface Account {
  id: string
  name: string
  email: string
  staff_id?: string
  staff_name?: string
}

const NONE = 'none'

/** Chooses which login account opens a staff member's own records in My Work. */
export default function StaffLoginDialog({
  staff,
  onClose,
}: {
  staff: { id: string; name: string } | null
  onClose: () => void
}) {
  const staffId = staff?.id
  const [accounts, setAccounts] = useState<Account[] | null>(null)
  const [selected, setSelected] = useState(NONE)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!staffId) return
    let stale = false
    setAccounts(null)
    apiFetch('/staff/login-accounts')
      .then(async (res) => {
        const body = await res.json()
        if (!res.ok) throw new Error(body.error)
        if (stale) return
        setAccounts(body)
        setSelected((body as Account[]).find((a) => a.staff_id === staffId)?.id ?? NONE)
      })
      .catch((err) => {
        if (stale) return
        notifyError((err as Error).message || 'Unable to load accounts')
        onClose()
      })
    return () => { stale = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staffId])

  const save = async () => {
    setSaving(true)
    try {
      const res = await apiFetch(`/staff/${staffId}/login`, {
        method: 'PUT',
        body: JSON.stringify({ user_id: selected === NONE ? null : selected }),
      })
      if (res.ok) {
        notifySuccess(selected === NONE ? 'Login account unlinked' : 'Login account linked')
        onClose()
      } else {
        const data = await res.json().catch(() => ({}))
        notifyError(data.error || 'Failed to link the account')
      }
    } catch {
      notifyError('Unable to reach the server')
    } finally {
      setSaving(false)
    }
  }

  const options = [
    { value: NONE, label: 'Not linked' },
    ...(accounts ?? [])
      .filter((a) => !a.staff_id || a.staff_id === staffId)
      .map((a) => ({ value: a.id, label: `${a.name} (${a.email})` })),
  ]

  return (
    <Dialog open={staff !== null} onOpenChange={(open) => { if (!open && !saving) onClose() }}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Login account — {staff?.name}</DialogTitle></DialogHeader>
        <div className="space-y-2 py-4">
          <Label>Account</Label>
          <SearchableSelect
            value={accounts ? selected : ''}
            onValueChange={setSelected}
            options={options}
            placeholder="Loading…"
            searchPlaceholder="Search name or email"
            disabled={!accounts || saving}
          />
          <p className="text-xs text-gray-500">
            Whoever signs in with this account sees this person&apos;s attendance, salary, payrolls and advances in My Work,
            as far as their role allows. Accounts already linked to other staff aren&apos;t listed.
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={save} disabled={!accounts || saving}>{saving ? 'Saving...' : 'Save'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
