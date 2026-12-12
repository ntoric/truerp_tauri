"use client"

import { useToast } from "@/hooks/use-toast"
import { useAppearance } from "@/hooks/useAppearance"
import type { ToastPosition } from "@/lib/appearancePrefs"
import { cn } from "@/lib/utils"
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastIcon,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from "@/components/ui/toast"

// Appearance → Toast notifications → Screen position.
const VIEWPORT_POSITION: Record<ToastPosition, string> = {
  "top-left": "top-0 left-0 right-auto bottom-auto flex-col",
  "top-center": "top-0 left-1/2 right-auto bottom-auto -translate-x-1/2 flex-col",
  "top-right": "top-0 right-0 left-auto bottom-auto flex-col",
  "bottom-left": "bottom-[var(--app-bottom-nav-offset,0px)] left-0 right-auto top-auto flex-col-reverse",
  "bottom-center": "bottom-[var(--app-bottom-nav-offset,0px)] left-1/2 right-auto top-auto -translate-x-1/2 flex-col-reverse",
  "bottom-right": "bottom-[var(--app-bottom-nav-offset,0px)] right-0 left-auto top-auto flex-col-reverse",
}

const SWIPE: Record<ToastPosition, "left" | "right" | "up" | "down"> = {
  "top-left": "left",
  "top-center": "up",
  "top-right": "right",
  "bottom-left": "left",
  "bottom-center": "down",
  "bottom-right": "right",
}

export function Toaster() {
  const { toasts } = useToast()
  const { prefs } = useAppearance()

  return (
    <ToastProvider duration={prefs.toastDuration} swipeDirection={SWIPE[prefs.toastPosition]}>
      {toasts.map(function ({ id, title, description, action, variant, duration, ...props }) {
        const ms = duration ?? prefs.toastDuration
        return (
          <Toast key={id} variant={variant} duration={duration} {...props}>
            <ToastIcon variant={variant} />
            <div className="grid min-w-0 flex-1 gap-1">
              {title && <ToastTitle>{title}</ToastTitle>}
              {description && (
                <ToastDescription>{description}</ToastDescription>
              )}
            </div>
            {action}
            <ToastClose />
            {Number.isFinite(ms) && (
              <span aria-hidden="true" className="gr-toast-progress" style={{ animationDuration: `${ms}ms` }} />
            )}
          </Toast>
        )
      })}
      <ToastViewport className={cn(VIEWPORT_POSITION[prefs.toastPosition])} />
    </ToastProvider>
  )
}
