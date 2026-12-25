/**
 * Input: operation effect classification
 * Output: MCP tool annotations (hints for clients / model-facing safety UI)
 * Pos: single mapping shared by tools/list (runtime) and spec generation, so the
 *      advertised annotations can never drift from the effect ledger.
 */
import type { OperationEffect } from './types';
export interface ToolAnnotations {
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
    openWorldHint?: boolean;
}
export declare function annotationsFor(effect: OperationEffect, toolName?: string): ToolAnnotations;
//# sourceMappingURL=annotations.d.ts.map