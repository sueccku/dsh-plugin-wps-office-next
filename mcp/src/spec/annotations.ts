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

/**
 * Derive MCP ToolAnnotations from the curated effect classification.
 *
 * Only the hints that change the protocol defaults are emitted (MCP defaults:
 * readOnlyHint=false, destructiveHint=true, idempotentHint=false, openWorldHint=true).
 * That keeps the advertised tools/list budget below 120 KB while still saying
 * "this read is not destructive" and "this write is not destructive".
 */
const DESTRUCTIVE_FACADES = new Set(['wps_call', 'wps_batch', 'wps_execute_method']);

export function annotationsFor(effect: OperationEffect, toolName?: string): ToolAnnotations {
  // Generic dispatchers can reach delete actions even though their own topology
  // effect is "write"; do not advertise them as non-destructive.
  if (toolName && DESTRUCTIVE_FACADES.has(toolName)) return { destructiveHint: true };
  const readOnly = effect === 'read';
  if (readOnly) return { readOnlyHint: true, destructiveHint: false };
  if (effect === 'delete') return { destructiveHint: true };
  return { destructiveHint: false };
}
