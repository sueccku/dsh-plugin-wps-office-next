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
import type { ToolCallResult, ToolContent } from '../types/tools';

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
export const ERROR_CODE_RULES: ReadonlyArray<ErrorCodeRule> = [
  // 能力边界（capability.ts 的拒绝自带显式 errorCode；正则兜底用于文案被再次归类时）。
  { code: 'CAPABILITY_DENIED', pattern: /CAPABILITY_DENIED/ },
  { code: 'EXECUTE_METHOD_DISABLED', pattern: /EXECUTE_METHOD_DISABLED/ },
  // 部分未生效（R11）：headline / 短欠附注。必须先于具体原因，否则 shortfall 条目里的
  // 「目标文件已存在」之类会把一次部分失败误归成 OVERWRITE_EXISTS。
  { code: 'SHORTFALL', pattern: /部分未生效|未生效（\d+ 条|未生效\(\d+ 条/ },
  // 输出根白名单（WPS_OFFICE_OUTPUT_ROOTS，log-agent）：覆盖守卫之前先校验路径。
  { code: 'OUTPUT_PATH_DENIED', pattern: /WPS_OFFICE_OUTPUT_ROOTS/ },
  // Sheet names are not output files: "Sheet already exists" must not be classified as overwrite.
  { code: 'NAME_CONFLICT', pattern: /Sheet already exists|工作表[^。\n]{0,20}(已存在|已经存在)|already contains a sheet|sheet name already/i },
  // 输出覆盖保护：桥的覆盖守卫 / TS export-notes 的默认不覆盖。
  {
    code: 'OVERWRITE_EXISTS',
    pattern: /目标文件已存在|目标已存在|输出文件已存在|默认不覆盖|已存在[^。\n]{0,40}overwrite|(?:file|target|output)\b[^.\n]{0,20}already exists/i,
  },
  // 只读打开的目标不能写回（open_* 默认 readOnly:true）。
  {
    code: 'READONLY_TARGET',
    pattern: /只读方式打开|不能写回原文件|只读[^。\n]{0,20}不能写|read[- ]?only[^.\n]{0,40}(cannot|can't|not be written)/i,
  },
  // A save/convert was attempted on an unsaved object; callers must save_as first (not retry).
  { code: 'UNSAVED_TARGET', pattern: /还没有保存过|还没有保存到磁盘|尚未保存到磁盘|not saved yet|no disk path|未落盘/i },
  // 写前目标守卫（target agent）：活动对象与会话绑定不一致。
  { code: 'TARGET_MISMATCH', pattern: /TARGET_MISMATCH|会话锁定目标|锁定目标[^。\n]{0,20}(不一致|不匹配)|目标不匹配/ },
  // 单实例租约：只认插件自己的租约语义。宽泛的 \blease\b 会把 "cannot lease object from
  // collection" 这类普通 COM 报错误判成租约冲突，并错误地标成 retryable=true。
  { code: 'LEASE_BUSY', pattern: /检测到另一个 DSH 会话|同一时间只允许一个宿主|another COM host|WPS[^。\n]{0,20}租约|host lease|COM host lease/i },
  // 常驻 COM host 进程退出/不可用/启动失败（不是 WPS 超时）。
  {
    code: 'HOST_EXITED',
    pattern: /COM host (exited|is not available|write failed|process error|stopped|spawn failed|startup timed out)|COM host 启动超时/i,
  },
  // WPS/COM is busy (call rejected by callee, RPC_E_CALL_REJECTED etc.). Retrying after a short
  // backoff is appropriate; the write did not start if COM rejected the call.
  { code: 'COM_BUSY', pattern: /RPC_E_CALL_REJECTED|0x80010001|0x8001010A|RETRYLATER|call was rejected by callee|被呼叫方拒绝|被调用方拒绝|COM[^。\n]{0,20}(busy|繁忙|忙)|拒绝调用/i },
  { code: 'COM_ERROR', pattern: /COMException|HRESULT|0x800[0-9A-Fa-f]{5}|DISP_E_/i },
  // A selection-oriented tool was called when there is no usable selection.
  { code: 'NO_SELECTION', pattern: /\bNo selection\b|(?:PPT|Excel|Word)?\s*selection[^.\n]{0,24}(?:not available|has no text|no text|不可用)|当前没有选中|没有选中任何/i },
  // Clearly recoverable-by-user state problems (missing template placeholder / directory / protection).
  { code: 'PRECONDITION_NOT_MET', pattern: /no placeholder found|文档里没有目录|生成目录失败|工作表仍处于保护状态|findInSheet could not resolve|nothing to apply|无法获取[^。\n]{0,20}上下文/i },
  // 超时：状态未知（动作可能已执行，后续非长动作进入 suspect 短超时）。
  { code: 'TIMEOUT', pattern: /操作超时|超过 \d+ms 未返回|timed out|timeout calling|超时[^。\n]{0,20}(未返回|重试)/i },
  // 只说了「状态未知」而没说超时（例如注入/外围包装）。
  { code: 'STATE_UNKNOWN', pattern: /状态未知|state unknown/i },
  // WPS 应用没在运行。
  {
    code: 'APP_NOT_RUNNING',
    pattern:
      /No WPS application running|当前没有任何 WPS 应用在运行|WPS (Excel|Word|PPT) not running|WPS (表格|文字|演示)没有在运行|WPS (Excel|Word|PPT) 没有在运行/i,
  },
  // 应用在跑但没有活动文档/工作簿/演示文稿。
  { code: 'NO_ACTIVE_WORKBOOK', pattern: /No active workbook|\bNo workbook\b|当前没有打开的工作簿|当前没有活动工作簿|没有活动工作簿/i },
  { code: 'NO_ACTIVE_DOCUMENT', pattern: /No active document|当前没有打开的文档|当前没有活动文档|没有活动文档/i },
  {
    code: 'NO_ACTIVE_PRESENTATION',
    pattern: /No active presentation|no presentation is open|当前没有打开的演示文稿|当前没有活动演示文稿/i,
  },
  // 参数结构校验：未知键（更具体）先于缺必填/形状错误。
  { code: 'PARAM_UNKNOWN', pattern: /未知参数|unknown parameter/i },
  {
    code: 'INVALID_PARAMS',
    pattern:
      /Missing required parameter|Missing\s+[A-Za-z_][A-Za-z0-9_]*|缺少|为空|无效|非法|超出范围|格式错误|未指定|必须以=开头|参数[^。\n]{0,60}形状不对|形状不对|必须是键值对对象|不能为空|必须非空|必须提供|至少[^。\n]{0,20}(一项|一个)|\bneeds\b|\bis required\b|\brequired\b|must be |must not |only .* allowed|at most|at least|no supported .* provided|out of range|no data rows|has a header but no data rows|\binvalid\b|单次批量最多|不是合法的桥 action 名|appType 只接受|params 必须/i,
  },
  // 工具名不存在（MCP 直调 / wps_call / wps_batch / wps_help {tool}）。
  { code: 'UNKNOWN_TOOL', pattern: /Unknown tool|Unknown action|未知工具|未知动作|Tool not found|未找到工具|工具不存在/i },
  // 不支持的操作 / 内部 action / 门面递归。
  { code: 'UNSUPPORTED', pattern: /不支持|unsupported|not supported|not implemented|未实现|拒绝内部 action|不能通过 wps_call 调用|cannot delete the only sheet|不能删除[^。\n]{0,15}唯一/i },
  { code: 'NOT_FOUND', pattern: /not found|does not exist|no such|找不到|不存在/i },
];

/**
 * 每个错误码的重试语义（集中表）。
 * - retryable：在核对状态/修正前置条件后值得再试；
 * - stateUnknown：动作可能已执行，重试前必须先回读状态。
 */
export const ERROR_CODE_META: Readonly<Record<string, { retryable: boolean; stateUnknown?: boolean }>> = {
  CAPABILITY_DENIED: { retryable: false },
  EXECUTE_METHOD_DISABLED: { retryable: false },
  SHORTFALL: { retryable: false },
  OUTPUT_PATH_DENIED: { retryable: false },
  OVERWRITE_EXISTS: { retryable: false },
  READONLY_TARGET: { retryable: false },
  UNSAVED_TARGET: { retryable: false },
  TARGET_MISMATCH: { retryable: false },
  NAME_CONFLICT: { retryable: false },
  LEASE_BUSY: { retryable: true },
  HOST_EXITED: { retryable: true, stateUnknown: true },
  COM_BUSY: { retryable: true },
  COM_ERROR: { retryable: false },
  TIMEOUT: { retryable: true, stateUnknown: true },
  STATE_UNKNOWN: { retryable: true, stateUnknown: true },
  APP_NOT_RUNNING: { retryable: false },
  NO_SELECTION: { retryable: false },
  PRECONDITION_NOT_MET: { retryable: false },
  NO_ACTIVE_WORKBOOK: { retryable: false },
  NO_ACTIVE_DOCUMENT: { retryable: false },
  NO_ACTIVE_PRESENTATION: { retryable: false },
  PARAM_UNKNOWN: { retryable: false },
  INVALID_PARAMS: { retryable: false },
  UNKNOWN_TOOL: { retryable: false },
  UNSUPPORTED: { retryable: false },
  NOT_FOUND: { retryable: false },
  INTERNAL: { retryable: false },
};

/** 已知错误码全集（测试与文档对账用；顺序 = 上表顺序）。 */
export const ERROR_CODES: ReadonlyArray<string> = Object.keys(ERROR_CODE_META);

/** 取错误码的重试语义；未知码按不可重试处理。 */
export function errorMetaFor(code: string): { retryable: boolean; stateUnknown?: true } {
  const meta = ERROR_CODE_META[code];
  return {
    retryable: meta?.retryable === true,
    ...(meta?.stateUnknown === true ? { stateUnknown: true as const } : {}),
  };
}

/**
 * 从一段错误文本（或桥原始 JSON 响应）里取可分类的文本。
 * 若是 JSON 对象，优先看 errorType/code/error/message；否则用原文。
 */
function extractErrorText(message: unknown): string {
  if (typeof message === 'string') {
    const trimmed = message.trim();
    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed) as Record<string, unknown>;
        return joinErrorFields(parsed) || trimmed;
      } catch {
        // 不是 JSON：用原文
      }
    }
    return trimmed;
  }
  if (message && typeof message === 'object') {
    return joinErrorFields(message as Record<string, unknown>) || String(message);
  }
  return message === null || message === undefined ? '' : String(message);
}

