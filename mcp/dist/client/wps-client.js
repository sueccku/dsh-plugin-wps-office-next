"use strict";
/**
 * Input: 平台信息与WPS调用参数
 * Output: WPS API 调用结果
 * Pos: Windows COM 专用客户端；含会话级目标绑定（open/switch/create/saveAs/close 成功后自动跟随）、
 *      写前守卫经协议顶层 guard 字段传给宿主（不再混入动作参数袋；由 host/wps-com-host.ps1
 *      在派发前核对真实目标）与 PPT 目标文稿锁定（presentationName 注入）。
 *      一旦我被修改，请更新我的头部注释，并在 docs/FIXES.md 记账。
 * WPS 通信客户端 - 仅 Windows，通过 PowerShell 调用 WPS COM 接口
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.wpsClient = exports.WpsClient = exports.TARGET_GUARD_BYPASS_ACTIONS = void 0;
exports.setPptTarget = setPptTarget;
exports.getPptTarget = getPptTarget;
exports.isReadOnlyAction = isReadOnlyAction;
exports.targetAppsFor = targetAppsFor;
exports.baseNameOf = baseNameOf;
exports.getTargetBindings = getTargetBindings;
exports.setTargetBinding = setTargetBinding;
exports.appFromAppType = appFromAppType;
exports.appFromLifecycleMethod = appFromLifecycleMethod;
exports.isTargetGuardBypass = isTargetGuardBypass;
exports.targetGuardFor = targetGuardFor;
exports.hasBindingForAction = hasBindingForAction;
exports.nextBindingsAfter = nextBindingsAfter;
const wps_1 = require("../types/wps");
const logger_1 = require("../utils/logger");
const error_1 = require("../utils/error");
const com_host_1 = require("./com-host");
const node_fs_1 = require("node:fs");
const tool_warnings_1 = require("../utils/tool-warnings");
const operations_1 = require("../spec/operations");
// ==================== PPT 目标文稿锁定（避免多文稿打开时 ActivePresentation 漂移）====================
// 通过 wps_ppt_set_active_target 设置后，所有 PRESENTATION 类调用（executeMethod 带 WpsAppType.PRESENTATION）
// 自动注入 presentationName，由 wps-com.ps1 的 Get-TargetPres 精确定位目标文稿；单次调用显式传 presentationName 可覆盖。
// 2026-12-22（目标绑定）：pptTargetName 与 targetBindings.ppt 在生命周期动作成功后保持同步（见 executeMethod），
// 不再只靠手工锁定；否则“绑定已到 P2、presentationName 还指向 P1”会让守卫放行后仍写到旧文稿。
let pptTargetName;
function setPptTarget(name) {
    pptTargetName = name && name.trim() ? name.trim() : undefined;
}
function getPptTarget() {
    return pptTargetName;
}
const TARGET_APPS = ['word', 'excel', 'ppt'];
/** 生命周期动作（按小写 action 名）：既用于推导 app，也决定绑定怎么更新。 */
const LIFECYCLE_ACTIONS = {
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
exports.TARGET_GUARD_BYPASS_ACTIONS = Object.freeze([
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
const TARGET_GUARD_BYPASS = new Set(exports.TARGET_GUARD_BYPASS_ACTIONS.map((name) => name.toLowerCase()));
// action → apps/effects, derived from the hand-maintained operation topology. Used for raw
// wps_execute_method calls that do not go through a first-party tool: insertText/setCellValue
// therefore get the same guard as their typed tools, and read-only actions are never blocked.
const ACTION_APPS = new Map();
const ACTION_EFFECTS = new Map();
for (const spec of operations_1.operations) {
    if (!spec.action || spec.engine === 'local' || spec.engine === 'opaque')
        continue;
    const key = spec.action.toLowerCase();
    const effects = ACTION_EFFECTS.get(key) ?? new Set();
    effects.add(spec.effect);
    ACTION_EFFECTS.set(key, effects);
    if (spec.app !== 'common') {
        const apps = ACTION_APPS.get(key) ?? new Set();
        apps.add(spec.app);
        ACTION_APPS.set(key, apps);
    }
}
/** True only when every tool driving this bridge action is read-only. Unknown actions are not read. */
function isReadOnlyAction(method) {
    const effects = ACTION_EFFECTS.get(String(method || '').trim().toLowerCase());
    return !!effects && effects.size > 0 && [...effects].every((effect) => effect === 'read');
}
/** Apps this action can target. Empty means unknown; [word,excel,ppt] means genuinely cross-app. */
function targetAppsFor(method, params, appType) {
    const lifecycle = appFromLifecycleMethod(method);
    if (lifecycle)
        return [lifecycle];
    const explicit = appFromAppType(params?.appType) ?? appFromAppType(appType);
    if (explicit)
        return [explicit];
    const known = ACTION_APPS.get(String(method || '').trim().toLowerCase());
    if (known && known.size > 0)
        return [...known];
    // save/saveAs/convert* and other common bridge actions can operate on any of the three apps.
    const key = String(method || '').trim().toLowerCase();
    if (['save', 'saveas', 'converttopdf', 'convertformat'].includes(key))
        return [...TARGET_APPS];
    return [];
}
function appToWpsType(app) {
    return app === 'word' ? wps_1.WpsAppType.WRITER : app === 'excel' ? wps_1.WpsAppType.SPREADSHEET : wps_1.WpsAppType.PRESENTATION;
}
const EXTENSION_APP = {
    doc: 'word', docx: 'word', docm: 'word', rtf: 'word', txt: 'word', wps: 'word',
    xls: 'excel', xlsx: 'excel', xlsm: 'excel', csv: 'excel', et: 'excel',
    ppt: 'ppt', pptx: 'ppt', pptm: 'ppt', pps: 'ppt', ppsx: 'ppt', dps: 'ppt',
};
/** Infer the owning app from an Office file extension (used by save_as / format conversion). */
function appFromPath(value) {
    if (typeof value !== 'string')
        return undefined;
    const m = /\.([A-Za-z0-9]+)\s*$/.exec(value.trim());
    return m ? EXTENSION_APP[m[1].toLowerCase()] : undefined;
}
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
    'setSlideTransition', 'setTextBoxStyle', 'setTextBoxText', 'setThemeColors', 'setThemeFonts', 'startSlideShow',
    'switchSlide', 'unifyFont',
].map((name) => name.toLowerCase()));
function normalizeBindingName(value) {
    if (typeof value !== 'string')
        return undefined;
    const trimmed = value.trim();
    return trimmed ? trimmed : undefined;
}
/** 取路径/文件名的 basename（同时认 Windows 反斜杠与正斜杠）；不是字符串或为空时返回 undefined。 */
function baseNameOf(value) {
    const name = normalizeBindingName(value);
    if (!name)
        return undefined;
    const stripped = name.replace(/[\\/]+$/, '');
    if (!stripped)
        return undefined;
    const cut = Math.max(stripped.lastIndexOf('\\'), stripped.lastIndexOf('/'));
    const base = cut >= 0 ? stripped.slice(cut + 1) : stripped;
    return base && base !== '.' && base !== '..' ? base : undefined;
}
function cloneBindings(bindings) {
    const out = {};
    for (const app of TARGET_APPS) {
        const name = normalizeBindingName(bindings?.[app]);
        if (name)
            out[app] = name;
    }
    return out;
}
const targetBindings = {};
/** 会话级目标绑定（副本；外部修改不影响内部状态）。没有绑定的 app 不出现在返回对象里。 */
function getTargetBindings() {
    return cloneBindings(targetBindings);
}
/** 设置/清除某个 app 的绑定（`wps_ppt_set_active_target` 用它把手工锁定同步进绑定）。 */
function setTargetBinding(app, name) {
    if (!TARGET_APPS.includes(app))
        return;
    const clean = normalizeBindingName(name);
    if (clean)
        targetBindings[app] = clean;
    else
        delete targetBindings[app];
}
/** 把 WpsAppType 桥值（wps/et/wpp）或桥 params.appType 值（word/excel/ppt）归一成 app 键。 */
function appFromAppType(value) {
    if (typeof value !== 'string')
        return undefined;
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
function appFromLifecycleMethod(method) {
    if (typeof method !== 'string')
        return undefined;
    return LIFECYCLE_ACTIONS[method.trim().toLowerCase()]?.app;
}
/** 该 action 是否豁免写前守卫（仅 open/switch/create 三类生命周期动作；close 不豁免）。 */
function isTargetGuardBypass(method) {
    if (typeof method !== 'string')
        return false;
    return TARGET_GUARD_BYPASS.has(method.trim().toLowerCase());
}
/**
 * 纯函数：决定本次写调用要在协议顶层附带的目标守卫（null = 不附带）。
 *   * open/switch/create 豁免（它们负责切换目标）；
 *   * 纯读动作不附带：读当前活动对象不应因用户切窗口而被拦截；
 *   * 仅当动作能唯一确定 app 且该 app 有绑定时附带；跨应用动作由 executeMethod 另行拒绝并要求显式 appType。
 */
function targetGuardFor(method, params, bindings, appType) {
    if (isTargetGuardBypass(method))
        return null;
    if (isReadOnlyAction(method))
        return null;
    const apps = targetAppsFor(method, params, appType);
    if (apps.length !== 1)
        return null;
    const name = normalizeBindingName(bindings?.[apps[0]]);
    if (!name)
        return null;
    return { app: apps[0], name };
}
/** True when at least one app the action may target currently has a session binding. */
function hasBindingForAction(method, params, bindings, appType) {
    return targetAppsFor(method, params, appType).some((app) => !!normalizeBindingName(bindings?.[app]));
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
function nextBindingsAfter(method, params, response, bindings, appType) {
    const next = cloneBindings(bindings);
    if (!response)
        return next;
    const m = typeof method === 'string' ? method.trim().toLowerCase() : '';
    const p = params || {};
    const data = response.data && typeof response.data === 'object' && !Array.isArray(response.data)
        ? response.data
        : {};
    if (response.success !== true) {
        // 失败不动 —— 唯一例外是邮件合并：它可能已经建出新的活动文档，之后才因 shortfall（例如单文档
        // 模式存盘失败）把 success 翻成 false。此时活动对象已不是母版，绑定必须跟上，否则紧接着的
        // close/save 会被旧绑定误拦。按响应里的实际结果记：单文档模式 -> mergedDocument；按行拆分
        // （或无法确定）-> 清掉 word 绑定（活动文档不在响应里）。
        if (m === 'mailmerge') {
            const merged = normalizeBindingName(data.mergedDocument);
            if (merged)
                next.word = merged;
            else if (data.mode || data.files || data.sourceDocument)
                delete next.word;
        }
        return next;
    }
    const lifecycle = LIFECYCLE_ACTIONS[m];
    if (lifecycle) {
        const app = lifecycle.app;
        if (lifecycle.op === 'close') {
            const closed = normalizeBindingName(data.closed);
            if (closed && normalizeBindingName(next[app]) === closed)
                delete next[app];
            return next;
        }
        const openedName = normalizeBindingName(data.name) ??
            baseNameOf(data.path) ??
            baseNameOf(data.fullName) ??
            baseNameOf(p.path) ??
            baseNameOf(p.name);
        if (openedName)
            next[app] = openedName;
        else
            delete next[app];
        return next;
    }
    if (m === 'saveas' || m === 'convertformat') {
        const app = appFromAppType(p.appType) ??
            appFromAppType(appType) ??
            appFromAppType(data.appType) ??
            appFromAppType(data.app) ??
            appFromAppType(response.appType) ??
            appFromAppType(response.app);
        if (!app)
            return next;
        // WPS Word's SaveAs(PDF) keeps the original .docx as the active document (verified by
        // word-common-coverage: after wps_convert_format the active document is still wordcov.docx,
        // while the PDF is written beside it). Do not move the Word binding to the PDF; Excel/PPT
        // SaveAs do rename the active workbook/presentation, so those still follow.
        if (m === 'convertformat' && app === 'word')
            return next;
        const savedName = baseNameOf(data.path) ?? baseNameOf(data.outputPath) ?? normalizeBindingName(data.name);
        if (savedName)
            next[app] = savedName;
        return next;
    }
    // 隐式新建/激活另一份文档的动作：名字不匹配 open*/switch*/create*，但成功后活动对象换了。
    if (m === 'comparedocuments') {
        const name = normalizeBindingName(data.name) ?? baseNameOf(data.path);
        if (name)
            next.word = name;
        return next;
    }
    if (m === 'createlabelsheet' || m === 'createenvelope') {
        const name = normalizeBindingName(data.document) ?? normalizeBindingName(data.name);
        if (name)
            next.word = name;
        return next;
    }
    if (m === 'mailmerge') {
        // 单文档模式：合订新文档 data.mergedDocument 是最后的活动文档（临时工作副本都已关闭）。
        // splitDir 模式：每行临时文档都已关闭，结束后活动文档不在响应里；不确定就清掉绑定，别误拦下一步。
        const merged = normalizeBindingName(data.mergedDocument);
        if (merged)
            next.word = merged;
        else
            delete next.word;
        return next;
    }
    if (m === 'importcsv') {
        // Workbooks.OpenText 打开/生成一份新工作簿并成为活动对象，响应与 openWorkbook 同形。
        const name = normalizeBindingName(data.name) ?? baseNameOf(data.path);
        if (name)
            next.excel = name;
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
function traceCall(action, params, success) {
    const target = process.env.WPS_OFFICE_TRACE;
    if (!target)
        return;
    try {
        (0, node_fs_1.appendFileSync)(target, JSON.stringify({ ts: Date.now(), action, keys: Object.keys(params || {}), success }) + '\n');
    }
    catch {
        // 追踪本身绝不能影响调用
    }
}
async function execWpsAction(action, params = {}, guard) {
    return com_host_1.comHost.invoke(action, params, guard ? { guard } : {});
}
/**
 * WPS客户端类 - Windows COM 通信
 */
class WpsClient {
    status;
    constructor(_config) {
        this.status = { connected: false };
        logger_1.log.info('WPS Client initialized', { method: 'PowerShell COM' });
    }
    /**
     * 调用WPS接口（跨平台）
     */
    async invokeAction(action, params = {}, guard) {
        const startTime = Date.now();
        (0, logger_1.logRequest)(action, params);
        try {
            const result = await execWpsAction(action, params, guard);
            // 桥侧把 warnings 同时挂在结果根与 data 上；这里收进本次工具调用的作用域，
            // 由 tool-registry 统一附回结果文本（FIXES 73）。失败的结果也收：部分成功同样要说清。
            (0, tool_warnings_1.collectToolWarnings)(result?.warnings);
            (0, tool_warnings_1.collectToolWarnings)(result?.data?.warnings);
            (0, tool_warnings_1.collectToolShortfalls)(result?.shortfalls);
            (0, tool_warnings_1.collectToolShortfalls)(result?.data?.shortfalls);
            const duration = Date.now() - startTime;
            (0, logger_1.logResponse)(action, result.success, duration);
            traceCall(action, params, result.success === true);
            if (result.success) {
                this.status.connected = true;
                this.status.lastHeartbeat = new Date();
            }
            return result;
        }
        catch (error) {
            const duration = Date.now() - startTime;
            (0, logger_1.logResponse)(action, false, duration);
            traceCall(action, params, false);
            this.status.connected = false;
            // Keep the original error text: callers (and the model) need the actual bridge reason,
            // not a generic wrapper that hides it. errorUtils.wrap without a custom prefix preserves it.
            throw error_1.errorUtils.wrap(error);
        }
    }
    /**
     * 获取客户端状态
     */
    getStatus() {
        return { ...this.status };
    }
    // ==================== 表格读写（read_range / write_range 专用，无守卫绕过） ====================
    async getRangeData(sheet, range) {
        // 2026-12-22（目标绑定）：read_range 原来直调 invokeAction，绕过写前守卫；改走 executeMethod。
        // 守卫拦截（TARGET_MISMATCH）与其它桥错误一样在这里抛出，由 read_range handler 原样带出 error 文本。
        const response = await this.executeMethod('getRangeData', { sheet, range }, wps_1.WpsAppType.SPREADSHEET);
        // A failed read must never look like an empty range: the FIXES 72 budget refusal (and every other
        // bridge error) lands here, and swallowing it made read_range answer "范围是空的，没有数据".
        if (!response.success)
            throw new Error(response.error || 'getRangeData failed');
        return response.data?.data || [];
    }
    async setRangeData(sheet, range, data) {
        // 2026-12-22（目标绑定）：write_range 是主写入入口，原来直调 invokeAction 完全绕过守卫。
        // 改走 executeMethod（带 SPREADSHEET 第三参）后，该 app 有绑定时会附带 __targetApp/__targetName。
        // Every failure throws with the bridge's actual reason (including TARGET_MISMATCH and
        // read-only/range errors). Returning bare false used to make the model see only "写入失败".
        const response = await this.executeMethod('setRangeData', { sheet, range, data }, wps_1.WpsAppType.SPREADSHEET);
        if (!response.success)
            throw new Error(response.error || 'setRangeData failed');
        return true;
    }
    // ==================== 通用操作 ====================
    async executeMethod(method, params, appType) {
        const baseParams = params || {};
        const methodKey = typeof method === 'string' ? method.trim().toLowerCase() : '';
        let effectiveAppType = appType;
        // Internal control fields must never be accepted from a caller: they used to disable the
        // write guard by putting __targetName in the params bag. The guard now travels in its own
        // top-level protocol field and these names are rejected outright.
        for (const reserved of ['__targetApp', '__targetName']) {
            if (Object.prototype.hasOwnProperty.call(baseParams, reserved)) {
                throw new Error('保留参数 "' + reserved + '" 不允许由调用方传入；目标守卫由会话绑定自动施加，不能关闭。');
            }
        }
        let finalParams = { ...baseParams };
        // 锁定目标文稿后，为演示类调用自动注入 presentationName（已显式传入则不覆盖）。
        // 只对桥键表接受 presentationName 的 PPT 动作注入：生命周期动作自己管理目标，列表/放映/save 等
        // 不接受这个键（注入了会被桥当 unknown parameter 拒绝）。pptTargetName 与绑定同步（见下）。
        if (appType === wps_1.WpsAppType.PRESENTATION &&
            pptTargetName &&
            PPT_PRESENTATION_NAME_ACTIONS.has(methodKey) &&
            finalParams.presentationName === undefined) {
            finalParams = { ...finalParams, presentationName: pptTargetName };
        }
        // 会话级目标守卫：写/删/生命周期动作在能唯一确定 app 时附带期望目标。跨应用动作（如
        // save/convertToPDF）优先按显式 appType / saveAs 扩展名 / 唯一绑定推断，并把推断值写进
        // params.appType（桥据此选择应用）；多个绑定同时存在、无法唯一确定时拒绝，要求显式 appType。
        // 纯读动作不拦（用户可以自由切窗口查看）。
        if (!isTargetGuardBypass(method) && !isReadOnlyAction(method)) {
            const explicitApp = appFromAppType(finalParams.appType) ?? appFromAppType(effectiveAppType);
            const apps = targetAppsFor(method, finalParams, effectiveAppType);
            let deferToBridgeAmbiguityRefusal = false;
            if (apps.length > 1 && !explicitApp) {
                let inferred;
                if (methodKey === 'saveas') {
                    // save_as's documented contract is extension-based. When the extension is ambiguous
                    // (.html/.pdf/no extension), do NOT guess from a session binding: let the bridge return
                    // its explicit "无法仅凭扩展名判断..." refusal and require appType.
                    inferred = appFromPath(finalParams.outputPath);
                    if (!inferred)
                        deferToBridgeAmbiguityRefusal = true;
                }
                else {
                    const bound = apps.filter((app) => !!normalizeBindingName(targetBindings[app]));
                    if (bound.length === 1)
                        inferred = bound[0];
                }
                if (inferred) {
                    if (finalParams.appType === undefined)
                        finalParams = { ...finalParams, appType: inferred };
                    effectiveAppType = appToWpsType(inferred);
                }
            }
            const resolvedApps = targetAppsFor(method, finalParams, effectiveAppType);
            if (!deferToBridgeAmbiguityRefusal && resolvedApps.length > 1 && hasBindingForAction(method, finalParams, targetBindings, effectiveAppType)) {
                throw new Error('无法确定动作 "' + method + '" 的目标应用（可能是 ' + resolvedApps.join('/') + '），且会话里有多个相关目标绑定。' +
                    '请显式传 appType（wps=文字 / et=表格 / wpp=演示）后重试；本次动作未执行。');
            }
        }
        const guard = targetGuardFor(method, finalParams, targetBindings, effectiveAppType);
        const response = await this.invokeAction(method, finalParams, guard || undefined);
        // 响应成功后更新会话级目标绑定（失败不动；close 关掉的不是绑定目标时保留绑定）。
        let next = nextBindingsAfter(method, baseParams, response, targetBindings, effectiveAppType);
        // createPresentation 的成功响应不带文稿名（桥只回 success:true）。补一次只读查询，把新文稿记成目标；
        // 查不到就暂不设该 app 的绑定（不拿旧文稿名冒充新目标）。这只是一次绑定增强，失败不影响创建结果。
        if (response.success === true && methodKey === 'createpresentation' && !next.ppt) {
            try {
                const follow = await this.invokeAction('getActivePresentation', {});
                const createdName = follow.success ? normalizeBindingName(follow.data?.name) : undefined;
                if (createdName)
                    next = { ...next, ppt: createdName };
            }
            catch {
                // 绑定是增强信息：查询失败不影响已成功的创建结果。
            }
        }
        const previousPpt = targetBindings.ppt;
        for (const app of TARGET_APPS) {
            const name = next[app];
            if (name)
                targetBindings[app] = name;
            else
                delete targetBindings[app];
        }
        // PPT：presentationName 的注入源 pptTargetName 跟随会话绑定（open/switch/create/saveAs/convertFormat/close
        // 成功都同步；绑定目标被关闭/清空则清空），避免“绑定已换、presentationName 还指着旧文稿”导致写错。
        if (targetBindings.ppt !== previousPpt)
            setPptTarget(targetBindings.ppt);
        return response;
    }
}
exports.WpsClient = WpsClient;
// 导出单例
exports.wpsClient = new WpsClient();
exports.default = WpsClient;
//# sourceMappingURL=wps-client.js.map