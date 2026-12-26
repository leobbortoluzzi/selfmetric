# Selfmetric

**Saiba quais anúncios realmente trazem resultado.**

O Selfmetric cruza o investimento do Meta Ads com as vendas confirmadas pelos seus gateways de pagamento. Compare a receita líquida e o lucro estimado de cada campanha, conjunto ou anúncio em um painel privado que roda na sua conta Cloudflare.

[Instalar na Cloudflare](#instale-na-sua-cloudflare) · [Experimentar com dados fictícios](#experimentar-localmente) · [Conectar as integrações](#conecte-anúncios-e-vendas)

![Visão geral do Selfmetric com 14 dias de dados fictícios. A linha contínua mostra a receita líquida e a tracejada mostra o investimento.](docs/screenshots/overview-monochrome.png)

## Do investimento ao resultado

Imagine duas campanhas com o mesmo investimento. A primeira gerou mais cliques. A segunda trouxe mais pedidos aprovados. Para decidir onde investir de novo, abra **Campanhas**, compare o ROAS e o lucro estimado e use **Ver vendas atribuídas** para conferir os pedidos por trás de cada resultado.

| O que você quer descobrir? | Onde consultar |
| --- | --- |
| Em quais dias a receita acompanhou o investimento? | Em **Visão geral**, compare as duas curvas, isole uma delas ou abra **Dados por dia** para conferir os valores. |
| Qual anúncio trouxe vendas a um custo menor? | Em **Campanhas**, alterne entre campanhas, conjuntos e anúncios. Ordene por CPA, receita líquida ou lucro estimado. |
| Quantos pedidos foram aprovados, reembolsados ou contestados? | Em **Vendas → Pedidos**, filtre por status e abra uma transação para ver a origem e os detalhes do pagamento. |
| De onde vêm as vendas? | Em **Vendas → Por origem**, analise UTMs, produtos, gateways, formas de pagamento e receita por hora. |
| Onde as pessoas desistem da compra? | Em **Funil**, acompanhe impressões, cliques, visitas, checkouts e compras. Em **Visitas**, consulte os eventos de cada acesso. |
| Os eventos chegaram à Meta? | Em **Pixels**, acompanhe as entregas da Conversions API (CAPI) e reenvie as que falharam. |

### Como interpretar os números

A **receita líquida** considera os pedidos aprovados. Pendências ficam de fora. Reembolsos e chargebacks aparecem separadamente, sem desconto em duplicidade. A visão geral inclui vendas sem atribuição. A tabela de campanhas mostra apenas a receita vinculada aos itens listados.

Com **R$ 1.000** em anúncios e **R$ 2.000** de receita líquida aprovada, o ROAS é **2,00x**. O lucro estimado é **R$ 755** após descontar o investimento, R$ 125 de imposto estimado sobre anúncios (12,5%) e R$ 120 sobre a receita (6%). As alíquotas são fixas e o cálculo exclui outros custos da operação.

Ao filtrar por produto ou gateway, o painel restringe as vendas e mantém o gasto das contas de anúncio no período. Valores em moeda estrangeira aguardam a cotação PTAX antes de entrar nos totais em reais.

## Instale na sua Cloudflare

Você precisa de uma conta no GitHub e outra na Cloudflare. O painel, a API e o banco D1 ficam na sua infraestrutura. Os limites e custos de uso da Cloudflare são separados da oferta do Selfmetric.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/leobbortoluzzi/selfmetric)

1. Clique em **Deploy to Cloudflare** e escolha onde criar a cópia do repositório e publicar o Worker.
2. Gere uma chave privada com `openssl rand -hex 32`. Preencha `WORKSPACE_SETUP_KEY` com os 64 caracteres hexadecimais minúsculos e guarde a chave para o primeiro acesso.
3. Abra a URL publicada. Informe a chave e crie uma senha diferente para o administrador.
4. Confira **Segurança → Diagnóstico da instalação** e **Webhooks → Saúde da fila**. O **Guia de configuração** no topo do painel ajuda a conectar as fontes.

