import type { Page } from "@/lib/dashboard-types"
import {
  Webhook,
  ScanLine,
  Footprints,
  LayoutDashboard,
  Megaphone,
  Filter,
  ShoppingBag,
  ShieldCheck,
  Plug,
} from "lucide-react"

export const navigation: Array<{
  label: string
  links: Array<{ page: Page; label: string; Icon: typeof LayoutDashboard }>
}> = [
  {
    label: "Desempenho",
    links: [
      { page: "overview", label: "Visão geral", Icon: LayoutDashboard },
      { page: "campaigns", label: "Campanhas", Icon: Megaphone },
      { page: "funnel", label: "Funil", Icon: Filter },
      { page: "sales", label: "Vendas", Icon: ShoppingBag },
    ],
  },
  {
    label: "Rastreamento",
    links: [
      { page: "pixels", label: "Pixels", Icon: ScanLine },
      { page: "visits", label: "Visitas", Icon: Footprints },
    ],
  },
  {
    label: "Configurações",
    links: [
      { page: "meta-ads", label: "Meta Ads", Icon: Plug },
      { page: "webhooks", label: "Webhooks", Icon: Webhook },
      { page: "security", label: "Segurança", Icon: ShieldCheck },
    ],
  },
]

export function pageContext(page: Page) {
  for (const section of navigation) {
    const item = section.links.find((link) => link.page === page)
    if (item) return { section: section.label, title: item.label }
  }
  throw new Error("Página sem navegação")
}
