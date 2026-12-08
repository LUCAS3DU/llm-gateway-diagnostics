import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadEnvironment } from '../../src/config/index.js';

const path = fileURLToPath(new URL('../fixtures/env.valid', import.meta.url));

describe('loadEnvironment', () => {
  it('populates the supplied object from the file', () => {
    const target: NodeJS.ProcessEnv = {};
    loadEnvironment({ path, processEnv: target });
    expect(target.FIXTURE_API_KEY).toBe('fake-key');
  });

  it('does not overwrite an existing variable', () => {
    const target: NodeJS.ProcessEnv = { FIXTURE_API_KEY: 'from-shell' };
    loadEnvironment({ path, processEnv: target });
    expect(target.FIXTURE_API_KEY).toBe('from-shell');
  });

  it('ignores a missing file', () => {
    expect(() => loadEnvironment({ path: `${path}.absent`, processEnv: {} })).not.toThrow();
  });

  it('reports a file that exists but cannot be read', () => {
    const directory = fileURLToPath(new URL('../fixtures', import.meta.url));
    expect(() => loadEnvironment({ path: directory, processEnv: {} })).toThrow('Could not read the environment file');
  });
});
