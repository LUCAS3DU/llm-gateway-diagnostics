import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runCli, type CliDependencies } from '../src/cli.js';
import { createDefaultProviderRegistry } from '../src/providers/index.js';
import { delta, respond, startFakeGateway, stream } from './helpers/server.js';

function setup(env: NodeJS.ProcessEnv = {}, overrides: Partial<CliDependencies> = {}) {
  const output = { out: '', err: '' };
  const deps: CliDependencies = {
    registry: createDefaultProviderRegistry(),
    env,
    loadEnvironment: () => {},
    writeOut: (text) => {
      output.out += text;
    },
    writeErr: (text) => {
      output.err += text;
    },
    ...overrides,
  };
  return { deps, output };
}

describe('runCli', () => {
  it('prints the version declared in package.json', async () => {
    const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
      version: string;
    };
    const { deps, output } = setup();
    expect(await runCli(['--version'], deps)).toBe(0);
    expect(output).toEqual({ out: `${version}\n`, err: '' });
  });

  it('lists providers', async () => {
    const { deps, output } = setup();
    expect(await runCli(['providers'], deps)).toBe(0);
    expect(output.out).toBe('omniroute\tOmniRoute\nopenai-compatible\tOpenAI-compatible\nopenrouter\tOpenRouter\n');
  });

  it('confirms a valid configuration without printing the key or URL', async () => {
    const { deps, output } = setup({ OPENROUTER_API_KEY: 'sk-test-only' });
    expect(await runCli(['config:check', '--provider', 'openrouter'], deps)).toBe(0);
    expect(output).toEqual({ out: 'Configuration valid for openrouter.\n', err: '' });
  });

  it('names the missing variable', async () => {
    const { deps, output } = setup();
    expect(await runCli(['config:check', '--provider', 'openrouter'], deps)).toBe(1);
    expect(output.err).toContain('OPENROUTER_API_KEY');
  });

  it('redacts secrets from loader errors', async () => {
    const { deps, output } = setup(
      { OPENROUTER_API_KEY: 'sk-test-secret' },
      {
        loadEnvironment: () => {
          throw new Error('failed for sk-test-secret');
        },
      },
    );
    expect(await runCli(['config:check', '--provider', 'openrouter'], deps)).toBe(1);
    expect(output.err).toBe('failed for [REDACTED]\n');
  });

  it('redacts secrets that the argument parser would echo', async () => {
    const { deps, output } = setup({ OPENROUTER_API_KEY: 'sk-test-secret' });
    expect(await runCli(['providers', '--sk-test-secret'], deps)).toBe(1);
    expect(output.err).toContain('[REDACTED]');
    expect(output.err).not.toContain('sk-test-secret');
  });

  it.each([[['--help']], [['help']], [['config:check', '--help']]])('treats %j as success', async (args) => {
    const { deps, output } = setup();
    expect(await runCli(args, deps)).toBe(0);
    expect(output.out).toContain('Usage:');
    expect(output.err).toBe('');
  });

  it('fails on an unknown provider', async () => {
    const { deps, output } = setup();
    expect(await runCli(['config:check', '--provider', 'missing'], deps)).toBe(1);
    expect(output.err).toBe('Unknown provider: missing\n');
  });
});

describe('runCli diagnose', () => {
  async function diagnose(status: number, extra: string[] = []) {
    const gateway = await startFakeGateway(respond(status));
    const { deps, output } = setup({
      OPENAI_COMPATIBLE_BASE_URL: gateway.baseUrl,
      OPENAI_COMPATIBLE_API_KEY: 'sk-test-secret',
    });
    try {
      const code = await runCli(['diagnose', '--provider', 'openai-compatible', ...extra], deps);
      return { code, output, requests: gateway.requests.length, origin: new URL(gateway.baseUrl).origin };
    } finally {
      await gateway.close();
    }
  }

  it('prints target, result and latency and exits 0', async () => {
    const { code, output, origin } = await diagnose(200);
    expect(code).toBe(0);
    expect(output.out).toContain(`Target: GET ${origin} (models endpoint)`);
    expect(output.out).toMatch(/Result: ok\nHTTP status: 200\nLatency: \d+ ms\n/);
    expect(output.out + output.err).not.toContain('sk-test-secret');
  });

  it('exits 1 on an HTTP error', async () => {
    const { code, output } = await diagnose(401);
    expect(code).toBe(1);
    expect(output.out).toContain('Result: authentication');
    expect(output.out + output.err).not.toContain('sk-test-secret');
  });

  it.each(['0', '-5', '1.5', 'abc', '600001'])('rejects --timeout %s before sending anything', async (value) => {
    const { code, output, requests } = await diagnose(200, [`--timeout=${value}`]);
    expect(code).toBe(1);
    expect(output.err).toContain('--timeout');
    expect(requests).toBe(0);
  });
});

describe('runCli series and ttft', () => {
  async function run(handler: Parameters<typeof startFakeGateway>[0], args: string[]) {
    const gateway = await startFakeGateway(handler);
    const { deps, output } = setup({ OPENAI_COMPATIBLE_BASE_URL: gateway.baseUrl });
    try {
      const code = await runCli([...args, '--provider', 'openai-compatible'], deps);
      return { code, output, requests: gateway.requests.length };
    } finally {
      await gateway.close();
    }
  }

  it('summarizes --count requests', async () => {
    const { code, output, requests } = await run(respond(200), ['diagnose', '--count', '4']);
    expect(code).toBe(0);
    expect(requests).toBe(4);
    expect(output.out).toContain('Requests sent: 4 of 4');
    expect(output.out).toContain('Succeeded: 4 (100.0%)');
    expect(output.out).toMatch(/Latency \(ms\): min \d+, mean \d+, max \d+, P50 \d+, P95 \d+, P99 \d+/);
  });

  it('stops a series on rate limit and exits 1', async () => {
    const { code, output, requests } = await run(respond(429), ['diagnose', '--count', '4']);
    expect(code).toBe(1);
    expect(requests).toBe(1);
    expect(output.out).toContain('Requests sent: 1 of 4');
    expect(output.out).toContain('Stopped early: rate-limit');
  });

  it.each(['0', '101', 'x'])('rejects --count %s', async (value) => {
    const { code, requests } = await run(respond(200), ['diagnose', `--count=${value}`]);
    expect(code).toBe(1);
    expect(requests).toBe(0);
  });

  it('prints time to first token and total time', async () => {
    const { code, output } = await run(stream([delta({ content: 'ok' }), 'data: [DONE]\n\n']), ['ttft', '--model', 'm']);
    expect(code).toBe(0);
    expect(output.out).toMatch(/Time to first token: \d+ ms\nTotal time: \d+ ms/);
  });

  it('summarizes a ttft series', async () => {
    const handler = stream([delta({ content: 'ok' }), 'data: [DONE]\n\n']);
    const { output, requests } = await run(handler, ['ttft', '--model', 'm', '--count', '3']);
    expect(requests).toBe(3);
    expect(output.out).toContain('Time to first token (ms): min');
    expect(output.out).toContain('Total time (ms): min');
  });

  it('refuses to generate text on a remote gateway without --allow-billable', async () => {
    const { deps, output } = setup({ OPENROUTER_API_KEY: 'sk-test-only' });
    expect(await runCli(['ttft', '--provider', 'openrouter', '--model', 'm'], deps)).toBe(1);
    expect(output.err).toContain('--allow-billable');
    expect(output.out).toBe('');
  });
});
