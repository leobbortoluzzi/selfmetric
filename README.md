# Selfmetric

**Veja quanto sobra das suas campanhas no Meta Ads.**

O Selfmetric cruza o gasto dos anúncios com a receita líquida dos pedidos aprovados no checkout. Compare campanhas por ROAS, CPA e lucro estimado em um painel que roda na sua conta Cloudflare.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/leobbortoluzzi/selfmetric)

O Selfmetric não cobra assinatura. A infraestrutura segue os limites e preços da Cloudflare.

[Veja como instalar](#instale-na-sua-cloudflare) · [Compare as alternativas](#selfmetric-utmify-e-outras-alternativas) · [Experimente com dados fictícios](#experimentar-localmente)

![Visão geral do Selfmetric com dados fictícios, indicadores financeiros e gráfico diário](docs/screenshots/overview.png)

## Do investimento à venda

- **Compare campanha, conjunto e anúncio.** Veja gasto, receita líquida e lucro estimado lado a lado. Abra **Vendas → Por origem** para investigar os pedidos por UTM, produto ou gateway.
- **Acompanhe o que o gateway confirmou.** Vendas pendentes ficam fora da receita aprovada. Quando chega um reembolso integral ou chargeback, o pedido sai dessa receita e continua visível no relatório.
- **Veja até onde as visitas avançam.** Acompanhe cliques no anúncio, visitas, inícios de checkout e compras. Em **Visitas**, consulte as UTMs e a sequência de eventos para investigar o caminho até o pedido.
- **Envie compras aprovadas para a Meta.** Associe páginas e produtos aos pixels correspondentes. O painel mostra as entregas da Conversions API (CAPI) e permite reenviar as que falharam.

## Selfmetric, UTMify e outras alternativas

Se você anuncia no Meta e vende em um checkout como Hotmart ou Kiwify, compare como cada ferramenta recebe o pedido, atribui a venda e hospeda o painel.

| Ferramenta                                                                                  | O que oferece                                                                                                                                      | Faz sentido se você…                                                                               |
| ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| **Selfmetric**                                                                              | Métricas do Meta Ads e vendas por webhook. O painel e o banco D1 ficam na sua conta Cloudflare.                                                    | Quer analisar gasto e receita aprovada no mesmo painel e prefere administrar a própria instalação. |
| **[UTMify](https://utmify.help.center/article/1024-voce-esta-tendo-vendas-nao-trackeadas)** | Rastreamento de vendas por UTMs. A central de ajuda documenta a configuração para Meta Ads e os scripts para plataformas como Hotmart e Cartpanda. | Quer avaliar um fluxo de rastreamento por UTMs com guias para o seu checkout.                      |
| **[LowTrack](https://lowtrack.com.br/)**                                                    | Painel de lucro por anúncio e integração por webhook com checkouts como Kiwify e Hotmart. Oferece planos mensais.                                  | Vende produtos low ticket e prefere contratar o serviço por assinatura.                            |
| **[WeTrackr](https://app.wetrackr.com.br/rastreador)**                                      | Anuncia rastreamento para Meta, Google, TikTok e Kwai, além de regras automáticas para campanhas.                                                  | Quer avaliar rastreamento em mais redes ou testar regras de campanha.                              |

**O foco do Selfmetric é Meta Ads.** O script captura identificadores de clique do Google e do TikTok, mas o painel não importa relatórios de anúncios dessas redes. Se comparar gasto e ROAS entre canais é parte do seu trabalho, confirme quais métricas cada alternativa importa.

## Instale na sua Cloudflare

1. Clique em **Deploy to Cloudflare**, autorize o GitHub e escolha a conta Cloudflare em que vai hospedar o painel.
2. No formulário, preencha `WORKSPACE_SETUP_KEY` com uma chave privada de 64 caracteres hexadecimais minúsculos (`0–9`, `a–f`). Gere com `openssl rand -hex 32` ou com um gerenciador de senhas que aceite esse formato. Guarde a chave para o primeiro acesso.
3. Quando o deploy terminar, abra a URL do Worker. Use a chave de instalação e escolha sua senha de administrador. A chave deixa de permitir cadastro depois que a conta existe.

O fluxo cria uma cópia do repositório no seu GitHub e publica o painel e o Worker. A configuração inclui o banco D1, as filas de processamento e de falhas, o cofre de segredos, a proteção de login e as tarefas agendadas. O comando de deploy aplica as migrações do banco. Depois de entrar, confira **Segurança → Diagnóstico da instalação** e **Webhooks → Saúde da fila**.

[Instalar pelo terminal](docs/cloudflare.md#instalação-manual) · [Atualizar uma instalação existente](docs/cloudflare.md#atualizar-uma-instalação-existente)

### Conecte suas fontes no painel

1. **Meta Ads:** adicione um token com permissão `ads_read` e selecione as contas. Você pode atualizar os anúncios manualmente ou habilitar a sincronização automática.
2. **Webhooks:** crie uma conexão e cadastre a URL de produção no gateway. Há modelos editáveis para Hotmart, Kiwify, Cakto, Kirvano, Cartpanda e Mundpay. Se o seu checkout envia pedidos por webhook, você também pode [mapear os campos](docs/webhooks.md).
3. **Pixels:** se quiser medir visitas e checkouts, vincule suas páginas e instale o script abaixo uma vez por site. Para enviar compras pela CAPI, configure o token e vincule os produtos ao pixel.

```html
<script src="https://SEU-WORKER/t.js" defer></script>
```

## Experimentar localmente

```sh
npm ci
npm run dev
```

Abra [`localhost:5173/?demo=1`](http://localhost:5173/?demo=1) para explorar os relatórios com dados fictícios. Para configurar um workspace local, copie [`.dev.vars.example`](.dev.vars.example) para `.dev.vars` e preencha `WORKSPACE_SETUP_KEY`. Rode `npm run db:local`, inicie ou reinicie o servidor e abra [`localhost:5173`](http://localhost:5173/) para criar o administrador. Para receber webhooks de um gateway externo, use uma URL HTTPS pública.

## Perguntas frequentes

**O lucro mostrado é o lucro final da operação?** É uma estimativa: receita líquida dos pedidos aprovados, menos gasto com anúncios e impostos estimados. Custos operacionais e alíquotas personalizadas ficam fora do cálculo.

**Preciso trocar de checkout?** Se o seu gateway envia os campos necessários por webhook, você pode usar um dos modelos ou configurar o seu. O Selfmetric registra os eventos recebidos e não busca o histórico pela API do gateway.

**Dá para atribuir uma venda que chegou sem UTMs?** O Selfmetric pode recuperar os parâmetros da visita se o checkout devolver o identificador `rt_vid` e a visita estiver na janela configurada. Você pode escolher primeiro ou último clique. Se o gateway não enviar as UTMs nem devolver o identificador, o painel não consegue recuperar a visita.

**Onde ficam meus dados?** O banco D1 fica na sua conta Cloudflare. As credenciais e os payloads de webhook são criptografados. O Cron limpa os payloads das entregas finalizadas após sete dias, sem apagar o histórico de entregas. Configure a coleta e o consentimento conforme as regras que se aplicam à sua operação.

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

Se encontrar um problema, abra uma issue com o comportamento observado, a versão e os passos para reproduzir. Não inclua tokens, URLs secretas de webhook nem dados reais de clientes.
