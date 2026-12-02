import { type SyncActivity } from "@/lib/dashboard-types"
import { type Sale } from "@/lib/dashboard-data"

export const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  maximumFractionDigits: 0,
})

export const compactCurrency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  notation: "compact",
  maximumFractionDigits: 1,
})

export const preciseCurrency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  maximumFractionDigits: 2,
})

export const numberFormat = new Intl.NumberFormat("pt-BR")

export function syncStatusLabel(status: SyncActivity["status"]) {
  if (status === "queued") return "Na fila"
  if (status === "running") return "Em andamento"
  if (status === "completed") return "Concluída"
  if (status === "partial") return "Concluída parcialmente"
  return "Falhou"
}

export function formatActivityDate(value: string) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return "Data indisponível"
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date)
}

export function formatPercent(value: number) {
  return new Intl.NumberFormat("pt-BR", {
    maximumFractionDigits: 1,
    minimumFractionDigits: 1,
  }).format(value)
}

export function funnelConversion(
  current: number | null,
  previous: number | null
) {
  if (current === null || previous === null || previous <= 0) return null
  return (current / previous) * 100
}

export function formatFunnelPercent(value: number | null) {
  return value === null ? "—" : `${formatPercent(value)}%`
}

export function gatewayLabel(provider: string): Sale["gateway"] {
  if (provider === "cartpanda") return "Cartpanda"
  if (provider === "mundpay") return "Mundpay"
  return provider === "kiwify"
    ? "Kiwify"
    : provider === "cakto"
      ? "Cakto"
      : provider === "kirvano"
        ? "Kirvano"
        : provider === "generic"
          ? "Genérico"
          : "Hotmart"
}
