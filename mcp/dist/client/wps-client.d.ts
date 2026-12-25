/**
 * Input: 平台信息与WPS调用参数
 * Output: WPS API 调用结果
 * Pos: Windows COM 专用客户端；含会话级目标绑定（open/switch/create/saveAs/close 成功后自动跟随）、
 *      写前守卫参数注入（__targetApp/__targetName，由 host/wps-com-host.ps1 在派发前核对活动对象）与
 *      PPT 目标文稿锁定（presentationName 注入）。一旦我被修改，请更新我的头部注释，并在 docs/FIXES.md 记账。
 * WPS 通信客户端 - 仅 Windows，通过 PowerShell 调用 WPS COM 接口
 */
import { WpsEndpointConfig, WpsApiRequest, WpsApiResponse, WpsAppType, WpsClientStatus, DocumentInfo, WorkbookInfo, PresentationInfo } from '../types/wps';
export declare function setPptTarget(name?: string): void;
export declare function getPptTarget(): string | undefined;
export type TargetApp = 'word' | 'excel' | 'ppt';
export type TargetBindings = {
    word?: string;
    excel?: string;
    ppt?: string;
};
/**
 * 写前守卫的豁免名单：open/switch/create 是“切换目标”的动作，成功后自己更新绑定，执行前不能拿旧绑定拦。
 * close* 不豁免：关闭(尤其 save:true)也是写动作，按当前绑定目标核对；关掉的正是绑定目标时绑定随后清除。
 */
export declare const TARGET_GUARD_BYPASS_ACTIONS: readonly string[];
/** 取路径/文件名的 basename（同时认 Windows 反斜杠与正斜杠）；不是字符串或为空时返回 undefined。 */
export declare function baseNameOf(value: unknown): string | undefined;
/** 会话级目标绑定（副本；外部修改不影响内部状态）。没有绑定的 app 不出现在返回对象里。 */
export declare function getTargetBindings(): TargetBindings;
/** 设置/清除某个 app 的绑定（`wps_ppt_set_active_target` 用它把手工锁定同步进绑定）。 */
export declare function setTargetBinding(app: TargetApp, name?: string | null): void;
/** 把 WpsAppType 桥值（wps/et/wpp）或桥 params.appType 值（word/excel/ppt）归一成 app 键。 */
export declare function appFromAppType(value: unknown): TargetApp | undefined;
/**
 * open/switch/create/close × Workbook/Document/Presentation 这 12 个生命周期动作本身就能确定 app
 * （raw wps_execute_method 常常不传 appType；不靠它也能更新/清除绑定，否则 raw open 后下一次写入会被旧绑定误拦）。
 */
export declare function appFromLifecycleMethod(method: string): TargetApp | undefined;
/** 该 action 是否豁免写前守卫（仅 open/switch/create 三类生命周期动作；close 不豁免）。 */
export declare function isTargetGuardBypass(method: string): boolean;
export interface TargetInjection {
    __targetApp: TargetApp;
    __targetName: string;
}
/**
 * 纯函数：决定本次调用要附带的目标守卫参数（null = 不附带）。
 *   * open/switch/create 豁免（它们负责切换目标）；
 *   * 调用方已显式传 __targetApp/__targetName 时不覆盖、也不补齐另一半；
 *   * 该 app 没有绑定、或无法确定 app 时不附带（例如不带 appType 的 raw save / convertToPDF）。
 */
export declare function targetInjectionFor(method: string, params: Record<string, unknown> | undefined, bindings: TargetBindings, appType?: string): TargetInjection | null;
/** 响应里可用来更新绑定的字段（桥的 data 或调用方显式 appType；不依赖请求参数兜底 saveAs 路径）。 */
export interface TargetResponseLike {
    success?: boolean;
    data?: unknown;
    appType?: unknown;
    app?: unknown;
}
/**
 * 纯函数：成功响应后计算新的绑定（失败/无响应原样返回副本；唯一例外是已建出新活动文档的 mailMerge，
 * 即使 success 因 shortfall 变 false 也要跟随活动对象）。不修改传入的 bindings。
 *   * open/switch/create：目标变为 data.name（或 data.path / params.path 的 basename）；名字读不到时清掉旧绑定
 *     （目标已切换，旧绑定必定过期，留着只会拦错）。
 *   * saveAs / convertFormat：活动对象已改名为新文件，按 data.path / data.outputPath / data.name 的 basename
 *     更新实际保存的 app（app 取自 params.appType / 第三参 / data.appType / data.app）；没有路径信息就不动。
 *   * close*：只有 data.closed === 当前绑定才清除。
 *   * 隐式切换活动的 Word/Excel 动作（compareDocuments / createLabelSheet / createEnvelope / importCsv）：
 *     绑到响应报告的新活动对象；mailMerge 单文档模式绑到 mergedDocument，按行拆分因活动文档不确定而清掉
 *     绑定，避免下一步被旧绑定误拦。
 */
export declare function nextBindingsAfter(method: string, params: Record<string, unknown> | undefined, response: TargetResponseLike | null | undefined, bindings: TargetBindings, appType?: string): TargetBindings;
/**
 * WPS客户端类 - Windows COM 通信
 */
export declare class WpsClient {
    private status;
    constructor(_config?: Partial<WpsEndpointConfig>);
    /**
     * 调用WPS接口（跨平台）
     */
    invokeAction<T = unknown>(action: string, params?: Record<string, unknown>): Promise<WpsApiResponse<T>>;
    /**
     * 兼容旧API
     */
    callApi<T = unknown>(request: WpsApiRequest): Promise<WpsApiResponse<T>>;
    /**
     * 检查WPS连接状态
     */
    checkConnection(): Promise<boolean>;
    /**
     * 获取客户端状态
     */
    getStatus(): WpsClientStatus;
    getActiveWorkbook(): Promise<WorkbookInfo | null>;
    getCellValue(sheet: string | number, row: number, col: number): Promise<unknown>;
    setCellValue(sheet: string | number, row: number, col: number, value: unknown): Promise<boolean>;
    getRangeData(sheet: string | number | undefined, range: string): Promise<unknown[][]>;
    setRangeData(sheet: string | number | undefined, range: string, data: unknown[][]): Promise<boolean>;
    setFormula(sheet: string | number, row: number, col: number, formula: string): Promise<boolean>;
    getActiveDocument(): Promise<DocumentInfo | null>;
    createDocument(): Promise<boolean>;
    insertText(text: string, position?: number): Promise<boolean>;
    getDocumentText(): Promise<string>;
    getActivePresentation(): Promise<PresentationInfo | null>;
    createPresentation(): Promise<boolean>;
    addSlide(layout?: string): Promise<boolean>;
    executeMethod<T = unknown>(method: string, params?: Record<string, unknown>, appType?: WpsAppType): Promise<WpsApiResponse<T>>;
    openFile(filePath: string, _appType?: WpsAppType): Promise<boolean>;
    saveFile(_appType?: WpsAppType): Promise<boolean>;
    saveFileAs(filePath: string, _appType?: WpsAppType): Promise<boolean>;
}
export declare const wpsClient: WpsClient;
export default WpsClient;
//# sourceMappingURL=wps-client.d.ts.map