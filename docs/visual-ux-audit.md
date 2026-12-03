# Auditoria visual e de UX — Selfmetric

Data: 1 de outubro de 2026. Escopo: diagnóstico e recomendações, antes de alterar código.

O produto tem conteúdo próprio — atribuição entre Meta e gateways, comissão líquida, impostos estimados, reconciliação e CAPI — mas a composição atual dá mais destaque ao padrão de dashboard do que a essas tarefas. O principal problema é a soma de hierarquia indiferenciada, estados que reduzem a confiança nos dados e divergências em relação ao sistema visual escolhido.

Esta auditoria **não define uma identidade visual nova**. [DESIGN.md](../DESIGN.md), encontrado na raiz, é a única fonte de verdade. Nenhum arquivo de aplicação, configuração ou design foi alterado. As recomendações abaixo são decisões de UX propostas, subordinadas a esse documento.

## Evidência e limites

- Inspeção das oito áreas: Visão geral, Campanhas, Funil, Vendas, Integrações, Atribuição, Tracking e CAPI e Segurança; também login, configuração inicial, datas e detalhes de venda.
- Navegador local em 1440 × 1000 e 390 × 844; verificações adicionais em 320 × 740, 768 × 1024 e 1920 × 1080.
- Login inicial observado diretamente. Para acessar as demais telas, respostas da API foram interceptadas em um navegador isolado: demonstração, sessão autenticada, dados vazios, erros, carregamento, sucesso e configurações fictícias. Não foram usados segredos reais nem alteradas configurações salvas.
- Exercitados Tab, Escape, foco, hover, seleção, filtros de busca, rolagem horizontal, falha de credenciais, remoção de token e alteração de senha simuladas. Em Segurança, os três campos e o envio ficam desabilitados durante a operação; o sucesso limpa o formulário e apresenta confirmação.
- 25 screenshots selecionadas e [46 observações](audits/2026-10-01/observations.json). Nenhum erro JavaScript de página nas execuções concluídas. Isso não certifica o backend, OAuth, envio CAPI, leitura com tecnologia assistiva ou comportamento em todos os navegadores.
- A conexão Refero foi dispensada pelo usuário. Referências públicas são usadas apenas para princípios de UX, sem importar aparência ou tokens.
- Não foram executados lint, testes unitários ou build: esta entrega acrescenta documentação e evidências, sem implementação.

## Conformidade com a fonte de verdade

Valores atuais abaixo foram medidos no navegador; não são apenas inferências do CSS.

| Aspecto | DESIGN.md | Interface atual | Decisão necessária |
| --- | --- | --- | --- |
| Canvas | Eggshell `#fdfcfc` | `#ffffff` | Usar a superfície definida |
| Superfícies e divisores | Taupe `#f5f3f1`, Stone `#ebe8e4` | Cinzas frios e borda `#e5e7eb` | Recuperar os papéis das superfícies quentes |
| Ação principal | Preto, Inter 14px/500, pill | Azul `#2563eb`, 13px/650, radius ~5,6px | Restaurar o botão principal documentado |
| Títulos de 32px ou mais | Waldenburg 300 ou Inter 300; tracking −0,02em | Inter 650; 42px; tracking −0,045em | Usar a alternativa Inter 300 já autorizada |
| Cards | 20px, elevação discreta e seletiva | Radius ~9,6px; sombra de 10% em todos os KPIs | Adequar cards existentes, reduzir a quantidade de caixas |
| Inputs | Radius 4px | Vários tratamentos derivados de tokens e regras locais | Unificar pelo papel documentado |
| Tabs e tags | Pills | Tags pill, tabs retangulares | Conservar tags e corrigir os tabs |
| Cor na interface | Ações e links pretos; sparks reservados a visuais de produto | Azul em CTA, navegação, títulos, indicadores e links | Remover o papel de azul como cor global de interface |
| Composição larga | Max-width 1280px | `.page-content` chega a 1600px | Respeitar a largura documentada |
| Tema | Light | Padrão acompanha o sistema; tecla D ativa outra identidade | Seguir o tema documentado, sem inventar um sistema dark |

Bases: [foundation.css](../src/styles/foundation.css), [dashboard-theme.css](../src/styles/dashboard-theme.css), [reports.css](../src/styles/reports.css), [theme.css](../src/styles/theme.css), [ThemeProvider](../src/components/theme-provider.tsx).

