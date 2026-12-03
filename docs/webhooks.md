# Webhooks unificados

## Decisões de produto e auditoria

A configuração anterior exigia procurar a plataforma em Integrações ou Tracking,
com cartões e formulários semelhantes repetidos. A lista única faz a conexão
(nome e conta/loja) ser a unidade de trabalho. Uma página de detalhe mantém
configuração, mapeamento e histórico no contexto da conexão, sem modal extenso.
A lista usa linhas e divisórias; o painel de escuta tem uma superfície taupe para
separar teste de configuração, seguindo exclusivamente `DESIGN.md`.

O fluxo é criar → ouvir um teste → selecionar atributos → conferir prévia →
salvar e ativar → cadastrar URL de produção. Estados de loading, lista vazia,
busca sem resultado, erro, rascunho, ativo, pausado, captura aguardando/encerrada,
falha e evento não suportado têm feedback explícito. A exclusão exige confirmação.
O editor avisa ao sair com alterações. Em celular, JSON e campos ficam empilhados.
Há navegação por teclado nas abas, nomes acessíveis e foco visível. Campos opcionais de pagamento, comprador e atribuição usam expansão progressiva.

## Contrato e processamento

- Gestão privada: `/api/webhook-connections` e seus subrecursos `listen`, `samples`,
  `preview`, `defaults`, `events` e `events/:id/retry`. Requer sessão do proprietário;
  mutações verificam mesma origem. `/api/gateway-options` lista plataformas usadas,
  incluindo nomes personalizados e plataformas de vendas preservadas após exclusão.
- Públicos somente por POST: `/api/webhooks/receive/:secret` e
  `/api/webhooks/test/:secret`. Segredos de URL têm 256 bits de entropia, hash para
  lookup e cópia criptografada para gestão. Rotas antigas foram removidas.
- Payload JSON de até 256 KiB. Teste: 5 minutos, 10 amostras por sessão, TTL de
  24 horas, nenhum processamento financeiro. Reiniciar encerra a URL anterior.
- Produção: persistência criptografada em D1 antes de HTTP 200; registro funciona
  como outbox se Queue falhar. Cron recupera pending e leases vencidos. O consumidor
  processa até 10 pedidos por mensagem, limite de 100 por entrega, com checkpoint.
  Erros de configuração ficam no histórico; falhas de infraestrutura têm até 5
  tentativas. Queue e Cron compartilham a mesma operação idempotente.
- Versões imutáveis são capturadas no recebimento. Reprocessamento explícito usa
  versão ativa atual e não muda a origem capturada. Nunca executa configuração
  enviada no próprio payload. Seletores usam caminhos seguros, índices de arrays,
  seleção declarativa de comissão por papel, fallbacks separados por ` || ` e constantes, sem eval.
- Unicidade de vendas: plataforma + origem + pedido. Eventos usam plataforma +
  hash de origem/pedido/identificador de evento (ou conteúdo normalizado). CAPI usa
  a origem no event_id. Valores/produtos omitidos em estornos preservam a compra;
  a ordenação por timestamp e precedência protege contra aprovações atrasadas.
- Reembolso parcial é não suportado. Solicitação de reembolso e cancelamento de
  assinatura não desfazem compra. Evento sem regra explícita não altera vendas.
- O Cron remove em lotes os payloads de produção recebidos há mais de sete dias,
  exceto os de entregas pendentes ou em processamento. O histórico de entregas
  permanece; amostras expiradas também são eliminadas no Cron. Segredos não
  retornam em campos de credenciais nem são escritos em logs de rotas. Logs automáticos de invocação são desativados para não armazenar URLs secretas, seguindo a [documentação Cloudflare](https://developers.cloudflare.com/workers/observability/logs/workers-logs/).

## Fontes oficiais e limites dos presets

| Plataforma | Princípios adotados | Fonte |
| --- | --- | --- |
| Hotmart | transaction identifica pedido; evento separado; epochs em ms; comissões por source e moedas independentes; HOTTOK no header | [Webhook de compra](https://developers.hotmart.com/docs/pt-BR/2.0.0/webhook/purchase-webhook/) |
| Kiwify | order_id; webhook_event_type/order_status; inteiros em centavos; datas locais; testes pelo painel | [Ajuda](https://ajuda.kiwify.com.br/pt-br/article/como-funcionam-os-webhooks-2ydtgl/) e [payload oficial](https://kiwify.notion.site/Webhooks-pt-br-c77eb84be10c42e6bb97cd391bca9dce) |
| Kirvano | sale_id; eventos SALE_*; preços BRL localizados; array de produtos; cancelamento de assinatura separado | [Configuração](https://help.kirvano.com/hc/central-de-ajuda/articles/1765385505-configurando-integracao-via-webhook) e [exemplos](https://help.kirvano.com/hc/central-de-ajuda/articles/1775656489-ex) |
| Cakto | envelope event/data; V1 objeto e V2 lista; valores decimais; comissões por tipo; refund_requested ignorado; HMAC SHA256 timestamp + ponto + corpo bruto, tolerância 5 minutos; secret do corpo apenas sem assinatura | [Webhooks](https://docs.cakto.com.br/conceitos/webhooks) |
| Cartpanda | eventos order.created/paid/refunded/updated; campos não inventados; captura obrigatória para confirmar formato; chargeback precisa regra observada | [Registro de webhooks (documentação legada)](https://dev.cartpanda.com/docs/cartx-api-doc/2fe64bc5add23-create-webhooks) |
| Mundpay | transaction_id; valores minor; paid/refunded/chargedback; payload documentado; autenticação por URL secreta até assinatura plenamente especificada | [Webhook genérico](https://blog.mundpay.com/br/ajuda/como-integrar-qualquer-plataforma-via-webhook-generico/) |

Kiwify usa URL secreta: a documentação pública de checkout consultada não define
um contrato de assinatura suficiente para prometer validação criptográfica.
Kirvano também usa URL secreta, pois o transporte de seu token não está especificado
nos exemplos consultados. Mundpay menciona HMAC, mas não fixa encoding e conteúdo
assinado. Não são inventados headers ou protocolos. Os presets são pontos de
partida; campos de versões diferentes devem ser confirmados pela captura.

A separação das URLs e da escuta foi informada pelo princípio de
[webhook de teste/produção do n8n](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook/).
Não foi copiado seu canvas nem seu visual. Persistência e entrega seguem os contratos
oficiais de [D1 batch](https://developers.cloudflare.com/d1/worker-api/d1-database/)
e [Queues](https://developers.cloudflare.com/queues/configuration/javascript-apis/).

## Verificação

`tests/unified-webhooks.test.ts` contém fixtures artificiais derivadas dos formatos
documentados, testes de mapeamento e integração real com D1/SecretVault no runtime
Cloudflare de testes. A revisão de interface usa APIs simuladas, sem disparar
webhooks externos. Validar payloads de contas reais exige HTTPS público e fica
fora do escopo desses testes.
