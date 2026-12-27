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

/** Write-effect tools that only append/add a new entity and do not overwrite existing content. */
const ADDITIVE_WRITE_TOOL = /(?:^|_)(add|append|insert|create|duplicate)_/;

export function annotationsFor(effect: OperationEffect, toolName?: string): ToolAnnotations {
  // Generic dispatchers can reach delete actions even though their own topology
  // effect is "write"; do not advertise them as non-destructive.
  if (toolName && DESTRUCTIVE_FACADES.has(toolName)) return { destructiveHint: true };
  const readOnly = effect === 'read';
  if (readOnly) return { readOnlyHint: true, destructiveHint: false };
  if (effect === 'delete') return { destructiveHint: true };
  // DSH ignores annotations today, but external MCP clients use them for confirmation. Do not call
  // a tool that overwrites existing content "additive": writes are destructive unless the action
  // is add/insert/append/create/duplicate. close_* discards or replaces a document and is
  // destructive; other lifecycle/export actions create/target a file and are additive.
  if (effect === 'write') {
    if (toolName && ADDITIVE_WRITE_TOOL.test(toolName)) return { destructiveHint: false };
    return { destructiveHint: true };
  }
  if (effect === 'lifecycle' && toolName && /(?:^|_)close_/.test(toolName)) return { destructiveHint: true };
  return { destructiveHint: false };
}
