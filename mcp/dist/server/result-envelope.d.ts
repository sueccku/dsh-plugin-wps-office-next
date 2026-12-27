/**
 * Input: ToolCallResult / 失败信息（来自 registry、门面工具、MCP 层捕获）
 * Output: 稳定的 MCP structuredContent 信封 + 集中式错误码映射
 * Pos: 结果契约层（2026-12-22 设计评审第 6 项）。`content` 文本与 `isError` 语义**保持不变**；
 *      structuredContent 只是并行附带的机器可读视图，旧调用方不受影响。
 *
 * 信封（所有 tools/call 都产出，包括成功、部分失败、失败、未知工具/参数错误）：
 *   {
 *     ok: boolean,                       // 最终 ToolCallResult.success（R11 不变量）
 *     status: 'ok' | 'partial' | 'failed',
 *     error?: { code, message, retryable, stateUnknown? },   // 仅 ok=false 时出现
 *     warnings?: string[],               // 非空时才出现
 *     shortfalls?: string[],             // 非空时才出现
 *     partial?: true,                    // 仅部分失败时出现
 *     data?: Record<string, unknown>,    // content[0].text 是合法 JSON 对象时 = 该对象
 *   }
 *
 * 错误码映射是唯一的：registry 给 ToolCallResult.errorCode 兜底赋值、wps_batch 每项的 `code`、
 * mcp-server 的 structuredContent 都走这里的 errorCodeFor / errorMetaFor。
 * 不在这里改任何文案；只做「文案 → 稳定码」的归类。
 */
import type { ToolCallResult } from '../types/tools';
export type ResultStatus = 'ok' | 'partial' | 'failed';
export interface EnvelopeError {
    /** 稳定错误码（见 ERROR_CODE_RULES / ERROR_CODE_META）。 */
    code: string;
    /** 与最终 ToolCallResult.error（或正文首段）一致的人类可读原因。 */
    message: string;
    /** 是否值得（在核对状态后）重试：仅 TIMEOUT / STATE_UNKNOWN / LEASE_BUSY / HOST_EXITED 为 true。 */
    retryable: boolean;
    /** 仅当动作可能已执行、状态不确定时为 true（TIMEOUT / STATE_UNKNOWN）。 */
    stateUnknown?: true;
}
/** structuredContent 的形状（type alias 便于赋给 MCP SDK 的 Record<string, unknown>）。 */
export type ResultEnvelope = {
    ok: boolean;
    status: ResultStatus;
    error?: EnvelopeError;
    warnings?: string[];
    shortfalls?: string[];
    partial?: true;
    data?: Record<string, unknown>;
};
export interface ErrorCodeRule {
    code: string;
    pattern: RegExp;
}
/**
 * 文案 → 错误码。**顺序敏感：先特定后通用**，第一个命中的规则生效。
 * 新增规则时：把更具体的放前面，并在 test/runtime-contract.test.mjs 加一条样例。
 */
export declare const ERROR_CODE_RULES: ReadonlyArray<ErrorCodeRule>;
/**
 * 每个错误码的重试语义（集中表）。
 * - retryable：在核对状态/修正前置条件后值得再试；
 * - stateUnknown：动作可能已执行，重试前必须先回读状态。
 */
export declare const ERROR_CODE_META: Readonly<Record<string, {
    retryable: boolean;
    stateUnknown?: boolean;
}>>;
/** 已知错误码全集（测试与文档对账用；顺序 = 上表顺序）。 */
export declare const ERROR_CODES: ReadonlyArray<string>;
/** 取错误码的重试语义；未知码按不可重试处理。 */
export declare function errorMetaFor(code: string): {
    retryable: boolean;
    stateUnknown?: true;
};
/**
 * 把错误文案归类成稳定错误码。显式 `errorCode` 优先（非空字符串直接返回）；否则按规则表首个命中；
 * 都未命中 → INTERNAL。
 */
export declare function errorCodeFor(message: unknown, explicit?: string | null): string;
/** 从任意异常/值取错误码（MCP 层 catch 用）：按 message 走同一张表。 */
export declare function errorCodeForError(error: unknown): string;
/** 一份结果里可参与信封构建的字段（ToolCallResult 直接满足）。 */
export interface EnvelopeSource {
    success: boolean;
    error?: string;
    errorCode?: string;
    partial?: boolean;
    shortfalls?: string[];
    warnings?: string[];
    content?: Array<{
        type?: string;
        text?: string;
    }>;
}
/** content[0].text 是合法 JSON **对象**（非数组/标量）时返回它；否则 undefined。 */
export declare function dataFromContent(content: EnvelopeSource['content']): Record<string, unknown> | undefined;
/**
 * 构建 structuredContent 信封。纯函数：不改输入、不改 content。
 * 注意 `ok` 取最终 `success`（R11：有 shortfall 时 registry 已把 success 改判为 false）。
 */
export declare function buildResultEnvelope(source: EnvelopeSource): ResultEnvelope;
/**
 * 失败结果的便捷构造（MCP 层 catch / 协议层拒绝用）：正文与错误同一句原因，content 仍是纯文本，
 * structuredContent 带稳定 code。若需要正文是别的，请直接用 buildResultEnvelope。
 */
export declare function buildFailureEnvelope(message: string, options?: {
    code?: string;
    content?: EnvelopeSource['content'];
    warnings?: string[];
    shortfalls?: string[];
    partial?: boolean;
}): ResultEnvelope;
/** 供 mcp-server / wps_batch 读取一份 ToolCallResult 的稳定错误码（已带 errorCode 则直接用）。 */
export declare function resultErrorCode(result: Pick<ToolCallResult, 'error' | 'errorCode' | 'content' | 'success' | 'partial' | 'shortfalls'>): string;
/**
 * Make the stable code and retry semantics visible in `content`, because DSH shows the model only
 * `content` (success and failure alike) and discards structuredContent on failure. Plain text gets
 * a first line; JSON bodies get fields so they stay valid JSON. Never changes `success`.
 */
export declare function exposeErrorCodeInContent(result: ToolCallResult, explicitCode?: string): ToolCallResult;
export default buildResultEnvelope;
//# sourceMappingURL=result-envelope.d.ts.map