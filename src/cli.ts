import { Command, CommanderError, InvalidArgumentError } from 'commander';
import { resolveProviderConfig } from './config/index.js';
import {
  DEFAULT_MAX_TOKENS,
  DEFAULT_TIMEOUT_MS,
  isLoopback,
  measureStream,
  probeGateway,
  runSeries,
} from './diagnostics/index.js';
import type { ProviderRegistry } from './providers/index.js';
import { formatReport } from './report.js';
import { redactError, redactText } from './security/index.js';

export const VERSION = '0.3.0';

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

function integerUpTo(max: number): (value: string) => number {
  return (value) => {
    const parsed = /^\d+$/.test(value) ? Number(value) : 0;
    if (parsed < 1 || parsed > max) throw new InvalidArgumentError(`Use a whole number from 1 to ${max}.`);
    return parsed;
  };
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

  function resolve(provider: string) {
    deps.loadEnvironment(deps.env);
    return resolveProviderConfig(deps.registry.get(provider), deps.env);
  }

  function requestCommand(name: string, description: string): Command {
    return program
      .command(name)
      .description(description)
      .requiredOption('--provider <id>', 'provider id, as shown by "providers"')
      .option('--count <n>', 'number of sequential requests (max 100)', integerUpTo(100), 1)
      .option('--timeout <ms>', 'timeout per request in milliseconds', integerUpTo(600_000), DEFAULT_TIMEOUT_MS);
  }

  requestCommand('diagnose', 'GET the models endpoint and report status and latency').action(
    async ({ provider, count, timeout }: { provider: string; count: number; timeout: number }) => {
      const config = resolve(provider);
      // Shown before sending so the user can see where the key is going.
      deps.writeOut(`Target: GET ${new URL(config.baseUrl).origin} (models endpoint)\n`);
      const results = await runSeries(count, () => probeGateway(config, { timeoutMs: timeout }));
      deps.writeOut(formatReport(results, count, 'probe'));
      if (results.some((result) => result.category !== 'ok')) setExitCode(1);
    },
  );

  requestCommand('ttft', 'Stream a short chat completion and measure time to first token (runs a model)')
    .requiredOption('--model <name>', 'model to run')
    .option('--max-tokens <n>', 'output limit per request', integerUpTo(1000), DEFAULT_MAX_TOKENS)
    .option('--allow-billable', 'allow a non-localhost target, where requests may be charged', false)
    .action(
      async (options: {
        provider: string;
        count: number;
        timeout: number;
        model: string;
        maxTokens: number;
        allowBillable: boolean;
      }) => {
        const config = resolve(options.provider);
        const { origin, hostname } = new URL(config.baseUrl);
        if (!options.allowBillable && !isLoopback(hostname)) {
          throw new Error(
            'Not sent: ttft runs a model and this target is not localhost, so it may be charged. ' +
              'Pass --allow-billable to accept that.',
          );
        }
        deps.writeOut(`Target: POST ${origin} (chat completions, streaming)\n`);
        const results = await runSeries(options.count, () =>
          measureStream(config, { model: options.model, maxTokens: options.maxTokens, timeoutMs: options.timeout }),
        );
        deps.writeOut(formatReport(results, options.count, 'stream'));
        if (results.some((result) => result.category !== 'ok')) setExitCode(1);
      },
    );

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
