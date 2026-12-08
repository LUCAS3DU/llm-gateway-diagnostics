import { Command, CommanderError } from 'commander';
import { resolveProviderConfig } from './config/index.js';
import type { ProviderRegistry } from './providers/index.js';
import { redactError, redactText } from './security/index.js';

export const VERSION = '0.1.0';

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

function createProgram(deps: CliDependencies): Command {
  // exitOverride and configureOutput come first so that subcommands inherit them.
  const program = new Command()
    .name('llm-gateway-diagnostics')
    .description('Validate LLM gateway configuration. No network requests are made.')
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

  return program;
}

/** Runs the CLI and resolves to the process exit code. */
export async function runCli(args: readonly string[], deps: CliDependencies): Promise<number> {
  try {
    await createProgram(deps).parseAsync([...args], { from: 'user' });
    return 0;
  } catch (error) {
    // Commander has already printed its own message (or the help/version text).
    if (error instanceof CommanderError) return error.exitCode;
    deps.writeErr(`${redactError(error, collectSecrets(deps))}\n`);
    return 1;
  }
}