function joinErrorFields(obj: Record<string, unknown>): string {
  const parts: string[] = [];
  for (const key of ['errorType', 'code', 'error', 'message']) {
    const value = obj[key];
    if (typeof value === 'string' && value.trim()) parts.push(value.trim());
  }
  return parts.join(' ');
}

/**
 * 把错误文案归类成稳定错误码。显式 `errorCode` 优先（非空字符串直接返回）；否则按规则表首个命中；
 * 都未命中 → INTERNAL。
 */
export function errorCodeFor(message: unknown, explicit?: string | null): string {
  if (typeof explicit === 'string' && explicit.trim()) return explicit.trim();
  const text = extractErrorText(message);
  if (!text) return 'INTERNAL';
  for (const rule of ERROR_CODE_RULES) {
    if (rule.pattern.test(text)) return rule.code;
  }
  return 'INTERNAL';
}

/** 从任意异常/值取错误码（MCP 层 catch 用）：按 message 走同一张表。 */
export function errorCodeForError(error: unknown): string {
  if (error instanceof Error) return errorCodeFor(error.message);
  return errorCodeFor(error);
}

/** 一份结果里可参与信封构建的字段（ToolCallResult 直接满足）。 */
export interface EnvelopeSource {
  success: boolean;
  error?: string;
  errorCode?: string;
  partial?: boolean;
  shortfalls?: string[];
  warnings?: string[];
  content?: Array<{ type?: string; text?: string }>;
}

