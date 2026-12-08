# LLM Gateway Diagnostics

A command-line tool, written in TypeScript, for diagnosing LLM gateways.

[![CI](https://github.com/LUCAS3DU/llm-gateway-diagnostics/actions/workflows/ci.yml/badge.svg)](https://github.com/LUCAS3DU/llm-gateway-diagnostics/actions/workflows/ci.yml)

> **Status: early stage.** Connectivity, latency and time-to-first-token checks work against OpenAI-compatible APIs. It has been tested only against a local simulated server, not yet against a real provider. There is no comparison between models or report export.

## Goals

Help developers find out why an LLM gateway is slow, failing or misconfigured. It works with OpenRouter and other OpenAI-compatible APIs; an `omniroute` preset is also available.

## What works today

- Diagnose a gateway with one `GET <base URL>/models` request: result category, HTTP status and latency.
- Classify failures: authentication, payment, permission, wrong URL, rate limit (with numeric `Retry-After`), server errors, redirects, non-JSON responses, timeouts, DNS, refused or reset connections, TLS and stream errors.
- Configurable timeout per request (default 10 s).
- Repeat requests with `--count`: success rate, failures, timeouts, results by category and status, and min/mean/max/P50/P95/P99.
- Measure time to first token and total time over a streaming (SSE) chat completion with `ttft`.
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
node dist/index.js diagnose --provider openrouter --timeout 5000
node dist/index.js diagnose --provider openrouter --count 20
node dist/index.js ttft --provider openai-compatible --model <model> --count 5
node dist/index.js --help
```

To use the `llm-gateway-diagnostics` command name, run `npm link` after building.

`config:check` makes no network request and exits with `0` when the configuration is valid. `diagnose` and `ttft` exit with `0` only when every request is `ok`. All commands exit with `1` otherwise.

Example output against a local server that returns HTTP 429:

```text
Target: GET http://127.0.0.1:51777 (models endpoint)
Result: rate-limit
HTTP status: 429
Latency: 16 ms
Detail: Rate limit or quota exceeded. Retry after 7 s.
```

### Time to first token and cost

`ttft` **runs a model**, using `POST <base URL>/chat/completions` with `stream: true`, a fixed one-line prompt and `--max-tokens` (default 16). For any target other than `localhost`, `127.0.0.0/8` or `::1` it refuses to send unless you pass `--allow-billable`. A proxy running on your machine can still forward requests to a paid model, so check what yours does.

Testing against a real provider is optional. Everything in the test suite runs against a local simulated server.

### Series

Requests run one at a time, at most 100. A series stops early on authentication, permission, payment, rate-limit or unsendable requests. Timing figures cover successful requests only, and percentiles use the nearest-rank method.

### Reading the results

- **`ok` does not prove your key works.** Some gateways, OpenRouter among them, may serve the models list without authentication.
- **Latency** (`diagnose`) is the time until the response headers arrive. The first request includes connection setup.
- **Time to first token** is the time to the first stream chunk carrying output (text, reasoning, refusal or tool call). A chunk may hold more than one token.
- `ttft` uses the `max_tokens` parameter. Some models reject it, and reasoning models may need a higher value to produce visible output.
- Anthropic's native Messages API is not supported.
- HTTP proxy variables are not applied by the tool.

## Configuration

Copy `.env.example` to `.env` and fill in the provider you use.

| Provider id | Base URL variable | API key variable |
|---|---|---|
| `omniroute` | `OMNIROUTE_BASE_URL` (required) | `OMNIROUTE_API_KEY` (required) |
| `openrouter` | `OPENROUTER_BASE_URL` (defaults to `https://openrouter.ai/api/v1`) | `OPENROUTER_API_KEY` (required) |
| `openai-compatible` | `OPENAI_COMPATIBLE_BASE_URL` (required) | `OPENAI_COMPATIBLE_API_KEY` (optional) |

## Security notes

- `diagnose` and `ttft` send your API key to the configured base URL. A `.env` file in the current directory can set that URL, so check the `Target` line and do not run the tool inside folders you do not trust.
- A key is never sent over plain `http` except to `localhost`, `127.0.0.0/8` or `::1`.
- Redirects are not followed, and response bodies and raw network error messages are never printed.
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

1. Diagnostic engine: concurrency and pacing controls.
2. Comparison between models and endpoints, and reports (JSON, CSV, Markdown).
3. Hardening: more integration tests and an automated dependency audit.
4. Open source preparation: contribution guide, GitHub templates, npm packaging.

Detailed planning documents (in Portuguese): [PROJECT_STATE.md](PROJECT_STATE.md) and the [Sprint 1 plan](docs/superpowers/plans/2026-11-25-sprint-1-foundation.md).

## License

[MIT](LICENSE)
