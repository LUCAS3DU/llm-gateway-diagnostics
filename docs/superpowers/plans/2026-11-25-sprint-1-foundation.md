# Sprint 1 Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Establish a strict TypeScript CLI foundation with Commander, ESLint, Vitest, an extensible provider registry, environment validation, and credential-safe output.

**Architecture:** Provider metadata is isolated behind a registry so later diagnostic engines can consume gateways without knowing concrete providers. Environment resolution and redaction are separate pure modules; the Commander adapter depends on those interfaces and never performs network requests.

**Tech Stack:** Node.js 20.19+, TypeScript strict/NodeNext, Commander, dotenv, ESLint with typescript-eslint, Vitest, tsx.

**Spec:** `PROJECT_STATE.md` (approved Sprint 1 scope, architecture, security decision, and project constraints supplied with it).

## Global Constraints

- No fake metrics.
- No unpaid API calls; Sprint 1 performs no gateway requests.
- No modifications outside the project folder.
- No publishing without approval.
- Do not commit or push unless the user explicitly asks; this plan intentionally has no commit steps.
- TypeScript uses strict mode; tests use local fake credentials only.

## Review Focus

- Empty environment values: treat them as missing without echoing values.
- Credentials containing regex metacharacters or appearing repeatedly: redact every occurrence.
- Invalid URLs containing userinfo/query secrets: reject without reflecting the URL.
- Optional credentials for generic OpenAI-compatible gateways: allow absence while preserving a supplied key.
- Commander help/version early exits: return success rather than reporting an application error.

Each focus item has a behavioral test in Tasks 2–4.

---

### Task 1: Toolchain and Provider Registry

**Files:**
- Create: `package.json`, `package-lock.json`, `tsconfig.json`, `tsconfig.build.json`, `eslint.config.js`, `vitest.config.ts`, `.gitignore`
- Create: `src/providers/types.ts`, `src/providers/registry.ts`, `src/providers/built-in.ts`, `src/providers/index.ts`
- Test: `tests/providers/registry.test.ts`

**Interfaces:**
- Produces:
  ```ts
  interface GatewayProvider {
    readonly id: string;
    readonly displayName: string;
    readonly apiKeyEnv: string;
    readonly baseUrlEnv: string;
    readonly defaultBaseUrl?: string;
    readonly requiresApiKey: boolean;
  }
  class ProviderRegistry {
    constructor(providers?: Iterable<GatewayProvider>);
    register(provider: GatewayProvider): void;
    get(id: string): GatewayProvider;
    list(): readonly GatewayProvider[];
  }
  function createDefaultProviderRegistry(): ProviderRegistry;
  ```
- Built-in IDs: `omniroute`, `openrouter`, `openai-compatible`. OpenRouter defaults to `https://openrouter.ai/api/v1`; generic OpenAI-compatible credentials are optional. OmniRoute and generic gateways require an explicit base URL.

- [ ] **Step 1: Scaffold the local toolchain**

Create an npm ESM package named `llm-gateway-diagnostics`, version `0.1.0`, private, with bin `llm-gateway-diagnostics: dist/index.js` and scripts `build`, `dev`, `start`, `lint`, `typecheck`, `test`, and `test:watch`. Install runtime dependencies `commander` and `dotenv`; install dev dependencies `typescript`, `@types/node`, `tsx`, `vitest`, `eslint`, `@eslint/js`, and `typescript-eslint`. Configure strict NodeNext TypeScript, a build config limited to `src`, flat ESLint for TypeScript, and Vitest for `tests/**/*.test.ts`. Ignore dependencies, build output, logs, `.env` files except `.env.example`, and `.superpowers/`.

Run: `node --version; npm --version`
Expected: Node satisfies the installed tools' supported range and npm completes without a toolchain error.

- [ ] **Step 2: Write the first failing registry test**

Test that a registry returns a registered provider by ID. Use one hand-written provider fixture and `expect(registry.get('fixture').displayName).toBe('Fixture Gateway')`.

