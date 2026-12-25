/**
 * Input: 环境变量（WPS_OFFICE_CAPABILITY / WPS_OFFICE_DISABLE_EXECUTE_METHOD）、operations 拓扑的
 *        effect 台账、待调用的工具名与参数
 * Output: 能力模式解析结果 + 单次调用准入裁决（允许 / 拒绝 + 稳定错误码 + 可行动文案）
 * Pos: MCP 运行时能力边界（2026-12-22 设计评审第 4 项）。纯函数 + 模块级只读 effect 表；
 *      不接触 WPS/宿主/租约。ToolRegistry.callTool 在进入 handler 前统一调用 checkCapability，
 *      因此 wps_call / wps_batch 递归到内层时走的是同一道裁决（它们都调 registry.callTool）。
 *
 * 模式（WPS_OFFICE_CAPABILITY）：
 *   - standard（默认；未设置/无效值回退到这里）：行为不变；
 *   - full：行为不变；
 *   - readonly：只放行 effect==='read' 的工具；wps_status / wps_help 始终放行；
 *     wps_call / wps_batch 外层放行、内层逐个裁决；wps_execute_method 按 method 对应的 action effect
 *     裁决（同一 action 多个工具时取最严格：delete > export > write > lifecycle > read），
 *     未知/未映射 action 一律拒绝（无法证明只读）。action→effect 只取真正走桥的 op
 *     （engine 缺省/'bridge'）：engine='local'/'opaque' 的工具只是附带一次桥调用（如
 *     export_notes 的 getSlideNotes 用于本地写文件），它们的 effect 不能污染同名桥 action 的只读性；
 *     toolEffects 仍按 op.effect 全量保留。
 * 逃生舱禁用（WPS_OFFICE_DISABLE_EXECUTE_METHOD=1，另接受 true/yes/on，大小写不敏感）：
 *   任何模式下都拒绝 wps_execute_method，错误码 EXECUTE_METHOD_DISABLED。
 *
 * 拒绝是普通 ToolCallResult（success:false / isError:true / errorCode），不是 MCP 协议错误；
 * 文案含错误码、当前模式、工具/动作与下一步，正文与 error 是同一句。
 */
import { operations as rawOperations } from '../spec/operations';
import type { OperationEffect } from '../spec/types';

export type CapabilityMode = 'readonly' | 'standard' | 'full';
export type CapabilityDenialCode = 'CAPABILITY_DENIED' | 'EXECUTE_METHOD_DISABLED';

export const CAPABILITY_MODES: readonly CapabilityMode[] = ['readonly', 'standard', 'full'];
export const DEFAULT_CAPABILITY: CapabilityMode = 'standard';
export const CAPABILITY_ENV = 'WPS_OFFICE_CAPABILITY';
export const DISABLE_EXECUTE_METHOD_ENV = 'WPS_OFFICE_DISABLE_EXECUTE_METHOD';
export const EXECUTE_METHOD_TOOL = 'wps_execute_method';
/** 始终放行的门面：状态体检与目录/schema 查询不产生副作用。 */
export const ALWAYS_ALLOWED_FACADE: readonly string[] = ['wps_status', 'wps_help'];
/** 外层放行、内层由 registry.callTool 递归裁决的分发门面。 */
export const DISPATCH_FACADE: readonly string[] = ['wps_call', 'wps_batch'];

/** 已知 effect（与 spec/types.ts 的 OperationEffect 一致；运行期校验用）。 */
export const KNOWN_EFFECTS: readonly OperationEffect[] = ['read', 'lifecycle', 'write', 'export', 'delete'];

/** 最严格优先：delete > export > write > lifecycle > read。 */
const EFFECT_RANK: Readonly<Record<OperationEffect, number>> = {
  read: 0,
  lifecycle: 1,
  write: 2,
  export: 3,
  delete: 4,
};

export function isOperationEffect(value: unknown): value is OperationEffect {
  return typeof value === 'string' && (KNOWN_EFFECTS as readonly string[]).includes(value);
}

/** 两个 effect 取更严格的那个（同一 action 被多个工具使用时）。 */
export function stricterEffect(a: OperationEffect, b: OperationEffect): OperationEffect {
  return EFFECT_RANK[a] >= EFFECT_RANK[b] ? a : b;
}

interface TopologyOperation {
  tool?: unknown;
  action?: unknown;
  effect?: unknown;
  engine?: unknown;
}

/**
 * 从 operations 拓扑构建只读 effect 表。对拓扑形状保持宽容（只读 tool/action/effect 三个字段），
 * 这样 spec 瘦身/重排不会让运行时能力边界静默失效；缺 effect 的工具在 readonly 下一律拒绝。
 */
