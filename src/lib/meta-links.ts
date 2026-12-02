import type { Notify } from "@/hooks/use-feedback"
import { type Level } from "@/lib/dashboard-types"

export async function copyCampaignId(campaignId: string, onToast: Notify) {
  try {
    await navigator.clipboard.writeText(campaignId)
    onToast("ID da campanha copiado.", "success")
  } catch {
    onToast("Não foi possível copiar o ID.", "error")
  }
}

export function openMetaAds(
  accountId: string,
  entityId: string,
  level: Level,
  onToast: Notify
) {
  const query = new URLSearchParams({
    act: accountId.replace(/^act_/, ""),
  })
  const selectedKey =
    level === "Campanhas"
      ? "selected_campaign_ids"
      : level === "Conjuntos"
        ? "selected_adset_ids"
        : "selected_ad_ids"
  query.set(selectedKey, JSON.stringify([entityId]))
  const popup = window.open(
    `https://adsmanager.facebook.com/adsmanager/manage/campaigns?${query}`,
    "_blank"
  )
  if (popup) popup.opener = null
  else onToast("O navegador bloqueou a abertura do Meta Ads.", "error")
}
