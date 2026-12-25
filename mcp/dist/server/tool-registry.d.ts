/**
 * Input: Tool 定义与调用请求
 * Output: Tool 执行结果
 * Pos: MCP Tool 注册与调度中心。一旦我被修改，请更新我的头部注释，并在 docs/FIXES.md 记账。
 * Tool注册管理 - 老王的Tool管理系统
 * 所有Tool都得在这儿注册，不注册的Tool就是野鸡Tool
 * 这个设计遵循OCP原则：扩展开放，修改关闭
 *
 * 2026-12-22（runtime）：
 *   - 进入 handler 之前统一做能力边界裁决（server/capability.ts；wps_call/wps_batch 内层递归到
 *     registry.callTool，因此自动被同一道门拦住）；
 *   - 失败结果统一带稳定 `errorCode`（server/result-envelope.ts 的 errorCodeFor；显式 errorCode 优先）；
 *   - 收集到的 warnings 另挂到 `result.warnings`（structuredContent.warnings 用；正文不变）。
 */
import { ToolDefinition, ToolHandler, RegisteredTool, ToolCallRequest, ToolCallResult, ToolCategory, ListToolsResponse } from '../types/tools';
/**
 * Tool注册表 - 单例模式，全局唯一
 */
export declare class ToolRegistry {
    private static instance;
    private readonly tools;
    private readonly categories;
    /** 仅测试用的受控故障注入；WPS_OFFICE_FAULT_INJECT 未设置时 active=false，什么都不做。 */
    private readonly faults;
    private constructor();
    /**
     * 获取单例实例
     */
    static getInstance(): ToolRegistry;
    /**
     * 注册Tool - 把Tool加到注册表里
     * 遵循SRP：只负责注册，不负责其他
     */
    register(definition: ToolDefinition, handler: ToolHandler): void;
    /**
     * 批量注册Tools - 一次注册一堆
     */
    registerAll(tools: Array<{
        definition: ToolDefinition;
        handler: ToolHandler;
    }>): void;
    /**
     * 注销Tool - 把Tool从注册表里删掉
     */
    unregister(name: string): boolean;
    /**
     * 获取Tool定义
     */
    getTool(name: string): RegisteredTool | undefined;
    /**
     * 检查Tool是否存在
     */
    hasTool(name: string): boolean;
    /**
     * 获取所有Tool定义 - MCP的tools/list用的
     */
    listTools(): ListToolsResponse;
    /**
     * 按分类获取Tools
     */
    getToolsByCategory(category: ToolCategory): ToolDefinition[];
    /**
     * 调用Tool - 执行Tool的handler
     * 这是核心方法，处理Tool调用请求
     */
    callTool(request: ToolCallRequest): Promise<ToolCallResult>;
    /**
     * R11：桥侧用 `Add-WpsShortfall` 标记「**要求的事没做到**」。这里统一改判为失败 ——
     * **不变量：`success === true` ⟺ 调用方要求的事全部生效**。
     *
     * 内容一个字不丢：已生效的部分照旧返回，短欠清单追加在正文末尾，并置 `partial` / `shortfalls` 供程序化消费。
     * 这条**替换**了旧政策（D16）的「部分成功也回 `success: true`，只用 warnings 提示」——
     * warnings 是咨询性的，只检查 `success` 的调用方会被误导，而「假成功」正是本项目最贵的缺陷类别。
     */
    private applyShortfalls;
    /**
     * 把「尽力而为的失败」附在结果文本后面。第一方 handler 会丢掉桥侧的 warnings，这里统一补上；
     * 已经出现在文本里的（wps_call / wps_execute_method / wps_batch 的原样透传）不重复追加（FIXES 73）。
     */
    private attachWarnings;
    /**
     * 验证参数 - 必填 / 未知键 / 形状（**递归**，见 ./arg-shape）。
     *
     * 结构性问题必须在 handler 之前挡掉，理由见 arg-shape.ts 顶部：handler 用显式解构拼参数，
     * 未知键与形状错位到不了桥，桥的拒绝永远看不见它们。
     * 只挡结构：标量之间放行（桥/COM 会互转），枚举仍由桥裁决。
     */
    private validateArguments;
    /**
     * 获取Tool数量
     */
    get size(): number;
    /**
     * 清空所有Tools - 测试用，生产环境别乱用
     */
    clear(): void;
    /**
     * 创建Tool调用请求 - 辅助方法
     */
    static createRequest(name: string, args: Record<string, unknown>): ToolCallRequest;
}
export declare const toolRegistry: ToolRegistry;
/**
 * 装饰器：注册Tool
 * 用法：@RegisterTool(definition)
 */
export declare function RegisterTool(definition: ToolDefinition): (_target: unknown, _propertyKey: string, descriptor: PropertyDescriptor) => PropertyDescriptor;
/**
 * 快捷注册函数
 */
export declare const registerTool: (definition: ToolDefinition, handler: ToolHandler) => void;
export default ToolRegistry;
//# sourceMappingURL=tool-registry.d.ts.map