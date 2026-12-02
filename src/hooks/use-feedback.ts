import { useState, useEffect, useCallback } from "react"
import { readToastFromUrl } from "@/lib/browser-state"

export type FeedbackKind = "info" | "success" | "error"
export type Notify = (message: string, kind?: FeedbackKind) => void

export function useFeedback() {
  const [feedback, setFeedback] = useState(() => ({
    message: readToastFromUrl(),
    kind: new URLSearchParams(window.location.search).has("integration_error")
      ? ("error" as FeedbackKind)
      : new URLSearchParams(window.location.search).get("integration") ===
          "meta"
        ? ("success" as FeedbackKind)
        : ("info" as FeedbackKind),
  }))
  const setToast = useCallback<Notify>((message, kind = "info") => {
    setFeedback({ message, kind })
  }, [])
  useEffect(() => {
    if (!feedback.message || feedback.kind === "error") return
    const timer = window.setTimeout(
      () => setFeedback({ message: "", kind: "info" }),
      6000
    )
    return () => window.clearTimeout(timer)
  }, [feedback])
  return { toast: feedback.message, toastKind: feedback.kind, setToast }
}
