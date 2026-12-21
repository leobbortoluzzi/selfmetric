import type { Notify } from "@/hooks/use-feedback"
import { apiRequest } from "@/lib/api-client"
import { useState, useEffect, type Dispatch, type SetStateAction } from "react"
import { type SyncActivity, type AuthState } from "@/lib/dashboard-types"
import { type DateRange } from "@/lib/dashboard-dates"
import { type AdAccount } from "@/lib/dashboard-data"

export function useSyncController({
  authState,
  dateRange,
  accountFilter,
  adAccountList,
  dataRefresh,
  setToast,
  setDataRefresh,
}: {
  authState: AuthState
  dateRange: DateRange
  accountFilter: string
  adAccountList: AdAccount[]
  dataRefresh: number
  setToast: Notify
  setDataRefresh: Dispatch<SetStateAction<number>>
}) {
  const [recentActivity, setRecentActivity] = useState<SyncActivity[]>([])

  const [syncing, setSyncing] = useState(false)

  const [activeSyncId, setActiveSyncId] = useState("")

  useEffect(() => {
    if (authState !== "authenticated") return
    const controller = new AbortController()
    let timer = 0
    async function loadRecentActivity() {
      try {
        const result = await apiRequest<{ runs?: SyncActivity[] }>(
          "/api/sync/recent?limit=5",
          { signal: controller.signal }
        )
        if (!controller.signal.aborted) setRecentActivity(result.runs ?? [])
      } catch (error) {
        if (!controller.signal.aborted)
          console.error("recent_activity_load_failed", error)
      }
      if (!controller.signal.aborted && activeSyncId)
        timer = window.setTimeout(loadRecentActivity, 4000)
    }
    void loadRecentActivity()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [activeSyncId, authState, dataRefresh])

  useEffect(() => {
    if (!activeSyncId || authState !== "authenticated") return
    const controller = new AbortController()
    let timer = 0
    async function pollSync() {
      try {
        const result = await apiRequest<{
          status: string
          completed_count?: number
          requested_count?: number
        }>(
          `/api/sync/${activeSyncId}`,
          { signal: controller.signal },
          "Não foi possível consultar o andamento da sincronização."
        )
        if (controller.signal.aborted) return
        if (["completed", "partial", "failed"].includes(result.status)) {
          setActiveSyncId("")
          setSyncing(false)
          setDataRefresh((value) => value + 1)
          setToast(
            result.status === "completed"
              ? "Sincronização concluída. Os dados foram atualizados."
              : result.status === "partial"
                ? "Atualização parcial. Verifique as contas com erro."
                : "A sincronização falhou. Revise a integração e tente novamente.",
            result.status === "completed" ? "success" : "error"
          )
          return
        }
        timer = window.setTimeout(pollSync, 1500)
      } catch (error) {
        if (controller.signal.aborted) return
        setActiveSyncId("")
        setSyncing(false)
        setToast(
          error instanceof Error
            ? error.message
            : "Não foi possível consultar a sincronização.",
          "error"
        )
      }
    }
    timer = window.setTimeout(pollSync, 1200)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [activeSyncId, authState, setDataRefresh, setToast])

  async function requestSync() {
    if (!adAccountList.length) {
      setToast(
        "Conecte uma conta em Configurações → Meta Ads para atualizar os anúncios."
      )
      return
    }
    setSyncing(true)
    let queued = false
    try {
      const result = await apiRequest<{
        error?: string
        syncId?: string
      }>(
        "/api/meta/sync",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            from: dateRange.from,
            to: dateRange.to,
            accountIds:
              accountFilter === "all"
                ? adAccountList.map((account) => account.id)
                : [accountFilter],
          }),
        },
        "Conecte uma conta Meta para sincronizar."
      )
      if (result.syncId) {
        queued = true
        setActiveSyncId(result.syncId)
        setToast(
          "Atualização iniciada. As campanhas serão carregadas quando a fila terminar."
        )
      }
    } catch (error) {
      setToast(
        error instanceof Error
          ? error.message
          : "Não foi possível iniciar a atualização.",
        "error"
      )
    } finally {
      if (!queued) setSyncing(false)
    }
  }

  return {
    recentActivity,
    setRecentActivity,
    syncing,
    setSyncing,
    activeSyncId,
    setActiveSyncId,
    requestSync,
  }
}
