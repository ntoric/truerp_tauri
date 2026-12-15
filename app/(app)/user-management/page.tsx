'use client'

import { can } from '@/lib/permissions'
import Allow from '@/components/Allow'
import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { apiFetch, useAuth } from '@/hooks/useAuth'
import { useStore } from '@/hooks/useStore'
import DashboardLayout from '@/components/layout/DashboardLayout'
import SummaryStat from '@/components/widgets/SummaryStat'
import PageSkeleton, { FormPageSkeleton } from '@/components/layout/PageSkeleton'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Shield,
  Users,
  UserCog,
  KeyRound,
  Activity,
  ScrollText,
  Loader2,
  Save,
  Trash2,
  ExternalLink,
  Copy,
  QrCode,
  ChevronsUpDown,
  Plus,
  ShieldCheck,
} from 'lucide-react'
import PremiumEmpty from '@/components/ui/premium-empty'
import { QRCodeSVG } from 'qrcode.react'
import { notifyError, notifySuccess } from '@/lib/notify'
import { usePagination } from '@/hooks/usePagination'
import { useConfirmDialog } from '@/hooks/useConfirmDialog'
import PaginationControls from '@/components/ui/pagination-controls'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  assignableRolesFor,
  isSuperAdmin,
  roleLabel,
} from '@/lib/roles'
import PermissionPicker from '@/components/user-management/PermissionPicker'

interface AppUser {
  id: string
  name: string
  email: string
  phone: string
  role: string
  roles?: string[]
  custom_roles?: { id: string; name: string }[]
  is_active: boolean
  two_factor_enabled: boolean
  must_change_password?: boolean
  store_id?: string
  store_ids?: string[]
  store_name?: string
  created_at?: string
}

interface Overview {
  total_users: number
  super_admin_count: number
  admin_count: number
  staff_count: number
  roles_defined: number
  two_factor_enabled: number
  activity_today: number
  audit_total: number
}

interface Permission {
  id: string
  name: string
  resource: string
  action: string
  module?: string
  label?: string
  description: string
  sort_order?: number
  /** Only super admins may add it to a role or take it away. */
  super_admin_only?: boolean
  /** The current user may add it to a role or take it away. */
  grantable?: boolean
}

interface Role {
  id: string
  name: string
  description: string
  is_default: boolean
  is_active: boolean
  system_key?: string
  permissions?: Permission[]
  /** False when the role has access the current user lacks. */
  editable?: boolean
}

interface ActivityLog {
  id: string
  user_name: string
  action: string
  entity_type: string
  entity_name: string
  description: string
  status: string
  created_at: string
}

interface AuditLogRow {
  id: string
  user_name: string
  action: string
  entity_type: string
  description: string
  status: string
  ip_address: string
  created_at: string
}

interface StoreOption {
  id: string
  name: string
}