O documento contém exemplos de uma página de marketing ElevenLabs. Esferas de áudio, logos de clientes e conteúdo daquela marca não cumprem um papel no Selfmetric. Não devem ser inseridos para simular personalidade. Também não se deve aplicar o intervalo de 96–125px entre seções de marketing a cada grupo de controles de relatório: a distinção entre seção e elemento precisa continuar explícita, com a escala de espaçamento e a densidade confortável existentes no documento.

Pills e cards de 20px são escolhas expressas da fonte de verdade. O problema não é essa forma em si: é transformar cada informação em um card igualmente importante.

## Achados priorizados

P1 = impacto alto na tarefa, acessibilidade, confiança ou conformidade visual. P2 = atrito relevante de análise e navegação. A prioridade não significa que todo item exige um novo componente.

### A01 · P1 · O modal de venda permite foco na interface encoberta

**Observação:** depois de abrir uma venda, Tab passa por “Copiar ID”, sai do diálogo e alcança a navegação lateral. Escape fecha, mas o componente não restaura explicitamente o foco no controle que abriu a venda. O guia de ajuda usa a mesma abordagem manual; nele a ausência de contenção é constatada pelo código.

**Efeito:** o usuário de teclado pode operar uma tela visualmente bloqueada, apesar de `aria-modal="true"`.

**Mudança cirúrgica:** usar a infraestrutura de Dialog já existente para esses dois diálogos, conservando conteúdo e layout; conter foco, devolver foco ao acionador e impedir interação com o fundo. Não há motivo para reconstruir a tela de vendas.

Evidência: [modal](audits/2026-10-01/07-sale-details.png), observação `modal-tab-cycle`, [sale-details.tsx](../src/components/dashboard/sale-details.tsx) e [help-guide.tsx](../src/components/dashboard/help-guide.tsx). A contenção e a devolução de foco seguem o [padrão de diálogo modal do W3C](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/).

### A02 · P1 · Erros usam ícone de sucesso e podem ficar invisíveis

**Observação:** uma falha simulada de atualização mostra um check. Na conexão Hotmart, o erro é enviado ao toast fora do diálogo: toast em z-index 40, backdrop em 50, sem erro dentro do formulário. O feedback também deixa de estar disponível na consulta por papel acessível enquanto o diálogo está aberto. O toast desaparece após 3,6 segundos.

**Efeito:** quem está corrigindo credenciais não vê uma explicação acionável. Em outras operações, a iconografia comunica sucesso para uma falha.

**Mudança cirúrgica:** manter erros persistentes dentro do formulário ou grupo de ação que falhou; distinguir sucesso, informação e erro semanticamente; reservar o check para sucesso. Usar os papéis visuais existentes do DESIGN.md, sem inventar uma paleta de estados.

Evidência: [erro com check](audits/2026-10-01/32-error-toast-demo.png), [erro encoberto pelo modal](audits/2026-10-01/11-api-error-toast.png), [dashboard-app.tsx](../src/components/dashboard/dashboard-app.tsx), [use-feedback.ts](../src/hooks/use-feedback.ts) e [integrations-page.tsx](../src/components/dashboard/integrations-page.tsx).

### A03 · P1 · Falha, carregamento e ausência de integração parecem resultado zero

**Observação:** a Visão geral mostra KPIs zerados tanto no primeiro carregamento quanto depois de uma falha. Após erro, o gráfico vira uma série plana de zero. Uma sessão autenticada sem contas continua mostrando “Dados conectados”. Durante o primeiro carregamento autenticado, aparecem temporariamente as contas de exemplo, porque a lista começa com os dados de demonstração.

**Efeito:** “não consegui consultar” pode ser interpretado como “não houve receita”. O produto depende da confiança na relação entre anúncios e vendas; esse é um problema central de UX.

**Mudança cirúrgica:** distinguir primeiro carregamento, erro, workspace sem conexão e período sem movimento. Exibir números zero apenas quando há resposta válida; identificar dados anteriores quando forem mantidos durante atualização; oferecer “Conectar fontes” quando necessário. Derivar o status do estado real das fontes e da sincronização, com horário da última atualização.

