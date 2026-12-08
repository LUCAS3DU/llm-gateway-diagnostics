import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface FakeGateway {
  readonly baseUrl: string;
  readonly requests: IncomingMessage[];
  close(): Promise<void>;
}

/** Local stand-in for a gateway. Listens on a random loopback port. */
export async function startFakeGateway(
  handler: (request: IncomingMessage, response: ServerResponse) => void,
): Promise<FakeGateway> {
  const requests: IncomingMessage[] = [];
  const server = createServer((request, response) => {
    requests.push(request);
    handler(request, response);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${port}/v1`,
    requests,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

export function respond(status: number, headers: Record<string, string> = {}, body = '{"data":[]}') {
  return (_request: IncomingMessage, response: ServerResponse): void => {
    response.writeHead(status, { 'content-type': 'application/json', ...headers });
    response.end(body);
  };
}

/** Streams raw chunks as server-sent events, pausing `delayMs` before each one. */
export function stream(chunks: readonly string[], { delayMs = 0, end = true } = {}) {
  return (_request: IncomingMessage, response: ServerResponse): void => {
    response.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' });
    response.flushHeaders();
    void (async () => {
      for (const chunk of chunks) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        response.write(chunk);
      }
      if (end) response.end();
    })();
  };
}

export const delta = (value: object, finishReason: string | null = null): string =>
  `data: ${JSON.stringify({ choices: [{ delta: value, finish_reason: finishReason }] })}\n\n`;
