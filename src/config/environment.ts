import { config } from 'dotenv';

export interface LoadEnvironmentOptions {
  path?: string;
  processEnv?: NodeJS.ProcessEnv;
}

/** Loads a dotenv file without overriding variables that are already set. A missing file is not an error. */
export function loadEnvironment({ path = '.env', processEnv = process.env }: LoadEnvironmentOptions = {}): void {
  const { error } = config({ path, processEnv: processEnv as Record<string, string>, quiet: true });
  if (error && (error as NodeJS.ErrnoException).code !== 'ENOENT') {
    throw new Error(`Could not read the environment file: ${(error as NodeJS.ErrnoException).code ?? 'unknown error'}`);
  }
}
