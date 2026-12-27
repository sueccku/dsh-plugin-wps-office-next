/**
 * Input: MCP Tool 类型与Schema
 * Output: Tool 类型定义
 * Pos: MCP Tool 类型定义模块。一旦我被修改，请更新我的头部注释，并在 docs/FIXES.md 记账。
 * Tool类型定义 - 老王出品，必属精品
 * 定义MCP Tool的所有相关类型，别tm乱改
 *
 * 2026-12-22（runtime）：ToolDefinition 可带 MCP annotations；ToolCallResult 可带
 *   errorCode（稳定错误码，见 server/result-envelope.ts）与 warnings（本次调用收集到的警告原文）；
 *   CallToolResponse 可带 structuredContent（MCP 1.30）。
 */
import type { ToolAnnotations } from '../spec/annotations';
/**
 * Tool参数的JSON Schema类型定义
 */
export interface ToolParameterSchema {
    type: 'string' | 'number' | 'boolean' | 'object' | 'array' | Array<'string' | 'number' | 'boolean' | 'object' | 'array'>;
    description?: string;
    enum?: Array<string | number | boolean>;
    /** Numeric constraints (checked by arg-shape before the handler/bridge). */
    minimum?: number;
    maximum?: number;
    /** Regular expression a string value must match. */
    pattern?: string;
    /** Array length constraints. */
    minItems?: number;
    maxItems?: number;
    items?: ToolParameterSchema;
    properties?: Record<string, ToolParameterSchema>;
    required?: string[];
    default?: unknown;
}
/**
 * Tool输入Schema定义
 */
export interface ToolInputSchema {
    type: 'object';
    properties: Record<string, ToolParameterSchema>;
    required?: string[];
}
/**
 * Tool定义 - MCP协议规范的Tool结构
 */
export interface ToolDefinition {
    /** Tool名称，唯一标识符 */
    name: string;
    /** Tool描述，告诉AI这玩意儿能干啥 */
    description: string;
    /** 输入参数Schema */
    inputSchema: ToolInputSchema;
    /** Tool分类，方便管理 */
    category?: ToolCategory;
    /**
     * MCP tool annotations（只读/破坏性提示）。由 operations 拓扑的 effect 经 annotationsFor 推导，
     * tools/list 与 spec/tool-definitions.json 必须一致。见 spec/annotations.ts。
     */
    annotations?: ToolAnnotations;
}
/**
 * Tool分类枚举 - WPS三件套对应的分类
 */
export declare enum ToolCategory {
    /** 文档操作 - Word那一套 */
    DOCUMENT = "document",
    /** 表格操作 - Excel那一套 */
    SPREADSHEET = "spreadsheet",
    /** 演示操作 - PPT那一套 */
    PRESENTATION = "presentation",
    /** 通用操作 - 跨应用的通用功能 */
    COMMON = "common"
}
/**
 * Tool调用请求
 */
export interface ToolCallRequest {
    /** 请求ID，用于追踪 */
    id: string;
    /** Tool名称 */
    name: string;
    /** 调用参数 */
    arguments: Record<string, unknown>;
}
/**
 * Tool调用结果
 */
export interface ToolCallResult {
    /** 对应的请求ID */
    id: string;
    /** 是否成功 */
    success: boolean;
    /** 返回的内容 */
    content: ToolContent[];
    /** 错误信息（失败时） */
    error?: string;
    /**
     * 稳定错误码（失败时；见 server/result-envelope.ts 的 ERROR_CODE_RULES）。
     * 能力边界拒绝、参数校验、桥/宿主文案映射都会填；未显式设置时由 registry 统一推导。
     */
    errorCode?: string;
    /**
     * 本次调用收集到的 warnings 原文（不含已附加进正文的格式）。用于 structuredContent.warnings；
     * 与正文是否已携带无关。
     */
    warnings?: string[];
    /**
     * R11 不变量：`success === true` ⟺ 调用方要求的事**全部生效**。
     * 桥侧用 `Add-WpsShortfall` 标记「要求的事没做到」，注册表据此把 success 改判为 false 并置此位，
     * 同时把短欠清单原样带出来（正文里仍保留已生效的部分）。
     */
    partial?: boolean;
    /** 「要求了但没生效」的具体条目（与 `partial` 同时出现） */
    shortfalls?: string[];
}
/**
 * Tool返回内容类型
 */
export interface ToolContent {
    type: 'text' | 'image' | 'resource';
    text?: string;
    data?: string;
    mimeType?: string;
}
/**
 * Tool处理函数类型
 */
export type ToolHandler = (args: Record<string, unknown>) => Promise<ToolCallResult>;
/**
 * 注册的Tool完整信息
 */
export interface RegisteredTool {
    definition: ToolDefinition;
    handler: ToolHandler;
}
/**
 * Tool列表响应
 */
export interface ListToolsResponse {
    tools: ToolDefinition[];
}
/**
 * Tool调用响应
 */
export interface CallToolResponse {
    content: ToolContent[];
    isError?: boolean;
    /** 稳定结构化信封（见 server/result-envelope.ts）；content / isError 保持不变。 */
    structuredContent?: Record<string, unknown>;
}
//# sourceMappingURL=tools.d.ts.map