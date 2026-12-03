## Webhooks unificados — 03/10/2026

A nova página Webhooks substitui a configuração distribuída entre Integrações e
Tracking. A lista usa linhas, busca, estado e ações contextuais. O detalhe separa
Configuração, Mapeamento e Eventos. A captura tem URL própria; campos essenciais
aparecem primeiro e pagamento/comprador/atribuição ficam em expansão opcional.
A prévia usa o mesmo normalizador do Worker. Não há exportação nem novos estilos
fora de `DESIGN.md`. O botão de atualização de anúncios segue ao lado do sino.

Verificação desktop/mobile e evidências:
[Webhooks](audits/2026-10-03/unified-webhooks/checks.json).
Contrato, fontes e limitações: [webhooks.md](webhooks.md).

## Atualização por ícone no header — 02/10/2026

A ação de atualizar anúncios agora usa apenas o ícone de atualização, ao lado
do sino de notificações, na mesma linha em desktop e celular. O botão segue o
estilo dos outros ícones do header, mantém nome acessível e tooltip, e gira e
fica desabilitado durante a sincronização. Removido o layout de ações na
segunda linha.

Validação: lint, TypeScript, build, 79 testes e 13 verificações de navegador.
Alinhamento conferido em 320, 390, 768 e 1440px. Evidências em
[verificações do ícone](audits/2026-10-02/header-refresh-icon/checks.json).

## Header somente Meta — 02/10/2026

Removido o botão de atualização de vendas e sua ação manual. O header mantém
apenas **Atualizar anúncios**, com fonte de 12px e tamanho ajustado ao conteúdo
em desktop e celular. Vendas chegam por webhook; recarregar a página consulta
os novos pedidos.

Excluídos o consumidor legado de importações Hotmart/Kiwify, o tipo de mensagem
da fila e seus testes de compatibilidade. A fila processa Meta e câmbio; o
histórico de sincronizações apresenta apenas Meta. Não houve reset do banco,
alteração de migrations ou publicação.

Validação: lint, TypeScript, build e 79 testes; 9 verificações no navegador nas
8 páginas, com capturas em 320, 390, 768 e 1440px. APIs simuladas no navegador,
sem sincronização externa real. Evidências em
[verificações do header](audits/2026-10-02/header-meta-only/checks.json).

Os registros e capturas abaixo documentam versões anteriores da interface.

## Hotmart e Kiwify: somente webhook — 02/10/2026

Removidos os formulários, endpoints e clientes de importação por API dos dois
 gateways. Tokens, URLs, cópia, validação e remoção de webhook foram preservados.
Tarefas antigas da fila são encerradas sem chamadas externas; importações já
concluídas e vendas existentes permanecem preservadas. Meta Ads e CAPI continuam
com suas integrações atuais.

O header agora oferece **Atualizar vendas**, que consulta vendas já recebidas
por webhook, e **Atualizar anúncios**. A configuração de cada gateway ocupa uma
coluna, sem o espaço reservado ao antigo cartão de API.

Validação: lint, TypeScript, build e 81 testes. Capturas desktop e mobile em
`docs/audits/2026-10-02/webhook-only/`. As capturas anteriores são históricas.

# Revisão de design e UX — implementação

Atualização posterior: todas as opções de exportação foram removidas por
solicitação do usuário, incluindo os CSVs e seus helpers. As evidências abaixo
registram a revisão de design anterior a essa remoção. A tabela de valores
diários continua disponível para consulta na interface.

“Reconciliar vendas” e “Atualizar anúncios” agora existem apenas no cabeçalho
global fixo ao rolar, com fonte de 12px e estado de andamento compartilhado.
Em telas menores, as ações ocupam uma segunda linha para manter os rótulos
inteiros. A revisão dessa mudança está em
[verificações do cabeçalho](audits/2026-10-01/header-actions/checks.json).