Run: `npm test -- tests/providers/registry.test.ts`
Expected: FAIL because `src/providers/registry.ts` does not exist.

- [ ] **Step 3: Implement minimal registry lookup**

Implement the provider interface and registry constructor/register/get/list. Return a copy sorted by ID from `list()` so callers cannot mutate registry storage.

Run: `npm test -- tests/providers/registry.test.ts`
Expected: the lookup test PASSes.

- [ ] **Step 4: Pin duplicate and unknown-provider behavior test-first**

Add separate tests: duplicate registration throws `Provider already registered: fixture`; unknown lookup throws `Unknown provider: missing`. Run each test before its validation branch and observe the intended failure, then implement the smallest branch that passes it.

Run after each addition: `npm test -- tests/providers/registry.test.ts`
Expected: each new test FAILs for the missing behavior, then PASSes after implementation.

- [ ] **Step 5: Add built-in provider descriptors test-first**

Test that the default registry lists `openai-compatible`, `omniroute`, and `openrouter` in that order. Watch the test fail before adding the built-in descriptors and factory, then rerun.

Run: `npm test`
Expected: all registry tests PASS with no warnings.

### Task 2: Environment Loading and Provider Configuration

**Files:**
- Create: `.env.example`, `src/config/environment.ts`, `src/config/provider-config.ts`, `src/config/index.ts`
- Test: `tests/config/environment.test.ts`, `tests/config/provider-config.test.ts`, `tests/fixtures/env.valid`

**Interfaces:**
- Consumes: `GatewayProvider` and `createDefaultProviderRegistry()` from Task 1.
- Produces:
  ```ts
  function loadEnvironment(options?: {
    path?: string;
    processEnv?: NodeJS.ProcessEnv;
  }): void;

  interface ResolvedProviderConfig {
    readonly providerId: string;
    readonly baseUrl: string;
    readonly apiKey?: string;
  }

  function resolveProviderConfig(
    provider: GatewayProvider,
    env: NodeJS.ProcessEnv,
  ): ResolvedProviderConfig;
  ```

- [ ] **Step 1: Verify dotenv loading with a failing test**

Create `tests/fixtures/env.valid` containing only fake values. Test that `loadEnvironment({ path, processEnv: target })` populates a supplied empty object and does not overwrite an existing variable. Run before implementing the wrapper and observe module-not-found RED.

Implement using `dotenv.config({ path, processEnv, quiet: true })`, defaulting to `.env` and `process.env`.

Run: `npm test -- tests/config/environment.test.ts`
Expected: RED for the missing module, then PASS after implementation.

- [ ] **Step 2: Resolve defaults and explicit configuration test-first**

Test OpenRouter's default URL with `OPENROUTER_API_KEY=sk-test-only`; expect exactly `https://openrouter.ai/api/v1`. Then test an explicit HTTP base URL and preserve a supplied API key verbatim. Watch each new test fail before adding the corresponding resolution behavior.

Run: `npm test -- tests/config/provider-config.test.ts`
Expected: RED for missing resolution behavior, then PASS.

- [ ] **Step 3: Reject missing and unsafe configuration test-first**

Add independent tests for a missing required base URL, a missing required key, an empty key, and `file:///tmp/key=value?secret=do-not-echo`. Errors must name the relevant environment variable where applicable; the invalid-URL test must assert the thrown message does not contain `do-not-echo` or `key=value`. Accept only `http:` and `https:` URLs. Observe each failure before implementing its branch.

Run: `npm test -- tests/config/provider-config.test.ts`
Expected: all validation tests PASS after their RED cycles.

- [ ] **Step 4: Permit optional generic credentials test-first**

Resolve an `openai-compatible` descriptor with an explicit `http://localhost:11434/v1` URL and no key; expect no `apiKey` property. Add `.env.example` with blank placeholders and comments for all three providers, never real credentials.

Run: `npm test`
Expected: the full suite PASSes.

### Task 3: Credential Redaction

