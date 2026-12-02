import { useState } from "react"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { ArrowRight, CircleHelp, X } from "lucide-react"
import { Button } from "@/components/ui/button"

type HelpGuideProps = {
  onClose: () => void
  onOpenIntegrations: () => void
}

export function HelpGuide({ onClose, onOpenIntegrations }: HelpGuideProps) {
  const [returnFocus] = useState(
    () => document.activeElement as HTMLElement | null
  )

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent
        className="help-guide-dialog"
        showCloseButton={false}
        finalFocus={returnFocus ? { current: returnFocus } : undefined}
      >
        <div className="help-guide-heading">
          <span className="help-icon">
            <CircleHelp size={18} />
          </span>
          <button
            aria-label="Fechar ajuda"
            className="icon-button"
            onClick={onClose}
            type="button"
          >
            <X size={17} />
          </button>
        </div>
        <div className="panel-kicker">GUIA RÁPIDO</div>
        <DialogTitle id="help-guide-title">
          Conecte suas fontes de dados
        </DialogTitle>
        <ol className="help-guide-steps">
          <li>
            <strong>Adicione uma conexão Meta Ads</strong>
            <span>
              No menu da conta, abra Meta Ads e valide um token com ads_read.
            </span>
          </li>
          <li>
            <strong>Conecte suas contas de anúncio</strong>
            <span>
              Selecione as contas acessíveis pelo token e salve a conexão.
            </span>
          </li>
          <li>
            <strong>Crie seus webhooks</strong>
            <span>
              Em Webhooks, capture um teste, confira o mapeamento e ative a URL
              de produção.
            </span>
          </li>
          <li>
            <strong>Organize seus pixels</strong>
            <span>
              Em Pixels, vincule páginas e produtos e instale o script uma vez
              no site. Acompanhe a jornada em Visitas e as origens em Vendas.
            </span>
          </li>
          <li>
            <strong>Atualize os dados</strong>
            <span>
              No cabeçalho, use “Atualizar anúncios”. As vendas chegam por
              webhook; recarregue a página para consultar novos pedidos.
            </span>
          </li>
        </ol>
        <div className="help-guide-actions">
          <Button
            className="dashboard-action dashboard-action-secondary"
            variant="outline"
            size="lg"
            onClick={onClose}
            type="button"
          >
            Fechar
          </Button>
          <Button
            className="dashboard-action"
            size="lg"
            onClick={onOpenIntegrations}
            type="button"
          >
            Abrir integrações <ArrowRight data-icon="inline-end" />
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