Evidência: [erro](audits/2026-10-01/27-overview-error.png), [carregamento](audits/2026-10-01/28-overview-loading.png), [use-dashboard-data.ts](../src/hooks/use-dashboard-data.ts), [use-dashboard-metrics.ts](../src/hooks/use-dashboard-metrics.ts), [dashboard-topbar.tsx](../src/components/dashboard/dashboard-topbar.tsx).

### A04 · P1 · Integrações confunde falha de consulta com desconexão

**Observação:** respostas 503 para `/api/integrations` e `/api/settings` deixam os badges como “Não conectado” e “Não configurado”, sem mensagem de erro. A implementação ignora respostas não OK e rejeições dessas duas consultas.

**Efeito:** o usuário pode tentar reconfigurar uma conexão válida quando o estado está apenas desconhecido.

**Mudança cirúrgica:** mostrar carregamento inicial, falha de consulta e estado conhecido separadamente. Dar retry junto à fonte afetada. Preservar o formulário funcional e seus bloqueios de envio.

Evidência: [estado após falha simulada](audits/2026-10-01/09-integrations-desktop.png), [integrations-page.tsx](../src/components/dashboard/integrations-page.tsx).

### A05 · P1 · A identidade implementada diverge do DESIGN.md

**Observação:** as diferenças de cores, pesos, radius, sombras, tabs, largura e tema estão na tabela de conformidade. O gradiente azul do login é decorativo, enquanto o documento restringe cor a visuais de produto.

**Efeito:** a interface usa uma linguagem de dashboard azul convencional que substitui a direção escolhida. Acrescentar outra referência visual só aumentaria a distância da fonte de verdade.

**Mudança cirúrgica:** corrigir os tokens semânticos e os componentes usados de fato, depois retirar overrides conflitantes. Usar Inter 300 para os títulos evita adquirir uma fonte nova. Não criar outro arquivo de CSS que apenas sobreponha o conjunto atual.

Evidência: [visão geral](audits/2026-10-01/02-overview-desktop.png) e tabela de conformidade acima.

### A06 · P1 · A responsividade preserva caixas, mas perde informação importante

**Observação:** a 390px, Campanhas demora cerca de 1.450px de rolagem até a primeira linha. Vendas tem tabela de 883px dentro de 364px: valor, status e detalhes ficam à direita da área inicial. A 320px, o valor de lucro é truncado e os controles do gráfico ultrapassam o painel; a página esconde parte deles. A 768px, a faixa de métricas secundárias leva o documento a 802px de largura.

**Efeito:** a tarefa principal exige rolagens longas e laterais antes de produzir uma comparação útil. Não é suficiente impedir overflow global.

**Mudança cirúrgica:** encurtar os grupos anteriores à tabela; priorizar campos essenciais no celular; manter uma indicação explícita de colunas adicionais quando houver rolagem horizontal. Permitir reflow dos controles do gráfico e da faixa secundária. Ajustar a composição dos números antes de reduzi-los ou truncá-los.

Evidência: [Campanhas mobile](audits/2026-10-01/18-campaigns-mobile.png), [Vendas mobile](audits/2026-10-01/19-sales-mobile.png), [320px](audits/2026-10-01/35-overview-320.png), [tablet](audits/2026-10-01/36-overview-tablet.png). A tabela continua útil em desktop; não precisa virar uma grade de cards.

### A07 · P1 · Remover token não tem proteção equivalente às outras ações destrutivas

**Observação:** “Remover token” em Integrações dispara DELETE imediatamente. Na simulação, a requisição ocorreu sem confirmação. Remover pixel e desativar webhook em Tracking usam confirmação nativa, mas com padrões de mensagem diferentes.

**Efeito:** uma ação secundária pode interromper recebimento de pedidos por engano.

**Mudança cirúrgica:** confirmar a remoção informando plataforma e consequência concreta; permitir cancelar; dar feedback de resultado no contexto da integração. Harmonizar os textos das confirmações existentes sem trocar componentes funcionais apenas por aparência.

Evidência: observação `remove-token-simulated`, [integrations-page.tsx](../src/components/dashboard/integrations-page.tsx), [tracking-page.tsx](../src/components/dashboard/tracking-page.tsx). Todas as requisições de mutação da auditoria foram interceptadas.

