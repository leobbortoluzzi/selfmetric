# Arquitetura do Selfmetric

## Interface

`src/App.tsx` verifica a sessão e apresenta o primeiro acesso ou o login.
Após a autenticação ou ao abrir a demonstração local, carrega `DashboardApp`
sob demanda. `DashboardContent` carrega cada página conforme a navegação.
O painel e as páginas oferecem uma opção de recarga se algum módulo falhar.

Os componentes do shadcn/ui ficam em `src/components/ui/`. O arquivo
`components.json` configura o estilo `base-nova`, com Base UI e Tailwind CSS.
As telas importam os controles por `@/components/ui/`. Os filtros de relatório
usam `Select` e os formulários de Webhooks usam `NativeSelect` para preservar
o seletor do sistema em dispositivos móveis. Os menus de período, colunas,
atividade e conta usam `Popover` para posicionamento e controle de foco.

Em telas de até 833 px, o menu lateral usa `Sheet`. As seções expansíveis usam
`Collapsible` e o gráfico usa `Slider` para navegar pelos dias com o teclado.
`AlertDialog` reúne as confirmações de descarte, remoção e restauração.
Ao recarregar ou fechar a aba, o navegador controla o aviso de alterações
não salvas.

`ReportFilters` mantém os mesmos controles de período, conta, produto e
gateway nos relatórios. O Framer Motion anima o indicador da página ativa,
os avisos e as barras do funil. A visão geral carrega o GSAP para revelar
as séries do gráfico.
Os dois respeitam a preferência de movimento reduzido do sistema.

`src/hooks/use-dashboard-controller.ts` coordena seleção e navegação. A URL
representa os filtros, períodos e páginas de resultados. `use-dashboard-metrics.ts`
deriva os indicadores e os resultados filtrados para o workspace e para a demonstração. O acesso a dados e os efeitos de
ciclo de vida ficam nos hooks de cada domínio:

- `use-auth-session`: verificação da sessão e estado de acesso.
- `use-dashboard-data`: métricas, contas e produtos.
- `use-sales-data`: vendas paginadas e resumo filtrado.
- `use-funnel-data`: métricas do funil.
- `use-sync-controller`: início, acompanhamento e histórico das sincronizações.
- `use-feedback` e `use-campaign-columns`: avisos e preferências locais.

`use-report-query` associa as respostas ao endereço e à revisão da consulta.
Ele cancela requisições ao mudar filtros ou desmontar. As telas iniciam consultas
conforme o relatório em exibição. Contas e produtos têm requisições e estados
de erro próprios, sem repetir a consulta a cada troca de período.

`src/lib/api-client.ts` oferece requisições JSON com credenciais, erros HTTP
identificáveis e verificação de cancelamento após decodificar a resposta.
`api-types.ts` descreve os dados recebidos; `sale-mapper.ts` converte esses dados
para a apresentação, distinguindo receita convertida e valores pendentes de PTAX.
As unidades monetárias e as fórmulas financeiras permanecem em `metrics.ts`.

## API e processamento

`worker/index.ts` é o ponto de entrada Cloudflare para HTTP, Cron e Queues.
`worker/app.ts` compõe a aplicação Hono e registra o tratamento de erros, o
middleware de acesso e as rotas. `worker/types.ts` define o contrato dos bindings
e do contexto HTTP, usando o `Env` gerado pelo Wrangler.

- `worker/middleware/access.ts`: inicialização do banco e controle de acesso às
  rotas privadas. No login, valida a origem e chama `auth/login-rate-limit.ts`
  antes de qualquer acesso ao D1. Deve ser registrado antes das rotas.
- `worker/auth/session.ts`: conta administrativa, emissão e persistência de sessões.
- `worker/routes/`: autenticação, integrações, analytics, vendas, sincronização e
  conexões, captura e recebimento de webhooks. O primeiro acesso exige um
  segredo de instalação separado da senha. Os receivers públicos usam URLs secretas próprias.
- `worker/repositories/dashboard.ts` agrega os relatórios. Os totais consideram
  todo o recorte. A tabela de campanhas carrega até 500 linhas por consulta.
- `worker/repositories/sales-scope.ts` aplica o mesmo período, conta, gateway
  e produto às consultas de vendas. A lista de contas usa um parâmetro D1.
