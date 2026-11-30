import { ReactNode } from 'react'
import PagePermissionGate from '@/components/layout/PagePermissionGate'

export default function POSLayout({ children }: { children: ReactNode }) {
  return <PagePermissionGate>{children}</PagePermissionGate>
}
