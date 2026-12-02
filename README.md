# Selfmetric

**Veja quanto suas campanhas gastam, vendem e deixam de lucro.**

O Selfmetric cruza o investimento no Meta Ads com os pedidos recebidos dos gateways. Compare campanhas por receita líquida, ROAS, CPA e lucro estimado e veja como visitas, checkouts e vendas se conectam.

**Gratuito e auto-hospedado.** Você instala na sua conta Cloudflare e administra o próprio painel. A infraestrutura segue os limites e preços da Cloudflare.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/leobbortoluzzi/selfmetric)

[Como funciona a instalação](#instale-na-sua-cloudflare) · [Experimentar localmente](#experimentar-localmente) · [Entender as integrações](docs/integracoes.md)

![Visão geral do Selfmetric com dados fictícios, indicadores financeiros e gráfico diário](docs/audits/2026-12-02/overview-1440.png)

## Do investimento à venda

| O que você pode fazer                   | Como funciona                                                                                                                                                                   |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Comparar campanhas do Meta Ads**      | Analise contas, campanhas, conjuntos e anúncios. Filtre por período, produto e gateway para entender de onde vem o resultado.                                                   |
| **Conferir o que de fato foi vendido**  | Receba pedidos por webhook e acompanhe aprovações, pendências, reembolsos e chargebacks em separado. A receita inclui os pedidos atualmente aprovados.                          |
| **Descobrir onde o funil perde vendas** | Comece em impressões e cliques do Meta Ads ou veja o funil de visitas, checkouts e compras a partir do seu site.                                                                |
| **Ligar pedidos à origem**              | Capture UTMs e IDs de clique com o script do Selfmetric. Escolha primeiro ou último clique e investigue a jornada em **Visitas** ou os agrupamentos em **Vendas → Por origem**. |
| **Enviar eventos para a Meta**          | Vincule pixels a páginas e produtos. Envie eventos pela Conversions API com IDs de deduplicação e acompanhe ou repita entregas com falha.                                       |

## Instale na sua Cloudflare

Com o repositório público no GitHub, clique em **Deploy to Cloudflare**, conecte sua conta do GitHub e escolha a conta Cloudflare de destino. No formulário, preencha `WORKSPACE_SETUP_KEY` com uma chave privada de 64 caracteres hexadecimais minúsculos (`0–9`, `a–f`). Gere-a com um gerenciador de senhas ou com `openssl rand -hex 32` e guarde-a para o primeiro acesso.

O deploy cria uma cópia do repositório na sua conta GitHub, publica o Worker e os arquivos do painel, configura o D1, as filas de sincronização e de falhas, o cofre de segredos e o cron. As migrações do banco rodam no próprio deploy. Não é necessário criar recursos à mão, editar o Wrangler ou rodar comandos de deploy.

Quando o deploy terminar, abra a URL HTTPS do Worker, use a chave de instalação e escolha a senha do administrador. A chave deixa de permitir cadastro depois que a conta existe. Tokens da Meta e URLs de webhook dos seus gateways são configurados no painel, pois pertencem às suas contas.

[Instalar pelo terminal](docs/cloudflare.md#instalação-manual) · [Atualizar uma instalação existente](docs/cloudflare.md#atualizar-uma-instalação-existente)

### Configure suas fontes no painel

1. **Meta Ads:** adicione um token com permissão `ads_read` e selecione suas contas. Atualize os anúncios manualmente ou habilite a atualização automática.
2. **Webhooks:** crie uma conexão, confira o mapeamento e cadastre sua URL de produção no gateway. Há modelos para Hotmart, Kiwify, Cakto, Kirvano, Cartpanda e Mundpay, além de mapeamento próprio.
3. **Pixels:** vincule as páginas e instale o script abaixo uma vez por site. Configure um token CAPI e vincule produtos se quiser enviar compras para a Meta. Confira a instalação em **Pixels** e as jornadas em **Visitas**.

```html
<script src="https://SEU-WORKER/t.js" defer></script>
```

## Experimentar localmente

```sh
npm ci
npm run dev
```

Abra `http://localhost:5173/?demo=1` para explorar os relatórios com dados fictícios. Para usar o Worker e o banco local, copie [.dev.vars.example](.dev.vars.example) para `.dev.vars`, preencha `WORKSPACE_SETUP_KEY` com uma chave gerada por `openssl rand -hex 32`, execute `npm run db:local` e inicie ou reinicie o servidor. Abra `http://localhost:5173/` sem o parâmetro de demonstração para criar o administrador. A captura de um gateway externo precisa de URL HTTPS pública.

## Perguntas frequentes

**De onde vêm os números?** O Meta Ads fornece investimento e métricas de anúncios. Os gateways enviam transações por webhook. O Selfmetric captura identificadores do Google e do TikTok, mas não importa relatórios de anúncios dessas plataformas.

**Quando uma venda pode ser atribuída a uma visita?** O Selfmetric aproveita os parâmetros enviados pelo gateway. Se eles faltarem, o checkout precisa devolver o identificador do visitante (`rt_vid`) dentro da janela configurada. Sem esse identificador, não há recuperação da visita.

**O lucro mostrado é o lucro final?** É uma estimativa que parte da receita líquida aprovada e desconta investimento e impostos estimados. Custos operacionais e alíquotas personalizadas não entram na conta.

**Onde ficam meus dados?** No D1 da sua instalação. Credenciais são criptografadas com uma chave guardada em um Durable Object privado. Payloads de webhook podem conter dados do comprador e ficam criptografados durante a janela de reprocessamento. Configure a coleta e o consentimento de acordo com as regras aplicáveis à sua operação.

## Desenvolvimento

- [Implantação, atualização e diagnóstico Cloudflare](docs/cloudflare.md)
- [Integrações, atribuição, métricas e retenção](docs/integracoes.md)
- [Contrato de webhooks e mapeamento](docs/webhooks.md)
- [Arquitetura do app](docs/architecture.md)

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

Se encontrar um problema, abra uma issue com o comportamento observado, a versão e passos para verificar. Não inclua tokens, URLs secretas de webhook nem dados reais de clientes.
