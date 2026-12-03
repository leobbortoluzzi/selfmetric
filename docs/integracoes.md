# Integrações e métricas

## Integrações e atribuição

Conecte a Meta por token em **Meta Ads**. Crie as conexões na
página Webhooks e cadastre suas URLs de produção nos gateways. Para atribuição
por IDs, use os parâmetros da Meta `utm_campaign={{campaign.id}}`,
`utm_term={{adset.id}}` e `utm_content={{ad.id}}`; a origem e o meio podem ser
preenchidos como `utm_source` e `utm_medium`.

Na página **Funil**, escolha **Anúncios Meta** (cinco etapas, filtro de conta e pixel) ou **Todos os acessos** (visitas, checkouts e compras, filtro de pixel). Visitas e checkouts são visitantes únicos coletados pelo script Selfmetric; compras são pedidos aprovados recebidos por webhook. As taxas de compra usam compradores com checkout identificado no período, e pedidos sem visita vinculada aparecem separados. Impressões e cliques vêm da Meta e só entram no filtro de pixel quando o conjunto possui vínculo confirmado; cobertura incompleta é indicada.

O script instala o pixel Meta correspondente à página e compartilha o ID de cada evento com a CAPI. Remova disparos paralelos do mesmo pixel. Produtos são identificados por gateway, origem do webhook e ID; nomes de produtos não são usados para decidir o destino. Uma página ou produto pertence a um pixel por vez. Arquivar preserva os registros anteriores.

Visitas guarda a primeira visita, os parâmetros de cada acesso e a jornada por identificador anônimo. O vínculo com compras depende de o gateway devolver `rt_vid`/ID do visitante em um campo mapeado. Não há identificação por IP ou fusão entre dispositivos. Detalhes de acessos ficam disponíveis por 90 dias; resumos e referências mínimas das compras permanecem.

As vendas chegam exclusivamente por webhook. Recarregue a página para consultar
novos pedidos; não há importação por API dos gateways. A Meta pode ser
atualizada manualmente ou automaticamente a cada 15 minutos, quando essa
opção estiver habilitada nas configurações avançadas de **Pixels**. A conversão de moedas usa a cotação de venda PTAX; vendas e
métricas sem cotação ficam pendentes até a fila obter uma cotação válida.
As vendas guardam apenas dados da transação e atribuição, sem nome ou contato
do comprador. Para CAPI, email e telefone recebidos são normalizados e
transformados em hashes SHA-256 hexadecimais; o payload de correspondência
fica criptografado na fila e é removido após confirmação de envio.

As importações da Meta processam até cinco registros por execução e salvam o progresso
no D1 antes de enviar a próxima etapa à fila. Falhas retomam a página pendente.
Webhooks duplicados não alteram a venda; eventos antigos não substituem um estado
mais recente. Sem a data do evento, reembolsos e chargebacks têm precedência sobre
aprovações. A data da compra é independente da data de atualização do gateway.

O ID do anúncio permite recuperar a conta, a campanha e o conjunto a partir das
métricas da Meta. Ao atualizar os anúncios, a sincronização também completa os
vínculos das vendas que chegaram antes dessas métricas. A receita considera apenas
transações atualmente aprovadas; reembolsos e chargebacks são apresentados
separadamente e não são descontados uma segunda vez.

## Coleta do site e recuperação de atribuição

Em **Pixels**, as URLs vinculadas autorizam seus domínios automaticamente. Nas configurações avançadas, ajuste os domínios
externos de checkout, escolha uma janela de 1 a 90 dias e o modelo de primeiro
ou último clique. A primeira página ativa a coleta quando ainda não existem
domínios configurados; uma pausa posterior é preservada. Instale o script uma vez
por site antes de `</head>` e use **Verificar instalação**:

```html
<script src="https://SEU-DOMINIO/t.js" defer></script>
```

O script guarda UTMs e `fbclid`, `gclid` e `ttclid`, identifica visitante e
sessão, e decora links do mesmo domínio e dos checkouts autorizados, inclusive
links criados ou alterados depois. Links externos não cadastrados não recebem
parâmetros. Cookies tentam compartilhar a atribuição entre subdomínios; o
armazenamento local serve como fallback. Um retorno sem clique novo não
renova a janela de atribuição.

O padrão de URL inclui nome e ID:

```text
utm_source={{site_source_name}}&utm_campaign={{campaign.name}}|{{campaign.id}}&utm_medium={{adset.name}}|{{adset.id}}&utm_content={{ad.name}}|{{ad.id}}&utm_term={{placement}}
```

O padrão antigo com apenas IDs continua aceito. Se o gateway devolver `rt_vid`,
o Worker recupera os parâmetros ausentes de uma visita anterior à compra,
dentro da janela configurada. Os parâmetros informados pelo gateway têm
precedência. A recuperação não funciona se o gateway descartar também `rt_vid`.

