"use strict";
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
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.createMcpServer = exports.WpsMcpServer = exports.EXECUTE_METHOD_NAME_RE = exports.EXECUTE_METHOD_APP_TYPE_MAP = exports.EXECUTE_METHOD_APP_TYPE_ACTIONS = void 0;
exports.planExecuteMethodCall = planExecuteMethodCall;
const index_js_1 = require("@modelcontextprotocol/sdk/server/index.js");
const stdio_js_1 = require("@modelcontextprotocol/sdk/server/stdio.js");
const types_js_1 = require("@modelcontextprotocol/sdk/types.js");
const tool_registry_1 = require("./tool-registry");
const wps_client_1 = require("../client/wps-client");
const wpsClientModule = __importStar(require("../client/wps-client"));
const com_host_1 = require("../client/com-host");
const tools_1 = require("../types/tools");
const wps_1 = require("../types/wps");
const toolset_1 = require("./toolset");
const tools_2 = require("../tools");
const logger_1 = require("../utils/logger");
const wps_version_1 = require("../utils/wps-version");
const error_1 = require("../utils/error");
const annotations_1 = require("../spec/annotations");
const capability_1 = require("./capability");
const result_envelope_1 = require("./result-envelope");
const request_context_1 = require("../utils/request-context");
const logger = (0, logger_1.createChildLogger)('McpServer');
/**
 * Whole-request budget, strictly below the DSH outer toolCallTimeoutMs (330s).
 * Invariant: startup 60s + longest action 240s = 300s, plus 10s response/cleanup margin = 310s.
 * wps_batch uses a tighter 270s budget (see its handler). Startup is counted once because the
 * resident host is reused; the budget is deliberately generous enough not to cut legitimate work.
 */
const REQUEST_BUDGET_MS = 310_000;
/**
 * 工具 → MCP annotations：唯一来源是 operations 拓扑的 effect（经 capability.ts 的只读表与
 * spec/annotations.ts 的 annotationsFor）。tools/list、wps_help {tool} 与 spec/tool-definitions.json 同源。
 * 未分类工具（理论上不存在）不附 annotations，避免把未知风险误标成「非破坏性」。
 */
function annotationsForTool(toolName) {
    const effect = (0, capability_1.effectForTool)(toolName);
    // toolName 必传：wps_call / wps_batch / wps_execute_method 是通用派发器（可到 delete），
    // annotationsFor 对它们返回 { destructiveHint: true }，与 gen-tool-surface 写进 spec 的一致。
    return effect ? (0, annotations_1.annotationsFor)(effect, toolName) : undefined;
}
/**
 * 会话级目标绑定（target agent 在 client/wps-client 导出的 getTargetBindings）。
 * 绑定只是状态展示：导出尚未就绪/读取失败时返回 {}，绝不影响 wps_status 的其余字段。
 */
function readTargetBindings() {
    try {
        const getter = wpsClientModule.getTargetBindings;
        if (typeof getter !== 'function')
            return {};
        const value = getter();
        if (!value || typeof value !== 'object')
            return {};
        const raw = value;
        const out = {};
        for (const app of ['word', 'excel', 'ppt']) {
            const name = raw[app];
            if (typeof name === 'string' && name.trim())
                out[app] = name.trim();
        }
        return out;
    }
    catch {
        // 仅展示字段：读不到就按无绑定返回，不让状态查询失败。
        return {};
    }
}
/**
 * 默认配置
 */
const DEFAULT_CONFIG = {
    name: 'wps-office-mcp',
    version: '1.0.0',
    debug: false,
};
/**
 * 桥里真正读取 `params.appType` 的 action（见 host/wps-actions.ps1 的键表）。
 * 其余 action（尤其 close*）的键表**不接受 appType** —— 把 appType 注进去会被桥判成 unknown parameter，
 * 所以逃生舱只对这 4 个 action 做映射转发，其它 method 一律忽略 appType（保持旧行为）。
 */
