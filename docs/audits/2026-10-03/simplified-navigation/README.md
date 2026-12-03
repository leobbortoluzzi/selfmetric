# Navegação e coleta simplificadas

Referência visual: `DESIGN.md`. Tracking foi integrado a Pixels; Atribuição
passou a ser a aba Por origem de Vendas. Instalação única com verificação de
PageViews por página nos últimos sete dias, sem usar compras CAPI como prova de
instalação. Coleta ativa recolhe as instruções; regras e atribuição ficam em
Configurações avançadas compartilhadas pelo workspace.

As capturas e checks.json registram a revisão de interface com APIs simuladas,
sem credenciais reais: instalação pendente, coleta ativa e pausada, edição de
opções avançadas, abas de vendas, URLs compartilháveis e antigas, e layouts de
320, 390 e 1440 pixels. As regras do Worker são verificadas separadamente pelo
Vitest: 124 testes aprovados. A interface passou em 32 verificações, sem erros
de execução ou overflow nas telas avaliadas. Lint, typecheck e build passaram.
Nenhum deploy foi realizado.
