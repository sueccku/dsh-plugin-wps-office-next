/**
 * Input: 平台信息与WPS调用参数
 * Output: WPS API 调用结果
 * Pos: Windows COM 专用客户端；含会话级目标绑定（open/switch/create/saveAs/close 成功后自动跟随）、
 *      写前守卫参数注入（__targetApp/__targetName，由 host/wps-com-host.ps1 在派发前核对活动对象）与
 *      PPT 目标文稿锁定（presentationName 注入）。一旦我被修改，请更新我的头部注释，并在 docs/FIXES.md 记账。
 * WPS 通信客户端 - 仅 Windows，通过 PowerShell 调用 WPS COM 接口
 */

import {
  WpsEndpointConfig,
  WpsApiRequest,
  WpsApiResponse,
  WpsAppType,
  WpsClientStatus,
  DocumentInfo,
  WorkbookInfo,
  PresentationInfo,
} from '../types/wps';
import { log, logRequest, logResponse } from '../utils/logger';
import { errorUtils } from '../utils/error';
import { comHost } from './com-host';
import { appendFileSync } from 'node:fs';
import { collectToolShortfalls, collectToolWarnings } from '../utils/tool-warnings';

// ==================== PPT 目标文稿锁定（避免多文稿打开时 ActivePresentation 漂移）====================
// 通过 wps_ppt_set_active_target 设置后，所有 PRESENTATION 类调用（executeMethod 带 WpsAppType.PRESENTATION）
// 自动注入 presentationName，由 wps-com.ps1 的 Get-TargetPres 精确定位目标文稿；单次调用显式传 presentationName 可覆盖。
// 2026-12-22（目标绑定）：pptTargetName 与 targetBindings.ppt 在生命周期动作成功后保持同步（见 executeMethod），
// 不再只靠手工锁定；否则“绑定已到 P2、presentationName 还指向 P1”会让守卫放行后仍写到旧文稿。
let pptTargetName: string | undefined;
export function setPptTarget(name?: string): void {
  pptTargetName = name && name.trim() ? name.trim() : undefined;
}
export function getPptTarget(): string | undefined {
  return pptTargetName;
}

// ==================== 会话级目标绑定（多文件时防止动作落到非目标文件）====================
// 设计（2026-12-22 评审第 3 项）：每个 app（word/excel/ppt）各记一份“本会话当前目标”（按 Name）。
//   * open_*/switch_*/create_*/saveAs/convertFormat/close_* 成功后自动更新（close 只清“关掉的正是绑定目标”）；
//   * 之后非 open/switch/create 的动作由 executeMethod 附带内部参数 __targetApp/__targetName；
//     宿主在派发前只读核对“此刻活动的对象”是否就是绑定目标，不是则直接回 TARGET_MISMATCH（不执行、不落盘）；
//   * 绑定只是客户端进程内的会话状态；显式传入的 __target* 优先，不覆盖。
export type TargetApp = 'word' | 'excel' | 'ppt';
export type TargetBindings = { word?: string; excel?: string; ppt?: string };

const TARGET_APPS: TargetApp[] = ['word', 'excel', 'ppt'];

/** 生命周期动作（按小写 action 名）：既用于推导 app，也决定绑定怎么更新。 */
const LIFECYCLE_ACTIONS: Record<string, { app: TargetApp; op: 'open' | 'switch' | 'create' | 'close' }> = {
  openworkbook: { app: 'excel', op: 'open' },
  opendocument: { app: 'word', op: 'open' },
  openpresentation: { app: 'ppt', op: 'open' },
  switchworkbook: { app: 'excel', op: 'switch' },
  switchdocument: { app: 'word', op: 'switch' },
  switchpresentation: { app: 'ppt', op: 'switch' },
  createworkbook: { app: 'excel', op: 'create' },
  createdocument: { app: 'word', op: 'create' },
  createpresentation: { app: 'ppt', op: 'create' },
  closeworkbook: { app: 'excel', op: 'close' },
  closedocument: { app: 'word', op: 'close' },
  closepresentation: { app: 'ppt', op: 'close' },
};

