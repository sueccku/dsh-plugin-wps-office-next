/**
 * Input: WPS 通信类型定义
 * Output: WPS 类型与枚举
 * Pos: WPS 客户端类型定义模块。一旦我被修改，请更新我的头部注释，并在 docs/FIXES.md 记账。
 * WPS相关类型定义 - 老王的WPS客户端类型
 * 跟WPS加载项通信用的类型，别tm搞混了
 */
/**
 * WPS应用类型枚举
 */
export declare enum WpsAppType {
    /** WPS文字 - 对标Word */
    WRITER = "wps",
    /** WPS表格 - 对标Excel */
    SPREADSHEET = "et",
    /** WPS演示 - 对标PPT */
    PRESENTATION = "wpp"
}
/**
 * WPS加载项API端点配置
 */
export interface WpsEndpointConfig {
    /** 基础URL，默认localhost:23333 */
    baseUrl: string;
    /** 超时时间（毫秒） */
    timeout: number;
}
/**
 * WPS API调用请求
 */
export interface WpsApiRequest {
    /** 调用的方法名 */
    method: string;
    /** 方法参数 */
    params?: Record<string, unknown>;
    /** 目标应用类型 */
    appType?: WpsAppType;
}
/**
 * WPS API调用响应
 */
export interface WpsApiResponse<T = unknown> {
    /** 是否成功 */
    success: boolean;
    /** 返回数据 */
    data?: T;
    /** 错误信息 */
    error?: string;
    /** 稳定字符串错误码（由结果信封统一归类；不是旧的 4 位数字枚举） */
    errorCode?: string;
    /** 桥/宿主返回的结构化错误类型（如 TARGET_MISMATCH / INVALID_PARAMS） */
    errorType?: string;
    /** 桥侧可直接给出的稳定错误码（若提供则优先于文案映射） */
    code?: string;
    retryable?: boolean;
    stateUnknown?: boolean;
    partial?: boolean;
    /** 桥侧收集的「尽力而为的失败」提示：第一方 handler 不该自己拼，由注册表统一附回结果（FIXES 73） */
    warnings?: string[];
    /** 桥侧收集的「**要求的事没做到**」（区别于 warnings：那些是「你没要求的坏消息」）；R11 会让 success=false */
    shortfalls?: string[];
}
/**
 * 文档信息
 */
export interface DocumentInfo {
    /** 文档名称 */
    name: string;
    /** 文档路径 */
    path: string;
    /** 是否已保存 */
    saved: boolean;
    /** 是否只读 */
    readOnly: boolean;
}
/**
 * 工作簿信息
 */
export interface WorkbookInfo {
    /** 工作簿名称 */
    name: string;
    /** 工作簿路径 */
    path: string;
    /** 工作表列表 */
    sheets: SheetInfo[];
    /** 当前活动工作表索引 */
    activeSheetIndex: number;
}
/**
 * 工作表信息
 */
export interface SheetInfo {
    /** 工作表名称 */
    name: string;
    /** 工作表索引 */
    index: number;
    /** 是否可见 */
    visible: boolean;
}
/**
 * 单元格范围
 */
export interface CellRange {
    /** 起始行（1开始） */
    startRow: number;
    /** 起始列（1开始） */
    startCol: number;
    /** 结束行 */
    endRow: number;
    /** 结束列 */
    endCol: number;
}
/**
 * 单元格数据
 */
export interface CellData {
    /** 行号 */
    row: number;
    /** 列号 */
    col: number;
    /** 值 */
    value: string | number | boolean | null;
    /** 公式（如果有） */
    formula?: string;
    /** 格式化后的文本 */
    text?: string;
}
/**
 * 演示文稿信息
 */
export interface PresentationInfo {
    /** 演示文稿名称 */
    name: string;
    /** 演示文稿路径 */
    path: string;
    /** 幻灯片数量 */
    slideCount: number;
    /** 当前幻灯片索引 */
    currentSlideIndex: number;
}
/**
 * 幻灯片信息
 */
export interface SlideInfo {
    /** 幻灯片索引 */
    index: number;
    /** 幻灯片布局 */
    layout: string;
    /** 是否隐藏 */
    hidden: boolean;
}
/**
 * 文本操作参数
 */
export interface TextOperationParams {
    /** 要插入/替换的文本 */
    text: string;
    /** 位置（可选） */
    position?: number;
    /** 是否替换选中内容 */
    replaceSelection?: boolean;
}
/**
 * 格式化参数
 */
export interface FormatParams {
    /** 字体名称 */
    fontName?: string;
    /** 字体大小 */
    fontSize?: number;
    /** 是否加粗 */
    bold?: boolean;
    /** 是否斜体 */
    italic?: boolean;
    /** 是否下划线 */
    underline?: boolean;
    /** 字体颜色（RGB） */
    color?: string;
    /** 背景颜色（RGB） */
    backgroundColor?: string;
}
/**
 * WPS客户端状态
 */
export interface WpsClientStatus {
    /** 是否已连接 */
    connected: boolean;
    /** 当前活动应用 */
    activeApp?: WpsAppType;
    /** 最后心跳时间 */
    lastHeartbeat?: Date;
    /** 错误信息 */
    error?: string;
}
//# sourceMappingURL=wps.d.ts.map