### A08 · P2 · Onze KPIs equivalentes diluem a pergunta principal

**Observação:** Investimento, Receita, Lucro, ROAS, ROI, reembolsos, ARPU, chargebacks e dois impostos recebem o mesmo card, ícone, tooltip e frase “no período selecionado”. O gráfico começa aproximadamente em y=1.020px no desktop de demonstração. No celular, os cards se estendem por seis fileiras.

**Efeito:** resultado principal, eficiência e deduções parecem ter a mesma importância. O usuário precisa descobrir a hierarquia sozinho.

**Mudança cirúrgica:** apresentar investimento → receita → lucro como núcleo; agrupar ROAS/ROI como eficiência; organizar perdas e impostos em detalhe subordinado. Trazer a evolução temporal para perto do resultado. Retirar ícones que apenas repetem um rótulo e a frase idêntica de cada indicador, conservando ajuda quando explica o cálculo.

Evidência: [desktop](audits/2026-10-01/02-overview-desktop.png), [mobile](audits/2026-10-01/16-overview-mobile.png), [overview-page.tsx](../src/components/dashboard/overview-page.tsx), [metric-card.tsx](../src/components/dashboard/metric-card.tsx). A identidade permanece a do DESIGN.md; a mudança é de prioridade e composição.

### A09 · P2 · Filtros mudam de posição e falta recuperação rápida

**Observação:** Visão geral coloca filtros antes dos KPIs; Campanhas separa datas, resumo e filtros; Vendas coloca resumo antes das datas e distribui filtros pelo cabeçalho e outra faixa. Não há “Limpar filtros” nos estados vazios. A conta escolhida na sidebar persiste em outras telas, sem opção “Todas” na própria lista. O período aparece no cabeçalho, nos presets e em um controle de datas de apenas 9px.

**Efeito:** fica menos claro quais controles afetam os números. Uma busca vazia pede ajustar filtros, mas não oferece recuperação direta.

**Mudança cirúrgica:** colocar o contexto aplicável antes dos resultados em todas as telas analíticas, com rótulos estáveis e resumo dos filtros ativos; oferecer limpeza contextual. No celular, dar acesso rápido a filtros adicionais sem empurrar toda a tarefa para baixo. Não ocultar filtros ativos dentro de um painel fechado sem indicação.

**Defeito específico:** “Aplicar período” está habilitado, mas aparece em 9px, sem preenchimento, como se estivesse inativo. A regra `.period-switch button` também atinge o botão dentro do formulário do popover. Corrigir o escopo da regra, mantendo a validação de até 120 dias.

Evidência: [vazio de Campanhas](audits/2026-10-01/05-campaigns-empty.png), [datas mobile](audits/2026-10-01/17-date-mobile.png), observação `date-form-specific`, [dashboard-base.css](../src/styles/dashboard-base.css), [date-range-control.tsx](../src/components/dashboard/date-range-control.tsx).

### A10 · P2 · Tabelas exibem informação, mas ajudam pouco a compará-la

**Observação:** Campanhas não oferece ordenação nos cabeçalhos de métricas. ID e conta competem com os campos de resultado; ícones repetidos não diferenciam as entidades. Vendas abre um diálogo interno com um ícone de link externo. Datas continuam em 8px por uma regra `!important`, apesar de regras posteriores tentarem aumentá-las. Informações das contas também ficam excessivamente pequenas.

**Efeito:** localizar maior gasto, menor retorno ou uma transação específica exige mais leitura e memória. Parte da informação operacional perde legibilidade.

**Mudança cirúrgica:** ordenar colunas analíticas relevantes; alinhar cabeçalho e valores numéricos; manter nomes de entidades como âncora da leitura; tornar metadados essenciais legíveis com a escala documentada. Usar affordance de “Detalhes” para navegação interna. Conservar seleção, coluna configurável, paginação e exportação existentes.

Evidência: [Campanhas](audits/2026-10-01/04-campaigns-desktop.png), [Vendas](audits/2026-10-01/06-sales-desktop.png), [campaign-table.tsx](../src/components/dashboard/campaign-table.tsx), [sales-page.tsx](../src/components/dashboard/sales-page.tsx), [dashboard-base.css](../src/styles/dashboard-base.css).

### A11 · P2 · O funil não evidencia a transição que precisa ser investigada

