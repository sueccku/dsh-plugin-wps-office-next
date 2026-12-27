/**
 * Input: one MCP tools/call request (abort signal + overall deadline)
 * Output: request-scoped context readable by client / batch code
 * Pos: AsyncLocalStorage context. MCP callers may cancel a request and impose an outer timeout;
 *      this is the single place that carries those facts down to ComHost without threading an
 *      extra argument through every one of the 300+ tool handlers.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestContext {
  signal?: AbortSignal;
  /** Absolute epoch-millisecond deadline for the whole request. */
  deadlineAt?: number;
}

const requestStore = new AsyncLocalStorage<RequestContext>();

/** Run `fn` with the given request context. Nested runs (e.g. one batch item) override it. */
export function runWithRequestContext<T>(context: RequestContext, fn: () => Promise<T>): Promise<T> {
  return requestStore.run({ ...context }, fn);
}

/** Current request context, or an empty object outside a tools/call (startup/self-check). */
export function getRequestContext(): RequestContext {
  return requestStore.getStore() ?? {};
}

/** Create a child context with a tighter deadline while preserving the abort signal. */
export function withDeadline(deadlineAt: number): RequestContext {
  const current = getRequestContext();
  return {
    ...current,
    deadlineAt: typeof current.deadlineAt === 'number' ? Math.min(current.deadlineAt, deadlineAt) : deadlineAt,
  };
}
