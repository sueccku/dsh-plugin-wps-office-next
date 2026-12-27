"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runWithRequestContext = runWithRequestContext;
exports.getRequestContext = getRequestContext;
exports.withDeadline = withDeadline;
/**
 * Input: one MCP tools/call request (abort signal + overall deadline)
 * Output: request-scoped context readable by client / batch code
 * Pos: AsyncLocalStorage context. MCP callers may cancel a request and impose an outer timeout;
 *      this is the single place that carries those facts down to ComHost without threading an
 *      extra argument through every one of the 300+ tool handlers.
 */
const node_async_hooks_1 = require("node:async_hooks");
const requestStore = new node_async_hooks_1.AsyncLocalStorage();
/** Run `fn` with the given request context. Nested runs (e.g. one batch item) override it. */
function runWithRequestContext(context, fn) {
    return requestStore.run({ ...context }, fn);
}
/** Current request context, or an empty object outside a tools/call (startup/self-check). */
function getRequestContext() {
    return requestStore.getStore() ?? {};
}
/** Create a child context with a tighter deadline while preserving the abort signal. */
function withDeadline(deadlineAt) {
    const current = getRequestContext();
    return {
        ...current,
        deadlineAt: typeof current.deadlineAt === 'number' ? Math.min(current.deadlineAt, deadlineAt) : deadlineAt,
    };
}
//# sourceMappingURL=request-context.js.map