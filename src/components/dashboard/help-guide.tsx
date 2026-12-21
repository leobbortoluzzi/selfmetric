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
        <DialogTitle id="help-guide-title">
          Conecte suas fontes de dados
        </DialogTitle>
        <ol className="help-guide-steps">
          <li>
            <strong>Adicione uma conexão Meta Ads</strong>
            <span>Valide um token com a permissão ads_read.</span>
          </li>
          <li>
            <strong>Conecte suas contas de anúncio</strong>
            <span>Escolha as contas que deseja sincronizar e salve.</span>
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
              Use “Atualizar anúncios” no cabeçalho. Recarregue o painel para
              consultar as vendas recebidas por webhook.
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
            Abrir Meta Ads <ArrowRight data-icon="inline-end" />
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
