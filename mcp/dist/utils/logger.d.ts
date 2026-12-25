/**
 * Input: 日志消息与上下文
 * Output: 结构化日志输出（脱敏、截断、轮转）
 * Pos: MCP 日志系统模块。
 *      2026-12-22（设计评审第 1 项，日志隐私/轮转）：
 *      - info 不再记录完整参数：logRequest 只记 action + 键名 + 每个参数的长度/类型摘要；
 *        敏感键（password/secret/token/credential/apiKey/... 见 isSensitiveKey）的值永不记录；
 *      - 正文/参数值/响应数据只在显式 debug 级别（LOG_LEVEL=debug，opt-in）落盘；
 *      - 通用 meta 清洗（winston format 层，对所有 logger.info/warn/error/debug 与 child logger 生效）：
 *        长字符串截断、敏感键 mask 为 [REDACTED]、数组条数/对象键数/嵌套深度上限、循环引用保护；
 *      - 文件传输加 maxsize=8MB / maxFiles=5 轮转（winston File 原生能力）。
 *      一旦我被修改，请更新我的头部注释，并在 docs/FIXES.md 记账。
 * 日志工具 - 老王的日志系统
 * 写日志比写代码还规范，报错了至少知道是哪个SB搞出来的
 */
import winston from 'winston';
/**
 * 日志级别枚举
 */
export declare enum LogLevel {
    ERROR = "error",
    WARN = "warn",
    INFO = "info",
    DEBUG = "debug"
}
/** 文件轮转配置：单文件 8MB，保留 5 个历史文件（winston File 原生 maxsize/maxFiles）。 */
export declare const LOG_ROTATION: Readonly<{
    maxsize: number;
    maxFiles: 5;
}>;
/** 普通 meta 字符串的最大长度（超出截断并追加 total 提示）。 */
export declare const MAX_LOG_STRING_LENGTH = 120;
/** 错误消息（meta.error）的最大长度：比普通字符串长，避免把报错原因截没。 */
export declare const MAX_LOG_ERROR_LENGTH = 500;
/** 堆栈（meta.stack）的最大长度：保留可定位的调用栈，但仍设上限。 */
export declare const MAX_LOG_STACK_LENGTH = 2000;
/** 日志正文 message 的最大长度。 */
export declare const MAX_LOG_MESSAGE_LENGTH = 1000;
/** 数组最多保留的元素个数（超出追加 “…(+N more items)”）。 */
export declare const MAX_LOG_ARRAY_ITEMS = 20;
/** 对象最多保留的键数（超出追加 “…” 键）。 */
export declare const MAX_LOG_OBJECT_KEYS = 40;
/** meta 最大嵌套深度（超出降级成 [Array length=N] / [Object keys=N]）。 */
export declare const MAX_LOG_DEPTH = 4;
/** 敏感键的值统一替换成该文案；只保留键名，不保留任何值/长度/类型。 */
export declare const REDACTED = "[REDACTED]";
/** 键名是否敏感（password/secret/token/credential 等）。 */
export declare function isSensitiveKey(key: unknown): boolean;
/**
 * 通用 meta 清洗（纯函数，导出供测试）。不修改入参，返回可安全 JSON 序列化的副本。
 * 顶层键名敏感时整个值 mask；嵌套对象逐键递归处理。
 */
export declare function sanitizeMeta(meta: unknown): unknown;
/** 单个参数的摘要：只有类型与长度（字符串字符数 / 数组元素数 / 对象键数），绝不含值。 */
export interface ParamDigest {
    type: string;
    length?: number;
}
/** 参数摘要表：键名 -> 类型/长度摘要；敏感键的值是 REDACTED（不读值、不记长度/类型）。 */
export type ParamSummary = Record<string, ParamDigest | typeof REDACTED>;
/**
 * 生成请求参数摘要（纯函数，导出供测试）：
 * 只枚举键名与值类型/长度；字符串/数组/对象的值本身不进入结果；敏感键不读取其值。
 */
export declare function summarizeParams(params: unknown): ParamSummary;
/**
 * 主Logger - MCP Server专用
 */
export declare const logger: winston.Logger;
/**
 * 创建子Logger - 各模块用自己的
 */
export declare const createChildLogger: (moduleName: string) => winston.Logger;
/**
 * 快捷日志函数 - 懒人专用
 */
export declare const log: {
    /**
     * 记录信息日志
     */
    info: (message: string, meta?: Record<string, unknown>) => void;
    /**
     * 记录警告日志
     */
    warn: (message: string, meta?: Record<string, unknown>) => void;
    /**
     * 记录错误日志 - 艹，又出错了
     */
    error: (message: string, error?: Error | unknown, meta?: Record<string, unknown>) => void;
    /**
     * 记录调试日志 - 排查问题用的（默认 info 级别不落盘；debug 级别下 meta 仍经截断 + 敏感键 mask）
     */
    debug: (message: string, meta?: Record<string, unknown>) => void;
};
/**
 * 请求日志：info 只记 action + 键名 + 长度/类型摘要（不记任何参数值）；
 * 完整（截断 + 脱敏后的）参数只在显式 debug 级别下以 [REQUEST] 的 DEBUG 行落盘。
 */
export declare const logRequest: (method: string, params?: Record<string, unknown>) => void;
/**
 * 响应日志：响应数据只在显式 debug 级别下落盘（opt-in），format 层仍会截断/脱敏。
 */
export declare const logResponse: (method: string, success: boolean, duration: number, data?: unknown) => void;
export default logger;
//# sourceMappingURL=logger.d.ts.map