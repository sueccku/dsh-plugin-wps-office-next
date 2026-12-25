import type { OperationEffect } from '../spec/types';
export type CapabilityMode = 'readonly' | 'standard' | 'full';
export type CapabilityDenialCode = 'CAPABILITY_DENIED' | 'EXECUTE_METHOD_DISABLED';
export declare const CAPABILITY_MODES: readonly CapabilityMode[];
export declare const DEFAULT_CAPABILITY: CapabilityMode;
export declare const CAPABILITY_ENV = "WPS_OFFICE_CAPABILITY";
export declare const DISABLE_EXECUTE_METHOD_ENV = "WPS_OFFICE_DISABLE_EXECUTE_METHOD";
export declare const EXECUTE_METHOD_TOOL = "wps_execute_method";
/** 始终放行的门面：状态体检与目录/schema 查询不产生副作用。 */
export declare const ALWAYS_ALLOWED_FACADE: readonly string[];
/** 外层放行、内层由 registry.callTool 递归裁决的分发门面。 */
export declare const DISPATCH_FACADE: readonly string[];
/** 已知 effect（与 spec/types.ts 的 OperationEffect 一致；运行期校验用）。 */
export declare const KNOWN_EFFECTS: readonly OperationEffect[];
export declare function isOperationEffect(value: unknown): value is OperationEffect;
/** 两个 effect 取更严格的那个（同一 action 被多个工具使用时）。 */
export declare function stricterEffect(a: OperationEffect, b: OperationEffect): OperationEffect;
/** 工具名 → effect（来自 operations 拓扑；只读）。 */
export declare const TOOL_EFFECTS: ReadonlyMap<string, OperationEffect>;
/** 桥 action 名 → 最严格 effect（只读）。 */
export declare const ACTION_EFFECTS: ReadonlyMap<string, OperationEffect>;
/** 工具名对应的 effect；未分类返回 undefined（readonly 下按拒绝处理）。 */
export declare function effectForTool(tool: string): OperationEffect | undefined;
/** 桥 action 名对应的最严格 effect；未映射返回 undefined。 */
export declare function effectForAction(action: string): OperationEffect | undefined;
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
export declare function resolveCapability(raw?: string | null): CapabilityResolution;
/** 布尔环境开关：1/true/yes/on 为真（大小写不敏感）；其余为假。 */
export declare function envFlag(raw?: string | null): boolean;
/** 当前进程的能力快照（wps_status / wps_help 概览用）。 */
export interface CapabilitySnapshot {
    mode: CapabilityMode;
    invalid: boolean;
    note?: string;
    disableExecuteMethod: boolean;
}
export declare function currentCapability(env?: Record<string, string | undefined>): CapabilitySnapshot;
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
/**
 * 单次工具调用的能力裁决（纯函数；registry 在进入 handler 之前调用）。
 *
 * @param tool 注册表中的工具名（wps_call/wps_batch 的内层工具也各自走这里）
 * @param args 调用参数（只有 wps_execute_method 需要读 method）
 */
export declare function checkCapability(tool: string, args?: Record<string, unknown> | null, options?: CapabilityCheckOptions): CapabilityDecision;
export default checkCapability;
//# sourceMappingURL=capability.d.ts.map