# Project State: LLM Gateway Diagnostics

## Status
- **Phase:** Sprint 1 - Fundação (Concluída)
- **Current Goal:** Planejar a Sprint 2 (motor de diagnóstico).

## Progress Tracking

### Sprint 1: Fundação
- [x] Configurar TypeScript, Node.js, Commander, ESLint e Vitest.
- [x] Implementar arquitetura modular e extensível.
- [x] Criar configurações de ambiente e proteção de credenciais.

### Sprint 2: Motor de diagnóstico
- [ ] Implementar DiagnosticEngine e GatewayProvider.
- [ ] Suportar OmniRoute, OpenRouter e APIs OpenAI-compatible.
- [ ] Medir latência, TTFT, P50, P95 e P99.
- [ ] Calcular taxas de sucesso e falha.
- [ ] Diagnosticar erros HTTP.
- [ ] Implementar timeout e controle de requisições.

### Sprint 3: Benchmark e relatórios
- [ ] Comparar modelos e endpoints.
- [ ] Identificar instabilidades.
- [ ] Gerar recomendações fundamentadas.
- [ ] Exportar relatórios (JSON, CSV, Markdown).
- [ ] CLI profissional.

### Sprint 4: Segurança e qualidade
- [ ] Proteção contra vazamento de credenciais.
- [ ] Testes unitários e de integração.
- [ ] Mocks para simulação de falhas.
- [ ] CI para multiplataforma.
- [ ] Auditoria de dependências.

### Sprint 5: Preparação Open Source
- [ ] Documentação (README EN/PT, LICENSE, CONTRIBUTING, etc).
- [ ] Templates de GitHub.
- [ ] GitHub Actions.
- [ ] Preparação para npm.

## Technical Decisions
- **Language:** TypeScript (strict mode).
- **Test Runner:** Vitest.
- **CLI Framework:** Commander.js.
- **Architecture:** Provider-based pattern for gateway compatibility.
- **Security:** Environment variables for API keys with automatic masking in logs.

## Pending Issues & Known Bugs
- A redação não cobre segredo digitado como argumento e ausente das variáveis de ambiente.
- Valores muito curtos em variáveis com KEY/TOKEN/SECRET/PASSWORD no nome podem mascarar trechos comuns das mensagens de erro.
- Segredos que se sobrepõem apenas parcialmente podem deixar fragmento.
- Verificado localmente apenas em Windows com Node 24; não há CI.

## Decisões da Sprint 1 (desvios do plano)
- Node mínimo 22.12 em vez de 20.19: Node 20 saiu de suporte e Commander 15 e Vitest 5 exigem 22.12.
- TypeScript fixado em 6.0: typescript-eslint ainda não suporta a 7.
- Providers listados em ordem de id (omniroute, openai-compatible, openrouter); a ordem escrita no plano contradizia a ordenação por id.
- Testes escritos antes do código e vistos falhar por módulo, não um ciclo por comportamento.

## Test Results Summary
- 2026-12-08: lint sem avisos, typecheck e build sem erros, 36 testes aprovados (5 arquivos), npm audit sem vulnerabilidades conhecidas.