- `worker/http.ts` valida e normaliza os parâmetros dos relatórios.
- `meta.ts`: integração externa e sincronização de anúncios.
- Vendas entram exclusivamente por webhook; a fila processa ingestão durável, sincronizações Meta e cotações de câmbio.
- `webhooks.ts` e `sale-enrichment.ts`: normalização, atribuição e ingestão de vendas.
- `tracking.ts` e `capi.ts`: coleta, atribuição e fila de conversões.
- `webhook-connections.ts`: origens, autenticação nativa, outbox, leases e consumidor.
- `src/lib/webhook-config.ts`: presets, seletores declarativos, validação e normalização compartilhada com a prévia.
- `migrations/0006_unified_webhooks.sql`: conexões, versões, sessões, amostras e entregas; unicidade de vendas por plataforma/origem/pedido.
- `database.ts` e `migrations/`: registro e aplicação das migrations D1.
- `queue-health.ts` registra falhas de transporte deduplicadas por mensagem e
  tentativa. Combina as observações com os estados de ingestão e sincronização
  no D1; não consulta o tamanho físico da fila de falhas.
- `scheduled.ts` executa tracking, CAPI, recuperação de webhooks e `retention.ts`
  independentemente. Registra o resultado de cada tarefa no D1 sem deixar que
  um disparo mais antigo sobrescreva o estado de um mais recente.
- `/api/operations/queue` e `/api/operations/installation` exigem sessão e não
  são cacheados. A checagem do cofre só verifica se há uma chave válida, sem
  criá-la ou retorná-la. A migração 0009 adiciona o esquema das observações e
  das execuções agendadas.

Rotas não devem importar a aplicação que as registra. Consultas e serviços não
importam componentes React. Tipos de apresentação não substituem valores do
banco: datas, identificadores e unidades monetárias são normalizados na ingestão.

Mantenha a deduplicação e a precedência de eventos na camada de ingestão. Uma
alteração de organização não deve modificar migrations já existentes, segredos,
IDs de eventos ou payloads persistidos da fila. O Worker continua usando o mesmo
Durable Object para criptografar as credenciais.

## Estilos e validação

`src/index.css` registra as dependências e a ordem da cascata. `foundation.css`
concentra os tokens e `theme.css` os mapeia para o Tailwind. A paleta usa
preto, branco e cinzas neutros. As ações principais, a página atual e o
período selecionado têm fundo preto e texto branco. O cartão de resultado
usa fundo grafite e identifica lucro ou prejuízo no rótulo. Ícones, contornos
e texto diferenciam os estados dos pedidos e os avisos de operação.

O app serve as fontes variáveis Geist para a interface e Geist Mono para código
localmente, sem consultar um serviço de fontes no navegador
([licença OFL](../public/licenses/geist.txt)). `design-system.css` define o
acabamento compartilhado e `reports.css` organiza filtros, indicadores e
gráficos. A linha preta contínua representa a receita e a cinza tracejada,
o investimento. É possível comparar ambas na mesma escala, isolar uma série
ou consultar os valores diários em tabela.

`tests/theme.test.ts` verifica a neutralidade das cores do tema, do ícone e
da barra do navegador, além do contraste dos textos, controles e séries.

Execute `npm run lint`, `npm run typecheck`, `npm test` e `npm run build` após
alterar os limites entre módulos. Os testes cobrem fórmulas, filtros, ingestão,
continuação de filas, tracking, CAPI, contraste e requisições HTTP.
Verifique também navegação, filtros e estados vazios no navegador, em desktop e
celular. O build local e os testes não confirmam credenciais reais nem publicam o
Worker.

Contrato completo: [Webhooks unificados](webhooks.md).

## Pixels, visitas e conexões Meta

A migração 0007 adiciona vínculos exclusivos por páginas/produtos, resumos de visitantes, referências de compras e conexões Meta nomeadas. `pixel-routing.ts` resolve o destino de eventos pelo caminho ou produto; a CAPI exige um destino explícito. As métricas de anúncios mantêm um snapshot de pixel por linha; um vínculo manual pode preencher linhas anteriores sem classificação, sem mover linhas já classificadas.

`journeys.ts` mantém resumos idempotentes por visitante e sessões e registra a visita atribuída no pedido. O cron remove eventos detalhados após 90 dias e tenta reparar vínculos pendentes em lotes pequenos com rotação por última tentativa. Resumos e snapshots mínimos de compras são preservados.

A API `/api/meta-connections` valida tokens com leitura de contas, criptografa os segredos e atribui uma conexão a cada conta. A fila inclui o ID da conexão; continuações preservam esse ID e param quando a conta é transferida. OAuth e configurações de App ID/Secret foram removidos. Tokens seguem em Authorization, sem aparecer nos cursores e URLs armazenados.