exports.EXECUTE_METHOD_APP_TYPE_ACTIONS = new Set([
    'save',
    'saveas',
    'converttopdf',
    'convertformat',
]);
/** `wps_execute_method` 的 schema 枚举（WPS 系名字）→ 桥 action 真正认的 appType 值。 */
exports.EXECUTE_METHOD_APP_TYPE_MAP = {
    wps: 'word',
    et: 'excel',
    wpp: 'ppt',
};
/** 桥 action 名的合法形状：字母开头，仅字母/数字/下划线（`__*` 是宿主控制通道，不在此列）。 */
exports.EXECUTE_METHOD_NAME_RE = /^[A-Za-z][A-Za-z0-9_]*$/;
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
function planExecuteMethodCall(args) {
    const rawMethod = args.method;
    if (typeof rawMethod !== 'string' || !rawMethod.trim()) {
        return {
            ok: false,
            error: '缺少 method 参数：wps_execute_method 需要桥 action 名（如 save / getDocumentText / replaceRange），不是任意 WPS COM 方法名。',
        };
    }
    const method = rawMethod.trim();
    if (method.startsWith('__')) {
        return {
            ok: false,
            error: 'wps_execute_method 拒绝内部 action "' + method + '"：__* 是宿主控制通道，不对模型开放；请改用已注册的桥 action 或第一方工具。',
        };
    }
    if (!exports.EXECUTE_METHOD_NAME_RE.test(method)) {
        return {
            ok: false,
            error: 'method 不是合法的桥 action 名：' + JSON.stringify(method) +
                '。只接受字母开头、仅含字母/数字/下划线的桥 action 名（如 save / getDocumentText / replaceRange）；它不是任意 WPS COM 方法名。',
        };
    }
    const rawParams = args.params;
    if (rawParams !== undefined && rawParams !== null && (typeof rawParams !== 'object' || Array.isArray(rawParams))) {
        return {
            ok: false,
            error: 'params 必须是键值对对象（如 {"range":"A1"}），收到 ' + (Array.isArray(rawParams) ? 'array' : typeof rawParams) + '。',
        };
    }
    const params = { ...(rawParams || {}) };
    for (const reserved of ['__targetApp', '__targetName']) {
        if (Object.prototype.hasOwnProperty.call(params, reserved)) {
            return {
                ok: false,
                error: 'params 不能包含内部字段 "' + reserved + '"：目标守卫由会话绑定自动施加，调用方不能关闭或覆盖。',
            };
        }
    }
    const rawAppType = args.appType;
    let targetAppType;
    if (rawAppType !== undefined && rawAppType !== null) {
        if (typeof rawAppType !== 'string' ||
            !Object.prototype.hasOwnProperty.call(exports.EXECUTE_METHOD_APP_TYPE_MAP, rawAppType)) {
            return {
                ok: false,
                error: 'appType 只接受 wps（文字）/ et（表格）/ wpp（演示），收到 ' + JSON.stringify(rawAppType) +
                    '。想直接传桥值（word/excel/ppt）请放进 params.appType。',
            };
        }
        const mapped = exports.EXECUTE_METHOD_APP_TYPE_MAP[rawAppType];
        targetAppType =
            mapped === 'word' ? wps_1.WpsAppType.WRITER : mapped === 'excel' ? wps_1.WpsAppType.SPREADSHEET : wps_1.WpsAppType.PRESENTATION;
        // Only these four bridge actions accept an appType key in params. Other actions still use the
        // third argument for the client-side target guard / PPT injection, but never forward it.
        if (exports.EXECUTE_METHOD_APP_TYPE_ACTIONS.has(method.toLowerCase()) && params.appType === undefined) {
            params.appType = mapped;
        }
    }
    return { ok: true, method, params, targetAppType };
}
/** 失败结果：正文与 error 同一句原因（与第一方工具失败口径一致），供 wps_batch 逐项带出。 */
function executeMethodRejection(message) {
    return {
        id: '',
        success: false,
        content: [{ type: 'text', text: message }],
        error: message,
    };
}
/**
 * WPS MCP Server - 核心服务器类
 */
