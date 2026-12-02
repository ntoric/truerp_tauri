import { redirect } from 'next/navigation'

export default function ShopAppAdminPage() {
  redirect('/developer-settings?tab=shop-app')
}
