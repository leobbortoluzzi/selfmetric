import type { Notify } from "@/hooks/use-feedback"
import { useState } from "react"
import {
  campaignSortValue,
  compareCampaignValues,
  type CampaignSortKey,
  type SortDirection,
} from "@/lib/campaign-sort"
import { type Campaign, type AdAccount } from "@/lib/dashboard-data"
import {
  type Level,
  type Period,
  type CampaignColumn,
} from "@/lib/dashboard-types"
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  EmptyDescription,
} from "@/components/ui/empty"
import {
  Search,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  MoreHorizontal,
  Copy,
  ShoppingBag,
  ExternalLink,
} from "lucide-react"
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table"
import { calculateNetPerformance } from "@/lib/metrics"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { numberFormat, preciseCurrency } from "@/lib/formatters"
import { Badge } from "@/components/ui/badge"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button"
import { copyCampaignId, openMetaAds } from "@/lib/meta-links"
import { Pagination } from "@/components/dashboard/pagination"

export function CampaignTable({
  rows,
  level,
  period,
  accounts: accountOptions,
  live,
  page,
  setPage,
  selectedIds,
  setSelectedIds,
  columns,
  onShowSales,
  onToast,
  onClearFilters,
}: {
  rows: Campaign[]
  level: Level
  period: Period
  accounts: AdAccount[]
  live: boolean
  page: number
  setPage: (page: number) => void
  selectedIds: string[]
  setSelectedIds: (ids: string[]) => void
  columns: Record<CampaignColumn, boolean>
  onShowSales: (campaign: Campaign) => void
  onToast: Notify
  onClearFilters: () => void
}) {
  const [sortKey, setSortKey] = useState<CampaignSortKey>("spend")
  const [sortDirection, setSortDirection] =
    useState<SortDirection>("descending")
  const sourceRows =
    live || level === "Campanhas"
      ? rows.map((campaign) => ({
          campaign,
          name: campaign.name,
          id: campaign.id,
          scale: 1,
        }))
      : rows.flatMap((campaign) =>
          (campaign.adsets?.length ? campaign.adsets : [campaign.name]).map(
            (name, index) => ({
              campaign,
              name:
                level === "Anúncios" ? `${name} · Criativo ${index + 1}` : name,
              id: `${campaign.id}-${index}`,
              scale: 0.5,
            })
          )
        )
  const expandedRows = sourceRows.toSorted((left, right) =>
    compareCampaignValues(
      campaignSortValue(
        left.campaign,
        sortKey,
        live ? 1 : (period / 14) * left.scale,
        left.name
      ),
      campaignSortValue(
        right.campaign,
        sortKey,
        live ? 1 : (period / 14) * right.scale,
        right.name
      ),
      sortDirection
    )
  )
  function sortHeader(key: CampaignSortKey, label: string) {
    return (
      <TableHead
        className={`${key === "name" || key === "account" ? "" : "numeric-cell"} column-${key}`}
        aria-sort={sortKey === key ? sortDirection : undefined}
      >
        <button
          className="table-sort"
          onClick={() => {
            setSortKey(key)
            setSortDirection(
              sortKey === key && sortDirection === "descending"
                ? "ascending"
                : "descending"
            )
            setPage(1)
          }}
          type="button"
        >
          {label}
          {sortKey === key ? (
            sortDirection === "ascending" ? (
              <ArrowUp size={14} />
            ) : (
              <ArrowDown size={14} />
            )
          ) : (
            <ArrowUpDown size={14} />
          )}
        </button>
      </TableHead>
    )
  }
  const pageSize = 10
  const totalPages = Math.max(1, Math.ceil(expandedRows.length / pageSize))
  const currentPage = Math.min(page, totalPages)
  const pageRows = expandedRows.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  )
  const pageEntityIds = [...new Set(pageRows.map((row) => row.id))]
  const allSelected =
    pageEntityIds.length > 0 &&
    pageEntityIds.every((id) => selectedIds.includes(id))

  function toggleCampaign(id: string, checked: boolean) {
    setSelectedIds(
      checked
        ? [...new Set([...selectedIds, id])]
        : selectedIds.filter((selectedId) => selectedId !== id)
    )
  }

  function togglePage(checked: boolean) {
    setSelectedIds(
      checked
        ? [...new Set([...selectedIds, ...pageEntityIds])]
        : selectedIds.filter((id) => !pageEntityIds.includes(id))
    )
  }

  if (!rows.length)
    return (
      <Empty className="empty-state">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Search />
          </EmptyMedia>
          <EmptyTitle>Nenhum item encontrado</EmptyTitle>
          <EmptyDescription>
            Tente ajustar os filtros para ampliar os resultados.
          </EmptyDescription>
        </EmptyHeader>
        <Button onClick={onClearFilters} variant="outline">
          Limpar filtros
        </Button>
        <Button
          onClick={() =>
            window.dispatchEvent(new CustomEvent("navigate-integrations"))
          }
          variant="ghost"
        >
          Conectar conta Meta
        </Button>
      </Empty>
    )

  return (
    <>
      <p className="table-scroll-hint">
        Deslize a tabela para comparar todas as métricas. Os cabeçalhos ordenam
        os resultados.
      </p>
      <Table
        className="data-table campaign-table"
        containerClassName="table-scroll"
        containerLabel="Resultados de campanhas; use as setas para rolar"
      >
        <TableHeader>
          <TableRow>
            <TableHead className="check-cell">
              <input
                aria-label={`Selecionar todos os itens desta página de ${level.toLocaleLowerCase("pt-BR")}`}
                checked={allSelected}
                onChange={(event) => togglePage(event.target.checked)}
                type="checkbox"
              />
            </TableHead>
            {sortHeader(
              "name",
              level === "Campanhas"
                ? "Campanha"
                : level === "Conjuntos"
                  ? "Conjunto de anúncios"
                  : "Anúncio"
            )}
            {columns.account && sortHeader("account", "Conta de anúncio")}
            {columns.spend && sortHeader("spend", "Investimento")}
            {columns.sales && sortHeader("sales", "Vendas")}
            {columns.revenue && sortHeader("revenue", "Receita líquida")}
            {columns.profit && sortHeader("profit", "Lucro est.")}
            {columns.roas && sortHeader("roas", "ROAS")}
            {columns.cpa && sortHeader("cpa", "CPA")}
            {columns.cpc && sortHeader("cpc", "CPC")}
            {columns.cpm && sortHeader("cpm", "CPM")}
            {columns.ctr && sortHeader("ctr", "CTR")}
            <TableHead aria-label="Ações" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {pageRows.map(({ campaign, name, id, scale: rowScale }) => {
            const factor = live ? 1 : (period / 14) * rowScale
            const spend = campaign.spend * factor
            const revenue = campaign.revenue * factor
            const rowOrders = Math.round(campaign.sales * factor)
            const clicks = campaign.clicks * factor
            const impressions = campaign.impressions * factor
            const rowProfit = calculateNetPerformance(spend, revenue).profit
            const account = accountOptions.find(
              (item) => item.id === campaign.accountId
            )
            const initials =
              account?.initials ??
              campaign.accountName
                ?.split(/\s+/)
                .slice(0, 2)
                .map((word) => word[0])
                .join("")
                .toUpperCase() ??
              "—"
            const roas = spend > 0 ? revenue / spend : null
            return (
              <TableRow key={id}>
                <TableCell className="check-cell">
                  <input
                    aria-label={`Selecionar campanha ${name}`}
                    checked={selectedIds.includes(id)}
                    onChange={(event) =>
                      toggleCampaign(id, event.target.checked)
                    }
                    type="checkbox"
                  />
                </TableCell>
                <TableCell>
                  <div className="campaign-cell">
                    <span className="campaign-copy">
                      <strong title={name}>{name}</strong>
                      <small>
                        <span
                          className={`status-dot ${campaign.status === "Ativa" ? "status-live" : campaign.status === "Pausada" ? "status-paused" : "status-unknown"}`}
                        />
                        {campaign.status}{" "}
                        <span className="cell-separator">·</span> ID{" "}
                        {id.slice(-6)}
                      </small>
                    </span>
                  </div>
                </TableCell>
                {columns.account && (
                  <TableCell className="column-account">
                    <div className="account-cell">
                      <Avatar className="table-avatar" size="sm">
                        <AvatarFallback>{initials}</AvatarFallback>
                      </Avatar>
                      <span>
                        {account?.name ??
                          campaign.accountName ??
                          campaign.accountId}
                      </span>
                    </div>
                  </TableCell>
                )}
                {columns.spend && (
                  <TableCell className="numeric-cell column-spend">
                    {campaign.fxMissing && spend === 0
                      ? "Aguardando PTAX"
                      : preciseCurrency.format(spend)}
                    {campaign.fxMissing && spend > 0 && (
                      <small className="currency-note">Conversão parcial</small>
                    )}
                  </TableCell>
                )}
                {columns.sales && (
                  <TableCell className="numeric-cell column-sales">
                    {numberFormat.format(rowOrders)}
                  </TableCell>
                )}
                {columns.revenue && (
                  <TableCell className="numeric-cell revenue-cell column-revenue">
                    {preciseCurrency.format(revenue)}
                  </TableCell>
                )}
                {columns.profit && (
                  <TableCell className="numeric-cell column-profit">
                    {preciseCurrency.format(rowProfit)}
                  </TableCell>
                )}
                {columns.roas && (
                  <TableCell className="column-roas">
                    <Badge
                      className="roas-badge"
                      variant={
                        roas !== null && roas >= 3 ? "default" : "secondary"
                      }
                    >
                      {roas === null
                        ? "—"
                        : `${roas.toFixed(2).replace(".", ",")}x`}
                    </Badge>
                  </TableCell>
                )}
                {columns.cpa && (
                  <TableCell className="numeric-cell column-cpa">
                    {rowOrders > 0
                      ? preciseCurrency.format(spend / rowOrders)
                      : "—"}
                  </TableCell>
                )}
                {columns.cpc && (
                  <TableCell className="numeric-cell column-cpc">
                    {clicks > 0 ? preciseCurrency.format(spend / clicks) : "—"}
                  </TableCell>
                )}
                {columns.cpm && (
                  <TableCell className="numeric-cell column-cpm">
                    {impressions > 0
                      ? preciseCurrency.format((spend / impressions) * 1000)
                      : "—"}
                  </TableCell>
                )}
                {columns.ctr && (
                  <TableCell className="numeric-cell column-ctr">
                    {impressions > 0
                      ? `${((clicks / impressions) * 100).toFixed(2).replace(".", ",")}%`
                      : "—"}
                  </TableCell>
                )}
                <TableCell>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          aria-label={`Opções para ${name}`}
                          className="row-menu"
                          size="icon"
                          variant="ghost"
                        >
                          <MoreHorizontal />
                        </Button>
                      }
                    />
                    <DropdownMenuContent
                      align="end"
                      className="row-action-menu"
                    >
                      <DropdownMenuGroup>
                        <DropdownMenuLabel>
                          Ações de {level.toLocaleLowerCase("pt-BR")}
                        </DropdownMenuLabel>
                        <DropdownMenuItem
                          onClick={() => void copyCampaignId(id, onToast)}
                        >
                          <Copy data-icon="inline-start" /> Copiar ID
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          onClick={() =>
                            onShowSales(
                              live ? { ...campaign, id, name } : campaign
                            )
                          }
                        >
                          <ShoppingBag data-icon="inline-start" />
                          Ver vendas atribuídas
                        </DropdownMenuItem>
                        {live && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onClick={() =>
                                openMetaAds(
                                  campaign.accountId,
                                  id,
                                  level,
                                  onToast
                                )
                              }
                            >
                              <ExternalLink data-icon="inline-start" />
                              Abrir no Meta Ads
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuGroup>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
      <div className="table-footer">
        <span>
          Exibindo{" "}
          <strong>
            {expandedRows.length ? (currentPage - 1) * pageSize + 1 : 0}–
            {Math.min(currentPage * pageSize, expandedRows.length)}
          </strong>{" "}
          de <strong>{expandedRows.length}</strong> linhas
        </span>
        <Pagination
          label="campanhas"
          onChange={setPage}
          page={currentPage}
          pageSize={pageSize}
          totalItems={expandedRows.length}
        />
      </div>
    </>
  )
}
