# LLM Gateway Diagnostics

A command-line tool, written in TypeScript, for diagnosing LLM gateways.

> **Status: early stage (Sprint 1, foundation).** The CLI currently validates your gateway configuration locally. It **does not send any network request yet**, so it cannot tell you whether a gateway is reachable or whether an API key is accepted.

## Goals

Help developers find out why an LLM gateway is slow, failing or misconfigured. Supported targets: OmniRoute, OpenRouter and OpenAI-compatible APIs.

## What works today

- List the built-in providers.
- Check that the environment variables a provider needs are present. Empty or blank values count as missing.
- Reject unsafe base URLs: anything other than `http`/`https`, or URLs carrying credentials, a query string or a fragment. The rejected value is not printed.
- Load a `.env` file from the current directory without overriding variables already set.
- Replace known secrets in error messages with `[REDACTED]`.
- Extensible provider registry for adding gateways in code.

## Requirements

Node.js 22.12 or later, and npm.

## Installation

The package is not published to npm. Build it from source:

```bash
git clone https://github.com/LUCAS3DU/llm-gateway-diagnostics.git
cd llm-gateway-diagnostics
npm ci
npm run build
```

## Usage

```bash
node dist/index.js providers
node dist/index.js config:check --provider openrouter
node dist/index.js --help
```

To use the `llm-gateway-diagnostics` command name, run `npm link` after building.

`config:check` exits with `0` when the configuration is valid and `1` otherwise.

## Configuration

Copy `.env.example` to `.env` and fill in the provider you use.

| Provider id | Base URL variable | API key variable |
|---|---|---|
| `omniroute` | `OMNIROUTE_BASE_URL` (required) | `OMNIROUTE_API_KEY` (required) |
| `openrouter` | `OPENROUTER_BASE_URL` (defaults to `https://openrouter.ai/api/v1`) | `OPENROUTER_API_KEY` (required) |
| `openai-compatible` | `OPENAI_COMPATIBLE_BASE_URL` (required) | `OPENAI_COMPATIBLE_API_KEY` (optional) |

## Security notes

- `.env` files are ignored by Git. Never commit real credentials.
- Redaction covers the values of the provider variables and of environment variables whose names contain `KEY`, `TOKEN`, `SECRET` or `PASSWORD`. A secret typed directly as a command-line argument and not present in those variables may be echoed back in a usage error.

## Development

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run dev -- providers   # run from source
```

## Roadmap (not implemented)

1. Diagnostic engine: latency, time to first token, percentiles, success and failure rates, HTTP error diagnosis, timeouts and request control.
2. Benchmarking and reports (JSON, CSV, Markdown).
3. Hardening: integration tests, failure mocks, cross-platform CI, dependency audit.
4. Open source preparation: contribution guide, GitHub templates, npm packaging.

Detailed planning documents (in Portuguese): [PROJECT_STATE.md](PROJECT_STATE.md) and the [Sprint 1 plan](docs/superpowers/plans/2026-11-25-sprint-1-foundation.md).

## License

[MIT](LICENSE)
