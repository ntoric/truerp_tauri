'use client'

import { BellRing, Check } from 'lucide-react'
import { PlatformId, isStoreListing, useDownloads } from '@/lib/appDownloads'
import { MOBILE_APP } from './content'
import { AndroidLogo, AppleLogo, GooglePlayLogo, STROKE } from './icons'

function useMobileRelease() {
  const releases = useDownloads()?.releases ?? []
  return (platform: PlatformId) => releases.find((r) => r.app === 'truerp' && r.platform === platform)
}

/** Says "coming soon" until a TruERP mobile app is published in App Downloads. */
export function MobileAppIntro() {
  const release = useMobileRelease()
  const available = Boolean(release('android') || release('ios'))
  const Icon = available ? Check : BellRing
  return (
    <>
      <span className="lp-badge lp-badge--red">
        <Icon strokeWidth={STROKE} style={{ width: 14, height: 14 }} />
        {available ? 'Available now' : 'Coming soon'}
      </span>
      <h2 className="lp-h1" style={{ marginTop: 16 }}>
        TruERP on Android &amp; iOS
      </h2>
      <p className="lp-lead" style={{ marginTop: 14 }}>
        Your shop, in your pocket.{' '}
        {available ? 'Use the native mobile app,' : 'Native mobile apps are on the way,'} signed in to the same account as
        your web and desktop counters.
      </p>
    </>
  )
}

export function MobileAppStores() {
  const release = useMobileRelease()
  return (
    <div className="lp-mobile__stores">
      {MOBILE_APP.stores.map(({ id, name }) => {
        const android = id === 'play'
        const r = release(android ? 'android' : 'ios')
        if (!r) {
          return (
            <span key={id} className="lp-mobile__store" aria-disabled="true">
              {android ? <GooglePlayLogo /> : <AppleLogo />}
              <span>
                <small>Coming soon on</small>
                <strong>{name}</strong>
              </span>
            </span>
          )
        }
        const store = isStoreListing(r.download_url)
        return (
          <a key={id} href="/downloads" className="lp-mobile__store" style={{ cursor: 'pointer' }}>
            {!android ? <AppleLogo /> : store ? <GooglePlayLogo /> : <AndroidLogo />}
            <span>
              <small>{store ? 'Get it on' : 'Download for'}</small>
              <strong>{store ? name : android ? 'Android' : 'iPhone & iPad'}</strong>
            </span>
          </a>
        )
      })}
    </div>
  )
}
