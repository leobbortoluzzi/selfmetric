import { apiRequest, sessionExpiredEvent } from "@/lib/api-client"
import { useState, useEffect } from "react"
import { type AuthState } from "@/lib/dashboard-types"
import { isLocalDemo } from "@/lib/dashboard-location"

export function useAuthSession() {
  const [demo] = useState(isLocalDemo)
  const [authState, setAuthState] = useState<AuthState>(
    demo ? "demo" : "checking"
  )

  const [sessionExpired, setSessionExpired] = useState(false)

  useEffect(() => {
    if (demo) return
    const controller = new AbortController()

    async function checkSession() {
      try {
        const result = await apiRequest<{
          configured?: boolean
          setupRequired?: boolean
          setupAvailable?: boolean
          authenticated?: boolean
        }>("/api/auth/session", { signal: controller.signal })
        if (
          typeof result.configured !== "boolean" ||
          typeof result.setupRequired !== "boolean" ||
          typeof result.authenticated !== "boolean"
        ) {
          throw new Error("Invalid session response")
        }

        if (controller.signal.aborted) return
        setAuthState(
          result.setupRequired
            ? result.setupAvailable === true
              ? "setup"
              : "setup-locked"
            : result.authenticated
              ? "authenticated"
              : "required"
        )
      } catch {
        if (!controller.signal.aborted) setAuthState("error")
      }
    }

    void checkSession()
    return () => {
      controller.abort()
    }
  }, [demo])
  useEffect(() => {
    if (authState !== "authenticated") return
    function expireSession() {
      setSessionExpired(true)
      setAuthState("required")
    }
    window.addEventListener(sessionExpiredEvent, expireSession)
    return () => window.removeEventListener(sessionExpiredEvent, expireSession)
  }, [authState])

  function enterWorkspace() {
    setSessionExpired(false)
    setAuthState("authenticated")
  }

  return {
    authState,
    sessionExpired,
    enterWorkspace,
    logOut: () => setAuthState("required"),
  }
}