Implementação dos 15 achados da [auditoria visual](visual-ux-audit.md),
revisada em 1 de outubro de 2026. O [DESIGN.md](../DESIGN.md) permanece
como fonte de identidade. A conexão com Refero foi dispensada pelo usuário;
os princípios de UX pesquisados na auditoria foram adaptados ao Selfmetric.

## Resultado por achado

| Achado               | Mudança implementada                                                                                                                                                                                                              | Evidência da revisão                                                                                                                                                                   |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A01 · Diálogos       | Detalhes de venda e ajuda usam o Dialog existente, com foco contido, Escape e retorno ao acionador.                                                                                                                               | [Venda](audits/2026-10-01/after/sale-dialog.png), [ajuda](audits/2026-10-01/after/help-dialog.png); navegação por Tab e Shift+Tab verificada.                                          |
| A02 · Feedback       | Avisos distinguem informação, sucesso e erro. Erros persistem até fechamento. Credenciais recebem erro no próprio diálogo, preservando os campos. Segurança identifica a confirmação inválida.                                    | [Credenciais com erro](audits/2026-10-01/after/credentials-error.png); persistência após seis segundos e foco de validação verificados.                                                |
| A03 · Dados reais    | Primeiro carregamento autenticado não herda contas fictícias nem apresenta zeros como resultado consultado. Falha bloqueia KPIs e série; última consulta e sincronização têm significados distintos.                              | [Carregando](audits/2026-10-01/after/overview-loading.png), [erro](audits/2026-10-01/after/overview-error.png), [workspace vazio](audits/2026-10-01/after/overview-empty.png).         |
| A04 · Fontes         | Conexões e configurações carregam independentemente, com estados de consulta, desconhecido e recuperação. Uma falha HTTP não vira “Não conectado”.                                                                                | [Integrações](audits/2026-10-01/after/integrações.png); falha e nova tentativa verificadas.                                                                                            |
| A05 · Sistema visual | Superfícies eggshell/taupe, divisórias stone, ações pretas, Inter 300 nos títulos, Inter 400/500 no conteúdo, cards de 20px, inputs de 4px e pills. Tema claro fixado conforme o documento.                                       | [Visão geral](audits/2026-10-01/after/overview-desktop.png), [entrada](audits/2026-10-01/after/login-320.png); contraste, cores e tipografia verificados.                              |
| A06 · Responsividade | KPIs essenciais preservam valores; controles refluem. Filtros adicionais podem ser recolhidos. Vendas prioriza produto, valor, status e detalhes, com metadados completos no diálogo. Tabelas rolam dentro de regiões acessíveis. | [320px](audits/2026-10-01/after/visão-geral-320.png), [Vendas 390px](audits/2026-10-01/after/vendas-390.png), [768px](audits/2026-10-01/after/visão-geral-768.png).                    |
| A07 · Remoção        | Remover token exige confirmação com plataforma e consequência. Mensagens de remoção de pixel esclarecem impacto; feedback distingue sucesso e falha.                                                                              | Cancelamento sem DELETE e confirmação com uma única requisição verificados.                                                                                                            |
| A08 · Hierarquia     | Investimento, receita e lucro formam o núcleo. ROAS, ROI e pedidos são uma faixa de eficiência. Perdas e impostos ficam em detalhe expansível; ícones e frases repetidos saíram dos KPIs.                                         | [Visão geral completa](audits/2026-10-01/after/overview-desktop.png).                                                                                                                  |
| A09 · Filtros        | Datas e critérios antecedem os resultados. Há “Todas as contas”, resumo de critérios ativos e limpeza contextual. “Aplicar período” recupera tipografia e preenchimento corretos.                                                 | [Campanhas](audits/2026-10-01/after/campanhas.png), [datas no celular](audits/2026-10-01/after/date-mobile.png); recuperação de busca vazia verificada.                                |
| A10 · Tabelas        | Cabeçalhos de Campanhas ordenam os resultados com `aria-sort`; razões sem denominador ficam no fim. Valores mantêm centavos, alinhamento e metadados legíveis. Vendas usa affordance de detalhes internos.                        | [Campanhas](audits/2026-10-01/after/campanhas.png), [Vendas](audits/2026-10-01/after/vendas.png); seleção e CSV de uma campanha verificados.                                           |
| A11 · Funil          | Uma sequência de etapas substitui cards aninhados. Cada etapa compara contagem e taxa anterior; origem Meta/gateways e natureza agregada ficam explícitas. Zero continua diferente de dado ausente.                               | [Funil](audits/2026-10-01/after/funil.png), [dados ausentes](audits/2026-10-01/after/funnel-live-missing.png).                                                                         |
| A12 · Continuidade   | Página, datas, filtros, buscas e paginação são refletidos na URL. Voltar e refresh restauram a análise. Menu mobile gerencia foco e Escape; rascunhos de Tracking protegem saída e fechamento da página.                          | Voltar, refresh, cancelamento de saída, rascunho preservado e remoção da proteção após salvar verificados.                                                                             |
| A13 · Instalação     | Tracking conduz configurar → instalar → verificar. Opções avançadas ficam subordinadas; o formulário do primeiro pixel vem antes das entregas. Links conectam as áreas de gateways.                                               | [Tracking](audits/2026-10-01/after/tracking-settings.png), [primeiro pixel](audits/2026-10-01/after/pixels-mobile.png), [recebimento](audits/2026-10-01/after/tracking-receiving.png). |
| A14 · Atribuição     | Vendas e coleta própria têm escopos separados, com Brasília/UTC explícitos. O relatório vazio oferece um próximo passo; não repete quatro resumos zerados. Limite de grupos fica perto da contagem.                               | [Atribuição vazia](audits/2026-10-01/after/attribution-empty.png).                                                                                                                     |
| A15 · Precisão       | Pontos do gráfico usam datas completas em pt-BR; CSV mantém ISO. Há tabela acessível de valores diários e estado explícito sem série. “Receita média por venda” comunica a unidade do cálculo.                                    | Datas de setembro/outubro e CSV verificados; números e fórmulas existentes preservados.                                                                                                |

