/**
 * Input: MCP 协议请求
 * Output: Tool 调用响应
 * Pos: MCP Server 核心实现。一旦我被修改，请更新我的头部注释，并在 docs/FIXES.md 记账。
 * MCP Server实现 - 老王的MCP协议实现
 * 这是整个系统的核心，处理MCP协议通信
 * 基于stdio传输，Claude Desktop就是这么连的
 * 2026-12-20 审计修复 B：wps_execute_method 拒绝 __* 并只映射四个读 appType 的桥 action、失败带结构化 error/partial/shortfalls；
 *   wps_status 区分 hostReachable / wpsRunning / hasActiveDocument（connected = wpsRunning）；wps_help 排序改为 advertised/短名/词根优先。
 * 2026-12-22（runtime，设计评审 4/6/7）：
 *   - tools/list 与 wps_help {tool} 附 annotations（spec/annotations.ts 的 annotationsFor(effect)，effect 取自 operations 拓扑）；
 *   - 所有 tools/call 返回 structuredContent 信封（server/result-envelope.ts；content/isError 不变），
 *     未知工具/参数错误也带稳定 code；wps_batch 每项带 code；
 *   - 能力边界由 registry 统一裁决（server/capability.ts：WPS_OFFICE_CAPABILITY / WPS_OFFICE_DISABLE_EXECUTE_METHOD）；
 *     wps_status 增 targetBindings/capability/executeMethodDisabled/capabilityNote，描述改为开场体检（可选）；
 *   - wps_help 默认分页（app 30 / query 8）、摘要 ≤40 字（摘要变化不影响排序）、{app,query} 可组合、说明直达/wps_call。
 */
import { WpsAppType } from '../types/wps';
/**
 * MCP Server配置
 */
export interface McpServerConfig {
    /** 服务器名称 */
    name: string;
    /** 服务器版本 */
    version: string;
    /** 是否启用调试模式 */
    debug?: boolean;
}
/**
 * 桥里真正读取 `params.appType` 的 action（见 host/wps-actions.ps1 的键表）。
 * 其余 action（尤其 close*）的键表**不接受 appType** —— 把 appType 注进去会被桥判成 unknown parameter，
 * 所以逃生舱只对这 4 个 action 做映射转发，其它 method 一律忽略 appType（保持旧行为）。
 */
export declare const EXECUTE_METHOD_APP_TYPE_ACTIONS: ReadonlySet<string>;
/** `wps_execute_method` 的 schema 枚举（WPS 系名字）→ 桥 action 真正认的 appType 值。 */
export declare const EXECUTE_METHOD_APP_TYPE_MAP: Readonly<Record<'wps' | 'et' | 'wpp', 'word' | 'excel' | 'ppt'>>;
/** 桥 action 名的合法形状：字母开头，仅字母/数字/下划线（`__*` 是宿主控制通道，不在此列）。 */
export declare const EXECUTE_METHOD_NAME_RE: RegExp;
export type ExecuteMethodPlan = {
    ok: true;
    /** 实际转发给桥的 action 名（已 trim）。 */
    method: string;
    /** 合并后的 params（不会原地修改调用方传入的 params 对象）。 */
    params: Record<string, unknown>;
    /** 传给 wpsClient.executeMethod 的第三参：只有原始 appType 为 wpp 时才带，用于注入 presentationName。 */
    targetAppType?: WpsAppType;
} | {
    ok: false;
    error: string;
};
/**
 * wps_execute_method 的入参裁决（纯函数，单测直接覆盖，不需要宿主/WPS）。
 *
 * 边界：
 *   - method 必须是形如桥 action 的 `[A-Za-z][A-Za-z0-9_]*`；`__env` / `__validateParams` / `__shutdown` 等
 *     宿主控制 action 在到达桥之前就被拒绝；
 *   - params 必须是键值对对象，复制一份再合并，不覆盖调用方显式传入的 `params.appType`；
 *   - appType 仅对 save / saveAs / convertToPDF / convertFormat 映射（wps→word、et→excel、wpp→ppt）；
 *     其它 method 忽略 appType（close* 等键表不接受它）。原始 appType=wpp 时仍带第三参，保留
 *     `set_active_target` 的 presentationName 注入语义。
 */
export declare function planExecuteMethodCall(args: Record<string, unknown>): ExecuteMethodPlan;
/**
 * WPS MCP Server - 核心服务器类
 */
export declare class WpsMcpServer {
    private readonly config;
    private readonly server;
    private readonly registry;
    private isRunning;
    private stopping;
    constructor(config?: Partial<McpServerConfig>);
    /**
     * 设置请求处理器
     */
    private setupRequestHandlers;
    /**
     * 注册内置Tools - 一些基础的WPS操作Tool
     */
    /**
     * 注册逃生舱工具。原有的 11 个 builtin 已删除（重复/缓存/连接检查），
     * 只保留 wps_execute_method：覆盖尚未工具化的 bridge action，是隐藏的自逃生路径，文档里明确不推荐。
     */
    registerBuiltinTools(): void;
    /**
     * 注册门面工具 - 常驻广告的四个入口
     * wps_call 让全部已注册工具保持可用，而 tools/list 只广告一小部分
     */
    registerFacadeTools(): void;
    /**
     * 启动服务器
     */
    start(): Promise<void>;
    /**
     * 停止服务器
     */
    stop(): Promise<void>;
    /**
     * 获取服务器状态
     */
    getStatus(): {
        running: boolean;
        toolCount: number;
    };
}
export declare const createMcpServer: (config?: Partial<McpServerConfig>) => WpsMcpServer;
export default WpsMcpServer;
//# sourceMappingURL=mcp-server.d.ts.map