function buildEffectTables(operations: readonly unknown[]): {
  toolEffects: Map<string, OperationEffect>;
  actionEffects: Map<string, OperationEffect>;
} {
  const toolEffects = new Map<string, OperationEffect>();
  const actionEffects = new Map<string, OperationEffect>();
  for (const raw of operations) {
    if (!raw || typeof raw !== 'object') continue;
    const op = raw as TopologyOperation;
    if (typeof op.tool !== 'string' || !op.tool) continue;
    if (!isOperationEffect(op.effect)) continue;
    toolEffects.set(op.tool, op.effect);
    // action→effect 只收真正走桥的 op。engine='local'（如 export_notes：读备注后本地写文件）或
    // 'opaque'（内置门面）即使挂了 action 名，也不代表该桥 action 的读写性质——否则
    // getSlideNotes 会因 export_notes 的 effect=export 被误判成 export，readonly 下误拒只读逃生舱调用。
    const engine = typeof op.engine === 'string' && op.engine.trim() ? op.engine.trim().toLowerCase() : 'bridge';
    if (engine === 'bridge' && typeof op.action === 'string' && op.action.trim()) {
      const action = op.action.trim();
      const previous = actionEffects.get(action);
      actionEffects.set(action, previous ? stricterEffect(previous, op.effect) : op.effect);
    }
  }
  return { toolEffects, actionEffects };
}

const EFFECT_TABLES = buildEffectTables(rawOperations as unknown as readonly unknown[]);

/** 工具名 → effect（来自 operations 拓扑；只读）。 */
export const TOOL_EFFECTS: ReadonlyMap<string, OperationEffect> = EFFECT_TABLES.toolEffects;
/** 桥 action 名 → 最严格 effect（只读）。 */
export const ACTION_EFFECTS: ReadonlyMap<string, OperationEffect> = EFFECT_TABLES.actionEffects;

/** 工具名对应的 effect；未分类返回 undefined（readonly 下按拒绝处理）。 */
export function effectForTool(tool: string): OperationEffect | undefined {
  return TOOL_EFFECTS.get((tool || '').trim());
}

/** 桥 action 名对应的最严格 effect；未映射返回 undefined。 */
export function effectForAction(action: string): OperationEffect | undefined {
  const name = (action || '').trim();
  return name ? ACTION_EFFECTS.get(name) : undefined;
}

/** 能力模式解析结果（含无效值回退提示）。 */
export interface CapabilityResolution {
  mode: CapabilityMode;
  /** 原始 env 文本（仅用于提示/诊断，不参与裁决）。 */
  raw: string;
  /** 是否因无效值回退到 standard。 */
  invalid: boolean;
  /** 无效值时的提示文案；有效值/未设置时为 undefined。 */
  note?: string;
}

/** 解析 WPS_OFFICE_CAPABILITY：空/未设置 → standard；无效值 → standard + note。 */
export function resolveCapability(raw?: string | null): CapabilityResolution {
  const rawText = typeof raw === 'string' ? raw.trim() : '';
  if (!rawText) return { mode: DEFAULT_CAPABILITY, raw: '', invalid: false };
  const normalized = rawText.toLowerCase();
  if (normalized === 'readonly' || normalized === 'standard' || normalized === 'full') {
    return { mode: normalized, raw: rawText, invalid: false };
  }
  return {
    mode: DEFAULT_CAPABILITY,
    raw: rawText,
    invalid: true,
    note:
      'WPS_OFFICE_CAPABILITY=' + JSON.stringify(rawText) + ' 无效，已按 ' + DEFAULT_CAPABILITY +
      ' 处理（可选 readonly / standard / full）。',
  };
}

/** 布尔环境开关：1/true/yes/on 为真（大小写不敏感）；其余为假。 */
export function envFlag(raw?: string | null): boolean {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  return value === '1' || value === 'true' || value === 'yes' || value === 'on';
}

/** 当前进程的能力快照（wps_status / wps_help 概览用）。 */
export interface CapabilitySnapshot {
  mode: CapabilityMode;
  invalid: boolean;
  note?: string;
  disableExecuteMethod: boolean;
}

export function currentCapability(env: Record<string, string | undefined> = process.env): CapabilitySnapshot {
  const resolution = resolveCapability(env[CAPABILITY_ENV]);
  const snapshot: CapabilitySnapshot = {
    mode: resolution.mode,
    invalid: resolution.invalid,
    disableExecuteMethod: envFlag(env[DISABLE_EXECUTE_METHOD_ENV]),
  };
  if (resolution.note) snapshot.note = resolution.note;
  return snapshot;
}

export interface CapabilityAllowed {
  allowed: true;
}

export interface CapabilityDenied {
  allowed: false;
  code: CapabilityDenialCode;
  message: string;
}

export type CapabilityDecision = CapabilityAllowed | CapabilityDenied;