## Validação

- `npm run lint`: passou.
- `npm run typecheck`: passou.
- `npm test`: 85 testes em 10 arquivos passaram.
- `npm run build`: passou para o client e o Worker.
- Navegador local: 29 cenários de comportamento passaram, sem erros de JavaScript.
- 25 inspeções de tela: sem overflow horizontal global em 320, 390, 768 e
  1440px. A coluna de conteúdo respeita 1280px em viewport de 1920px.
- Revisão visual de acesso, configuração inicial, telas analíticas,
  integrações, tracking, pixels, gateways, diálogos e estados assíncronos.
- Revisão dos estilos computados: sem conteúdo visível abaixo de 10px ou
  peso acima de 500 nas telas inspecionadas. A assinatura da marca é
  tratada conforme a exceção de wordmark do DESIGN.md.

Os registros estão em [observações visuais](audits/2026-10-01/after/observations.json),
[cenários principais](audits/2026-10-01/after/behavior-checks.json),
[cenários complementares](audits/2026-10-01/after/supplemental-checks.json) e
[tipografia computada](audits/2026-10-01/after/typography-review.json).

As verificações de navegador interceptaram APIs, credenciais e mutações em
um contexto isolado. Validam estados e interação da interface; OAuth real,
entrega real de CAPI e recebimento de webhooks em produção não foram
exercitados. “Verificar recebimento” consulta PageViews do workspace no dia
UTC, sem afirmar validação de um domínio específico.

## Revisão crítica final

A composição se organiza pela investigação do produto: investimento → venda
atribuída → receita → lucro estimado. A visão geral resume o resultado;
Campanhas apoia comparação; Vendas prioriza pedidos; o funil compara etapas;
Tracking conduz uma instalação verificável. Cada tarefa usa uma composição
própria, mantendo a mesma linguagem visual.

As alterações usam os componentes e o carregamento existentes, com helpers
pequenos para ordenação, URL e proteção de rascunho. As mudanças anteriores
do workspace, os endpoints, o banco e as regras de cálculo foram preservados.