**Observação:** há cinco cards dentro de outro card. As barras usam todas as impressões como base; depois da primeira etapa, tornam-se quase invisíveis. As taxas entre etapas, mais úteis para localizar a queda, aparecem como badges pequenos. “Evento PageView” e “Evento InitiateCheckout” sugerem coleta própria, mas o endpoint lê essas etapas de `ad_metrics` da Meta. Os volumes não representam uma coorte de pessoas acompanhadas individualmente.

**Efeito:** a forma lembra uma grade de KPIs e enfraquece a leitura de percurso. A origem dos dados pode ser confundida com o tracking próprio.

**Mudança cirúrgica:** apresentar uma sequência com contagem e taxa anterior em posições comparáveis, explicitando origem e significado da base. Usar uma composição compacta de etapas no celular. Preservar a distinção já correta entre zero e “Sem dado”. Não representar essas taxas agregadas como abandono comprovado de uma coorte.

Evidência: [funil](audits/2026-10-01/08-funnel-desktop.png), [funnel-page.tsx](../src/components/dashboard/funnel-page.tsx), [analytics.ts](../worker/routes/analytics.ts).

### A12 · P2 · Navegação e rascunhos não preservam contexto suficiente

**Observação:** mudar de tela não altera a URL; refresh retorna à Visão geral. Links diretos e Voltar não representam a análise atual. Navegação apaga buscas e seleções. No menu mobile, Escape não fecha e o acionador não possui `aria-expanded`; o foco continua no botão “Abrir menu”. Alterar um domínio em Tracking, sair e voltar descarta o texto sem aviso, enquanto alternar tabs conserva o rascunho.

**Efeito:** investigar campanha → vendas → retornar perde parte do contexto. Configurar tracking longo cria risco de retrabalho.

**Mudança cirúrgica:** refletir página e contexto relevante na URL usando a infraestrutura atual, preservando retorno à análise; gerenciar foco e fechamento do menu mobile; indicar alterações não salvas e proteger a saída do formulário quando houver rascunho. Não introduzir um roteador ou sistema global de formulários sem necessidade.

Evidência: observações `mobile-nav-escape`, `tracking-unsaved-tab`, `tracking-unsaved-navigation`, [use-dashboard-controller.ts](../src/hooks/use-dashboard-controller.ts), [dashboard-sidebar.tsx](../src/components/dashboard/dashboard-sidebar.tsx), [tracking-page.tsx](../src/components/dashboard/tracking-page.tsx).

### A13 · P2 · Conectar fontes e comprovar funcionamento são tarefas separadas demais

**Observação:** Hotmart/Kiwify ficam em Integrações; Cakto/Kirvano/Genérico em Tracking. O usuário que busca conectar um gateway precisa conhecer essa divisão. Em Tracking, instalar script e identificar anúncios ficam depois do formulário longo. No celular sem pixels, dois blocos vazios precedem o formulário de adicionar o primeiro pixel. Não há etapa clara de “evento recebido” que conclua a instalação do script.

**Efeito:** configurar não comunica de forma suficiente quando a fonte está pronta para produzir dados úteis.

**Mudança cirúrgica:** oferecer entrada e links claros entre as fontes, sem reorganizar o backend; colocar o primeiro passo útil à frente quando estiver vazio; reduzir o peso de controles avançados opcionais; conduzir salvar → instalar → verificar recebimento. Não tratar token salvo como prova de fluxo de eventos válido.

