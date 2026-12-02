import { redirect } from 'next/navigation'

export default function AppDownloadsAdminPage() {
  redirect('/developer-settings?tab=app-downloads')
}
