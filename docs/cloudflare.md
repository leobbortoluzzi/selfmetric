# Operação na Cloudflare

A instalação recomendada usa o botão **Deploy to Cloudflare** no [README](../README.md#instale-na-sua-cloudflare). O fluxo exige que o repositório de origem esteja público. A Cloudflare cria a cópia no GitHub, provisiona os recursos na conta escolhida e executa o build e o deploy. Não altere `dist/` manualmente.

O formulário usa os comandos do `package.json`: **Build** (`npm run build`) e **Deploy** (`npm run deploy`). O deploy também pode ser executado sozinho: recompila com `@cloudflare/vite-plugin`, aplica as migrações do D1 remoto pelo binding `DB` e só então publica o Worker. Usar o binding permite instalar com um nome de banco diferente. O arquivo `.node-version` seleciona Node.js 24 no Workers Builds.

| Binding / recurso  | Função                                                                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `ASSETS`           | Arquivos do painel, script `/t.js` e fallback da SPA. Rotas `/api/*` passam primeiro pelo Worker.                                           |
| `DB`               | Sessões, métricas, vendas, entregas, tracking e cursores de processamento.                                                                  |
| `SECRET_VAULT`     | Durable Object SQLite que gera e guarda a chave do workspace para criptografar segredos e payloads.                                         |
| `SYNC_QUEUE` + DLQ | Processam Meta Ads, ingestão de pedidos e PTAX. Mensagens esgotadas vão para `pulso-sync-dlq`.                                              |
| `LOGIN_RATE_LIMIT` | Limite nativo de 8 tentativas de login por IP em 60 segundos, por localidade da Cloudflare.                                                 |
| Cron `*/5 * * * *` | Recupera despachos interrompidos, processa entregas CAPI e executa a retenção. A atualização Meta opcional é enfileirada a cada 15 minutos. |

Você pode trocar os nomes dos recursos em `wrangler.jsonc` para uma **nova** instalação. Atualize os nomes em todos os pontos da configuração e use o ID do D1 correto. Em uma instalação com dados existentes, preserve o nome do Worker, o binding e a classe do Durable Object: um D1 restaurado sem o cofre correspondente não consegue decifrar os valores antigos.

## Instalação manual

Para instalar sem o botão, clone ou baixe este repositório, use Node.js 22.13+ (recomendado: 24 LTS) e, na raiz, rode:

```sh
npm ci
npx wrangler login
npx wrangler d1 create pulso-metrics
npx wrangler queues create pulso-sync
npx wrangler queues create pulso-sync-dlq
```

No `wrangler.jsonc`, adicione o UUID devolvido pelo Wrangler como `database_id` no objeto do binding `DB`. Se já tiver os recursos, reutilize-os. Confirme a conta e o banco de destino antes de aplicar migrações. Em seguida, rode `npm run deploy` e configure o segredo conforme o passo abaixo.

## Primeiro acesso

Se você preencheu `WORKSPACE_SETUP_KEY` no formulário do botão, abra a URL publicada e use essa chave para criar a conta administrativa. Não é preciso registrar o segredo novamente. Se o deploy foi manual ou o valor ainda não está configurado, adicione a chave em **Workers & Pages → seu Worker → Settings → Variables and Secrets** (tipo **Secret**) ou pelo Wrangler:

```sh
npx wrangler secret put WORKSPACE_SETUP_KEY
```

A chave deve conter 64 caracteres hexadecimais minúsculos (`openssl rand -hex 32`). Não use a chave como senha do painel. Depois que você criar e testar a conta administrativa, pode removê-la; o login usa a senha escolhida no painel:

```sh
npx wrangler secret delete WORKSPACE_SETUP_KEY
```

O Worker aplica o limite apenas a `POST /api/auth/login`, antes de consultar o D1 ou verificar a senha. O contador usa o IP informado pela Cloudflare e é aproximado e local ao ponto de presença; não é um bloqueio global da conta. Ao exceder o limite, o login retorna `429`. Se o binding estiver ausente ou falhar, novos logins retornam `503`; nos dois casos, a resposta indica `Retry-After: 60`. Sessões existentes, webhooks e o coletor continuam fora desse limite. Não é preciso configurar uma regra de zona para habilitar essa proteção.

## Atualizar uma instalação existente

1. Confirme a conta, o Worker, as filas e o UUID do D1 de produção. Faça backup do D1 e planeje uma janela para trocar as URLs de webhook. Guarde acesso ao Durable Object original.
2. Execute o deploy com os recursos da instalação existentes. As migrações preservam pedidos, métricas e a conta administrativa; quem já tem conta não precisa da nova chave de instalação.
3. Se ainda usava as URLs fixas de Hotmart ou Kiwify (`/api/webhooks/hotmart` ou `/api/webhooks/kiwify`), substitua-as no gateway. Em **Webhooks**, cadastre uma conexão, valide o mapeamento e escolha a origem **Histórico de vendas** da plataforma se a conexão recebe eventos de pedidos antigos. Assim um reembolso atualiza o pedido original. Como o esquema antigo não identificava lojas, só reutilize essa origem para conexões que escreviam no mesmo histórico. Faça isso **antes da primeira ativação**: a origem de uma conexão ativa é imutável. As URLs antigas e a importação de vendas via API foram removidas; confira no gateway se houve entregas perdidas durante a troca.
4. A migração reaproveita o token Meta legado quando ele está no formato do cofre atual, não consta como expirado e há contas sem conexão. Se não houver conexão migrada ou o token já estiver revogado, reconecte as contas em **Meta Ads**. Confirme uma sincronização manual antes de habilitar a automática.

Se uma migração anterior já tiver causado duplicatas, não mova pedidos em massa. Primeiro identifique as origens e lojas de cada registro, compare com o gateway e faça uma cópia do banco. A migração não mescla dados que já estavam associados a conexões diferentes.

## Verificar antes e depois do deploy

Antes de publicar, `npm run build` seguido de `npx wrangler deploy --dry-run` valida o empacotamento, os bindings declarados e os arquivos estáticos sem criar recursos. `npm run db:local` aplica as migrações em um D1 de desenvolvimento. O dry-run não testa permissões ou recursos da conta de produção.

Depois de publicar, verifique se `/api/health` retorna `status: "ok"` e conclua a criação do administrador. Em **Segurança → Diagnóstico da instalação**, confira o D1 e a última migração, os bindings, o cofre e a última execução de cada tarefa agendada. Uma tarefa sem registro aparece como **Aguardando execução**; com 15 minutos ou mais desde o último agendamento registrado, aparece como atrasada se a última execução não falhou. A presença do binding não confirma que o consumidor esteja ativo, e a presença de uma chave no cofre não prova que ela possa decifrar dados de um backup.

Em **Webhooks**, teste a captura e a entrega de um evento permitido pelo gateway; em **Meta Ads**, sincronize um período curto e confirme o status na atividade recente. **Webhooks → Saúde da fila** mostra as pendências registradas no D1 e as retentativas, falhas e tentativas esgotadas observadas nas últimas 24 horas. Cotações PTAX não têm contador de pendências. Confira o consumidor e o volume real da fila de falhas (DLQ) no painel Cloudflare. Investigue as mensagens antes de reenviá-las.

```sh
npx wrangler queues info pulso-sync
npx wrangler queues info pulso-sync-dlq
npx wrangler queues consumer list pulso-sync
```

Se o Worker já estiver publicado, as duas filas existirem e a principal estiver sem consumidor após um deploy parcial, conecte o Worker de destino:

```sh
npx wrangler queues consumer add pulso-sync pulso-metrics \
  --batch-size 1 --batch-timeout 1 --message-retries 3 \
  --dead-letter-queue pulso-sync-dlq
```

Evite publicar capturas de dados reais ou URLs de webhook. A URL de produção de cada conexão funciona como um segredo.

## Retenção automática

O Cron existente roda a cada cinco minutos. Cada disparo remove até 1.000 dos registros elegíveis mais antigos por categoria; se sobrar trabalho, a limpeza continua nos próximos disparos. A data é contada a partir do evento informado na tabela.

| O que é limpo                                  | Quando fica elegível                                       |
| ---------------------------------------------- | ---------------------------------------------------------- |
| Sessão de acesso e amostra de teste de webhook | Ao expirar                                                 |
| Escuta de teste de webhook                     | 24 horas após expirar                                      |
| Payload criptografado de webhook finalizado    | 7 dias após o recebimento; o registro da entrega permanece |
| Visitas e eventos detalhados                   | 90 dias após o evento                                      |
| Entrega CAPI com status `sent`                 | 30 dias após o envio                                       |
| Observação de falha da fila                    | 48 horas após a observação                                 |

Pedidos, resumos de atribuição, payloads de entregas pendentes ou em processamento e CAPI não enviada são preservados. O diagnóstico em **Segurança** registra a última execução e mostra as contagens da última limpeza bem-sucedida.