export interface CapabilityCheckOptions {
  /** 覆盖模式（测试/显式调用用）；不传则读 env。字符串按 resolveCapability 解析。 */
  mode?: CapabilityMode | string | null;
  /** 覆盖逃生舱禁用开关；不传则读 env。 */
  disableExecuteMethod?: boolean | string | null;
  /** 覆盖 env 对象（默认 process.env）。 */
  env?: Record<string, string | undefined>;
}

const ALLOW: CapabilityAllowed = { allowed: true };

function deny(code: CapabilityDenialCode, message: string): CapabilityDenied {
  return { allowed: false, code, message };
}

function readonlyNextStep(): string {
  return (
    '下一步：改用只读工具（wps_help {app:"excel"|"word"|"ppt"} 可查目录；wps_status/wps_help 始终可用，' +
    '未广告的只读工具用 wps_call {tool,args} 调用）；确需写/删/导出时，由用户把环境变量 WPS_OFFICE_CAPABILITY 设为 standard 或 full 后重启会话。'
  );
}

function readonlyToolDenied(tool: string, effect: OperationEffect | undefined): CapabilityDenied {
  const reason = effect
    ? '工具 ' + tool + '（effect=' + effect + '）不是只读工具'
    : '工具 ' + tool + ' 没有 effect 分类（无法证明只读），按只读原则拒绝';
  return deny(
    'CAPABILITY_DENIED',
    'CAPABILITY_DENIED：能力模式 readonly 只放行只读（effect=read）工具；' + reason + '，未执行任何操作。' + readonlyNextStep()
  );
}

function readonlyExecuteDenied(method: string, effect: OperationEffect | undefined): CapabilityDenied {
  const shown = method ? JSON.stringify(method) : '(未提供)';
  let reason: string;
  if (!method) reason = '未提供 method（无法确认只读）';
  else if (effect) reason = '动作 ' + shown + ' 的 effect=' + effect + '，不是只读 action';
  else reason = '动作 ' + shown + ' 未映射到任何已注册工具（未知 action，无法证明只读）';
  return deny(
    'CAPABILITY_DENIED',
    'CAPABILITY_DENIED：能力模式 readonly 下 wps_execute_method 只允许映射到 effect=read 的桥 action；' + reason +
      '，已拒绝，未执行任何操作。' + readonlyNextStep()
  );
}

function executeMethodDisabled(mode: CapabilityMode, tool: string): CapabilityDenied {
  return deny(
    'EXECUTE_METHOD_DISABLED',
    'EXECUTE_METHOD_DISABLED：工具 ' + tool + ' 已被环境变量 WPS_OFFICE_DISABLE_EXECUTE_METHOD=1 禁用（能力模式：' + mode +
      '），未执行任何操作。下一步：改用 wps_help 查找已注册的第一方工具并直接调用（未广告的工具用 wps_call {tool,args}）；确实缺少对应工具时，请用户取消该环境变量并重启会话。'
  );
}

/**
 * 单次工具调用的能力裁决（纯函数；registry 在进入 handler 之前调用）。
 *
 * @param tool 注册表中的工具名（wps_call/wps_batch 的内层工具也各自走这里）
 * @param args 调用参数（只有 wps_execute_method 需要读 method）
 */
export function checkCapability(
  tool: string,
  args?: Record<string, unknown> | null,
  options: CapabilityCheckOptions = {}
): CapabilityDecision {
  const env = options.env ?? process.env;
  const toolName = (tool || '').trim();
  const mode: CapabilityMode =
    options.mode === undefined
      ? resolveCapability(env[CAPABILITY_ENV]).mode
      : resolveCapability(options.mode === null ? '' : String(options.mode)).mode;
  const disabled =
    options.disableExecuteMethod === undefined
      ? envFlag(env[DISABLE_EXECUTE_METHOD_ENV])
      : typeof options.disableExecuteMethod === 'boolean'
        ? options.disableExecuteMethod
        : envFlag(options.disableExecuteMethod);

  if (toolName === EXECUTE_METHOD_TOOL) {
    if (disabled) return executeMethodDisabled(mode, toolName);
    if (mode !== 'readonly') return ALLOW;
    const method = args && typeof args.method === 'string' ? args.method.trim() : '';
    const effect = method ? effectForAction(method) : undefined;
    // readonly 下只放行能证明是只读的 action；__* 内部 action 与未映射 action 都不在表里。
    return effect === 'read' ? ALLOW : readonlyExecuteDenied(method, effect);
  }

  // status/help 始终允许；call/batch 外层允许，内层由递归的 registry.callTool 裁决。
  if (ALWAYS_ALLOWED_FACADE.includes(toolName) || DISPATCH_FACADE.includes(toolName)) return ALLOW;
  if (mode !== 'readonly') return ALLOW;

  const effect = effectForTool(toolName);
  return effect === 'read' ? ALLOW : readonlyToolDenied(toolName, effect);
}

export default checkCapability;
