import { Button } from "@/components/ui/button"
import type { Notify } from "@/hooks/use-feedback"
import { useState } from "react"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Copy, X } from "lucide-react"
import type { Sale } from "@/lib/dashboard-data"

type SaleDetailsProps = {
  sale: Sale
  onClose: () => void
  onToast: Notify
}

export function SaleDetails({ sale, onClose, onToast }: SaleDetailsProps) {
  const [returnFocus] = useState(
    () => document.activeElement as HTMLElement | null
  )

  const [copyFeedback, setCopyFeedback] = useState("")

  async function copyId() {
    try {
      await navigator.clipboard.writeText(sale.id)
      setCopyFeedback("ID da transação copiado.")
      onToast("ID da transação copiado.", "success")
    } catch {
      setCopyFeedback(
        "Não foi possível copiar. Selecione o ID para copiar manualmente."
      )
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent
        className="sale-details-panel"
        showCloseButton={false}
        finalFocus={returnFocus ? { current: returnFocus } : undefined}
      >
        <div className="sale-details-heading">
          <div>
            <div className="panel-kicker">DETALHES DA TRANSAÇÃO</div>
            <DialogTitle id="sale-details-title">{sale.id}</DialogTitle>
          </div>
          <Button
            aria-label="Fechar detalhes"
            variant="ghost"
            size="icon"
            onClick={onClose}
            type="button"
          >
            <X size={17} />
          </Button>
        </div>
        <dl className="sale-details-list">
          <div>
            <dt>Produto</dt>
            <dd>{sale.product}</dd>
          </div>
          <div>
            <dt>Gateway</dt>
            <dd>{sale.gateway}</dd>
          </div>
          <div>
            <dt>Data</dt>
            <dd>{sale.date}</dd>
          </div>
          <div>
            <dt>Valor líquido/comissão</dt>
            <dd>{sale.amountLabel ?? formatBrl(sale.amount)}</dd>
          </div>
          <div>
            <dt>Valor bruto</dt>
            <dd>{sale.grossLabel ?? "Não informado"}</dd>
          </div>
          <div>
            <dt>Pagamento</dt>
            <dd>
              {({
                credit_card: "Cartão de crédito",
                pix: "Pix",
                boleto: "Boleto",
                paypal: "PayPal",
              }[sale.paymentMethod ?? ""] ??
                sale.paymentMethod) ||
                "Não informado"}
              {sale.installments ? ` · ${sale.installments} parcelas` : ""}
            </dd>
          </div>
          <div>
            <dt>Tipo de venda</dt>
            <dd>
              {sale.saleType === "affiliate"
                ? "Afiliado"
                : sale.saleType === "co-producer"
                  ? "Coprodutor"
                  : "Produtor"}
            </dd>
          </div>
          <div>
            <dt>Recorrência</dt>
            <dd>{sale.recurring ? "Sim" : "Não"}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>{sale.status}</dd>
          </div>
          <div>
            <dt>Atribuição</dt>
            <dd>{sale.matched ? sale.campaign : "Sem atribuição"}</dd>
          </div>
        </dl>
        <p className="sale-details-privacy">
          O selfmetric não armazena dados pessoais do comprador nesta tela.
        </p>
        {copyFeedback && <p role="status">{copyFeedback}</p>}
        <Button variant="outline" onClick={() => void copyId()} type="button">
          <Copy size={15} /> Copiar ID
        </Button>
      </DialogContent>
    </Dialog>
  )
}

function formatBrl(value: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value)
}