function firstText(content: EnvelopeSource['content']): string {
  if (!Array.isArray(content)) return '';
  for (const block of content) {
    if (block && typeof block.text === 'string') return block.text;
  }
  return '';
}

/** content[0].text 是合法 JSON **对象**（非数组/标量）时返回它；否则 undefined。 */
export function dataFromContent(content: EnvelopeSource['content']): Record<string, unknown> | undefined {
  const first = Array.isArray(content) ? content[0] : undefined;
  if (!first || typeof first.text !== 'string') return undefined;
  const trimmed = first.text.trim();
  if (!trimmed.startsWith('{')) return undefined;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // 纯文本/半截 JSON：不产出 data
  }
  return undefined;
}

function normalizeStrings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

/**
 * 构建 structuredContent 信封。纯函数：不改输入、不改 content。
 * 注意 `ok` 取最终 `success`（R11：有 shortfall 时 registry 已把 success 改判为 false）。
 */
export function buildResultEnvelope(source: EnvelopeSource): ResultEnvelope {
  const data = dataFromContent(source.content);
  const shortfalls = normalizeStrings(source.shortfalls);
  const partial = source.partial === true || shortfalls.length > 0;
  const ok = source.success === true;
  const status: ResultStatus = ok ? 'ok' : partial ? 'partial' : 'failed';
  const warnings = normalizeStrings(source.warnings);
  if (!warnings.length && data) warnings.push(...normalizeStrings(data.warnings));

  const envelope: ResultEnvelope = { ok, status };
  if (!ok) {
    const rawMessage = typeof source.error === 'string' && source.error.trim() ? source.error : '';
    const message = rawMessage || firstText(source.content) || '工具执行失败（无错误说明）';
    const code = errorCodeFor(message, source.errorCode);
    envelope.error = { code, message, ...errorMetaFor(code) };
  }
  if (partial) envelope.partial = true;
  if (shortfalls.length) envelope.shortfalls = shortfalls;
  if (warnings.length) envelope.warnings = warnings;
  if (data) envelope.data = data;
  return envelope;
}

