# Operação na Cloudflare

A instalação recomendada usa o botão **Deploy to Cloudflare** no [README](../README.md#instale-na-sua-cloudflare). O fluxo exige que o repositório de origem esteja público. A Cloudflare cria a cópia no GitHub, provisiona os recursos na conta escolhida e executa o build e o deploy. Não altere `dist/` manualmente.

O formulário usa os comandos do `package.json`: **Build** (`npm run build`) e **Deploy** (`npm run deploy`). O deploy também pode ser executado sozinho: recompila com `@cloudflare/vite-plugin`, aplica as migrações do D1 remoto pelo binding `DB` e só então publica o Worker. Usar o binding permite instalar com um nome de banco diferente. O arquivo `.node-version` seleciona Node.js 24 no Workers Builds.

| Binding / recurso  | Função                                                                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `ASSETS`           | Arquivos do painel, script `/t.js` e fallback da SPA. Rotas `/api/*` passam primeiro pelo Worker.                                           |
| `DB`               | Sessões, métricas, vendas, entregas, tracking e cursores de processamento.                                                                  |
| `SECRET_VAULT`     | Durable Object SQLite que gera e guarda a chave do workspace para criptografar segredos e payloads.                                         |
| `SYNC_QUEUE` + DLQ | Processam Meta Ads, ingestão de pedidos e PTAX. Mensagens esgotadas vão para `pulso-sync-dlq`.                                              |
| Cron `*/5 * * * *` | Recupera despachos interrompidos, processa entregas CAPI e executa manutenção. A atualização Meta opcional é enfileirada a cada 15 minutos. |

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

Se a instância estiver em um domínio próprio na Cloudflare, considere limitar tentativas de `POST /api/auth/login` nas regras de rate limiting da zona. Mantenha as rotas de webhook e do coletor disponíveis conforme as integrações configuradas.

## Atualizar uma instalação existente

1. Confirme a conta, o Worker, as filas e o UUID do D1 de produção. Faça backup do D1 e planeje uma janela para trocar as URLs de webhook. Guarde acesso ao Durable Object original.
2. Execute o deploy com os recursos da instalação existentes. As migrações preservam pedidos, métricas e a conta administrativa; quem já tem conta não precisa da nova chave de instalação.
3. Se ainda usava as URLs fixas de Hotmart ou Kiwify (`/api/webhooks/hotmart` ou `/api/webhooks/kiwify`), substitua-as no gateway. Em **Webhooks**, cadastre uma conexão, valide o mapeamento e escolha a origem **Histórico de vendas** da plataforma se a conexão recebe eventos de pedidos antigos. Assim um reembolso atualiza o pedido original. Como o esquema antigo não identificava lojas, só reutilize essa origem para conexões que escreviam no mesmo histórico. Faça isso **antes da primeira ativação**: a origem de uma conexão ativa é imutável. As URLs antigas e a importação de vendas via API foram removidas; confira no gateway se houve entregas perdidas durante a troca.
4. A migração reaproveita o token Meta legado quando ele está no formato do cofre atual, não consta como expirado e há contas sem conexão. Se não houver conexão migrada ou o token já estiver revogado, reconecte as contas em **Meta Ads**. Confirme uma sincronização manual antes de habilitar a automática.

Se uma migração anterior já tiver causado duplicatas, não mova pedidos em massa. Primeiro identifique as origens e lojas de cada registro, compare com o gateway e faça uma cópia do banco. A migração não mescla dados que já estavam associados a conexões diferentes.

## Verificar antes e depois do deploy

Antes de publicar, `npm run build` seguido de `npx wrangler deploy --dry-run` valida o empacotamento, os bindings declarados e os arquivos estáticos sem criar recursos. `npm run db:local` aplica as migrações em um D1 de desenvolvimento. O dry-run não testa permissões ou recursos da conta de produção.

Depois de publicar, verifique se `/api/health` retorna `status: "ok"`, conclua a criação do administrador e confira no painel se a primeira consulta não retorna erros. Em **Webhooks**, teste a captura e a entrega de um evento permitido pelo gateway; em **Meta Ads**, sincronize um período curto e confirme o status na atividade recente. Confira o Cron e o consumidor da fila na Cloudflare. Diagnostique mensagens na DLQ antes de reenviá-las.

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

Evite publicar capturas de dados reais ou URLs de webhook. A URL de produção de cada conexão funciona como um segredo. O payload fica criptografado por até sete dias para permitir reprocessamento; o histórico preserva metadados de entrega.
