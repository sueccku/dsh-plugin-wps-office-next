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
import path from 'path';

/**
 * 日志级别枚举
 */
export enum LogLevel {
  ERROR = 'error',
  WARN = 'warn',
  INFO = 'info',
  DEBUG = 'debug',
}

// ==================== 脱敏 / 截断 / 轮转策略（有测试钉住） ====================

/** 文件轮转配置：单文件 8MB，保留 5 个历史文件（winston File 原生 maxsize/maxFiles）。 */
export const LOG_ROTATION = Object.freeze({
  maxsize: 8 * 1024 * 1024,
  maxFiles: 5,
});

/** 普通 meta 字符串的最大长度（超出截断并追加 total 提示）。 */
export const MAX_LOG_STRING_LENGTH = 120;
/** 错误消息（meta.error）的最大长度：比普通字符串长，避免把报错原因截没。 */
export const MAX_LOG_ERROR_LENGTH = 500;
/** 堆栈（meta.stack）的最大长度：保留可定位的调用栈，但仍设上限。 */
export const MAX_LOG_STACK_LENGTH = 2000;
/** 日志正文 message 的最大长度。 */
export const MAX_LOG_MESSAGE_LENGTH = 1000;
/** 数组最多保留的元素个数（超出追加 “…(+N more items)”）。 */
export const MAX_LOG_ARRAY_ITEMS = 20;
/** 对象最多保留的键数（超出追加 “…” 键）。 */
export const MAX_LOG_OBJECT_KEYS = 40;
/** meta 最大嵌套深度（超出降级成 [Array length=N] / [Object keys=N]）。 */
export const MAX_LOG_DEPTH = 4;

/** 敏感键的值统一替换成该文案；只保留键名，不保留任何值/长度/类型。 */
export const REDACTED = '[REDACTED]';

/**
 * 敏感键匹配（保守：命中即 mask；宁可多盖，不漏盖）：
 * password/passwd/passphrase/pwd、secret、token、credential、api[_-]?key/apikey、
 * private[_-]?key/access[_-]?key、bearer、cookie、otp，以及中文 密码/口令/密钥/秘钥/令牌/凭证/凭据；
 * 以及精确匹配 auth/authorization/signature/session/sessionid（不会误伤 author/passThrough）。
 */
const SENSITIVE_KEY_PATTERNS: readonly RegExp[] = [
  /password|passwd|passphrase|pwd/i,
  /secret/i,
  /token/i,
  /credential/i,
  /api[_-]?key|apikey/i,
  /private[_-]?key|access[_-]?key/i,
  /bearer|cookie|otp/i,
  /(密码|口令|密钥|秘钥|令牌|凭证|凭据)/,
];
const SENSITIVE_KEY_EXACT = /^(auth|authorization|signature|session|sessionid|session[_-]id|x-api-key)$/i;

/** 键名是否敏感（password/secret/token/credential 等）。 */
export function isSensitiveKey(key: unknown): boolean {
  if (typeof key !== 'string' || key.length === 0) return false;
  if (SENSITIVE_KEY_EXACT.test(key)) return true;
  return SENSITIVE_KEY_PATTERNS.some((pattern) => pattern.test(key));
}

function stringLimitFor(keyHint?: string): number {
  switch ((keyHint || '').toLowerCase()) {
    case 'stack':
      return MAX_LOG_STACK_LENGTH;
    case 'error':
      return MAX_LOG_ERROR_LENGTH;
    default:
      return MAX_LOG_STRING_LENGTH;
  }
}

