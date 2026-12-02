import { vi } from "vitest";

export const hasTestDatabase = Boolean(process.env.TEST_DATABASE_URL);

type Handler = (url: URL, init: RequestInit) => Response | Promise<Response> | undefined;

// Replaces global fetch; each handler may answer a request or return undefined to pass.
export function mockFetch(...handlers: Handler[]) {
  const calls: Array<{ url: URL; init: RequestInit }> = [];
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    calls.push({ url, init });
    for (const handler of handlers) {
      const response = await handler(url, init);
      if (response) return response;
    }
    throw new Error(`Unexpected fetch: ${init.method ?? "GET"} ${url}`);
  });
  return { calls, restore: () => spy.mockRestore() };
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