/**
 * 写前守卫的豁免名单：open/switch/create 是“切换目标”的动作，成功后自己更新绑定，执行前不能拿旧绑定拦。
 * close* 不豁免：关闭(尤其 save:true)也是写动作，按当前绑定目标核对；关掉的正是绑定目标时绑定随后清除。
 */
export const TARGET_GUARD_BYPASS_ACTIONS: readonly string[] = Object.freeze([
  'openWorkbook',
  'openDocument',
  'openPresentation',
  'switchWorkbook',
  'switchDocument',
  'switchPresentation',
  'createWorkbook',
  'createDocument',
  'createPresentation',
]);
const TARGET_GUARD_BYPASS = new Set(TARGET_GUARD_BYPASS_ACTIONS.map((name) => name.toLowerCase()));

/**
 * 桥的键表（host/wps-actions.ps1 `$script:ActionParamKeys`）接受 `presentationName` 的 PPT 动作。
 * 只有这些动作才注入 presentationName：生命周期动作（自己管理目标）以及 getOpenPresentations / endSlideShow /
 * save / saveAs / getAppInfo 等不接受该键的动作若被注入，会被桥以 “unknown parameter(s)” 拒绝。
 * 其余 PPT 动作（setThemeColors 等）即使未登记也走“活动文稿”分支，由宿主的绑定守卫保证活动对象正确。
 * 若桥新增了接受 presentationName 的 PPT 动作，把 action 名补进这里即可。
 */
const PPT_PRESENTATION_NAME_ACTIONS = new Set([
  'addMasterElement', 'addPptHyperlink', 'addSection', 'addShape', 'addSlide', 'addTextBox',
  'alignShapes', 'applyTransitionToAll', 'beautifySlide', 'compressImages', 'convertFormat', 'convertToPDF',
  'deletePptImage', 'deleteShape', 'deleteSlide', 'deleteTextBox', 'distributeShapes',
  'duplicateMasterLayout', 'duplicateShape', 'duplicateSlide', 'embedFonts', 'exportPdf',
  'exportSlideAsImage', 'findPptText', 'getActivePresentation', 'getAnimations', 'getHiddenSlides',
  'getPptTableCell', 'getShapes', 'getSlideCount', 'getSlideFonts', 'getSlideInfo', 'getSlideMaster',
  'getSlideNotes', 'getSlideTitle', 'getTextBoxes', 'groupShapes', 'insertPptChart', 'insertPptImage',
  'insertPptTable', 'insertSlidesFromFile', 'moveSlide', 'removeAnimation', 'removePptHyperlink',
  'removeSlideTransition', 'replacePptImage', 'replacePptText', 'setAnimation', 'setAnimationOrder',
  'setBackgroundColor', 'setBackgroundGradient', 'setBackgroundImage', 'setFontColor', 'setImageStyle',
  'setMasterBackground', 'setPlaceholderLock', 'setPptChartData', 'setPptChartStyle', 'setPptTableCell',
  'setPptTableFormat', 'setShapeEffect', 'setShapeFill', 'setShapePosition', 'setShapeStyle', 'setShapeText',
  'setShapeZOrder', 'setSlideBackground', 'setSlideContent', 'setSlideFooter', 'setSlideHidden',
  'setSlideLayout', 'setSlideNotes', 'setSlideSize', 'setSlideSubtitle', 'setSlideTheme', 'setSlideTitle',
  'setSlideTransition', 'setTextBoxStyle', 'setTextBoxText', 'setThemeFonts', 'startSlideShow',
  'switchSlide', 'unifyFont',
].map((name) => name.toLowerCase()));