Evidência: [Tracking](audits/2026-10-01/24-tracking-settings.png), [primeiro pixel](audits/2026-10-01/25-pixels-empty.png), [pixel mobile](audits/2026-10-01/40-pixels-mobile.png). O princípio de validar recebimento aparece no [Source Debugger do Segment](https://www.twilio.com/docs/segment/connections/sources/debugger); isso não exige copiar sua interface nem construir todo um debugger agora.

### A14 · P2 · Atribuição mistura escopos e repete estados vazios

**Observação:** o filtro da página não se aplica aos eventos próprios, e esse bloco usa UTC; receita por hora usa Brasília. A exceção é informada, mas dentro de um painel secundário. Sem vendas, aparecem quatro resumos zerados e vários painéis vazios. O relatório pode terminar em 500 grupos, informado no rodapé do bloco.

**Efeito:** a composição sugere uma comparação homogênea entre conteúdos com escopos diferentes; o estado inicial fica extenso sem uma tarefa seguinte clara.

**Mudança cirúrgica:** tornar escopo e fuso explícitos no título/contexto de cada conjunto; separar a leitura operacional de eventos da comparação de vendas; apresentar um vazio principal que indique conexão, período ou filtro a ajustar. Manter a informação sobre truncamento perto da contagem dos resultados.

Evidência: [atribuição vazia](audits/2026-10-01/23-attribution-empty.png), [attribution-page.tsx](../src/components/dashboard/attribution-page.tsx).

### A15 · P2 · Datas e termos de métricas precisam ser mais precisos

**Observação por código:** o tooltip SVG do gráfico adiciona literalmente `out` a todo ponto, mesmo quando o período inclui setembro ou outro mês. A série autenticada fornece somente o dia como label. ARPU é calculado por venda/pedido aprovado, não por usuário distinto; a ressalva está no tooltip e no rodapé.

**Efeito:** datas podem estar erradas no ponto consultado e um termo conhecido pode comunicar outra unidade de análise.

**Mudança cirúrgica:** carregar a data completa até o ponto do gráfico e formatá-la em pt-BR; usar “Receita média por venda” para a aproximação atualmente chamada ARPU, conservando o cálculo. Disponibilizar valores do gráfico também por um caminho acessível, além do hover nativo; a exportação CSV já pode ser aproveitada.

Evidência: [performance-chart.tsx](../src/components/dashboard/performance-chart.tsx), [use-dashboard-data.ts](../src/hooks/use-dashboard-data.ts), [overview-page.tsx](../src/components/dashboard/overview-page.tsx). Não foi realizada uma auditoria contábil dos cálculos.

## Composição proposta por tarefa

Estas propostas não acrescentam tokens nem componentes por preferência estética.

| Tela | Pergunta do usuário | Hierarquia e ação propostas |
| --- | --- | --- |
| Visão geral | Quanto investi, quanto entrou e quanto sobrou? | Resultado principal → evolução temporal → eficiência → perdas e deduções. No workspace vazio, conectar fontes é a ação principal; atualização é ferramenta operacional quando há fontes |
| Campanhas | Onde há melhor resultado e onde preciso investigar? | Contexto de filtros → resumo compacto → tabela ordenável → vendas atribuídas/Meta. Reduzir a sequência de caixas antes da tabela |
| Vendas | Qual pedido chegou, com que valor/status e de onde? | Contexto → tabela com produto, valor e status prioritários; ID como referência secundária; detalhes internos claros |
| Funil | Entre quais etapas muda o volume? | Sequência comparável de etapas, taxas anteriores legíveis e origem dos dados explícita |
| Integrações | Qual fonte preciso conectar e qual próximo passo? | Estado confiável → configuração necessária → autorização → primeira atualização. Falhas no próprio contexto da fonte |
| Tracking e CAPI | Como instalar e saber que está funcionando? | Configuração essencial → instalação → evidência de recebimento; regras avançadas subordinadas. Primeiro pixel à frente quando não há nenhum |
| Atribuição | Que origem trouxe receita e como aprovaram os pagamentos? | Agrupamento e filtros claros → comparação por origem → pagamentos; eventos próprios identificados como outro escopo |
| Segurança e acesso | Como entrar ou trocar minha senha? | Formulário direto, erro acionável e feedback persistente quando necessário; manter validação e bloqueio já existentes |

## O que já funciona e deve ser preservado

- Vocabulário específico do produto, relação entre Meta/gateways, explicação de impostos estimados e diferença entre comissão líquida e bruto.
- Rótulos de campos, autocomplete de senhas, validação nativa, limite de datas e vários estados desabilitados. Há [foco visível](audits/2026-10-01/43-keyboard-focus.png).
- Tabs e selects com infraestrutura acessível, menus de ações, paginação e exportação. [Seleção de campanhas](audits/2026-10-01/44-campaign-selection.png) oferece exportar e limpar seleção.
- Tratamento de valor em moeda original enquanto aguarda PTAX nos dados autenticados; não trocar essa informação por zero.
- Campos e conteúdo preservados após falha de credenciais; o problema é a localização do erro, não a necessidade de reescrever o formulário.
- Em Segurança, bloqueio dos três campos durante envio e [confirmação de sucesso](audits/2026-10-01/42-security-success.png).
- Zero versus ausência de dado no funil, documentação contextual e composição simples. Espaço livre numa tela de configuração não precisa ser preenchido com cards.

## Sequência de mudanças cirúrgicas

1. **Confiabilidade e acesso:** A01–A04 e A07. Erros visíveis e contextualizados, estados de dados corretos, confirmação destrutiva e foco modal consistente.
2. **Sistema visual:** A05. Corrigir tokens e componentes existentes para o DESIGN.md, eliminando regras conflitantes nos pontos tocados. As sete folhas de estilo têm várias definições sobrepostas; acrescentar uma oitava não resolve a causa.
3. **Análise e responsividade:** A06, A08–A11 e A14. Reorganizar informação conforme a tarefa, aproximar filtros dos resultados e preservar dados essenciais em telas estreitas.
4. **Continuidade e instalação:** A12, A13 e A15. Guardar contexto de análise, proteger rascunhos, esclarecer instalação e corrigir termos/datas.

Cada bloco deve ser revisado na tela inteira antes de avançar. A validação após implementação deve incluir lint, typecheck, testes existentes, build e screenshots do fluxo afetado, conforme AGENTS.md. Testes novos só onde verificarem um comportamento relevante.

## Critérios de aceitação para a próxima implementação

- A tela usa as superfícies, cores, pesos, spacing e formas do DESIGN.md. Não há uma nova identidade extraída de referência externa.
- A primeira leitura explica a tarefa principal; não exige percorrer onze cards ou vários painéis vazios para descobrir o próximo passo.
- Um erro não aparece com check, não desaparece atrás de modal e não é apresentado como resultado zero.
- Cada estado de fonte diferencia carregando, desconhecido, desconectado, conectado e falha operacional.
- Há recuperação clara de busca/filtro vazio, proteção de remoção e feedback de validação no formulário.
- Tab não sai de um modal aberto; Escape e devolução de foco são previsíveis. Alvos de ajuda têm área confortável, preservando seu tamanho visual. Os atuais 16–18px merecem revisão de espaçamento e área acionável; tamanho isolado não basta para declarar falha WCAG, pois há [exceções de espaçamento](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum).
- Em 320, 390 e 768px, valores essenciais e ações permanecem legíveis e acessíveis; tabelas podem rolar dentro do contêiner com indicação adequada.
- Mesmas métricas mostram a mesma definição e mesmo escopo nas telas relacionadas; dados parciais são reconhecíveis.
- Navegação e rascunhos não causam perda silenciosa de contexto ou trabalho.

## Referências de UX e decisões derivadas

| Referência | Princípio observado | Aplicação proposta ao Selfmetric |
| --- | --- | --- |
| [Plausible — visão do dashboard](https://plausible.io/docs/guided-tour) | Métricas principais próximas do gráfico; exploração por filtros; relatórios ordenáveis | Aproximar resultado e evolução; apoiar investigação de campanhas com ordenação e contexto persistente |
| [Segment — Source Debugger](https://www.twilio.com/docs/segment/connections/sources/debugger) | Confirmar que eventos chegam à fonte | Distinguir configuração salva de instalação que já recebe eventos |
| [W3C — diálogo modal](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) | Foco contido e retorno previsível | Corrigir detalhes de venda e ajuda com o Dialog existente |

Estas são adaptações de princípios de comportamento. Não autorizam importar a aparência dos produtos citados.

## Revisão contra UI genérica

A combinação atual de CTA azul, títulos semibold muito apertados, ícones repetidos, resumos em grades e caixas com sombras iguais comunica um dashboard convencional. O conteúdo já contém a diferença do Selfmetric; a composição precisa torná-la evidente.

A decisão específica deste produto é organizar **investimento → venda atribuída → receita → lucro estimado**, expondo origem, estado de sincronização e limitações de cada número. Essa estrutura pode usar a tipografia leve, os pills pretos e as superfícies quentes já definidos, sem gradientes decorativos, esferas de áudio ou ornamentação adicional.

O alvo da próxima implementação é melhorar essa leitura e os fluxos reais. Não é trocar uma coleção de cards genéricos por outra.
