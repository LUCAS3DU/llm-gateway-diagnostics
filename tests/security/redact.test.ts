import { describe, expect, it } from 'vitest';
import { redactError, redactText } from '../../src/security/index.js';

describe('redaction', () => {
  it('replaces every occurrence', () => {
    expect(redactText('abc123 and abc123', ['abc123'])).toBe('[REDACTED] and [REDACTED]');
  });

  it('treats regex metacharacters literally', () => {
    expect(redactText('key sk.test+[secret] end', ['sk.test+[secret]'])).toBe('key [REDACTED] end');
  });

  it('replaces the longest of overlapping secrets first', () => {
    expect(redactText('sk-abc-extended', ['sk-abc', 'sk-abc-extended'])).toBe('[REDACTED]');
  });

  it('ignores empty secrets', () => {
    expect(redactText('unchanged', [''])).toBe('unchanged');
  });

  it('handles Error and non-Error values', () => {
    expect(redactError(new Error('bad token-1'), ['token-1'])).toBe('bad [REDACTED]');
    expect(redactError('bad token-1', ['token-1'])).toBe('bad [REDACTED]');
    expect(redactError(42, [])).toBe('42');
  });
});