function normalizeBindingName(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

/** 取路径/文件名的 basename（同时认 Windows 反斜杠与正斜杠）；不是字符串或为空时返回 undefined。 */
export function baseNameOf(value: unknown): string | undefined {
  const name = normalizeBindingName(value);
  if (!name) return undefined;
  const stripped = name.replace(/[\\/]+$/, '');
  if (!stripped) return undefined;
  const cut = Math.max(stripped.lastIndexOf('\\'), stripped.lastIndexOf('/'));
  const base = cut >= 0 ? stripped.slice(cut + 1) : stripped;
  return base && base !== '.' && base !== '..' ? base : undefined;
}

function cloneBindings(bindings: TargetBindings | undefined): TargetBindings {
  const out: TargetBindings = {};
  for (const app of TARGET_APPS) {
    const name = normalizeBindingName(bindings?.[app]);
    if (name) out[app] = name;
  }
  return out;
}

const targetBindings: TargetBindings = {};

/** 会话级目标绑定（副本；外部修改不影响内部状态）。没有绑定的 app 不出现在返回对象里。 */
export function getTargetBindings(): TargetBindings {
  return cloneBindings(targetBindings);
}

/** 设置/清除某个 app 的绑定（`wps_ppt_set_active_target` 用它把手工锁定同步进绑定）。 */
export function setTargetBinding(app: TargetApp, name?: string | null): void {
  if (!TARGET_APPS.includes(app)) return;
  const clean = normalizeBindingName(name);
  if (clean) targetBindings[app] = clean;
  else delete targetBindings[app];
}

/** 把 WpsAppType 桥值（wps/et/wpp）或桥 params.appType 值（word/excel/ppt）归一成 app 键。 */
export function appFromAppType(value: unknown): TargetApp | undefined {
  if (typeof value !== 'string') return undefined;
  switch (value.trim().toLowerCase()) {
    case 'wps':
    case 'word':
      return 'word';
    case 'et':
    case 'excel':
      return 'excel';
    case 'wpp':
    case 'ppt':
      return 'ppt';
    default:
      return undefined;
  }
}

/**
 * open/switch/create/close × Workbook/Document/Presentation 这 12 个生命周期动作本身就能确定 app
 * （raw wps_execute_method 常常不传 appType；不靠它也能更新/清除绑定，否则 raw open 后下一次写入会被旧绑定误拦）。
 */
export function appFromLifecycleMethod(method: string): TargetApp | undefined {
  if (typeof method !== 'string') return undefined;
  return LIFECYCLE_ACTIONS[method.trim().toLowerCase()]?.app;
}

/** 该 action 是否豁免写前守卫（仅 open/switch/create 三类生命周期动作；close 不豁免）。 */
export function isTargetGuardBypass(method: string): boolean {
  if (typeof method !== 'string') return false;
  return TARGET_GUARD_BYPASS.has(method.trim().toLowerCase());
}

/** 推导一次调用属于哪个 app：生命周期动作按 method 名优先，其次 params.appType，最后第三参 appType。 */
function resolveTargetApp(
  method: string,
  params: Record<string, unknown> | undefined,
  appType?: string
): TargetApp | undefined {
  return appFromLifecycleMethod(method) ?? appFromAppType(params?.appType) ?? appFromAppType(appType);
}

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
export function targetInjectionFor(
  method: string,
  params: Record<string, unknown> | undefined,
  bindings: TargetBindings,
  appType?: string
): TargetInjection | null {
  if (isTargetGuardBypass(method)) return null;
  const p = params || {};
  if (p.__targetApp !== undefined || p.__targetName !== undefined) return null;
  const app = resolveTargetApp(method, p, appType);
  if (!app) return null;
  const name = normalizeBindingName(bindings?.[app]);
  if (!name) return null;
  return { __targetApp: app, __targetName: name };
}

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
export function nextBindingsAfter(
  method: string,
  params: Record<string, unknown> | undefined,
  response: TargetResponseLike | null | undefined,
  bindings: TargetBindings,
  appType?: string
): TargetBindings {
  const next = cloneBindings(bindings);
  if (!response) return next;
  const m = typeof method === 'string' ? method.trim().toLowerCase() : '';
  const p = params || {};
  const data: Record<string, unknown> =
    response.data && typeof response.data === 'object' && !Array.isArray(response.data)
      ? (response.data as Record<string, unknown>)
      : {};
  if (response.success !== true) {
    // 失败不动 —— 唯一例外是邮件合并：它可能已经建出新的活动文档，之后才因 shortfall（例如单文档
    // 模式存盘失败）把 success 翻成 false。此时活动对象已不是母版，绑定必须跟上，否则紧接着的
    // close/save 会被旧绑定误拦。按响应里的实际结果记：单文档模式 -> mergedDocument；按行拆分
    // （或无法确定）-> 清掉 word 绑定（活动文档不在响应里）。
    if (m === 'mailmerge') {
      const merged = normalizeBindingName(data.mergedDocument);
      if (merged) next.word = merged;
      else if (data.mode || data.files || data.sourceDocument) delete next.word;
    }
    return next;
  }

  const lifecycle = LIFECYCLE_ACTIONS[m];
  if (lifecycle) {
    const app = lifecycle.app;
    if (lifecycle.op === 'close') {
      const closed = normalizeBindingName(data.closed);
      if (closed && normalizeBindingName(next[app]) === closed) delete next[app];
      return next;
    }
    const openedName =
      normalizeBindingName(data.name) ??
      baseNameOf(data.path) ??
      baseNameOf(data.fullName) ??
      baseNameOf(p.path) ??
      baseNameOf(p.name);
    if (openedName) next[app] = openedName;
    else delete next[app];
    return next;
  }

  if (m === 'saveas' || m === 'convertformat') {
    const app =
      appFromAppType(p.appType) ??
      appFromAppType(appType) ??
      appFromAppType(data.appType) ??
      appFromAppType(data.app) ??
      appFromAppType(response.appType) ??
      appFromAppType(response.app);
    if (!app) return next;
    // WPS Word's SaveAs(PDF) keeps the original .docx as the active document (verified by
    // word-common-coverage: after wps_convert_format the active document is still wordcov.docx,
    // while the PDF is written beside it). Do not move the Word binding to the PDF; Excel/PPT
    // SaveAs do rename the active workbook/presentation, so those still follow.
    if (m === 'convertformat' && app === 'word') return next;
    const savedName = baseNameOf(data.path) ?? baseNameOf(data.outputPath) ?? normalizeBindingName(data.name);
    if (savedName) next[app] = savedName;
    return next;
  }

  // 隐式新建/激活另一份文档的动作：名字不匹配 open*/switch*/create*，但成功后活动对象换了。
  if (m === 'comparedocuments') {
    const name = normalizeBindingName(data.name) ?? baseNameOf(data.path);
    if (name) next.word = name;
    return next;
  }
  if (m === 'createlabelsheet' || m === 'createenvelope') {
    const name = normalizeBindingName(data.document) ?? normalizeBindingName(data.name);
    if (name) next.word = name;
    return next;
  }
  if (m === 'mailmerge') {
    // 单文档模式：合订新文档 data.mergedDocument 是最后的活动文档（临时工作副本都已关闭）。
    // splitDir 模式：每行临时文档都已关闭，结束后活动文档不在响应里；不确定就清掉绑定，别误拦下一步。
    const merged = normalizeBindingName(data.mergedDocument);
    if (merged) next.word = merged;
    else delete next.word;
    return next;
  }
  if (m === 'importcsv') {
    // Workbooks.OpenText 打开/生成一份新工作簿并成为活动对象，响应与 openWorkbook 同形。
    const name = normalizeBindingName(data.name) ?? baseNameOf(data.path);
    if (name) next.excel = name;
    return next;
  }

  return next;
}

/**
 * 执行PowerShell命令 (Windows)
 */
/**
 * 统一执行接口 - 通过常驻 COM host 调用 WPS
 * 进程生命周期、串行化、超时与崩溃恢复由 com-host.ts 负责
 */
/**
 * 参数契约追踪：把每次调用实际发出的 action 与参数键写入 JSONL
 * 由 WPS_OFFICE_TRACE 环境变量开启，用于发现「工具发了参数但底层不读」这类静默失败
 */
function traceCall(action: string, params: Record<string, unknown>, success: boolean): void {
  const target = process.env.WPS_OFFICE_TRACE;
  if (!target) return;
  try {
    appendFileSync(target, JSON.stringify({ ts: Date.now(), action, keys: Object.keys(params || {}), success }) + '\n');
  } catch {
    // 追踪本身绝不能影响调用
  }
}

async function execWpsAction(action: string, params: Record<string, unknown> = {}): Promise<unknown> {
  return comHost.invoke(action, params);
}

/**
 * WPS客户端类 - Windows COM 通信
 */
export class WpsClient {
  private status: WpsClientStatus;

  constructor(_config?: Partial<WpsEndpointConfig>) {
    this.status = { connected: false };
    log.info('WPS Client initialized', { method: 'PowerShell COM' });
  }

  /**
   * 调用WPS接口（跨平台）
   */
  async invokeAction<T = unknown>(action: string, params: Record<string, unknown> = {}): Promise<WpsApiResponse<T>> {
    const startTime = Date.now();
    logRequest(action, params);

    try {
      const result = await execWpsAction(action, params) as WpsApiResponse<T>;
      // 桥侧把 warnings 同时挂在结果根与 data 上；这里收进本次工具调用的作用域，
      // 由 tool-registry 统一附回结果文本（FIXES 73）。失败的结果也收：部分成功同样要说清。
      collectToolWarnings(result?.warnings);
      collectToolWarnings((result?.data as { warnings?: unknown } | undefined)?.warnings);
      collectToolShortfalls(result?.shortfalls);
      collectToolShortfalls((result?.data as { shortfalls?: unknown } | undefined)?.shortfalls);
      const duration = Date.now() - startTime;
      logResponse(action, result.success, duration);
      traceCall(action, params, result.success === true);

      if (result.success) {
        this.status.connected = true;
        this.status.lastHeartbeat = new Date();
      }

      return result;
    } catch (error) {
      const duration = Date.now() - startTime;
      logResponse(action, false, duration);
      traceCall(action, params, false);
      this.status.connected = false;
      throw errorUtils.wrap(error, `WPS 调用失败（PowerShell COM）: ${action}`);
    }
  }

  /**
   * 兼容旧API
   */
  async callApi<T = unknown>(request: WpsApiRequest): Promise<WpsApiResponse<T>> {
    const actionMap: Record<string, string> = {
      // Excel 旧API
      'workbook.getActive': 'getActiveWorkbook',
      'cell.getValue': 'getCellValue',
      'cell.setValue': 'setCellValue',
      'range.getData': 'getRangeData',
      'range.setData': 'setRangeData',
      // Word 旧API
      'document.getActive': 'getActiveDocument',
      'document.getText': 'getDocumentText',
      'document.insertText': 'insertText',
      // PPT 旧API
      'presentation.getActive': 'getActivePresentation',
      'presentation.addSlide': 'addSlide',
      // 通用旧API
      'file.save': 'save',
      'file.saveAs': 'saveAs',
      'file.open': 'openFile',
      'ping': 'ping',
    };
    const action = actionMap[request.method] || request.method;
    return this.invokeAction<T>(action, request.params || {});
  }

  /**
   * 检查WPS连接状态
   */
  async checkConnection(): Promise<boolean> {
    try {
      const result = await this.invokeAction('ping');
      this.status.connected = result.success;
      return result.success;
    } catch {
      this.status.connected = false;
      this.status.error = 'Connection check failed';
      return false;
    }
  }

  /**
   * 获取客户端状态
   */
  getStatus(): WpsClientStatus {
    return { ...this.status };
  }

  // ==================== 表格操作 (WPS表格) ====================

  async getActiveWorkbook(): Promise<WorkbookInfo | null> {
    // 旧方法也走 executeMethod：目标绑定守卫/生命周期绑定更新与第一方工具同一条路（直接 invokeAction 会绕过守卫）。
    const response = await this.executeMethod<WorkbookInfo>('getActiveWorkbook', {}, WpsAppType.SPREADSHEET);
    return response.success ? response.data || null : null;
  }

  async getCellValue(sheet: string | number, row: number, col: number): Promise<unknown> {
    const response = await this.executeMethod<{ value: unknown }>('getCellValue', { sheet, row, col }, WpsAppType.SPREADSHEET);
    return response.data?.value;
  }

  async setCellValue(sheet: string | number, row: number, col: number, value: unknown): Promise<boolean> {
    const response = await this.executeMethod('setCellValue', { sheet, row, col, value }, WpsAppType.SPREADSHEET);
    return response.success;
  }

  async getRangeData(sheet: string | number | undefined, range: string): Promise<unknown[][]> {
    // 2026-12-22（目标绑定）：read_range 原来直调 invokeAction，绕过写前守卫；改走 executeMethod。
    // 守卫拦截（TARGET_MISMATCH）与其它桥错误一样在这里抛出，由 read_range handler 原样带出 error 文本。
    const response = await this.executeMethod<{ data: unknown[][] }>('getRangeData', { sheet, range }, WpsAppType.SPREADSHEET);
    // A failed read must never look like an empty range: the FIXES 72 budget refusal (and every other
    // bridge error) lands here, and swallowing it made read_range answer "范围是空的，没有数据".
    if (!response.success) throw new Error(response.error || 'getRangeData failed');
    return response.data?.data || [];
  }

  async setRangeData(sheet: string | number | undefined, range: string, data: unknown[][]): Promise<boolean> {
    // 2026-12-22（目标绑定）：write_range 是主写入入口，原来直调 invokeAction 完全绕过守卫。
    // 改走 executeMethod（带 SPREADSHEET 第三参）后，该 app 有绑定时会附带 __targetApp/__targetName。
    // 一般失败保持旧返回值 false（handler 回“写入数据失败”）；TARGET_MISMATCH 必须抛出，
    // 否则 handler 会把守卫的完整说明（活动对象/锁定目标/下一步）吞成一句“写入数据失败”。
    const response = await this.executeMethod('setRangeData', { sheet, range, data }, WpsAppType.SPREADSHEET);
    const errorType = (response as unknown as { errorType?: string }).errorType;
    if (!response.success && errorType === 'TARGET_MISMATCH') throw new Error(response.error || 'TARGET_MISMATCH');
    return response.success;
  }

  async setFormula(sheet: string | number, row: number, col: number, formula: string): Promise<boolean> {
    const response = await this.executeMethod('setFormula', { sheet, row, col, formula }, WpsAppType.SPREADSHEET);
    return response.success;
  }

  // ==================== 文档操作 (WPS文字) ====================

  async getActiveDocument(): Promise<DocumentInfo | null> {
    const response = await this.executeMethod<DocumentInfo>('getActiveDocument', {}, WpsAppType.WRITER);
    return response.success ? response.data || null : null;
  }

  async createDocument(): Promise<boolean> {
    const response = await this.executeMethod('createDocument', {}, WpsAppType.WRITER);
    return response.success;
  }

  async insertText(text: string, position?: number): Promise<boolean> {
    const response = await this.executeMethod('insertText', { text, position }, WpsAppType.WRITER);
    return response.success;
  }

  async getDocumentText(): Promise<string> {
    const response = await this.executeMethod<{ text: string }>('getDocumentText', {}, WpsAppType.WRITER);
    return response.data?.text || '';
  }

  // ==================== 演示操作 (WPS演示) ====================

  async getActivePresentation(): Promise<PresentationInfo | null> {
    const response = await this.executeMethod<PresentationInfo>('getActivePresentation', {}, WpsAppType.PRESENTATION);
    return response.success ? response.data || null : null;
  }

  async createPresentation(): Promise<boolean> {
    const response = await this.executeMethod('createPresentation', {}, WpsAppType.PRESENTATION);
    return response.success;
  }

  async addSlide(layout?: string): Promise<boolean> {
    const response = await this.executeMethod('addSlide', { layout }, WpsAppType.PRESENTATION);
    return response.success;
  }

  // ==================== 通用操作 ====================

  async executeMethod<T = unknown>(
    method: string,
    params?: Record<string, unknown>,
    appType?: WpsAppType
  ): Promise<WpsApiResponse<T>> {
    const baseParams: Record<string, unknown> = params || {};
    const methodKey = typeof method === 'string' ? method.trim().toLowerCase() : '';
    let finalParams: Record<string, unknown> = baseParams;

    // 锁定目标文稿后，为演示类调用自动注入 presentationName（已显式传入则不覆盖）。
    // 只对桥键表接受 presentationName 的 PPT 动作注入：生命周期动作自己管理目标，列表/放映/save 等
    // 不接受这个键（注入了会被桥当 unknown parameter 拒绝）。pptTargetName 与绑定同步（见下）。
    if (
      appType === WpsAppType.PRESENTATION &&
      pptTargetName &&
      PPT_PRESENTATION_NAME_ACTIONS.has(methodKey) &&
      finalParams.presentationName === undefined
    ) {
      finalParams = { ...finalParams, presentationName: pptTargetName };
    }

    // 会话级目标守卫：该 app 有绑定时，为非 open/switch/create 动作附带期望目标；
    // 宿主在派发前核对“此刻活动对象”的名字，不一致直接回 TARGET_MISMATCH（不执行）。
    const injection = targetInjectionFor(method, finalParams, targetBindings, appType);
    if (injection) finalParams = { ...finalParams, ...injection };

    const response = await this.invokeAction<T>(method, finalParams);

    // 响应成功后更新会话级目标绑定（失败不动；close 关掉的不是绑定目标时保留绑定）。
    let next = nextBindingsAfter(method, baseParams, response, targetBindings, appType);

    // createPresentation 的成功响应不带文稿名（桥只回 success:true）。补一次只读查询，把新文稿记成目标；
    // 查不到就暂不设该 app 的绑定（不拿旧文稿名冒充新目标）。这只是一次绑定增强，失败不影响创建结果。
    if (response.success === true && methodKey === 'createpresentation' && !next.ppt) {
      try {
        const follow = await this.invokeAction<{ name?: string }>('getActivePresentation', {});
        const createdName = follow.success ? normalizeBindingName(follow.data?.name) : undefined;
        if (createdName) next = { ...next, ppt: createdName };
      } catch {
        // 绑定是增强信息：查询失败不影响已成功的创建结果。
      }
    }

    const previousPpt = targetBindings.ppt;
    for (const app of TARGET_APPS) {
      const name = next[app];
      if (name) targetBindings[app] = name;
      else delete targetBindings[app];
    }
    // PPT：presentationName 的注入源 pptTargetName 跟随会话绑定（open/switch/create/saveAs/convertFormat/close
    // 成功都同步；绑定目标被关闭/清空则清空），避免“绑定已换、presentationName 还指着旧文稿”导致写错。
    if (targetBindings.ppt !== previousPpt) setPptTarget(targetBindings.ppt);

    return response;
  }

  async openFile(filePath: string, _appType?: WpsAppType): Promise<boolean> {
    const response = await this.invokeAction('openFile', { path: filePath });
    return response.success;
  }

  async saveFile(_appType?: WpsAppType): Promise<boolean> {
    const response = await this.invokeAction('save');
    return response.success;
  }

  async saveFileAs(filePath: string, _appType?: WpsAppType): Promise<boolean> {
    const response = await this.invokeAction('saveAs', { path: filePath });
    return response.success;
  }
}

// 导出单例
export const wpsClient = new WpsClient();

export default WpsClient;