class WpsMcpServer {
    config;
    server;
    registry;
    isRunning = false;
    stopping = null;
    constructor(config) {
        this.config = { ...DEFAULT_CONFIG, ...config };
        this.registry = tool_registry_1.toolRegistry;
        // 创建MCP Server实例
        this.server = new index_js_1.Server({
            name: this.config.name,
            version: this.config.version,
        }, {
            capabilities: {
                tools: {},
            },
        });
        // 注册请求处理器
        this.setupRequestHandlers();
        // 错误处理
        this.server.onerror = (error) => {
            logger.error('MCP Server error', error);
        };
        // When the transport closes (including a client that simply closes stdin), release the COM
        // host. Without this the host keeps Node's event loop alive and continues to hold the lease.
        this.server.onclose = () => {
            logger.info('MCP transport closed');
            void this.stop();
        };
        logger.info('MCP Server created', {
            name: this.config.name,
            version: this.config.version,
        });
    }
    /**
     * 设置请求处理器
     */
    setupRequestHandlers() {
        // 处理 tools/list 请求
        this.server.setRequestHandler(types_js_1.ListToolsRequestSchema, async () => {
            logger.debug('Handling tools/list request');
            // 工具面收敛：只广告当前档位选择的工具，其余仍可通过 wps_call 调用
            const mode = (0, toolset_1.resolveMode)(process.env.WPS_OFFICE_TOOLSET);
            const { tools } = this.registry.listTools();
            const advertised = (0, toolset_1.selectTools)(mode, tools);
            logger.info('Returning ' + advertised.length + '/' + tools.length + ' tools (mode=' + mode + ')');
            return {
                tools: advertised.map((tool) => {
                    const annotations = annotationsForTool(tool.name);
                    return {
                        name: tool.name,
                        description: mode === 'full' ? tool.description : (0, toolset_1.compactDescription)(tool.description),
                        inputSchema: tool.inputSchema,
                        ...(annotations ? { annotations } : {}),
                    };
                }),
            };
        });
        // 处理 tools/call 请求
        this.server.setRequestHandler(types_js_1.CallToolRequestSchema, async (request, extra) => {
            return (0, request_context_1.runWithRequestContext)({ signal: extra?.signal, deadlineAt: Date.now() + REQUEST_BUDGET_MS }, async () => {
                const { name, arguments: args } = request.params;
                logger.debug('Handling tools/call request', { name, args });
                const targetName = name;
                const targetArgs = args || {};
                // 检查Tool是否存在
                if (!this.registry.hasTool(targetName)) {
                    // 保持 JSON-RPC 协议错误与原文案 "Unknown tool: <name>" 不变；在 error.data 上附稳定
                    // code 与 structuredContent（协议级错误没有 result.structuredContent 可挂）。
                    // 经 wps_call/wps_batch/wps_help 走的是普通 isError 结果，code 在 structuredContent.error.code。
                    const unknownMessage = `Unknown tool: ${name}（错误码：UNKNOWN_TOOL；retryable=false）`;
                    const unknownEnvelope = (0, result_envelope_1.buildFailureEnvelope)(unknownMessage, { code: 'UNKNOWN_TOOL' });
                    throw new types_js_1.McpError(types_js_1.ErrorCode.MethodNotFound, unknownMessage, {
                        code: 'UNKNOWN_TOOL',
                        tool: name,
                        structuredContent: unknownEnvelope,
                    });
                }
                try {
                    // 创建调用请求并执行
                    const callRequest = tool_registry_1.ToolRegistry.createRequest(targetName, targetArgs);
                    const result = await this.registry.callTool(callRequest);
                    const envelope = (0, result_envelope_1.buildResultEnvelope)(result);
                    return {
                        content: result.content,
                        isError: !result.success,
                        structuredContent: envelope,
                    };
                }
                catch (error) {
                    logger.error('Tool call failed', error);
                    if (error instanceof error_1.McpError) {
                        const code = (0, result_envelope_1.errorCodeForError)(error);
                        const meta = (0, result_envelope_1.errorMetaFor)(code);
                        const message = error.message;
                        const visible = message + '\n错误码：' + code + '（retryable=' + String(meta.retryable) +
                            (meta.stateUnknown ? '，stateUnknown=true' : '') + '）';
                        const envelope = (0, result_envelope_1.buildFailureEnvelope)(message, { code });
                        return {
                            content: [{ type: 'text', text: visible }],
                            isError: true,
                            structuredContent: envelope,
                        };
                    }
                    throw new types_js_1.McpError(types_js_1.ErrorCode.InternalError, (error instanceof Error ? error.message : 'Unknown error') +
                        '（错误码：INTERNAL；retryable=false）');
                }
            });
        });
    }
    /**
     * 注册内置Tools - 一些基础的WPS操作Tool
     */
    /**
     * 注册逃生舱工具。原有的 11 个 builtin 已删除（重复/缓存/连接检查），
     * 只保留 wps_execute_method：覆盖尚未工具化的 bridge action，是隐藏的自逃生路径，文档里明确不推荐。
     */
    registerBuiltinTools() {
        logger.info('Registering the escape-hatch built-in tool');
        this.registry.register({
            name: 'wps_execute_method',
            // P5-1 决策：保留为**隐藏**逃生舱（不进广告面）。当前没有专属工具的 bridge action 只剩
            // getActivePresentation / getActiveWorkbook 两个只读查询；保留它也为未来新增 action 留出口。
            // 桥并不支持水印/文档属性（WPS 缺口），不要用旧台账声称它们可经此调用。
            // 描述里把契约说死，免得模型把它当常规手段：
            //   - 它转发的是**桥 action 名**（不是任意 WPS COM 方法名）；
            //   - 内部 __* 控制 action 在工具层就被拒绝；
            //   - 已知 action 的 params 键仍由桥的键表校验；
            //   - 正文永远是桥的原始 JSON（失败也是）；失败时结果另带结构化 error/partial/shortfalls。
            // 第一句保持自包含：gen-skill-tools 的 reference.md 摘要只取首句。
            description: '最后手段：按桥 action 名转发（不是任意 WPS COM 方法；如 save / getDocumentText / replaceRange），不是常规路径。' +
                '优先用现成工具（先用 wps_help 或技能参考表找），确认没有对应工具时才用它。' +
                '只接受宿主已注册的 action：内部 __* 控制 action 一律拒绝；已知 action 的 params 键仍由桥严格校验（多传或拼错会报 unknown parameter）；' +
                '返回正文是桥的原始 JSON（成功/失败都是）。' +
                'appType 指定动作属于哪个应用（wps=文字、et=表格、wpp=演示），用于目标守卫与 PPT 目标选择；只有 save / saveAs / convertToPDF / convertFormat 会把映射后的值转成 params.appType（不覆盖显式 params.appType）。' +
                '跨应用动作（save/saveAs/convert*）在会话已有绑定时必须显式传 appType，否则拒绝执行。' +
                '受能力边界约束：WPS_OFFICE_CAPABILITY=readonly 时只放行能映射到 effect=read 的 action（未知 action 拒绝）；WPS_OFFICE_DISABLE_EXECUTE_METHOD=1 时整体禁用。',
            inputSchema: {
                type: 'object',
                properties: {
                    method: {
                        type: 'string',
                        description: '桥 action 名（如 save / getDocumentText / replaceRange），不是任意 WPS COM 方法名；必须以字母开头、只能含字母/数字/下划线；内部 __* 控制 action 会被拒绝。',
                    },
                    params: {
                        type: 'object',
                        description: '传给桥 action 的参数对象：键名必须在该 action 的键表里（桥会拒绝未知键），值按桥的规则校验；形状/必须项由桥裁决。',
                    },
                    appType: {
                        type: 'string',
                        description: '动作目标应用：wps（文字）、et（表格）、wpp（演示）。写/删/生命周期动作靠它确定守卫目标；跨应用动作在会话已有绑定时必须显式提供。只有 save / saveAs / convertToPDF / convertFormat 会把它映射进 params.appType；close* 等键表不接受该键。',
                        enum: ['wps', 'et', 'wpp'],
                    },
                },
                required: ['method'],
            },
            category: tools_1.ToolCategory.COMMON,
        }, async (args) => {
            const plan = planExecuteMethodCall(args || {});
            if (!plan.ok)
                return executeMethodRejection(plan.error);
            const response = await wps_client_1.wpsClient.executeMethod(plan.method, plan.params, plan.targetAppType);
            const result = {
                id: '',
                success: response.success === true,
                content: [
                    {
                        type: 'text',
                        text: JSON.stringify(response),
                    },
                ],
            };
            if (!result.success) {
                // 失败也保持正文为桥的原始 JSON（不改 content 契约）；另外把 error/partial/shortfalls 结构化带出，
                // 这样 wps_batch 的失败项能拿到 error，而不必让调用方去解析正文 JSON。
                const responseError = typeof response.error === 'string' ? response.error.trim() : '';
                result.error =
                    responseError ||
                        'wps_execute_method 失败：桥 action ' + plan.method + ' 返回 success=false 但没有 error 文案（原始响应见正文 JSON）。';
                if (response.partial === true)
                    result.partial = true;
                if (Array.isArray(response.shortfalls) && response.shortfalls.length)
                    result.shortfalls = response.shortfalls;
            }
            return result;
        });
    }
    /**
     * 注册门面工具 - 常驻广告的四个入口
     * wps_call 让全部已注册工具保持可用，而 tools/list 只广告一小部分
     */
    registerFacadeTools() {
        const currentMode = () => (0, toolset_1.resolveMode)(process.env.WPS_OFFICE_TOOLSET);
        const text = (value) => ({
            id: '',
            success: true,
            content: [{ type: 'text', text: JSON.stringify(value) }],
        });
        const failure = (message, errorCode) => ({
            id: '',
            success: false,
            content: [{ type: 'text', text: message }],
            error: message,
            ...(errorCode ? { errorCode } : {}),
        });
        const callable = (name) => {
            if (!name || toolset_1.FACADE_TOOLS.includes(name))
                return false;
            return this.registry.hasTool(name);
        };
        // 状态总览
        this.registry.register({
            name: 'wps_status',
            // 字段语义（2026-12-20 审计修复 B）：
            //   hostReachable = 宿主进程响应了 ping（ping 本身不代表 WPS 在运行）；
            //   wpsRunning    = getAppInfo 成功（至少有一个已注册的 WPS 实例可读）；
            //   connected     = wpsRunning（兼容字段；不再等于 ping 成功）；
            //   hasActiveDocument = 检测到的那个应用当前是否至少打开了一个文档/工作簿/演示文稿；
            //   appInfo       = 按 Excel→Word→PPT 固定优先级找到的第一个已注册应用，不是前台活动窗口。
            // 状态查询必须保持只读：getAppInfo 走 ROT 只读查找；只有它确认应用已注册后，才对同一个应用调用
            // getOpenWorkbooks / getOpenDocuments / getOpenPresentations（它们对已注册实例不会新建 WPS 进程）。
            // 2026-12-22：定位为「开场/连接/版本体检（可选）」，编辑前读目标身份、之后以身份读回为准；
            //   增 targetBindings / capability / executeMethodDisabled（仅无效能力值带 capabilityNote）。
            description: '连接/版本/已打开应用的体检：开场一次即可（可选）；编辑前先读目标身份（get_active_document / get_sheet_info / get_slide_info），之后以身份读回为准；连接可疑时也可随时再调。' +
                '字段：hostReachable=宿主 ping 成功；wpsRunning=WPS 已响应（getAppInfo 成功）；connected=wpsRunning（兼容字段，不再等于 ping 成功）；' +
                'hasActiveDocument=检测到的应用是否至少打开了一个文档/工作簿/演示文稿；appInfo=按 Excel→Word→PPT 固定优先级找到的第一个已注册应用，不代表前台活动窗口；' +
                'targetBindings=会话级目标绑定（word/excel/ppt 名称，无绑定为 {}）；capability=能力模式（readonly/standard/full）；executeMethodDisabled=逃生舱是否被禁用。',
            inputSchema: { type: 'object', properties: {} },
            category: tools_1.ToolCategory.COMMON,
        }, async () => {
            const started = Date.now();
            let hostReachable = false;
            let wpsRunning = false;
            let appInfo = null;
            let hasActiveDocument;
            let note = '';
            try {
                const ping = await wps_client_1.wpsClient.executeMethod('ping');
                hostReachable = ping.success === true;
                if (!hostReachable && typeof ping.error === 'string' && ping.error.trim())
                    note = ping.error.trim();
            }
            catch (error) {
                note = error instanceof Error ? error.message : String(error);
            }
            if (hostReachable) {
                try {
                    const info = await wps_client_1.wpsClient.executeMethod('getAppInfo');
                    // getAppInfo 只做只读的 ROT 查找：没有 WPS 在跑时回 success=false（"No WPS application running"）。
                    if (info.success && info.data && typeof info.data === 'object') {
                        wpsRunning = true;
                        appInfo = info.data;
                    }
                    else if (!note && typeof info.error === 'string' && info.error.trim()) {
                        note = info.error.trim();
                    }
                }
                catch (error) {
                    note = error instanceof Error ? error.message : String(error);
                }
            }
            // 只有确认应用已注册（wpsRunning）才去数打开的文档：未注册时调 getOpen* 会启动新的 WPS 进程，
            // 状态查询绝不能有这个副作用。数量只对"检测到的那个应用"有意义，不代表前台窗口。
            if (wpsRunning && appInfo) {
                const kind = typeof appInfo.appType === 'string' ? appInfo.appType : '';
                const probeAction = kind === 'excel' ? 'getOpenWorkbooks' :
                    kind === 'word' ? 'getOpenDocuments' :
                        kind === 'ppt' ? 'getOpenPresentations' : '';
                if (probeAction) {
                    try {
                        const probe = await wps_client_1.wpsClient.executeMethod(probeAction);
                        const count = probe.success && probe.data && typeof probe.data === 'object' ? probe.data.count : undefined;
                        if (typeof count === 'number' && Number.isFinite(count))
                            hasActiveDocument = count > 0;
                    }
                    catch {
                        // 只是状态补充：读不到就省略 hasActiveDocument（unknown），不影响 connected/wpsRunning。
                    }
                }
            }
            const connected = wpsRunning;
            // 版本前置检查：判定逻辑是 utils/wps-version.ts 里的纯函数，CI 有单测；这里只负责读与报。
            // 必须用 fileVersion（exe 文件版本）：Application.Version 是 Office 兼容值，WPS 12.1 会报 12.0。
            const info = (appInfo || {});
            const version = (0, wps_version_1.parseWpsVersion)(info.fileVersion);
            const tooOld = (0, wps_version_1.wpsVersionTooOld)(version);
            const compatibilityWarning = (0, wps_version_1.wpsCompatibilityWarning)(info.appName, info.fileVersion);
            const all = this.registry.listTools().tools;
            const advertised = (0, toolset_1.selectTools)(currentMode(), all);
            const capability = (0, capability_1.currentCapability)();
            const targetBindings = readTargetBindings();
            return text({
                connected,
                hostReachable,
                wpsRunning,
                // wpsRunning=false 时确定没有活动文档；为 true 但计数读不到时省略该字段（unknown，不猜）。
                hasActiveDocument: wpsRunning ? hasActiveDocument : false,
                appInfo,
                targetBindings,
                capability: capability.mode,
                executeMethodDisabled: capability.disableExecuteMethod,
                ...(capability.note ? { capabilityNote: capability.note } : {}),
                wpsVersion: info.fileVersion || undefined,
                officeCompatVersion: info.version || undefined,
                wpsBuild: info.build || undefined,
                wpsVersionSupported: version.length === 0 ? undefined : !tooOld,
                compatibilityWarning,
                toolset: currentMode(),
                advertisedTools: advertised.length,
                registeredTools: all.length,
                hiddenTools: all.length - advertised.length,
                note: note || undefined,
                latencyMs: Date.now() - started,
            });
        });
        // 目录与 schema 查询
        this.registry.register({
            name: 'wps_help',
            description: '查询工具目录与参数 schema：无参看分组概览；传 app 列某应用目录（默认每页 30 条，已广告工具排前，offset/limit 翻页）；' +
                '传 query 按相关度搜索（默认前 8 条，limit 可放大、offset 翻页；app 与 query 可组合，只在指定应用里搜）；传 tool 取完整参数 schema（含 annotations）。' +
                '已广告工具可直接调用，未广告工具用 wps_call {tool,args} 执行。',
            inputSchema: {
                type: 'object',
                properties: {
                    app: { type: 'string', description: '应用：excel / word / ppt / common / builtin；convert 保留为旧筛选别名（仅列 wps_convert_*）；可与 query 组合（只在该应用里搜）' },
                    query: { type: 'string', description: '按名称或描述搜索关键字（支持中文场景词与常见同义词，如 题注/文档比较/母版/保存/限制编辑）；默认前 8 条；可与 app 组合' },
                    tool: { type: 'string', description: '工具名，返回完整 inputSchema 与 annotations' },
                    offset: { type: 'number', description: '分页起点（从 0 开始），默认 0；配合 nextOffset 翻页' },
                    limit: { type: 'number', description: '本页最多返回几条：app 目录默认 30、query 搜索默认 8，显式传入可放大（上限 500）' },
                },
            },
            category: tools_1.ToolCategory.COMMON,
        }, async (args) => {
            const all = this.registry.listTools().tools;
            const discoverable = all;
            const wanted = typeof args.tool === 'string' ? args.tool.trim() : '';
            if (wanted) {
                const exact = all.find((tool) => tool.name === wanted);
                const found = exact || all.find((tool) => tool.name.endsWith(wanted));
                if (!found)
                    return failure('未找到工具 ' + wanted + '，请先用 wps_help 查询目录');
                // 与 tools/list / spec 同源：完整定义（描述不截断）+ annotations。
                const foundAnnotations = annotationsForTool(found.name);
                return text({
                    name: found.name,
                    description: found.description,
                    inputSchema: found.inputSchema,
                    ...(foundAnnotations ? { annotations: foundAnnotations } : {}),
                });
            }
            const requestedApp = typeof args.app === 'string' ? args.app.trim().toLowerCase() : '';
            const app = requestedApp;
            const query = typeof args.query === 'string' ? args.query.trim().toLowerCase() : '';
            const requestedOffset = typeof args.offset === 'number' ? Math.floor(args.offset) : 0;
            // 显式 limit 才覆盖默认；默认按查询类型分：app 目录 30 / query 搜索 8（2026-12-22 设计评审第 7 项）。
            const explicitLimit = typeof args.limit === 'number' && Number.isFinite(args.limit) ? Math.floor(args.limit) : undefined;
            const offset = Number.isFinite(requestedOffset) ? Math.max(0, requestedOffset) : 0;
            const defaultLimit = query ? toolset_1.HELP_QUERY_DEFAULT_LIMIT : toolset_1.HELP_APP_DEFAULT_LIMIT;
            const limit = explicitLimit === undefined ? defaultLimit : Math.min(toolset_1.HELP_LIMIT_MAX, Math.max(1, explicitLimit));
            const advertisedNames = new Set((0, toolset_1.selectTools)(currentMode(), all).map((tool) => tool.name));
            const appOf = (name) => {
                const match = /^wps_(excel|word|ppt|common|convert)_/.exec(name);
                if (!match)
                    return 'builtin';
                return match[1] === 'convert' ? 'common' : match[1];
            };
            if (!app && !query) {
                const groups = {};
                for (const tool of discoverable) {
                    groups[appOf(tool.name)] = (groups[appOf(tool.name)] || 0) + 1;
                }
                return text({
                    toolset: currentMode(),
                    capability: (0, capability_1.currentCapability)().mode,
                    groups,
                    total: discoverable.length,
                    advertised: advertisedNames.size,
                    hidden: discoverable.length - advertisedNames.size,
                    usage: 'wps_help 传 app 列某应用目录（默认每页 30 条，offset/limit 翻页）；传 query 搜索（默认前 8 条，limit 可放大；app 与 query 可组合，只在该应用里搜）；传 tool 取完整参数 schema；已广告工具直接调用，未广告工具用 wps_call {tool,args} 执行',
                });
            }
            let pool = discoverable;
            if (app) {
                // 用分组口径（与概览的 groups 一致）而不是名字前缀：convert / builtin 没有
                // wps_<app>_ 前缀，以前 app:"builtin" 匹配 0 条、app:"convert" 也查不到。
                // convert_* now belongs to the common family (so app:"common" finds it), while the
                // legacy app:"convert" filter still returns only those two tools.
                if (app === 'convert')
                    pool = pool.filter((tool) => /^wps_convert_/.test(tool.name));
                else
                    pool = pool.filter((tool) => appOf(tool.name) === app);
            }
            let scored = pool.map((tool) => ({ tool, score: 0 }));
            if (query) {
                // Free-text search with synonym expansion: "题注/更新域/母版" do not appear in any
                // tool name, so score the expanded terms too; the original bigram path still runs.
                const tokens = (0, toolset_1.tokenizeHelpQuery)(query);
                scored = scored
                    .map((entry) => ({
                    ...entry,
                    score: (0, toolset_1.scoreToolHelpMatchExpanded)(entry.tool.name, entry.tool.description || '', query, tokens),
                }))
                    .filter((entry) => entry.score > 0);
            }
            // 相关度优先；同分时（2026-12-20 审计 P1-10）不再 hidden-first：先已广告工具（避免泛查询里
            // 隐藏工具靠字母序压过直达工具），再是工具名含查询词根、短名、字母序。隐藏工具只在相关度
            // 更高或同分且更匹配时排前（如「母版」「题注」这类直达工具本来就在隐藏面）。
            const rootTerms = (0, toolset_1.helpQueryNameRoots)(query);
            scored.sort((a, b) => {
                if (b.score !== a.score)
                    return b.score - a.score;
                const aAdv = advertisedNames.has(a.tool.name) ? 1 : 0;
                const bAdv = advertisedNames.has(b.tool.name) ? 1 : 0;
                if (aAdv !== bAdv)
                    return bAdv - aAdv;
                const aRoot = (0, toolset_1.helpNameMatchesQueryRoot)(a.tool.name, rootTerms) ? 1 : 0;
                const bRoot = (0, toolset_1.helpNameMatchesQueryRoot)(b.tool.name, rootTerms) ? 1 : 0;
                if (aRoot !== bRoot)
                    return bRoot - aRoot;
                if (a.tool.name.length !== b.tool.name.length)
                    return a.tool.name.length - b.tool.name.length;
                return a.tool.name.localeCompare(b.tool.name);
            });
            const matched = scored.length;
            if (matched === 0) {
                const empty = {
                    matched: 0,
                    total: 0,
                    offset,
                    limit,
                    shown: 0,
                    returned: 0,
                    truncated: false,
                    nextOffset: null,
                    apps: {},
                    tools: [],
                };
                if (query) {
                    empty.scenarios = (0, toolset_1.matchHelpScenarios)(query);
                    empty.hint =
                        '没有匹配的工具。改试 wps_help {app:"excel"|"word"|"ppt"} 列该应用目录，或 wps_help {tool:"完整工具名"} 取参数 schema。';
                }
                else {
                    empty.hint =
                        '未知应用 ' + JSON.stringify(requestedApp) + '：app 可选 excel / word / ppt / common / builtin（convert 是旧筛选别名，仅列 wps_convert_*）；也可传 query 搜索或 tool 取 schema。';
                }
                return text(empty);
            }
            const page = scored.slice(offset, offset + limit);
            const shown = page.map((entry) => ({
                name: entry.tool.name,
                app: appOf(entry.tool.name),
                advertised: advertisedNames.has(entry.tool.name),
                // 摘要 ≤40 字（被截短必带 `…`）；匹配/排序用的是完整描述，摘要截断不影响排序。
                description: (0, toolset_1.helpSummary)(entry.tool.description, toolset_1.HELP_SUMMARY_MAX),
            }));
            const apps = {};
            for (const entry of page)
                apps[appOf(entry.tool.name)] = (apps[appOf(entry.tool.name)] || 0) + 1;
            const truncated = offset + shown.length < matched;
            const result = {
                matched,
                total: matched,
                offset,
                limit,
                shown: shown.length,
                returned: shown.length,
                truncated,
                nextOffset: truncated ? offset + shown.length : null,
                apps,
                tools: shown,
            };
            if (query) {
                const scenarios = (0, toolset_1.matchHelpScenarios)(query);
                if (scenarios.length)
                    result.scenarios = scenarios;
                if (Object.keys(apps).length > 1) {
                    result.disambiguation = '结果跨多个应用：app 字段标出归属；同名能力（如"保护/公式/排序"）请按当前活动应用选择，勿把 Excel 工具当 Word 工具用。';
                }
            }
            if (truncated) {
                // 下一页提示：query 用 limit 放大或 offset 翻页；app 目录同理。nextOffset 已是下一页起点。
                result.hint =
                    '还有 ' + (matched - offset - shown.length) + ' 条未显示：用 offset=' + (offset + shown.length) +
                        ' 翻页（本页 limit=' + limit + '，上限 ' + toolset_1.HELP_LIMIT_MAX + '；需要更多可显式传更大的 limit）。';
            }
            return text(result);
        });
        // 通用派发
        this.registry.register({
            name: 'wps_call',
            description: '执行任意已注册但未直接广告的 WPS 工具；先用 wps_help 取到工具名与参数。' +
                'readonly 能力模式下内层工具仍按 effect=read 裁决，写类工具会被 CAPABILITY_DENIED 拒绝。',
            inputSchema: {
                type: 'object',
                properties: {
                    tool: { type: 'string', description: '完整工具名，如 wps_ppt_add_animation' },
                    args: { type: 'object', description: '该工具的参数对象' },
                },
                required: ['tool'],
            },
            category: tools_1.ToolCategory.COMMON,
        }, async (args) => {
            const name = typeof args.tool === 'string' ? args.tool.trim() : '';
            if (!name)
                return failure('缺少 tool 参数', 'INVALID_PARAMS');
            if (toolset_1.FACADE_TOOLS.includes(name))
                return failure('门面工具 ' + name + ' 不能通过 wps_call 调用', 'UNSUPPORTED');
            if (!this.registry.hasTool(name)) {
                return failure('未知工具 ' + name + '，请先用 wps_help 查询', 'UNKNOWN_TOOL');
            }
            const inner = args.args && typeof args.args === 'object' ? args.args : {};
            return this.registry.callTool(tool_registry_1.ToolRegistry.createRequest(name, inner));
        });
        // 批量执行
        this.registry.register({
            name: 'wps_batch',
            description: '按顺序批量执行多个 WPS 工具调用，用于跨应用的连续操作；单次最多 50 项。' +
                '默认遇到第一个失败就停止（stopOnError=true），整体返回 status: completed/partial/failed 与逐项结果；' +
                '每项带 code（成功 OK，失败为稳定错误码如 OVERWRITE_EXISTS/TARGET_MISMATCH）；' +
                '整批有 270000ms 的墙钟预算（并受本次调用剩余时限约束），超时/取消后不再派发后续项，' +
                '停止原因见 stoppedBy、未执行数量见 notExecuted；' +
                '整体 success 只表示「批处理本身跑完了」，每一项是否生效看 results[].success。',
            inputSchema: {
                type: 'object',
                properties: {
                    calls: {
                        type: 'array',
                        description: '调用列表，每项为 {tool, args}',
                        items: {
                            type: 'object',
                            properties: {
                                tool: { type: 'string' },
                                args: { type: 'object' },
                            },
                            required: ['tool'],
                        },
                    },
                    stopOnError: {
                        type: 'boolean',
                        description: 'true 时遇到第一个失败就停止后续调用（默认 true）。确有独立步骤要逐项继续时显式传 false。',
                    },
                    maxResultChars: {
                        type: 'number',
                        description: '每项结果最多保留多少字符（默认 2000，范围 200–20000）；超长会标 truncated。',
                    },
                },
                required: ['calls'],
            },
            category: tools_1.ToolCategory.COMMON,
        }, async (args) => {
            const raw = Array.isArray(args.calls) ? args.calls : [];
            if (raw.length === 0)
                return failure('calls 不能为空', 'INVALID_PARAMS');
            if (raw.length > 50)
                return failure('单次批量最多 50 项', 'INVALID_PARAMS');
            const stopOnError = args.stopOnError !== false;
            const requestedMax = typeof args.maxResultChars === 'number' ? Math.floor(args.maxResultChars) : 2000;
            const maxResultChars = Number.isFinite(requestedMax) ? Math.min(20000, Math.max(200, requestedMax)) : 2000;
            const context = (0, request_context_1.getRequestContext)();
            const envBudget = Number(process.env.WPS_OFFICE_BATCH_BUDGET_MS);
            const batchBudgetMs = Number.isFinite(envBudget) && envBudget > 0 ? Math.min(300_000, Math.max(1_000, envBudget)) : 270_000;
            const batchDeadline = Math.min(context.deadlineAt ?? Number.POSITIVE_INFINITY, Date.now() + batchBudgetMs);
            const results = [];
            let succeeded = 0;
            let failedCount = 0;
            let stoppedAt = null;
            let stoppedBy = null;
            for (let index = 0; index < raw.length; index++) {
                if (context.signal?.aborted) {
                    stoppedAt = index;
                    stoppedBy = 'cancelled';
                    break;
                }
                if (Date.now() >= batchDeadline) {
                    stoppedAt = index;
                    stoppedBy = 'timeout';
                    break;
                }
                const item = raw[index];
                const entry = (item || {});
                const tool = typeof entry.tool === 'string' ? entry.tool : '';
                if (!callable(tool)) {
                    failedCount++;
                    // 无效/不可调用（未知工具或门面工具）：沿用旧 error 文案，新增稳定 code 供程序化消费。
                    results.push({ index, tool, success: false, code: 'UNKNOWN_TOOL', error: '无效或不可调用的工具名' });
                    if (stopOnError) {
                        stoppedAt = index;
                        break;
                    }
                    continue;
                }
                const inner = entry.args && typeof entry.args === 'object' ? entry.args : {};
                // Each item inherits the batch deadline, so a slow item cannot overrun the batch budget;
                // its ComHost call uses the tighter of the two deadlines and never dispatches afterwards.
                const outcome = await (0, request_context_1.runWithRequestContext)((0, request_context_1.withDeadline)(batchDeadline), () => this.registry.callTool(tool_registry_1.ToolRegistry.createRequest(tool, inner)));
                const blocks = Array.isArray(outcome.content) ? outcome.content : [];
                const joined = blocks
                    .map((block) => (block && typeof block === 'object' && 'text' in block ? String(block.text || '') : ''))
                    .join('\n');
                // code：成功恒为 'OK'；失败取内层结果的稳定错误码（registry 已兜底赋值；这里再兜一层映射）。
                const itemCode = outcome.success ? 'OK' : (0, result_envelope_1.resultErrorCode)(outcome);
                const record = {
                    index,
                    tool,
                    success: outcome.success,
                    code: itemCode,
                    result: joined.slice(0, maxResultChars),
                };
                if (joined.length > maxResultChars) {
                    record.truncated = true;
                    record.originalChars = joined.length;
                }
                if (outcome.success) {
                    succeeded++;
                }
                else {
                    failedCount++;
                    // 结构化错误**不截断**：截断过的错误没法诊断，而正文才是有长度压力的那部分。
                    if (typeof outcome.error === 'string' && outcome.error)
                        record.error = outcome.error;
                    if (outcome.partial === true)
                        record.partial = true;
                    if (Array.isArray(outcome.shortfalls) && outcome.shortfalls.length)
                        record.shortfalls = outcome.shortfalls;
                    if (stopOnError) {
                        stoppedAt = index;
                        results.push(record);
                        break;
                    }
                }
                results.push(record);
            }
            // 整体状态是显式字段，不靠调用方去推理："批处理跑完了吗、全成了吗"必须一眼能答。
            const status = failedCount === 0 && stoppedBy === null ? 'completed' : succeeded > 0 ? 'partial' : 'failed';
            const notExecuted = Math.max(0, raw.length - results.length);
            return text({
                count: results.length,
                requested: raw.length,
                succeeded,
                failed: failedCount,
                status,
                stopOnError,
                stoppedAt,
                stoppedBy,
                notExecuted,
                results,
            });
        });
        logger.info('Registered facade tools', { tools: toolset_1.FACADE_TOOLS });
    }
    /**
     * 启动服务器
     */
    async start() {
        if (this.isRunning) {
            logger.warn('Server is already running');
            return;
        }
        logger.info('Starting MCP Server...');
        // 注册内置Tools
        this.registerBuiltinTools();
        // 注册门面工具（status / help / call / batch）
        this.registerFacadeTools();
        // 注册Excel、Word、PPT专业Tools - 这才是老王的核心功能
        this.registry.registerAll(tools_2.allTools);
        logger.info(`Registered ${tools_2.allTools.length} professional tools (Excel/Word/PPT)`);
        // 创建stdio传输层
        const transport = new stdio_js_1.StdioServerTransport();
        // 连接传输层
        await this.server.connect(transport);
        this.isRunning = true;
        logger.info('MCP Server started successfully');
    }
    /**
     * 停止服务器
     */
    async stop() {
        if (this.stopping)
            return this.stopping;
        this.stopping = (async () => {
            if (this.isRunning) {
                logger.info('Stopping MCP Server...');
                try {
                    await this.server.close();
                }
                catch (error) {
                    logger.warn('Error closing MCP transport', error);
                }
            }
            // Release the COM host even when the transport never reached "running" (startup failure):
            // it quits only the WPS instances it started and that hold no unsaved work.
            try {
                await com_host_1.comHost.stop();
            }
            catch { /* shutting down anyway */ }
            this.isRunning = false;
            logger.info('MCP Server stopped');
        })();
        try {
            await this.stopping;
        }
        finally {
            this.stopping = null;
        }
    }
    /**
     * 获取服务器状态
     */
    getStatus() {
        return {
            running: this.isRunning,
            toolCount: this.registry.size,
        };
    }
}
exports.WpsMcpServer = WpsMcpServer;
// 导出单例创建函数
const createMcpServer = (config) => {
    return new WpsMcpServer(config);
};
exports.createMcpServer = createMcpServer;
exports.default = WpsMcpServer;
//# sourceMappingURL=mcp-server.js.map