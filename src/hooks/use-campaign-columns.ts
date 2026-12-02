import { useState, useEffect } from "react"
import { readCampaignColumns } from "@/lib/dashboard-config"

export function useCampaignColumns() {
  const [campaignColumns, setCampaignColumns] = useState(readCampaignColumns)

  useEffect(() => {
    try {
      window.localStorage.setItem(
        "pulso:campaign-columns",
        JSON.stringify(campaignColumns)
      )
    } catch {
      // Column preferences remain available in memory when storage is blocked.
    }
  }, [campaignColumns])
  return { campaignColumns, setCampaignColumns }
}