[Instalar pelo terminal](docs/cloudflare.md#instalação-manual) · [Atualizar uma instalação existente](docs/cloudflare.md#atualizar-uma-instalação-existente)

## Conecte anúncios e vendas

1. Em **Meta Ads**, adicione um token com permissão `ads_read` e selecione as contas. Atualize os anúncios manualmente ou ative a sincronização a cada 15 minutos nas configurações avançadas de **Pixels**.
2. Em **Webhooks**, crie uma conexão e cadastre a URL de produção no checkout. Há modelos para **Hotmart, Kiwify, Cakto, Kirvano, Cartpanda e Mundpay**. Para outros sistemas, use o [mapeamento de campos](docs/webhooks.md). As vendas chegam por webhook a partir da configuração. Não há importação de histórico pela API dos gateways.
3. Nos anúncios da Meta, inclua os IDs de campanha, conjunto e anúncio nos parâmetros de URL. O exemplo abaixo usa os três IDs.

```text
utm_campaign={{campaign.id}}&utm_term={{adset.id}}&utm_content={{ad.id}}
```

### Rastreamento próprio e Conversions API

Em **Pixels**, vincule as páginas ao pixel, cadastre os domínios de checkout e escolha primeiro ou último clique com uma janela de **1 a 90 dias**. Substitua `SEU-WORKER` pelo domínio publicado e instale o script uma vez por site, antes de `</head>`.

```html
<script src="https://SEU-WORKER/t.js" defer></script>
```

- **Atribuição.** O script preserva UTMs e identificadores de clique nos links para os checkouts cadastrados. Se o gateway devolver `rt_vid`, o Selfmetric pode recuperar parâmetros ausentes da visita dentro da janela escolhida. Sem UTMs nem identificador, a venda pode ficar sem atribuição.
- **Funil.** Impressões e cliques vêm da Meta. Visitas e inícios de checkout contam visitantes únicos registrados pelo script. Compras são pedidos aprovados recebidos por webhook. A taxa de compra considera compradores com checkout identificado.
- **CAPI.** Configure o token e associe os produtos ao pixel para enviar compras aprovadas. O script compartilha o ID dos eventos de página com a CAPI para a Meta deduplicar os envios. Use **Verificar instalação** e evite disparos paralelos do mesmo pixel.

O rastreamento também preserva identificadores de clique do Google e do TikTok. A integração de gastos e relatórios de anúncios é exclusiva do Meta Ads.

### Seus anúncios. Suas vendas. Seus dados.

O Worker criptografa os segredos das integrações e os conteúdos recebidos por webhook. Os registros de venda guardam dados da transação e da atribuição, sem nome ou contato do comprador. Para correspondência na CAPI, e-mail e telefone são normalizados e enviados como hashes. Consulte os [detalhes de coleta, atribuição e retenção](docs/integracoes.md).

## Experimentar localmente

Com o repositório clonado e o Node.js 24 instalado, execute os comandos abaixo na raiz do projeto.

```sh
npm ci
npm run dev
```

Abra [localhost:5173/?demo=1](http://localhost:5173/?demo=1) para explorar o painel com dados fictícios. A demonstração está disponível apenas no servidor de desenvolvimento.

Para criar um workspace local, pare o servidor, copie [`.dev.vars.example`](.dev.vars.example) para `.dev.vars` e preencha `WORKSPACE_SETUP_KEY` com uma chave própria para testes. Aplique as migrações locais e reinicie o servidor.

```sh
npm run db:local
npm run dev
```

Acesse [localhost:5173](http://localhost:5173/) para cadastrar o administrador. Para receber webhooks externos, use uma URL HTTPS pública. Mantenha chaves, tokens e URLs privadas de webhook fora do Git e das issues.

## Desenvolvimento

A interface usa React 19, TypeScript e Vite. O Worker usa Hono, D1 e Cloudflare Queues. Consulte a [arquitetura](docs/architecture.md) e o [guia de operação](docs/cloudflare.md) para entender os serviços e as migrações.

```sh
npm run lint
npm run typecheck
npm test
npm run build
```
