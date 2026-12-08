import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runCli, type CliDependencies } from '../src/cli.js';
import { createDefaultProviderRegistry } from '../src/providers/index.js';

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
