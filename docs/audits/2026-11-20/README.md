# Auditoria do Selfmetric em 20 de novembro de 2026

A revisão cobriu o dashboard React, a autenticação, a API do Worker, as consultas D1, a fila de sincronização Meta e os fluxos de vendas, visitas, pixels e webhooks. A interface segue a paleta clara do projeto, com contraste maior no texto secundário e menos espaço ocupado por filtros em telas pequenas.

## Achados e correções

| Prioridade | Achado | Correção |
| --- | --- | --- |
| Alta | O total da Visão geral somava apenas as 500 linhas retornadas para a tabela de campanhas. | O Worker agrega o recorte inteiro. Campanhas informa quando exibe apenas os 500 itens com maior investimento. |
| Alta | O filtro aceitava 100 contas, mas podia exceder os 100 parâmetros SQL do D1. A busca também aceitava termos maiores que o limite de padrões `LIKE`. | A API de relatórios vincula a lista como um parâmetro JSON. Vendas e Visitas buscam substrings literais, inclusive com `%` e `_`. |
| Alta | Contas e produtos eram buscados a cada troca de período. Uma falha em qualquer uma dessas requisições podia bloquear o dashboard ou dar a impressão de que o workspace estava desconectado. | Os catálogos são consultados de forma independente. Cada relatório tem carregamento, erro e recuperação próprios. As consultas ao trocar de tela ou filtro são canceladas. |
| Alta | A resposta inicial de enfileiramento podia sobrescrever a conclusão da sincronização. Uma falha antiga também podia substituir o estado de uma continuação mais recente. | O Worker preserva a conclusão e verifica a versão do cursor antes de atualizar o estado da conta. A última tentativa registra a falha na versão que precisava continuar. |
| Alta | Uma sessão expirada podia deixar o usuário diante de erros de relatório, sem um caminho imediato para entrar de novo. | O dashboard volta ao login com aviso e preserva a URL do relatório. As respostas privadas e de sessão trazem `Cache-Control: no-store`. |
| Média | O menu móvel podia abrir com o foco fora do painel. A lista de métricas tinha uma estrutura inválida, e os nomes dos botões do perfil e do período divergiam dos rótulos na tela. | O menu move o foco para o controle de fechar, contém a navegação por Tab e restaura o foco ao fechar. A lista usa HTML semântico e os nomes acessíveis incluem os rótulos visíveis. |
| Média | Em telas pequenas, todos os filtros da Visão geral empurravam os indicadores para baixo. A navegação principal era composta por botões. | O período continua visível e os filtros de fontes abrem sob demanda, com contagem ativa. As páginas têm links que permitem abrir em outra aba e navegar pelo histórico. |
| Média | Uma falha nas origens de venda escondia o cadastro de Pixels. Em Visitas e Webhooks, erros podiam aparecer junto de um estado vazio ou de carregamento. | Cada consulta mantém seu próprio estado. As listas dão opção de limpar filtros, e a captura de webhooks espera a consulta anterior antes de atualizar de novo. |
| Média | A configuração inicial criava rolagem horizontal a 320 px, e a aba Eventos de Webhooks ficava cortada. | O formulário inicial respeita a largura da tela. As três abas de Webhooks ficam visíveis lado a lado. |
| Média | Valores pendentes de conversão podiam parecer investimento zero. Datas de pedidos dependiam do fuso do navegador. | Os relatórios sinalizam conversão pendente e mostram somente valores convertidos nos totais financeiros. Datas dos pedidos e períodos predefinidos seguem Brasília. |
| Média | A cor secundária no fundo principal tinha contraste aproximado de 3,94:1, e o teste de paleta ainda esperava a identidade anterior. | O contraste chega a 5,10:1 no fundo principal e passa de 4,5:1 nas superfícies testadas. O teste verifica os valores resolvidos e inclui a última camada da cascata. |

A tabela de campanhas mantém o limite de 500 itens por consulta. O resumo dentro de Campanhas acompanha as linhas carregadas e os filtros da tabela. A Visão geral usa o total completo.

## Validação

A validação do código usa `npm run lint`, `npm run typecheck`, `npm test` e `npm run build`. Os testes de regressão incluem um relatório com 501 campanhas, filtros de 100 contas, busca longa com caracteres literais e mudanças de estado concorrentes na fila Meta.

No Chrome, as nove telas principais foram verificadas em 320, 390, 768 e
1440 px. As 47 verificações incluem login, configuração inicial, atribuição,
menu móvel, período personalizado, detalhamento de venda e as abas do webhook.
O axe não apontou violações nas regras WCAG 2.x A e AA executadas. As páginas
verificadas ficaram dentro da largura da janela, sem erros de JavaScript.
[Dados das verificações](browser-checks.json).

Os fluxos testados por interação incluem voltar no histórico, usar o menu
com teclado, aplicar um período, alternar abas com as setas, recuperar o filtro
de produtos depois de uma falha e retornar ao login com a URL preservada.

- [Visão geral a 1440 px](overview-1440.png)
- [Visão geral a 390 px](overview-390.png)
- [Mapeamento de webhook a 320 px](webhook-mapping-320.png)
- [Configuração inicial a 320 px](setup-320.png)

O navegador usou respostas de API simuladas. O Vitest executou as rotas e
consultas com o ambiente Cloudflare de teste. A validação de ponta a ponta com
credenciais de produção e os testes manuais com leitores de tela ficam fora
desse ambiente.

## Referências

- [Diretrizes de interface da Vercel](https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md)
- [Boas práticas do Cloudflare Workers](https://developers.cloudflare.com/workers/best-practices/workers-best-practices/)
- [Limites do Cloudflare D1](https://developers.cloudflare.com/d1/platform/limits/)
- [Tentativas de entrega do Cloudflare Queues](https://developers.cloudflare.com/queues/configuration/javascript-apis/#message)
