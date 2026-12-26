import {
  Pagination as PaginationNav,
  PaginationContent,
  PaginationItem,
} from "@/components/ui/pagination"
import { Button } from "@/components/ui/button"
import { ArrowLeft, ArrowRight } from "lucide-react"

type PaginationProps = {
  page: number
  totalItems: number
  pageSize: number
  onChange: (page: number) => void
  label: string
}

export function Pagination({
  page,
  totalItems,
  pageSize,
  onChange,
  label,
}: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize))
  if (totalPages <= 1) return null

  return (
    <PaginationNav
      aria-label={`Paginação de ${label}`}
      className="pagination mx-0 w-auto"
    >
      <PaginationContent className="gap-2">
        <PaginationItem>
          <Button
            variant="outline"
            size="icon"
            aria-label="Página anterior"
            disabled={page <= 1}
            onClick={() => onChange(page - 1)}
            type="button"
          >
            <ArrowLeft size={15} />
          </Button>
        </PaginationItem>
        <PaginationItem aria-current="page" className="current-page">
          {page} / {totalPages}
        </PaginationItem>
        <PaginationItem>
          <Button
            variant="outline"
            size="icon"
            aria-label="Próxima página"
            disabled={page >= totalPages}
            onClick={() => onChange(page + 1)}
            type="button"
          >
            <ArrowRight size={15} />
          </Button>
        </PaginationItem>
      </PaginationContent>
    </PaginationNav>
  )
}
