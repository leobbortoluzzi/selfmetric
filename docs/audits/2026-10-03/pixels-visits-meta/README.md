# Revisão de Pixels, Visitas, Meta Ads e Funil

Interface revisada conforme `DESIGN.md`, em larguras de 320, 390, 768 e
1440 pixels. As capturas e `checks.json` registram 34 verificações aprovadas,
sem erros de execução no navegador ou overflow horizontal nas telas avaliadas.

Fluxos: criação de pixel, vínculos de página e produto, reenvio individual,
conexão Meta por token, seleção de conta, jornada de visita, abertura do pedido
e filtros das duas visões do funil.

A revisão de interface utiliza respostas de API simuladas, sem credenciais reais.
A lógica do Worker é verificada separadamente pela suíte Vitest: 121 testes
aprovados. Lint, typecheck e build também passaram. Não houve deploy.
