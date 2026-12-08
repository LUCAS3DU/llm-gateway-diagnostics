#!/usr/bin/env node
import { runCli } from './cli.js';
import { loadEnvironment } from './config/index.js';
import { createDefaultProviderRegistry } from './providers/index.js';

process.exitCode = await runCli(process.argv.slice(2), {
  registry: createDefaultProviderRegistry(),
  env: process.env,
  loadEnvironment: (env) => loadEnvironment({ processEnv: env }),
  writeOut: (text) => void process.stdout.write(text),
  writeErr: (text) => void process.stderr.write(text),
});
