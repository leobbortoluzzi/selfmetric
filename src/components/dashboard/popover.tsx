import { m } from "framer-motion"
import { createPortal } from "react-dom"
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"

type PopoverProps = {
  label: string
  trigger: ReactNode
  triggerClassName?: string
  panelClassName?: string
  portal?: boolean
  children: (close: () => void) => ReactNode
}

export function Popover({
  label,
  trigger,
  triggerClassName = "",
  panelClassName = "",
  portal = false,
  children,
}: PopoverProps) {
  const panelId = useId()
  const triggerId = `${panelId}-trigger`
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return

    function handleOutside(event: PointerEvent | FocusEvent) {
      if (
        event.target instanceof Node &&
        !root.current?.contains(event.target) &&
        !panelRef.current?.contains(event.target)
      )
        setOpen(false)
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }

    document.addEventListener("pointerdown", handleOutside)
    document.addEventListener("focusin", handleOutside)
    document.addEventListener("keydown", handleKeyDown)
    return () => {
      document.removeEventListener("pointerdown", handleOutside)
      document.removeEventListener("focusin", handleOutside)
      document.removeEventListener("keydown", handleKeyDown)
    }
  }, [open])

  useLayoutEffect(() => {
    if (!open || !portal) return

    function positionPanel() {
      const triggerRect = triggerRef.current?.getBoundingClientRect()
      const panel = panelRef.current
      if (!triggerRect || !panel) return

      const panelRect = { width: panel.offsetWidth, height: panel.offsetHeight }
      const margin = 12
      let top = triggerRect.bottom + 8
      if (top + panelRect.height > window.innerHeight - margin)
        top = triggerRect.top - panelRect.height - 8
      top = Math.max(
        margin,
        Math.min(top, window.innerHeight - panelRect.height - margin)
      )
      const left = Math.max(
        margin,
        Math.min(
          triggerRect.right - panelRect.width,
          window.innerWidth - panelRect.width - margin
        )
      )
      panel.style.top = `${top}px`
      panel.style.left = `${left}px`
      panel.style.visibility = "visible"
    }

    positionPanel()
    window.addEventListener("resize", positionPanel)
    document.addEventListener("scroll", positionPanel, true)
    return () => {
      window.removeEventListener("resize", positionPanel)
      document.removeEventListener("scroll", positionPanel, true)
    }
  }, [open, portal])

  useLayoutEffect(() => {
    if (open) panelRef.current?.focus({ preventScroll: true })
  }, [open])

  const close = () => {
    setOpen(false)
    document.getElementById(triggerId)?.focus({ preventScroll: true })
  }
  const panel = open ? (
    <m.div
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.13 }}
      aria-label={label}
      id={panelId}
      tabIndex={-1}
      className={`popover-panel ${panelClassName}`}
      ref={panelRef}
      role="dialog"
      style={
        portal
          ? {
              position: "fixed",
              top: 0,
              right: "auto",
              bottom: "auto",
              left: 0,
              maxHeight: "calc(100vh - 24px)",
              overflowY: "auto",
              visibility: "hidden",
            }
          : undefined
      }
    >
      {children(close)}
    </m.div>
  ) : null

  return (
    <div className="popover-root" ref={root}>
      <button
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-haspopup="dialog"
        aria-label={label}
        className={triggerClassName}
        onClick={() => setOpen((value) => !value)}
        id={triggerId}
        ref={triggerRef}
        type="button"
      >
        {trigger}
      </button>
      {panel &&
        (portal && typeof document !== "undefined"
          ? createPortal(panel, document.body)
          : !portal && panel)}
    </div>
  )
}
