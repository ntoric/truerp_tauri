'use client'

import { useEffect } from 'react'

const inr = new Intl.NumberFormat('en-IN')

function countUp(el: HTMLElement) {
  const target = Number(el.dataset.count)
  if (!Number.isFinite(target)) return
  const prefix = el.dataset.prefix ?? ''
  const suffix = el.dataset.suffix ?? ''
  const duration = 1400
  const start = performance.now()
  const tick = (now: number) => {
    const t = Math.min(1, (now - start) / duration)
    const eased = 1 - Math.pow(1 - t, 3)
    el.textContent = `${prefix}${inr.format(Math.round(target * eased))}${suffix}`
    if (t < 1) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

/**
 * One observer for the whole home page:
 *  - [data-reveal] gets data-shown when it scrolls into view (CSS animates it,
 *    and anything inside keyed off [data-shown] plays its sequence);
 *  - [data-count] numbers inside a revealed block count up;
 *  - [data-tour] marks the step nearest the middle of the screen active and
 *    shows the matching child of every [data-screens] group.
 */
export default function ScrollFx() {
  useEffect(() => {
    const animate = document.documentElement.classList.contains('hp-js')
    const reveals = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'))

    const show = (el: HTMLElement) => {
      el.setAttribute('data-shown', '')
      if (animate) el.querySelectorAll<HTMLElement>('[data-count]').forEach(countUp)
    }

    let revealIO: IntersectionObserver | undefined
    if (!animate || !('IntersectionObserver' in window)) {
      reveals.forEach(show)
    } else {
      revealIO = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (!e.isIntersecting) continue
            show(e.target as HTMLElement)
            revealIO?.unobserve(e.target)
          }
        },
        { rootMargin: '0px 0px -10% 0px', threshold: 0.12 },
      )
      reveals.forEach((el) => revealIO!.observe(el))
    }

    // Scroll tour
    const tour = document.querySelector<HTMLElement>('[data-tour]')
    let tourIO: IntersectionObserver | undefined
    if (tour && 'IntersectionObserver' in window) {
      const steps = Array.from(tour.querySelectorAll<HTMLElement>('[data-step]'))
      // Each [data-screens] container (URL labels, screenshots) has one child per step.
      const groups = Array.from(tour.querySelectorAll<HTMLElement>('[data-screens]'))
      const setActive = (i: number) => {
        if (i < 0) return
        steps.forEach((s, j) => s.classList.toggle('is-active', j === i))
        groups.forEach((g) => Array.from(g.children).forEach((c, j) => c.classList.toggle('is-active', j === i)))
        tour.style.setProperty('--tour-progress', String((i + 1) / steps.length))
      }
      tourIO = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (e.isIntersecting) setActive(steps.indexOf(e.target as HTMLElement))
          }
        },
        // A thin band across the middle of the viewport.
        { rootMargin: '-48% 0px -48% 0px', threshold: 0 },
      )
      steps.forEach((s) => tourIO!.observe(s))
    }

    return () => {
      revealIO?.disconnect()
      tourIO?.disconnect()
    }
  }, [])

  return null
}
