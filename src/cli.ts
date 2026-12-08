import { Command, CommanderError, InvalidArgumentError } from 'commander';
import { resolveProviderConfig } from './config/index.js';
import { DEFAULT_TIMEOUT_MS, probeGateway } from './diagnostics/index.js';
import type { ProviderRegistry } from './providers/index.js';
import { redactError, redactText } from './security/index.js';

export const VERSION = '0.2.0';

export interface CliDependencies {
  readonly registry: ProviderRegistry;
  readonly env: NodeJS.ProcessEnv;
  readonly loadEnvironment: (env: NodeJS.ProcessEnv) => void;
  readonly writeOut: (text: string) => void;
  readonly writeErr: (text: string) => void;
}

const SENSITIVE_NAME = /KEY|TOKEN|SECRET|PASSWORD/i;

/** Values that must never reach the error stream. Read lazily because the environment file adds variables. */
function collectSecrets({ env, registry }: CliDependencies): string[] {
  const providerVariables = new Set(registry.list().flatMap((p) => [p.apiKeyEnv, p.baseUrlEnv]));
  return Object.entries(env).flatMap(([name, value]) =>
    value && value.trim() !== '' && (providerVariables.has(name) || SENSITIVE_NAME.test(name)) ? [value] : [],
  );
}

function parseTimeout(value: string): number {
  const ms = /^\d+$/.test(value) ? Number(value) : 0;
  if (ms < 1 || ms > 600_000) throw new InvalidArgumentError('Use a whole number from 1 to 600000.');
  return ms;
}

function createProgram(deps: CliDependencies, setExitCode: (code: number) => void): Command {
  // exitOverride and configureOutput come first so that subcommands inherit them.
  const program = new Command()
    .name('llm-gateway-diagnostics')
    .description('Diagnose LLM gateway configuration and connectivity.')
    .version(VERSION)
    .exitOverride()
    .configureOutput({
      writeOut: deps.writeOut,
      writeErr: (text) => deps.writeErr(redactText(text, collectSecrets(deps))),
    });

  program
    .command('providers')
    .description('List the supported gateway providers')
    .action(() => {
      for (const provider of deps.registry.list()) {
        deps.writeOut(`${provider.id}\t${provider.displayName}\n`);
      }
    });

  program
    .command('config:check')
    .description('Check that the environment is complete and safe for a provider')
    .requiredOption('--provider <id>', 'provider id, as shown by "providers"')
    .action(({ provider }: { provider: string }) => {
      deps.loadEnvironment(deps.env);
      const config = resolveProviderConfig(deps.registry.get(provider), deps.env);
      deps.writeOut(`Configuration valid for ${config.providerId}.\n`);
    });

  program
    .command('diagnose')
    .description('Send one GET request to the models endpoint and report status and latency')
    .requiredOption('--provider <id>', 'provider id, as shown by "providers"')
    .option('--timeout <ms>', 'request timeout in milliseconds', parseTimeout, DEFAULT_TIMEOUT_MS)
    .action(async ({ provider, timeout }: { provider: string; timeout: number }) => {
      deps.loadEnvironment(deps.env);
      const config = resolveProviderConfig(deps.registry.get(provider), deps.env);
      // Shown before sending so the user can see where the key is going.
      deps.writeOut(`Target: GET ${new URL(config.baseUrl).origin} (models endpoint)\n`);

      const result = await probeGateway(config, { timeoutMs: timeout });
      const lines = [
        `Result: ${result.category}`,
        ...(result.status === undefined ? [] : [`HTTP status: ${result.status}`]),
        ...(result.latencyMs === undefined ? [] : [`Latency: ${result.latencyMs} ms`]),
        `Detail: ${result.detail}`,
      ];
      deps.writeOut(`${lines.join('\n')}\n`);
      if (result.category !== 'ok') setExitCode(1);
    });

  return program;
}

/** Runs the CLI and resolves to the process exit code. */
export async function runCli(args: readonly string[], deps: CliDependencies): Promise<number> {
  let exitCode = 0;
  try {
    const program = createProgram(deps, (code) => {
      exitCode = code;
    });
    await program.parseAsync([...args], { from: 'user' });
    return exitCode;
  } catch (error) {
    // Commander has already printed its own message (or the help/version text).
    if (error instanceof CommanderError) return error.exitCode;
    deps.writeErr(`${redactError(error, collectSecrets(deps))}\n`);
    return 1;
  }
}
