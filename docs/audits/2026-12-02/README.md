# Selfmetric · revisão de 2 de dezembro de 2026

A revisão cobriu a interface, a configuração inicial, a API, as migrações e os bindings Cloudflare. Usou o painel existente como referência de UI Taste: preservou sua navegação e seus controles e refinou a hierarquia, a tipografia e os estados sem gerar um mockup externo.

| Área                | Achado e ajuste                                                                                                                                                                                                                           |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Primeiro acesso     | O cadastro aceitava apenas a senha escolhida pela pessoa visitante. Agora precisa da chave de instalação provisionada no Worker. A tela orienta a configuração quando a chave está ausente.                                               |
| Deploy              | O binding D1 apontava para uma conta específica. O repositório agora pode ser configurado com o banco de cada instalação; o guia lista os recursos e o caminho de verificação.                                                            |
| Histórico de vendas | A transição para origens separadas podia criar uma nova linha de pedido. A migração registra a origem legada; a escolha explícita dessa origem preserva a identidade em novos eventos. URLs antigas exigem troca no gateway.              |
| Meta Ads            | Contas legadas podiam ficar sem token associado. Tokens ainda válidos no cofre original migram para uma conexão nomeada quando há contas sem vínculo.                                                                                     |
| Interface           | Bricolage Grotesque é servida localmente. Lucro tem a maior ênfase na Visão geral; informação usa tons neutros; estados usam cor com rótulos e, nas vendas, ícones. Resumos têm espaço interno e a ação de detalhes fica no fim da linha. |
| Dependências        | Atualizações compatíveis removeram o alerta crítico encontrado inicialmente. `npm audit --omit=dev` retornou zero alertas; a auditoria completa da cadeia de ferramentas ainda reporta alertas.                                           |

## O que foi verificado

- Lint, typecheck, **134 testes** e build aprovados. As regressões cobrem chave obrigatória, reembolso legado, migração Meta e contraste.
- Wrangler aplicou as oito migrações num D1 local novo. `wrangler deploy --dry-run` empacotou o frontend, o Worker e suas configurações de D1, Durable Object, fila e assets.
- No Chrome, as nove telas principais abriram a 320, 390, 768 e 1440 px sem rolagem horizontal da página. Foram exercitados o primeiro acesso com rejeição e correção, o menu móvel com teclado, o histórico de navegação, o gráfico e a tabela diária.
- O build de produção foi executado localmente com o runtime da Cloudflare. Um pedido fictício da Kiwify foi recebido pela rota pública, processado pelo consumidor da Queue e exibido como aprovado na interface. O disparo local do Cron também respondeu com sucesso.

[Visão geral desktop](overview-1440.png) · [Visão geral móvel](overview-390.png) · [Vendas](sales-1440.png) · [Primeiro acesso](setup-320.png) · [Evidências e hashes](visual-evidence.json)

Não houve deploy remoto, alterações em integrações externas ou teste com credenciais reais. As capturas usam demonstração ou pedidos fictícios. O repositório ainda precisa de uma licença escolhida por quem detém os direitos antes de ser anunciado como open source.
