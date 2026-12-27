export interface RequestContext {
    signal?: AbortSignal;
    /** Absolute epoch-millisecond deadline for the whole request. */
    deadlineAt?: number;
}
/** Run `fn` with the given request context. Nested runs (e.g. one batch item) override it. */
export declare function runWithRequestContext<T>(context: RequestContext, fn: () => Promise<T>): Promise<T>;
/** Current request context, or an empty object outside a tools/call (startup/self-check). */
export declare function getRequestContext(): RequestContext;
/** Create a child context with a tighter deadline while preserving the abort signal. */
export declare function withDeadline(deadlineAt: number): RequestContext;
//# sourceMappingURL=request-context.d.ts.map