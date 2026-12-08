export const REDACTED = '[REDACTED]';

/** Replaces each secret literally, longest first so that overlapping secrets leave no fragments. */
export function redactText(text: string, secrets: Iterable<string>): string {
  return [...secrets]
    .filter((secret) => secret !== '')
    .sort((a, b) => b.length - a.length)
    .reduce((result, secret) => result.replaceAll(secret, () => REDACTED), text);
}

export function redactError(error: unknown, secrets: Iterable<string>): string {
  return redactText(error instanceof Error ? error.message : String(error), secrets);
}