Configure detecção de checkout, lead ou adição ao carrinho pelo texto, seletor
CSS ou trecho da URL do botão. Para eventos manuais use
`Selfmetric.track("lead")`, `Selfmetric.track("view_content")` ou outros eventos
suportados. O coletor aceita apenas os domínios cadastrados e deduplica eventos
pelo `event_id`. Não armazena parâmetros arbitrários da URL ou campos de forms.
Os detalhes de visitas e eventos próprios são retidos por 90 dias. Os resumos
de visitantes e as referências mínimas das compras permanecem, incluindo o
histórico de estados financeiros recebido pelos webhooks.

## Pixels e Conversions API

Cadastre pixels Meta em **Pixels**, com token, eventos, regra de IP,
valor líquido/comissão, bruto ou sem valor, e código de teste opcional. Tokens
são criptografados e não retornam aos campos. Há edição, desativação, remoção,
status de entregas e reenvio de falhas. O ID de um pixel existente permanece
fixo para preservar o destino das entregas; para trocar o ID, adicione outro pixel.

Compras são enviadas somente quando a venda armazenada está aprovada, com ID
estável `gateway-origem-transação`. Eventos de página compartilham o `event_id` com o
Pixel Meta do navegador, instalado automaticamente nas páginas vinculadas. Para deduplicar compras
com um Pixel externo de checkout, esse Pixel deve usar o mesmo ID de compra.
A fila deduplica por pixel, evento e tipo, usa lease para evitar envios
concorrentes, e tenta até cinco vezes com espera crescente. Cada evento é enviado exclusivamente ao pixel da página ou produto vinculado;
sem vínculo, não há envio CAPI. Reenvios são individuais por entrega.

O Cron Trigger roda a cada cinco minutos, processa até 20 entregas CAPI e faz
manutenção de retenção. A cada 15 minutos, com atualização automática habilitada,
enfileira a sincronização dos últimos três dias para as contas Meta conectadas.
Não inicia outra atualização automática quando há uma execução recente pendente.
O agendamento passa a funcionar após publicar o Worker; não precisa de um
serviço externo de cron.

## Webhooks

A página **Webhooks** reúne todas as conexões, sem agrupamento por gateway.
Cada conexão tem uma URL de produção exclusiva, estado Rascunho/Ativo/Pausado e
uma origem (conta ou loja). Conexões da mesma plataforma e origem compartilham a
identidade do pedido, evitando vendas duplicadas; origens diferentes são isoladas.
A origem fica fixa depois da primeira ativação. Excluir uma conexão preserva vendas.

**Ouvir evento** gera outra URL, temporária por 5 minutos. Envie um teste pelo
painel da plataforma, selecione uma amostra e clique nos atributos do JSON para
mapear campos. São até 10 amostras por sessão, disponíveis por 24 horas. Testes
nunca alimentam vendas, métricas, fila de produção ou CAPI.

Os presets documentados são editáveis. Defina unidades monetárias, formato/fuso
para datas locais, constantes, raiz da lista de pedidos e campos específicos por
evento. Declare regras explícitas para compra aprovada, pendência, recusa,
cancelamento, reembolso integral e chargeback. Eventos desconhecidos e reembolsos
parciais ficam registrados sem alterar vendas. Solicitação de reembolso e
cancelamento de assinatura não significam estorno. Cakto V2 aceita vários pedidos
na mesma entrega. Cartpanda e plataformas próprias exigem captura válida antes
da ativação; a documentação Cartpanda não define todo o payload de entrega.

**Salvar rascunho** não muda o processamento ativo. **Salvar e ativar** publica
uma versão imutável. As entregas preservam a versão vigente no recebimento e são
armazenadas com payload criptografado antes da confirmação HTTP 200. A fila
processa os pedidos; o Cron recupera despachos interrompidos. Falhas podem ser
reprocessadas no histórico com a configuração ativa atual, sem duplicar vendas.
Após sete dias do recebimento, o Cron remove em lotes os payloads de entregas
finalizadas. Entregas pendentes ou em processamento são preservadas, assim como
os metadados do histórico. A captura real exige uma URL HTTPS pública.

Detalhes técnicos, limitações e fontes: [docs/webhooks.md](docs/webhooks.md).

## Relatórios de atribuição e pagamentos

Em **Vendas → Por origem**, filtre por período, conta, produto e gateway e agrupe por
campanha, conjunto, conteúdo, origem, termo ou `src`. Há
receita por hora em Brasília, pagamento, aprovação e valores brutos/líquidos.
Gasto e ROAS ficam indisponíveis para origens e termos, quando o mesmo ID aparece
em mais de um grupo, ou quando filtros por produto/gateway exigiriam distribuir
o investimento. Isso evita contar gasto duplicado ou inventar rateio.
A coleta e a jornada são consultadas em **Visitas** e **Funil**.

Dados antigos sem valor bruto permanecem como não informado. Conversões de
moeda para bruto e líquido usam PTAX, respeitando moedas diferentes para compra
e comissão; valores pendentes aguardam a fila. Comissões explícitas da Hotmart
são preservadas quando um evento posterior fornece apenas o bruto.
O cálculo de lucro mantém os impostos estimados existentes, sem custos ou
impostos configuráveis. O workspace continua com um único dashboard.