// Checkbox-based multi-select for assigning a user to multiple stores.
function StoreMultiSelect({
  stores,
  value,
  onChange,
  disabled,
}: {
  stores: StoreOption[]
  value: string[]
  onChange: (ids: string[]) => void
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const selected = stores.filter((s) => value.includes(s.id))
  const toggle = (id: string) => {
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id])
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          className="h-auto min-h-9 w-full min-w-[190px] justify-between gap-2 px-3 py-1.5 font-normal"
        >
          {selected.length === 0 ? (
            <span className="text-muted-foreground">Select stores</span>
          ) : (
            <span className="flex min-w-0 flex-wrap gap-1">
              {selected.map((s) => (
                <Badge key={s.id} variant="secondary" className="max-w-[150px] truncate">
                  {s.name}
                </Badge>
              ))}
            </span>
          )}
          <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-2" align="start">
        <div className="max-h-60 space-y-0.5 overflow-y-auto">
          {stores.map((s) => (
            <label
              key={s.id}
              className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-slate-100 dark:hover:bg-white/10"
            >
              <Checkbox
                checked={value.includes(s.id)}
                onCheckedChange={() => toggle(s.id)}
              />
              <span className="truncate">{s.name}</span>
            </label>
          ))}
          {stores.length === 0 && (
            <p className="px-2 py-1.5 text-sm text-muted-foreground">No stores available</p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

// Every store assigned to a user, falling back to the single primary store
// when the backend doesn't return the expanded list yet.
function assignedStoreIds(u: AppUser): string[] {
  if (u.store_ids && u.store_ids.length > 0) return u.store_ids
  return u.store_id ? [u.store_id] : []
}

function formatSecretKey(secret: string) {
  return secret.replace(/(.{4})/g, '$1 ').trim()
}

async function copyText(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text)
    notifySuccess(`${label} copied`)
  } catch {
    notifyError('Could not copy to clipboard')
  }
}

const CUSTOM_ROLE_PREFIX = 'custom:'

const EMPTY_ROLE_FORM = { name: '', description: '', permissionIds: [] as string[] }

interface RoleOption {
  value: string
  label: string
}

/** A user's roles as picker options: built-in key or custom:<id>. */
function userRoleOptions(u: AppUser): RoleOption[] {
  const custom = u.custom_roles ?? []
  return [
    ...(u.roles ?? [u.role]).map((r) => ({ value: r, label: roleLabel(r) })),
    ...custom.map((r) => ({ value: `${CUSTOM_ROLE_PREFIX}${r.id}`, label: r.name })),
  ]
}

/** Turns picker values into the API fields. */
function rolePayload(values: string[]) {
  return {
    roles: values.filter((v) => !v.startsWith(CUSTOM_ROLE_PREFIX)),
    custom_role_ids: values
      .filter((v) => v.startsWith(CUSTOM_ROLE_PREFIX))
      .map((v) => v.slice(CUSTOM_ROLE_PREFIX.length)),
  }
}

// Multi-select for roles. Changes are applied together, since each save
// reloads the table.
function RoleMultiSelect({
  options,
  value,
  onApply,
  disabled,
}: {
  options: RoleOption[]
  value: string[]
  onApply: (values: string[]) => void
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<string[]>(value)
  const labelOf = (v: string) => options.find((o) => o.value === v)?.label ?? roleLabel(v)
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(value)
        setOpen(next)
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          aria-label="Select roles"
          className="h-auto min-h-9 w-full min-w-[160px] justify-between gap-2 px-3 py-1.5 font-normal"
        >
          <span className="flex min-w-0 flex-wrap gap-1">
            {value.map((v) => (
              <Badge key={v} variant="secondary" className="max-w-[150px] truncate">
                {labelOf(v)}
              </Badge>
            ))}
          </span>
          <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 space-y-2 p-2" align="start">
        <div className="max-h-60 space-y-0.5 overflow-y-auto">
          {options.map((o) => (
            <label
              key={o.value}
              className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-slate-100 dark:hover:bg-white/10"
            >
              <Checkbox
                checked={draft.includes(o.value)}
                onCheckedChange={() =>
                  setDraft((prev) =>
                    prev.includes(o.value)
                      ? prev.filter((v) => v !== o.value)
                      : [...prev, o.value]
                  )
                }
              />
              <span className="truncate">{o.label}</span>
            </label>
          ))}
        </div>
        {draft.length === 0 && (
          <p className="px-2 text-xs text-destructive">Select at least one role.</p>
        )}
        <Button
          type="button"
          size="sm"
          className="w-full"
          disabled={draft.length === 0}
          onClick={() => {
            setOpen(false)
            const unchanged =
              draft.length === value.length && draft.every((v) => value.includes(v))
            if (!unchanged) onApply(draft)
          }}
        >
          Apply
        </Button>
      </PopoverContent>
    </Popover>
  )
}

export default function UserManagementPage() {
  const { user, loading: authLoading } = useAuth()
  const { stores, activeStore, refreshStores } = useStore()
  const { confirm, confirmDialog } = useConfirmDialog()
  const isSA = !!user && isSuperAdmin(user.role)
  const canManageRoles = !!user && can(user, 'roles.manage')

  const [activeTab, setActiveTab] = useState('users')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [overview, setOverview] = useState<Overview | null>(null)
  const [users, setUsers] = useState<AppUser[]>([])
  const [roles, setRoles] = useState<Role[]>([])
  const assignableRoles = useMemo(
    () => [
      ...assignableRolesFor(user?.role),
      ...(canManageRoles
        ? roles
            .filter((r) => !r.system_key && r.is_active)
            .map((r) => ({ value: `${CUSTOM_ROLE_PREFIX}${r.id}`, label: r.name }))
        : []),
    ],
    [user?.role, canManageRoles, roles]
  )
  const [permissions, setPermissions] = useState<Permission[]>([])
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([])
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([])
  const [newUser, setNewUser] = useState({
    name: '',
    email: '',
    password: '',
    phone: '',
    roles: ['staff'],
    store_id: '',
    store_ids: [] as string[],
  })
  const [roleForm, setRoleForm] = useState(EMPTY_ROLE_FORM)
  const [roleDialogOpen, setRoleDialogOpen] = useState(false)
  const [adminAccessOpen, setAdminAccessOpen] = useState(false)
  const [superAdminOnlyIds, setSuperAdminOnlyIds] = useState<string[]>([])
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null)
  const [twoFa, setTwoFa] = useState({
    enabled: false,
    pending: false,
    secret: '',
    otpauthUrl: '',
    code: '',
    disablePassword: '',
    setupView: 'qr' as 'qr' | 'key',
  })
  const [tempPasswordDialog, setTempPasswordDialog] = useState<{
    open: boolean
    userName: string
    userEmail: string
    password: string
  }>({ open: false, userName: '', userEmail: '', password: '' })
  const [resettingUserId, setResettingUserId] = useState<string | null>(null)

  const superAdmins = useMemo(
    () => users.filter((u) => isSuperAdmin(u.role)),
    [users]
  )
  const admins = useMemo(() => users.filter((u) => u.role === 'admin'), [users])
  const staffUsers = useMemo(
    () => users.filter((u) => !isSuperAdmin(u.role) && u.role !== 'admin'),
    [users]
  )
  const manageableUsers = useMemo(
    () => users.filter((u) => !isSuperAdmin(u.role)),
    [users]
  )

  const fetchCore = useCallback(async () => {
    if (!user || !can(user, 'users.read', 'users.create', 'users.update', 'users.delete', 'roles.manage')) return
    setLoading(true)
    try {
      const sa = isSuperAdmin(user.role)
      const usersPath = sa ? '/settings/users?all=true' : '/settings/users'
      const none = Promise.resolve(null)
      const manageRoles = can(user, 'roles.manage')
      const [overviewRes, usersRes, twoFaRes, rolesRes, permsRes, activityRes, auditRes] = await Promise.all([
        apiFetch(`/user-management/overview${sa ? '?all=true' : ''}`),
        apiFetch(usersPath),
        apiFetch('/user-management/2fa/status'),
        manageRoles ? apiFetch('/compliance/roles') : none,
        manageRoles ? apiFetch('/compliance/permissions') : none,
        sa ? apiFetch('/user-management/activity-logs') : none,
        sa ? apiFetch('/audit/logs?per_page=25') : none,
      ])

      if (overviewRes?.ok) setOverview(await overviewRes.json())
      if (usersRes?.ok) setUsers(await usersRes.json())
      if (twoFaRes?.ok) {
        const data = await twoFaRes.json()
        setTwoFa((prev) => ({
          ...prev,
          enabled: data.two_factor_enabled,
          pending: data.has_pending_secret,
          secret: data.secret || '',
          otpauthUrl: data.otpauth_url || '',
        }))
      }

      if (rolesRes?.ok) setRoles(await rolesRes.json())
      if (permsRes?.ok) setPermissions(await permsRes.json())
      if (sa) {
        if (activityRes?.ok) setActivityLogs(await activityRes.json())
        if (auditRes?.ok) {
          const data = await auditRes.json()
          setAuditLogs(data.data || [])
        } else {
          setAuditLogs([])
        }
      }
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    if (!authLoading && user && can(user, 'users.read', 'users.create', 'users.update', 'users.delete', 'roles.manage')) {
      fetchCore()
    } else if (!authLoading) {
      setLoading(false)
    }
  }, [authLoading, user, fetchCore])

  useEffect(() => {
    if (isSA && activeStore?.id && !newUser.store_id && newUser.store_ids.length === 0) {
      setNewUser((prev) => ({ ...prev, store_id: activeStore.id, store_ids: [activeStore.id] }))
    }
  }, [isSA, activeStore?.id, newUser.store_id, newUser.store_ids.length])

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const payload: Record<string, unknown> = {
        name: newUser.name,
        email: newUser.email,
        password: newUser.password,
        phone: newUser.phone,
        ...rolePayload(newUser.roles),
      }
      if (isSA) {
        const ids = newUser.store_ids.length
          ? newUser.store_ids
          : newUser.store_id
            ? [newUser.store_id]
            : []
        if (ids.length > 0) {
          payload.store_ids = ids
          payload.store_id = ids[0]
        }
      }
      const res = await apiFetch('/settings/users', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
      if (res.ok) {
        notifySuccess('User created')
        setNewUser({
          name: '',
          email: '',
          password: '',
          phone: '',
          roles: ['staff'],
          store_id: isSA ? activeStore?.id || '' : '',
          store_ids: isSA && activeStore?.id ? [activeStore.id] : [],
        })
        fetchCore()
      } else {
        const err = await res.json()
        notifyError(err.error || 'Failed to create user')
      }
    } finally {
      setSaving(false)
    }
  }

  const handleUpdateUser = async (u: AppUser, patch: Record<string, unknown>) => {
    setSaving(true)
    try {
      const res = await apiFetch(`/settings/users/${u.id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      })
      if (res.ok) {
        notifySuccess('User updated')
        fetchCore()
      } else {
        const err = await res.json()
        notifyError(err.error || 'Failed to update user')
      }
    } finally {
      setSaving(false)
    }
  }

  const handleToggleUserActive = async (u: AppUser, checked: boolean) => {
    if (!(await confirm({
      title: checked ? 'Enable user?' : 'Disable user?',
      description: checked
        ? `Enable ${u.name || u.email}? They will be able to sign in again.`
        : `Disable ${u.name || u.email}? They will not be able to sign in.`,
      confirmLabel: checked ? 'Enable' : 'Disable',
      variant: 'default',
    }))) return
    await handleUpdateUser(u, { is_active: checked })
  }

  const handleDeleteUser = async (id: string) => {
    if (!(await confirm({
      title: 'Delete user?',
      description: 'Are you sure you want to delete this user? This action cannot be undone.',
    }))) return
    const res = await apiFetch(`/settings/users/${id}`, { method: 'DELETE' })
    if (res.ok) {
      notifySuccess('User deleted')
      fetchCore()
    } else {
      const err = await res.json()
      notifyError(err.error || 'Failed to delete user')
    }
  }

  const handleResetPassword = async (u: AppUser) => {
    if (!(await confirm({
      title: 'Generate temporary password?',
      description: `Generate a new temporary password for ${u.name || u.email}? They will be required to set a new password on next login.`,
      confirmLabel: 'Generate password',
    }))) return

    setResettingUserId(u.id)
    try {
      const res = await apiFetch(`/settings/users/${u.id}/reset-password`, { method: 'POST' })
      const data = await res.json()
      if (!res.ok) {
        notifyError(data.error || 'Failed to reset password')
        return
      }
      setTempPasswordDialog({
        open: true,
        userName: u.name,
        userEmail: u.email,
        password: data.temporary_password || '',
      })
      notifySuccess('Temporary password generated')
      fetchCore()
    } finally {
      setResettingUserId(null)
    }
  }

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const payload = {
        name: roleForm.name,
        description: roleForm.description,
        permissions: roleForm.permissionIds,
      }
      const res = editingRoleId
        ? await apiFetch(`/compliance/roles/${editingRoleId}`, {
            method: 'PUT',
            body: JSON.stringify({ ...payload, is_active: true }),
          })
        : await apiFetch('/compliance/roles', { method: 'POST', body: JSON.stringify(payload) })
      if (res.ok) {
        notifySuccess(editingRoleId ? 'Role updated' : 'Role created')
        setRoleDialogOpen(false)
        fetchCore()
      } else {
        const err = await res.json()
        notifyError(err.error || 'Failed to save role')
      }
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteRole = async (id: string) => {
    if (!(await confirm({
      title: 'Delete role?',
      description: 'Roles that are still assigned to users cannot be deleted. This action cannot be undone.',
    }))) return
    const res = await apiFetch(`/compliance/roles/${id}`, { method: 'DELETE' })
    if (res.ok) {
      notifySuccess('Role deleted')
      fetchCore()
    } else {
      const err = await res.json()
      notifyError(err.error || 'Failed to delete role')
    }
  }

  const startCreateRole = () => {
    setEditingRoleId(null)
    setRoleForm(EMPTY_ROLE_FORM)
    setRoleDialogOpen(true)
  }

  const startEditRole = (role: Role) => {
    setEditingRoleId(role.id)
    setRoleForm({
      name: role.name,
      description: role.description,
      permissionIds: role.permissions?.map((p) => p.id) || [],
    })
    setRoleDialogOpen(true)
  }

  const grantableIds = useMemo(
    () => new Set(permissions.filter((p) => p.grantable !== false).map((p) => p.id)),
    [permissions]
  )

  // Admins are only sent permissions they have; of those, super admin only
  // ones stay visible but locked.
  const roleLockReason = (p: Permission) =>
    p.grantable === false ? 'Only a super admin can change this' : undefined

  const visiblePermissionIds = useMemo(() => new Set(permissions.map((p) => p.id)), [permissions])

  const [togglingAdminRoles, setTogglingAdminRoles] = useState(false)
  const setAdminRoleManagement = async (enabled: boolean) => {
    if (!activeStore) return
    setTogglingAdminRoles(true)
    try {
      const res = await apiFetch(`/stores/${activeStore.id}/admin-role-management`, {
        method: 'PUT',
        body: JSON.stringify({ enabled }),
      })
      if (res.ok) {
        await refreshStores()
        notifySuccess(
          enabled
            ? `Admins of ${activeStore.name} can now manage roles`
            : `Admins of ${activeStore.name} can no longer manage roles`
        )
      } else {
        const err = await res.json().catch(() => ({}))
        notifyError(err.error || 'Failed to update store')
      }
    } finally {
      setTogglingAdminRoles(false)
    }
  }

  const startAdminAccess = () => {
    setSuperAdminOnlyIds(permissions.filter((p) => p.super_admin_only).map((p) => p.id))
    setAdminAccessOpen(true)
  }

  const handleSaveAdminAccess = async () => {
    setSaving(true)
    try {
      const chosen = new Set(superAdminOnlyIds)
      const res = await apiFetch('/compliance/permissions/super-admin-only', {
        method: 'PUT',
        body: JSON.stringify({
          super_admin_only: permissions.filter((p) => chosen.has(p.id)).map((p) => p.name),
        }),
      })
      if (res.ok) {
        setPermissions(await res.json())
        notifySuccess('Admin access saved')
        setAdminAccessOpen(false)
      } else {
        const err = await res.json().catch(() => ({}))
        notifyError(err.error || 'Failed to save admin access')
      }
    } finally {
      setSaving(false)
    }
  }

  const setup2FA = async () => {
    const res = await apiFetch('/user-management/2fa/setup', { method: 'POST' })
    if (res.ok) {
      const data = await res.json()
      setTwoFa((prev) => ({
        ...prev,
        secret: data.secret,
        otpauthUrl: data.otpauth_url,
        pending: true,
        setupView: 'qr',
      }))
      notifySuccess('Scan the QR code or enter the key in your authenticator app')
    } else {
      notifyError('Failed to start 2FA setup')
    }
  }

  const enable2FA = async () => {
    const res = await apiFetch('/user-management/2fa/enable', {
      method: 'POST',
      body: JSON.stringify({ code: twoFa.code }),
    })
    if (res.ok) {
      notifySuccess('Two-factor authentication enabled')
      setTwoFa((prev) => ({ ...prev, enabled: true, pending: false, code: '', secret: '' }))
    } else {
      const err = await res.json()
      notifyError(err.error || 'Invalid code')
    }
  }

  const disable2FA = async () => {
    const res = await apiFetch('/user-management/2fa/disable', {
      method: 'POST',
      body: JSON.stringify({ password: twoFa.disablePassword, code: twoFa.code || undefined }),
    })
    if (res.ok) {
      notifySuccess('Two-factor authentication disabled')
      setTwoFa({
        enabled: false,
        pending: false,
        secret: '',
        otpauthUrl: '',
        code: '',
        disablePassword: '',
        setupView: 'qr',
      })
    } else {
      const err = await res.json()
      notifyError(err.error || 'Failed to disable 2FA')
    }
  }

  if (authLoading || loading) {
    return (
      <DashboardLayout>
        <FormPageSkeleton />
      </DashboardLayout>
    )
  }

  if (!user || !can(user, 'users.read', 'users.create', 'users.update', 'users.delete')) {
    return (
      <DashboardLayout>
        <Card className="max-w-lg">
          <CardHeader>
            <CardTitle>Access denied</CardTitle>
            <CardDescription>
              Only Super Admins and store Admins can manage users.
            </CardDescription>
          </CardHeader>
        </Card>
      </DashboardLayout>
    )
  }

  const UserTable = ({
    rows,
    allowRoleEdit,
    showStore,
    showResetPassword,
  }: {
    rows: AppUser[]
    allowRoleEdit?: boolean
    showStore?: boolean
    showResetPassword?: boolean
  }) => {
    const { page, setPage, totalPages, totalItems, paginatedItems, pageSize } = usePagination(rows)
    return (
      <>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Roles</TableHead>
              {showStore && <TableHead>Store</TableHead>}
              <TableHead>2FA</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {paginatedItems.map((u) => (
              <TableRow key={u.id}>
                <TableCell className="font-medium">{u.name}</TableCell>
                <TableCell>{u.email}</TableCell>
                <TableCell>
                  {allowRoleEdit && can(user, 'users.update') && !isSuperAdmin(u.role) ? (
                    <RoleMultiSelect
                      options={[
                        ...assignableRoles,
                        ...userRoleOptions(u).filter(
                          (held) => !assignableRoles.some((r) => r.value === held.value)
                        ),
                      ]}
                      value={userRoleOptions(u).map((r) => r.value)}
                      disabled={saving}
                      onApply={(values) => handleUpdateUser(u, rolePayload(values))}
                    />
                  ) : (
                    <span className="flex flex-wrap gap-1">
                      {userRoleOptions(u).map((r) => (
                        <Badge key={r.value} variant="secondary">
                          {r.label}
                        </Badge>
                      ))}
                    </span>
                  )}
                </TableCell>
                {showStore && (
                  <TableCell>
                    {isSA && !isSuperAdmin(u.role) ? (
                      <StoreMultiSelect
                        stores={stores}
                        value={assignedStoreIds(u)}
                        disabled={saving}
                        onChange={(ids) =>
                          handleUpdateUser(u, { store_ids: ids, store_id: ids[0] })
                        }
                      />
                    ) : (
                      <span className="text-sm text-muted-foreground">
                        {assignedStoreIds(u)
                          .map((id) => stores.find((s) => s.id === id)?.name)
                          .filter(Boolean)
                          .join(', ') ||
                          u.store_name ||
                          '—'}
                      </span>
                    )}
                  </TableCell>
                )}
                <TableCell>
                  {u.two_factor_enabled ? (
                    <Badge className="bg-green-100 text-green-800">Enabled</Badge>
                  ) : (
                    <Badge variant="outline">Off</Badge>
                  )}
                </TableCell>
                <TableCell>
                  <div className="flex flex-col gap-1">
                    <Allow any="users.update" disable><Switch
                      checked={u.is_active}
                      disabled={isSuperAdmin(u.role) || saving}
                      onCheckedChange={(checked) => handleToggleUserActive(u, checked)}
                    /></Allow>
                    {u.must_change_password && (
                      <Badge className="w-fit bg-amber-100 text-amber-900">Temp login</Badge>
                    )}
                  </div>
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-2">
                    {showResetPassword && !isSuperAdmin(u.role) && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={resettingUserId === u.id || saving}
                        onClick={() => handleResetPassword(u)}
                      >
                        {resettingUserId === u.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <KeyRound className="h-4 w-4" />
                        )}
                      </Button>
                    )}
                    {!isSuperAdmin(u.role) && (
                      <Allow any="users.delete"><Button variant="destructive" size="sm" onClick={() => handleDeleteUser(u.id)}>
                        <Trash2 className="h-4 w-4" />
                      </Button></Allow>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <PaginationControls
          page={page}
          totalPages={totalPages}
          totalItems={totalItems}
          pageSize={pageSize}
          onPageChange={setPage}
        />
      </>
    )
  }

  return (
    <DashboardLayout>
      <div className="space-y-3">
        <div>
          <h1 className="app-page-title">User Management</h1>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="flex h-auto flex-wrap gap-1">
            <TabsTrigger value="users">Users</TabsTrigger>
            {isSA && <TabsTrigger value="overview">Overview</TabsTrigger>}
            {isSA && <TabsTrigger value="super-admin">Super Admin</TabsTrigger>}
            {isSA && <TabsTrigger value="admins">Admin users</TabsTrigger>}
            {isSA && <TabsTrigger value="staff">Staff users</TabsTrigger>}
            {canManageRoles && <TabsTrigger value="roles">Roles &amp; permissions</TabsTrigger>}
            {isSA && <TabsTrigger value="activity">Activity logs</TabsTrigger>}
            {isSA && <TabsTrigger value="audit">Audit trails</TabsTrigger>}
            <TabsTrigger value="2fa">Two-factor auth</TabsTrigger>
          </TabsList>

          <TabsContent value="users" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Users className="h-5 w-5" />
                  {isSA ? 'All users' : 'Store users'}
                </CardTitle>
                <CardDescription>
                  {isSA
                    ? 'Create users for any store, change store assignments, roles, and active status.'
                    : 'Users you create are locked to your store. You can enable/disable accounts and set admin or staff roles.'}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <Allow any="users.create"><form onSubmit={handleCreateUser} className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Name</Label>
                    <Input
                      value={newUser.name}
                      onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Email</Label>
                    <Input
                      type="email"
                      value={newUser.email}
                      onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Password</Label>
                    <Input
                      type="password"
                      value={newUser.password}
                      onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                      required
                      minLength={6}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Phone</Label>
                    <Input
                      value={newUser.phone}
                      onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Roles</Label>
                    <RoleMultiSelect
                      options={assignableRoles}
                      value={newUser.roles}
                      onApply={(roles) => setNewUser({ ...newUser, roles })}
                    />
                  </div>
                  {isSA ? (
                    <div className="space-y-2">
                      <Label>Stores</Label>
                      <StoreMultiSelect
                        stores={stores.filter((s) => s.is_active)}
                        value={
                          newUser.store_ids.length
                            ? newUser.store_ids
                            : newUser.store_id
                              ? [newUser.store_id]
                              : []
                        }
                        onChange={(ids) =>
                          setNewUser({ ...newUser, store_ids: ids, store_id: ids[0] || '' })
                        }
                      />
                      <p className="text-xs text-muted-foreground">
                        Assign multiple stores to let the user switch between them.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <Label>Store</Label>
                      <Input
                        value={activeStore?.name || 'Your store'}
                        disabled
                        className="bg-muted"
                      />
                      <p className="text-xs text-muted-foreground">
                        New users are assigned to your store automatically.
                      </p>
                    </div>
                  )}
                  <div className="sm:col-span-2">
                    <Button type="submit" disabled={saving}>
                      {saving ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="mr-2 h-4 w-4" />
                      )}
                      Add user
                    </Button>
                  </div>
                </form></Allow>
                <UserTable rows={manageableUsers} allowRoleEdit showStore={isSA} showResetPassword={isSA} />
                {manageableUsers.length === 0 && (
                  <PremiumEmpty compact icon={Users} title="No users yet" hint="Users you invite will appear here." />
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {isSA && (
            <TabsContent value="overview" className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <SummaryStat label="Total users" value={overview?.total_users ?? 0} />
                <SummaryStat label="Roles defined" value={overview?.roles_defined ?? 0} />
                <SummaryStat label="Activity today" value={overview?.activity_today ?? 0} />
                <SummaryStat label="2FA enabled" value={overview?.two_factor_enabled ?? 0} />
              </div>
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Shield className="h-5 w-5 text-blue-600" />
                    Summary
                  </CardTitle>
                  <CardDescription>
                    {overview?.super_admin_count ?? 0} super admin, {overview?.admin_count ?? 0} admin,{' '}
                    {overview?.staff_count ?? 0} staff.
                  </CardDescription>
                </CardHeader>
              </Card>
            </TabsContent>
          )}

          {isSA && (
            <TabsContent value="super-admin">
              <Card>
                <CardHeader>
                  <CardTitle>Super Admin accounts</CardTitle>
                  <CardDescription>
                    Full platform access including user management and audit settings.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <UserTable rows={superAdmins} showStore />
                </CardContent>
              </Card>
            </TabsContent>
          )}

          {isSA && (
            <TabsContent value="admins">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <UserCog className="h-5 w-5" />
                    Admin users
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <UserTable rows={admins} allowRoleEdit showStore showResetPassword />
                  {admins.length === 0 && (
                    <PremiumEmpty compact icon={Shield} title="No admin users yet" hint="Admins you assign will appear here." />
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          )}

          {isSA && (
            <TabsContent value="staff" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Users className="h-5 w-5" />
                    Staff users
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <UserTable rows={staffUsers} allowRoleEdit showStore showResetPassword />
                </CardContent>
              </Card>
            </TabsContent>
          )}

          {canManageRoles && (
            <TabsContent value="roles" className="space-y-4">
              <Card>
                <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
                  <div className="max-w-2xl space-y-1.5">
                    <CardTitle>Roles &amp; permissions</CardTitle>
                    <CardDescription>
                      Choose what each role can see and do. Changes apply immediately. Built-in roles are
                      set per store: you are editing {activeStore?.name || 'the selected store'}. Custom
                      roles are shared by all stores, and people with several roles get their combined
                      access.
                      {!isSA &&
                        ' You see only the permissions you have yourself. Those marked Super admin only can be changed only by your super admin.'}
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {isSA && (
                      <Button type="button" variant="outline" onClick={startAdminAccess}>
                        <ShieldCheck className="mr-2 h-4 w-4" />
                        Admin access
                      </Button>
                    )}
                    <Button type="button" onClick={startCreateRole}>
                      <Plus className="mr-2 h-4 w-4" />
                      New role
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-6">
                  {isSA && activeStore && (
                    <div className="flex items-start justify-between gap-4 rounded-lg border bg-muted/30 p-3">
                      <div className="space-y-0.5">
                        <Label htmlFor="admin-role-management" className="font-medium">
                          Admins can manage roles &amp; permissions in {activeStore.name}
                        </Label>
                        <p className="text-sm text-muted-foreground">
                          People with the Admin role in this store can create and edit roles, using only
                          permissions they have themselves. Each store has its own setting.
                        </p>
                      </div>
                      <Switch
                        id="admin-role-management"
                        checked={!!activeStore.admin_role_management}
                        disabled={togglingAdminRoles}
                        onCheckedChange={setAdminRoleManagement}
                      />
                    </div>
                  )}
                  <div className="space-y-3">
                    {roles.map((role) => (
                      <div
                        key={role.id}
                        className="flex items-start justify-between rounded-lg border p-3"
                      >
                        <div>
                          <p className="font-medium">
                            {role.name}
                            {role.system_key && (
                              <Badge variant="secondary" className="ml-2">
                                Built-in
                              </Badge>
                            )}
                          </p>
                          <p className="text-sm text-muted-foreground">{role.description}</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {(role.permissions ?? []).filter((p) => visiblePermissionIds.has(p.id)).length} of{' '}
                            {permissions.length} permissions allowed
                          </p>
                        </div>
                        <div className="flex gap-2">
                          {role.editable === false ? (
                            <span className="text-xs text-muted-foreground">
                              Has access you don&apos;t have
                            </span>
                          ) : (
                            <Button size="sm" variant="outline" onClick={() => startEditRole(role)}>
                              Edit
                            </Button>
                          )}
                          {role.editable !== false && !role.is_default && !role.system_key && (
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() => handleDeleteRole(role.id)}
                            >
                              Delete
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          )}

          {isSA && (
            <TabsContent value="activity">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Activity className="h-5 w-5" />
                    Activity logs
                  </CardTitle>
                  <CardDescription>Recent user actions across the application.</CardDescription>
                </CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>When</TableHead>
                        <TableHead>User</TableHead>
                        <TableHead>Action</TableHead>
                        <TableHead>Entity</TableHead>
                        <TableHead>Description</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {activityLogs.map((log) => (
                        <TableRow key={log.id}>
                          <TableCell className="whitespace-nowrap text-xs">
                            {new Date(log.created_at).toLocaleString()}
                          </TableCell>
                          <TableCell>{log.user_name}</TableCell>
                          <TableCell>
                            <Badge variant="outline">{log.action}</Badge>
                          </TableCell>
                          <TableCell>{log.entity_type}</TableCell>
                          <TableCell className="max-w-xs truncate">{log.description}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </TabsContent>
          )}

          {isSA && (
            <TabsContent value="audit">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <ScrollText className="h-5 w-5" />
                      Audit trails
                    </CardTitle>
                    <CardDescription>
                      Immutable record of changes ({overview?.audit_total ?? 0} total). Export and
                      retention on the full audit dashboard.
                    </CardDescription>
                  </div>
                  <Button asChild variant="outline">
                    <Link href="/audit">
                      Open audit dashboard
                      <ExternalLink className="ml-2 h-4 w-4" />
                    </Link>
                  </Button>
                </CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>When</TableHead>
                        <TableHead>User</TableHead>
                        <TableHead>Action</TableHead>
                        <TableHead>IP</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {auditLogs.map((log) => (
                        <TableRow key={log.id}>
                          <TableCell className="text-xs">
                            {new Date(log.created_at).toLocaleString()}
                          </TableCell>
                          <TableCell>{log.user_name}</TableCell>
                          <TableCell>{log.action}</TableCell>
                          <TableCell>{log.ip_address}</TableCell>
                          <TableCell>
                            <Badge
                              variant={log.status === 'success' ? 'secondary' : 'destructive'}
                            >
                              {log.status}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </TabsContent>
          )}

          <TabsContent value="2fa">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <KeyRound className="h-5 w-5" />
                  Two-factor authentication
                </CardTitle>
                <CardDescription>
                  Protect your account with an authenticator app (TOTP).
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 max-w-lg">
                <p className="text-sm">
                  Status:{' '}
                  {twoFa.enabled ? (
                    <Badge className="bg-green-100 text-green-800">Enabled</Badge>
                  ) : (
                    <Badge variant="outline">Disabled</Badge>
                  )}
                </p>
                {!twoFa.enabled && (
                  <>
                    {!twoFa.secret && <Button onClick={setup2FA}>Start 2FA setup</Button>}
                    {twoFa.secret && twoFa.otpauthUrl && (
                      <div className="space-y-4 rounded-lg border p-4">
                        <p className="text-sm text-muted-foreground">
                          Add this account in your authenticator app using a QR scan or the manual
                          setup key.
                        </p>
                        <Tabs
                          value={twoFa.setupView}
                          onValueChange={(v) =>
                            setTwoFa({ ...twoFa, setupView: v as 'qr' | 'key' })
                          }
                        >
                          <TabsList className="grid h-auto w-full grid-cols-2">
                            <TabsTrigger value="qr" className="gap-2">
                              <QrCode className="h-4 w-4" />
                              QR code
                            </TabsTrigger>
                            <TabsTrigger value="key" className="gap-2">
                              <KeyRound className="h-4 w-4" />
                              Manual key
                            </TabsTrigger>
                          </TabsList>
                          <TabsContent value="qr" className="space-y-3">
                            <div className="flex justify-center rounded-lg bg-white p-4">
                              <QRCodeSVG
                                value={twoFa.otpauthUrl}
                                size={200}
                                level="M"
                                includeMargin
                              />
                            </div>
                            <p className="text-center text-xs text-muted-foreground">
                              Scan with Google Authenticator, Authy, 1Password, etc.
                            </p>
                          </TabsContent>
                          <TabsContent value="key" className="space-y-3">
                            <Label>Setup key</Label>
                            <div className="flex items-start gap-2">
                              <code className="flex-1 rounded-md bg-muted p-3 text-sm font-mono break-all">
                                {formatSecretKey(twoFa.secret)}
                              </code>
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                onClick={() => copyText(twoFa.secret, 'Setup key')}
                                aria-label="Copy setup key"
                              >
                                <Copy className="h-4 w-4" />
                              </Button>
                            </div>
                            <p className="text-xs text-muted-foreground">
                              Choose &quot;Enter a setup key&quot; in your app and paste this value.
                              Time-based (TOTP), 6 digits.
                            </p>
                          </TabsContent>
                        </Tabs>
                      </div>
                    )}
                    {(twoFa.pending || twoFa.secret) && (
                      <div className="space-y-2">
                        <Label>Verification code</Label>
                        <Input
                          value={twoFa.code}
                          onChange={(e) => setTwoFa({ ...twoFa, code: e.target.value })}
                          placeholder="6-digit code"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                        />
                        <Button onClick={enable2FA}>Enable 2FA</Button>
                      </div>
                    )}
                  </>
                )}
                {twoFa.enabled && (
                  <div className="space-y-2">
                    <Label>Password to disable</Label>
                    <Input
                      type="password"
                      value={twoFa.disablePassword}
                      onChange={(e) => setTwoFa({ ...twoFa, disablePassword: e.target.value })}
                    />
                    <Label>Optional current 2FA code</Label>
                    <Input
                      value={twoFa.code}
                      onChange={(e) => setTwoFa({ ...twoFa, code: e.target.value })}
                    />
                    <Button variant="destructive" onClick={disable2FA}>
                      Disable 2FA
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
        <Dialog open={roleDialogOpen} onOpenChange={setRoleDialogOpen}>
          <DialogContent className="max-w-3xl">
            <DialogHeader>
              <DialogTitle>{editingRoleId ? 'Edit role' : 'New role'}</DialogTitle>
              <DialogDescription>Name the role and choose its permissions.</DialogDescription>
            </DialogHeader>
            <form onSubmit={handleSaveRole} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="role-name">Role name</Label>
                  <Input
                    id="role-name"
                    value={roleForm.name}
                    onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })}
                    placeholder="e.g. Store Keeper"
                    minLength={2}
                    maxLength={50}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="role-description">Description</Label>
                  <Input
                    id="role-description"
                    value={roleForm.description}
                    onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })}
                  />
                </div>
              </div>
              {!editingRoleId && (
                <div className="space-y-2">
                  <Label>Copy permissions from (optional)</Label>
                  <Select
                    onValueChange={(id) =>
                      setRoleForm((prev) => ({
                        ...prev,
                        permissionIds: (roles.find((r) => r.id === id)?.permissions ?? [])
                          .filter((p) => grantableIds.has(p.id))
                          .map((p) => p.id),
                      }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Start from an existing role" />
                    </SelectTrigger>
                    <SelectContent>
                      {roles.map((r) => (
                        <SelectItem key={r.id} value={r.id}>
                          {r.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <PermissionPicker
                permissions={permissions}
                selected={roleForm.permissionIds}
                onChange={(ids) => setRoleForm((prev) => ({ ...prev, permissionIds: ids }))}
                lockReason={(p) => roleLockReason(p as Permission)}
                tag={(p) => ((p as Permission).super_admin_only ? 'Super admin only' : undefined)}
              />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setRoleDialogOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {editingRoleId ? 'Update role' : 'Create role'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
        <Dialog open={adminAccessOpen} onOpenChange={setAdminAccessOpen}>
          <DialogContent className="max-w-3xl">
            <DialogHeader>
              <DialogTitle>Admin access to permissions</DialogTitle>
              <DialogDescription>
                Ticked permissions are super admin only: only a super admin can add them to a role or take
                them away. Anyone else with &ldquo;Manage roles &amp; permissions&rdquo; can give out the rest,
                as long as they have that permission themselves. Whether admins can manage roles at all is
                set per store on the Roles &amp; permissions tab.
              </DialogDescription>
            </DialogHeader>
            <PermissionPicker
              permissions={permissions}
              selected={superAdminOnlyIds}
              onChange={setSuperAdminOnlyIds}
              wording={{ selected: 'super admin only', all: 'Lock all', none: 'Unlock all' }}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAdminAccessOpen(false)}>
                Cancel
              </Button>
              <Button type="button" onClick={handleSaveAdminAccess} disabled={saving}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <Dialog
          open={tempPasswordDialog.open}
          onOpenChange={(open) => setTempPasswordDialog((prev) => ({ ...prev, open }))}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Temporary password generated</DialogTitle>
              <DialogDescription>
                Share this password securely with {tempPasswordDialog.userName || tempPasswordDialog.userEmail}.
                They must set a new password when they sign in.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label>Temporary password</Label>
              <div className="flex items-center gap-2">
                <code className="flex-1 rounded-md bg-muted p-3 text-sm font-mono break-all">
                  {tempPasswordDialog.password}
                </code>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => copyText(tempPasswordDialog.password, 'Temporary password')}
                  aria-label="Copy temporary password"
                >
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                This password is shown only once. The user can sign in with it at any time until they change it.
              </p>
            </div>
            <DialogFooter>
              <Button onClick={() => setTempPasswordDialog((prev) => ({ ...prev, open: false }))}>
                Done
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
      {confirmDialog}
    </DashboardLayout>
  )
}