**Files:**
- Create: `src/security/redact.ts`, `src/security/index.ts`
- Test: `tests/security/redact.test.ts`

**Interfaces:**
- Produces:
  ```ts
  const REDACTED = '[REDACTED]';
  function redactText(text: string, secrets: Iterable<string>): string;
  function redactError(error: unknown, secrets: Iterable<string>): string;
  ```

- [ ] **Step 1: Write failing redaction tests**

Test repeated replacement, regex metacharacters (`sk.test+[secret]`), overlapping secrets (longest first), empty-secret ignore, and non-`Error` thrown values. Expectations are hand-written literals containing `[REDACTED]`; no real credentials. Add tests in small RED→GREEN cycles rather than implementing ahead of them.

Run after each cycle: `npm test -- tests/security/redact.test.ts`
Expected: each behavior FAILs before implementation and PASSes after.

- [ ] **Step 2: Implement minimal safe replacement**

Use literal string replacement rather than dynamic regular expressions, ignore empty secrets, replace longer secrets first, and redact `Error.message` or `String(error)` for unknown thrown values.

Run: `npm test`
Expected: all tests PASS.

### Task 4: Commander CLI and Final Verification

**Files:**
- Create: `src/cli.ts`, `src/index.ts`
- Modify: `PROJECT_STATE.md`
- Test: `tests/cli.test.ts`

**Interfaces:**
- Consumes: all public interfaces from Tasks 1–3.
- Produces:
  ```ts
  interface CliDependencies {
    readonly registry: ProviderRegistry;
    readonly env: NodeJS.ProcessEnv;
    readonly loadEnvironment: (env: NodeJS.ProcessEnv) => void;
    readonly writeOut: (text: string) => void;
    readonly writeErr: (text: string) => void;
  }
  function runCli(args: readonly string[], deps: CliDependencies): Promise<number>;
  ```

- [ ] **Step 1: Wire version behavior test-first**

Test `runCli(['--version'], deps)` returns `0`, writes exactly `0.1.0\n`, and writes no error. Watch it fail, then implement the minimal Commander program with injected output and `exitOverride()`.

Run: `npm test -- tests/cli.test.ts`
Expected: RED for missing CLI, then PASS.

- [ ] **Step 2: Add provider listing test-first**

Test `providers` returns `0` and writes exactly:
```text
openai-compatible\tOpenAI-compatible
omniroute\tOmniRoute
openrouter\tOpenRouter
```
including one trailing newline. Watch it fail, implement the subcommand, and rerun.

Run: `npm test -- tests/cli.test.ts`
Expected: PASS.

- [ ] **Step 3: Add safe configuration checks test-first**

Test a valid `config:check --provider openrouter` returns `0` and writes only `Configuration valid for openrouter.\n`. Test a missing key returns `1` with the variable name. Test an environment loader throwing `failed for sk-test-secret` returns `1`, never writes that key, and writes `[REDACTED]`. Test help returns `0`. Observe RED before each implementation branch. Unexpected errors are redacted using current environment values; no config success output includes the key or URL.

Run after each cycle: `npm test -- tests/cli.test.ts`
Expected: all CLI tests PASS.

- [ ] **Step 4: Add the executable entrypoint**

Create `src/index.ts` with a shebang, production dependencies, and `process.exitCode = await runCli(process.argv.slice(2), deps)`. It must not call a gateway or print environment values.

Run: `npm run build`
Expected: TypeScript emits `dist/index.js` and all modules without errors.

- [ ] **Step 5: Run the complete quality gate and local smoke test**

Run: `npm run lint`
Expected: PASS with zero errors/warnings.

Run: `npm run typecheck`
Expected: PASS with zero errors.

Run: `npm test`
Expected: all tests PASS with no errors/warnings.

Run: `node dist/index.js --version` and `node dist/index.js providers`
Expected: `0.1.0`, then the three provider IDs/names; no network request occurs.

Update `PROJECT_STATE.md` only with work actually completed and these observed results. Leave later sprints pending. Do not commit, push, publish, or create an npm release.