/**
 * 失败结果的便捷构造（MCP 层 catch / 协议层拒绝用）：正文与错误同一句原因，content 仍是纯文本，
 * structuredContent 带稳定 code。若需要正文是别的，请直接用 buildResultEnvelope。
 */
export function buildFailureEnvelope(
  message: string,
  options?: { code?: string; content?: EnvelopeSource['content']; warnings?: string[]; shortfalls?: string[]; partial?: boolean }
): ResultEnvelope {
  const content: EnvelopeSource['content'] = options?.content ?? [{ type: 'text', text: message }];
  return buildResultEnvelope({
    success: false,
    error: message,
    errorCode: options?.code,
    content,
    warnings: options?.warnings,
    shortfalls: options?.shortfalls,
    partial: options?.partial,
  });
}

/** 供 mcp-server / wps_batch 读取一份 ToolCallResult 的稳定错误码（已带 errorCode 则直接用）。 */
export function resultErrorCode(result: Pick<ToolCallResult, 'error' | 'errorCode' | 'content' | 'success' | 'partial' | 'shortfalls'>): string {
  if (result.errorCode && result.errorCode.trim()) return result.errorCode.trim();
  if (result.success) return 'OK';
  const shortfalls = normalizeStrings(result.shortfalls);
  if (result.partial === true || shortfalls.length > 0) return 'SHORTFALL';
  const content = (result.content ?? []) as ToolContent[];
  return errorCodeFor(result.error || firstText(content));
}

/**
 * Make the stable code and retry semantics visible in `content`, because DSH shows the model only
 * `content` (success and failure alike) and discards structuredContent on failure. Plain text gets
 * a first line; JSON bodies get fields so they stay valid JSON. Never changes `success`.
 */
export function exposeErrorCodeInContent(result: ToolCallResult, explicitCode?: string): ToolCallResult {
  if (result.success) return result;
  const code = (explicitCode || result.errorCode || resultErrorCode(result)).trim() || 'INTERNAL';
  const meta = errorMetaFor(code);
  const header = '错误码：' + code + '（retryable=' + String(meta.retryable) +
    (meta.stateUnknown ? '，stateUnknown=true' : '') + '）';
  const blocks: ToolContent[] = Array.isArray(result.content) ? [...result.content] : [];
  const index = blocks.findIndex((block) => block.type === 'text' && typeof block.text === 'string');
  if (index < 0) {
    return { ...result, errorCode: code, content: [{ type: 'text', text: header }, ...blocks] };
  }
  const raw = blocks[index].text || '';
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const obj = parsed as Record<string, unknown>;
        const next: Record<string, unknown> = {
          ...obj,
          errorCode: typeof obj.errorCode === 'string' && obj.errorCode.trim() ? obj.errorCode : code,
          retryable: meta.retryable,
        };
        if (meta.stateUnknown) next.stateUnknown = true;
        blocks[index] = { ...blocks[index], text: JSON.stringify(next) };
        return { ...result, errorCode: code, content: blocks };
      }
    } catch {
      // Not valid JSON after all: fall back to the text prefix below.
    }
  }
  if (raw.startsWith('错误码：')) return { ...result, errorCode: code };
  blocks[index] = { ...blocks[index], text: header + '\n' + raw };
  return { ...result, errorCode: code, content: blocks };
}

export default buildResultEnvelope;