function truncateString(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, maxLength)}…(truncated, total ${value.length} chars)`;
}

/**
 * 清洗任意值，保证可 JSON 序列化且不把长正文/敏感值写进日志。
 * - 敏感键：无论值是什么，直接返回 REDACTED（不读取、不记录类型/长度）；
 * - 字符串：按 keyHint 限制长度（普通 120 / error 500 / stack 2000）；
 * - 数组/对象：截断条数/键数/深度，循环引用输出 [Circular]；
 * - Error/Date/Buffer/bigint/function 等非 JSON 值：转成有界的可读形态。
 */
function sanitizeAny(value: unknown, depth: number, seen: WeakSet<object>, keyHint?: string): unknown {
  if (isSensitiveKey(keyHint)) return REDACTED;
  if (value === null || value === undefined) return value;
  const kind = typeof value;
  if (kind === 'string') return truncateString(value as string, stringLimitFor(keyHint));
  if (kind === 'number' || kind === 'boolean') return value;
  if (kind === 'bigint') return `${value as bigint}n`;
  if (kind === 'symbol') return String(value);
  if (kind === 'function') return '[Function]';
  if (kind !== 'object') return String(value);

  if (value instanceof Date) return Number.isNaN(value.getTime()) ? 'Invalid Date' : value.toISOString();
  if (value instanceof Error) {
    const out: Record<string, string> = {
      name: truncateString(value.name || 'Error', MAX_LOG_STRING_LENGTH),
      message: truncateString(value.message || '', MAX_LOG_ERROR_LENGTH),
    };
    if (value.stack) out.stack = truncateString(value.stack, MAX_LOG_STACK_LENGTH);
    return out;
  }
  if (ArrayBuffer.isView(value)) return `[binary ${(value as { byteLength: number }).byteLength} bytes]`;
  if (value instanceof ArrayBuffer) return `[binary ${value.byteLength} bytes]`;

  const obj = value as object;
  if (seen.has(obj)) return '[Circular]';
  if (depth >= MAX_LOG_DEPTH) {
    return Array.isArray(value) ? `[Array length=${(value as unknown[]).length}]` : `[Object keys=${Object.keys(obj).length}]`;
  }
  seen.add(obj);
  try {
    if (Array.isArray(value)) {
      const limit = Math.min(value.length, MAX_LOG_ARRAY_ITEMS);
      const out: unknown[] = [];
      for (let i = 0; i < limit; i++) out.push(sanitizeAny(value[i], depth + 1, seen, keyHint));
      if (value.length > limit) out.push(`…(+${value.length - limit} more items)`);
      return out;
    }
    const record = value as Record<string, unknown>;
    let keys: string[];
    try {
      keys = Object.keys(record);
    } catch {
      return '[Unreadable object]';
    }
    const out: Record<string, unknown> = {};
    for (const key of keys.slice(0, MAX_LOG_OBJECT_KEYS)) {
      if (isSensitiveKey(key)) {
        out[key] = REDACTED;
        continue;
      }
      let prop: unknown;
      try {
        prop = record[key];
      } catch {
        out[key] = '[Unreadable]';
        continue;
      }
      out[key] = sanitizeAny(prop, depth + 1, seen, key);
    }
    if (keys.length > MAX_LOG_OBJECT_KEYS) out['…'] = `+${keys.length - MAX_LOG_OBJECT_KEYS} more keys`;
    return out;
  } finally {
    seen.delete(obj);
  }
}

/**
 * 通用 meta 清洗（纯函数，导出供测试）。不修改入参，返回可安全 JSON 序列化的副本。
 * 顶层键名敏感时整个值 mask；嵌套对象逐键递归处理。
 */
export function sanitizeMeta(meta: unknown): unknown {
  return sanitizeAny(meta, 0, new WeakSet<object>());
}

/** 单个参数的摘要：只有类型与长度（字符串字符数 / 数组元素数 / 对象键数），绝不含值。 */
export interface ParamDigest {
  type: string;
  length?: number;
}

/** 参数摘要表：键名 -> 类型/长度摘要；敏感键的值是 REDACTED（不读值、不记长度/类型）。 */
export type ParamSummary = Record<string, ParamDigest | typeof REDACTED>;

function digestValue(value: unknown): ParamDigest {
  if (value === null) return { type: 'null' };
  if (value === undefined) return { type: 'undefined' };
  const kind = typeof value;
  if (kind === 'string') return { type: 'string', length: (value as string).length };
  if (kind === 'number') return { type: 'number' };
  if (kind === 'boolean') return { type: 'boolean' };
  if (kind === 'bigint') return { type: 'bigint' };
  if (kind === 'function') return { type: 'function' };
  if (kind === 'symbol') return { type: 'symbol' };
  if (value instanceof Date) return { type: 'date' };
  if (Array.isArray(value)) return { type: 'array', length: value.length };
  if (ArrayBuffer.isView(value)) return { type: 'binary', length: (value as { byteLength: number }).byteLength };
  let length = 0;
  try {
    length = Object.keys(value as object).length;
  } catch {
    length = 0;
  }
  return { type: 'object', length };
}

/**
 * 生成请求参数摘要（纯函数，导出供测试）：
 * 只枚举键名与值类型/长度；字符串/数组/对象的值本身不进入结果；敏感键不读取其值。
 */
export function summarizeParams(params: unknown): ParamSummary {
  const summary: ParamSummary = {};
  if (!params || typeof params !== 'object' || Array.isArray(params)) return summary;
  const record = params as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (isSensitiveKey(key)) {
      summary[key] = REDACTED;
      continue;
    }
    let value: unknown;
    try {
      value = record[key];
    } catch {
      summary[key] = { type: 'unreadable' };
      continue;
    }
    summary[key] = digestValue(value);
  }
  return summary;
}

/**
 * 自定义日志格式 - 老王风格
 */
const wangFormat = winston.format.printf(({ level, message, timestamp, ...meta }) => {
  const metaStr = Object.keys(meta).length ? ` | ${JSON.stringify(meta)}` : '';
  return `[${timestamp}] [${level.toUpperCase()}] ${message}${metaStr}`;
});

/**
 * 通用清洗 format：对每条日志的 meta 做截断 + 敏感键 mask（含 logger.debug 的 args、错误堆栈、child logger）。
 * 放在 timestamp/errors 之后、printf 之前；message 本身只做长度上限。
 */
const sanitizeFormat = winston.format((info) => {
  const record = info as unknown as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key === 'level' || key === 'message' || key === 'timestamp') continue;
    if (isSensitiveKey(key)) {
      record[key] = REDACTED;
      continue;
    }
    record[key] = sanitizeAny(record[key], 0, new WeakSet<object>(), key);
  }
  if (typeof info.message === 'string') {
    (info as { message: string }).message = truncateString(info.message, MAX_LOG_MESSAGE_LENGTH);
  }
  return info;
})();

/**
 * 解析布尔环境变量
 */
const isEnvTrue = (value?: string): boolean => {
  if (!value) return false;
  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
};

/**
 * 创建Logger实例
 */
const createLogger = (name: string): winston.Logger => {
    const homeDir = process.env.HOME || process.env.USERPROFILE || require('os').homedir();
    // WPS_OFFICE_LOG_DIR lets tests / verify:package keep every log write inside their own
    // throw-away directory instead of the real user profile. Default behaviour is unchanged.
    const logDir = process.env.WPS_OFFICE_LOG_DIR || path.join(homeDir, '.wps-office-mcp', 'logs');
  // MCP 默认走 stdio 协议，stdout 必须保持纯净；仅在显式开启时才输出 Console 日志
  const enableConsoleLog = isEnvTrue(process.env.MCP_CONSOLE_LOG);
  const transports: winston.transport[] = [
    // 文件输出 - 错误单独记录，出问题好找；maxsize/maxFiles 轮转，避免日志无限增长
    new winston.transports.File({
      filename: path.join(logDir, 'error.log'),
      level: 'error',
      maxsize: LOG_ROTATION.maxsize,
      maxFiles: LOG_ROTATION.maxFiles,
    }),
    // 所有日志
    new winston.transports.File({
      filename: path.join(logDir, 'combined.log'),
      maxsize: LOG_ROTATION.maxsize,
      maxFiles: LOG_ROTATION.maxFiles,
    }),
  ];

  if (enableConsoleLog) {
    transports.unshift(
      new winston.transports.Console({
        format: winston.format.combine(
          winston.format.colorize({ all: true }),
          winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
          sanitizeFormat,
          wangFormat
        ),
      })
    );
  }

  return winston.createLogger({
    level: process.env.LOG_LEVEL || 'info',
    format: winston.format.combine(
      winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
      winston.format.errors({ stack: true }),
      sanitizeFormat,
      wangFormat
    ),
    defaultMeta: { service: name },
    transports,
  });
};

/**
 * 主Logger - MCP Server专用
 */
export const logger = createLogger('wps-mcp');

/**
 * 创建子Logger - 各模块用自己的
 */
export const createChildLogger = (moduleName: string): winston.Logger => {
  return logger.child({ module: moduleName });
};

/**
 * 快捷日志函数 - 懒人专用
 */
export const log = {
  /**
   * 记录信息日志
   */
  info: (message: string, meta?: Record<string, unknown>): void => {
    logger.info(message, meta);
  },

  /**
   * 记录警告日志
   */
  warn: (message: string, meta?: Record<string, unknown>): void => {
    logger.warn(message, meta);
  },

  /**
   * 记录错误日志 - 艹，又出错了
   */
  error: (message: string, error?: Error | unknown, meta?: Record<string, unknown>): void => {
    if (error instanceof Error) {
      logger.error(message, { ...meta, error: error.message, stack: error.stack });
    } else {
      logger.error(message, { ...meta, error });
    }
  },

  /**
   * 记录调试日志 - 排查问题用的（默认 info 级别不落盘；debug 级别下 meta 仍经截断 + 敏感键 mask）
   */
  debug: (message: string, meta?: Record<string, unknown>): void => {
    logger.debug(message, meta);
  },
};

/** 当前是否启用了 debug 级别（正文/参数值/响应数据落盘的 opt-in 开关）。 */
const debugEnabled = (): boolean => logger.isLevelEnabled('debug');

/**
 * 请求日志：info 只记 action + 键名 + 长度/类型摘要（不记任何参数值）；
 * 完整（截断 + 脱敏后的）参数只在显式 debug 级别下以 [REQUEST] 的 DEBUG 行落盘。
 */
export const logRequest = (
  method: string,
  params?: Record<string, unknown>
): void => {
  const source: Record<string, unknown> = params && typeof params === 'object' ? params : {};
  const summary = summarizeParams(source);
  logger.info(`[REQUEST] ${method}`, {
    action: method,
    keys: Object.keys(summary),
    summary,
  });
  if (debugEnabled()) {
    logger.debug(`[REQUEST] ${method}`, { action: method, payload: source });
  }
};

/**
 * 响应日志：响应数据只在显式 debug 级别下落盘（opt-in），format 层仍会截断/脱敏。
 */
export const logResponse = (
  method: string,
  success: boolean,
  duration: number,
  data?: unknown
): void => {
  const level = success ? 'info' : 'error';
  const meta: Record<string, unknown> = { success, duration };
  if (data !== undefined && debugEnabled()) meta.data = data;
  logger.log(level, `[RESPONSE] ${method} - ${success ? 'SUCCESS' : 'FAILED'} (${duration}ms)`, meta);
};

export default logger;
