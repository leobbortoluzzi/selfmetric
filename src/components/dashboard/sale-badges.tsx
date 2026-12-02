import { type Sale } from "@/lib/dashboard-data"
import { Check, Clock3, CircleMinus } from "lucide-react"
import { Badge } from "@/components/ui/badge"

export function GatewayBadge({ gateway }: { gateway: Sale["gateway"] }) {
  return (
    <Badge
      className={`gateway-badge ${gateway === "Hotmart" ? "hotmart-badge" : "kiwify-badge"}`}
      variant="outline"
    >
      <i>{gateway[0]}</i>
      {gateway}
    </Badge>
  )
}

export function SaleStatus({ status }: { status: Sale["status"] }) {
  const className =
    status === "Aprovada"
      ? "approved"
      : status === "Aguardando"
        ? "pending"
        : "reversed"
  const Icon =
    className === "approved"
      ? Check
      : className === "pending"
        ? Clock3
        : CircleMinus
  return (
    <Badge
      className={`sale-status ${className}`}
      variant={className === "reversed" ? "destructive" : "secondary"}
    >
      <Icon aria-hidden="true" />
      {status}
    </Badge>
  )
}
