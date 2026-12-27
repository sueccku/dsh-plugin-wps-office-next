"use strict";
/**
 * Input: 通用操作工具参数
 * Output: 操作结果
 * Pos: 通用操作工具实现。一旦我被修改，请更新我的头部注释，并在 docs/FIXES.md 记账。
 * 通用操作Tools - 保存/连接检测/文本选取等基础模块
 *
 * 包含：
 * - wps_common_save: 保存当前文档
 * - wps_common_save_as: 另存为
 * - wps_common_ping: 检测WPS连接
 * - wps_common_wire_check: 检查通信线路
 * - wps_common_get_app_info: 获取WPS应用信息
 * - wps_common_get_selected_text: 获取选中文本
 * - wps_common_set_selected_text: 替换选中文本
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.generalTools = exports.setSelectedTextHandler = exports.setSelectedTextDefinition = exports.getSelectedTextHandler = exports.getSelectedTextDefinition = exports.getAppInfoHandler = exports.getAppInfoDefinition = exports.wireCheckHandler = exports.wireCheckDefinition = exports.pingHandler = exports.pingDefinition = exports.saveAsHandler = exports.saveAsDefinition = exports.saveHandler = exports.saveDefinition = void 0;
const tools_1 = require("../../types/tools");
const wps_client_1 = require("../../client/wps-client");
/** 桥/结果里的应用键（excel/word/ppt）对应的中文名。 */
const APP_KIND_LABELS = { excel: '表格', word: '文字', ppt: '演示' };
// ============================================================
// 1. wps_common_save - 保存当前文档
// ============================================================
exports.saveDefinition = {
    name: 'wps_common_save',
    description: `保存当前文档。建议显式传 appType（word/excel/ppt）；不传时若会话只有一个应用绑定就保存该应用，多个绑定会拒绝并要求显式指定，没有绑定时才按桥的 Excel→Word→PPT 顺序。`,
    category: tools_1.ToolCategory.COMMON,
    inputSchema: {
        type: 'object',
        properties: {
            appType: { type: 'string', enum: ['word', 'excel', 'ppt'], description: '指定保存哪个应用；多应用或已有多个绑定时必填，避免存错活动对象' },
        },
        required: [],
    },
};
const saveHandler = async (args) => {
    try {
        const response = await wps_client_1.wpsClient.executeMethod('save', { appType: args.appType });
        if (response.success) {
            const data = response.data || {};
            // 成功文案必须回报「实际保存到的应用 + 文件」：不传 appType 时桥按 Excel→Word→PPT 取第一个，
            // 存错应用而只回一句“保存成功”是审计 P1-5 的假成功来源。
            const actualApp = data.app || response.app || '';
            const appLabel = actualApp ? `${APP_KIND_LABELS[actualApp] || actualApp}（${actualApp}）` : '';
            const lines = ['文档保存成功！'];
            if (appLabel)
                lines.push(`实际保存的应用: ${appLabel}`);
            if (data.name)
                lines.push(`文件名: ${data.name}`);
            if (data.path)
                lines.push(`路径: ${data.path}`);
            if (data.message)
                lines.push(data.message);
            if (!args.appType) {
                lines.push('提醒: 本次未指定 appType；多应用同时打开时请显式传 appType（word/excel/ppt），以免保存到非预期应用。');
            }
            return {
                id: '',
                success: true,
                content: [
                    { type: 'text', text: lines.join('\n') },
                ],
            };
        }
        else {
            return {
                id: '',
                success: false,
                content: [{ type: 'text', text: `保存失败: ${response.error}` }],
                error: response.error,
            };
        }
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return {
            id: '',
            success: false,
            content: [{ type: 'text', text: `保存出错: ${errMsg}` }],
            error: errMsg,
        };
    }
};
exports.saveHandler = saveHandler;
// ============================================================
// 2. wps_common_save_as - 另存为
// ============================================================
exports.saveAsDefinition = {
    name: 'wps_common_save_as',
    description: `将当前文档另存为指定路径和格式。默认会创建不存在的输出目录（createDirs=true），避免"目录不存在"直接失败。

输出覆盖保护：目标文件已存在时默认拒绝（不会替换已有文件）；确认要覆盖才传 overwrite:true。
应用选择：传 appType（word/excel/ppt）指定保存哪个应用；不传时按 outputPath 扩展名推断（常见 Office 扩展名），无法推断（如 .html/.pdf）时若会话只有一个绑定则用该绑定，有多个绑定会拒绝并要求显式传 appType。目标守卫会核对绑定应用的活动对象，避免把另一份文件存到该路径。

使用场景：
- "另存为到桌面"
- "换个名字保存"
- "保存一份副本到指定位置"

特点：
- 支持指定完整文件路径
- 可选指定保存格式
- 可自动创建输出目录（createDirs，默认 true）
- 结果回报实际保存的应用、输出路径，以及是否覆盖了已有文件（overwritten）`,
    category: tools_1.ToolCategory.COMMON,
    inputSchema: {
        type: 'object',
        properties: {
            outputPath: {
                type: 'string',
                description: '目标文件完整路径，包含文件名和扩展名',
            },
            format: {
                type: 'string',
                description: '保存格式（可选），如 docx, xlsx, pptx 等',
            },
            createDirs: {
                type: 'boolean',
                description: '输出目录不存在时是否自动创建，默认 true；传 false 则要求目录已存在（目录不存在时报错并提示）',
            },
            appType: {
                type: 'string',
                enum: ['word', 'excel', 'ppt'],
                description: '指定保存哪个应用（word/excel/ppt）；不传则按 outputPath 扩展名推断，无法推断且存在多个绑定时必须显式指定',
            },
            overwrite: {
                type: 'boolean',
                description: '目标文件已存在时默认拒绝；确认覆盖才传 true（默认 false）',
            },
        },
        required: ['outputPath'],
    },
};
const saveAsHandler = async (args) => {
    const { outputPath, format, createDirs, appType, overwrite } = args;
    if (!outputPath || outputPath.trim() === '') {
        return {
            id: '',
            success: false,
            content: [{ type: 'text', text: '文件路径不能为空，请指定保存路径' }],
            error: '文件路径为空',
        };
    }
    try {
        // The bridge reads "outputPath" for saveAs. Sending outputPath and outputPath as well was a bet that
        // one of them would be read, and the two that were not were silently discarded.
        // overwrite 用 === true 归一成真布尔：默认 false（不覆盖已有文件），只有显式确认才放行。
        const normalizedFormat = format ? format.toLowerCase().replace(/^\./, '') : undefined;
        const params = {
            outputPath: outputPath,
            format: normalizedFormat,
            createDirs: createDirs === undefined ? true : createDirs,
            appType: appType,
            overwrite: overwrite === true,
        };
        const response = await wps_client_1.wpsClient.executeMethod('saveAs', params);
        if (response.success && response.data) {
            const data = response.data;
            const savedPath = data.path || data.outputPath || outputPath;
            const savedApp = data.app || data.appType || appType || '';
            const appLabel = savedApp ? `${APP_KIND_LABELS[savedApp] || savedApp}（${savedApp}）` : '';
            const lines = ['另存为成功！'];
            if (appLabel)
                lines.push(`实际保存的应用: ${appLabel}`);
            lines.push(`输出路径: ${savedPath}`);
            if (data.overwritten)
                lines.push('提示: 已覆盖原已存在的目标文件（按 overwrite:true 确认覆盖）。');
            return {
                id: '',
                success: true,
                content: [
                    {
                        type: 'text',
                        text: lines.join('\n'),
                    },
                ],
            };
        }
        else {
            return {
                id: '',
                success: false,
                content: [{ type: 'text', text: `另存为失败: ${response.error}` }],
                error: response.error,
            };
        }
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return {
            id: '',
            success: false,
            content: [{ type: 'text', text: `另存为出错: ${errMsg}` }],
            error: errMsg,
        };
    }
};
exports.saveAsHandler = saveAsHandler;
// ============================================================
// 3. wps_common_ping - 检测WPS连接
// ============================================================
exports.pingDefinition = {
    name: 'wps_common_ping',
    description: `检测 MCP 服务到常驻 COM 宿主的通信（只测宿主往返，不读写 WPS，也不启动 WPS）。

使用场景：
- "MCP 宿主还在吗"
- "测试桥接往返是否正常"

特点：
- 快速、无副作用；不证明 WPS 已启动或能响应（那需要 wps_status 或 get_app_info）`,
    category: tools_1.ToolCategory.COMMON,
    inputSchema: {
        type: 'object',
        properties: {},
        required: [],
    },
};
const pingHandler = async (_args) => {
    try {
        const response = await wps_client_1.wpsClient.executeMethod('ping', {});
        if (response.success) {
            return {
                id: '',
                success: true,
                content: [
                    { type: 'text', text: `WPS连接正常！${response.data?.message || 'pong'}` },
                ],
            };
        }
        else {
            return {
                id: '',
                success: false,
                content: [{ type: 'text', text: `WPS连接失败: ${response.error}` }],
                error: response.error,
            };
        }
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return {
            id: '',
            success: false,
            content: [{ type: 'text', text: `WPS连接检测出错: ${errMsg}` }],
            error: errMsg,
        };
    }
};
exports.pingHandler = pingHandler;
// ============================================================
// 4. wps_common_wire_check - 检查通信线路
// ============================================================
exports.wireCheckDefinition = {
    name: 'wps_common_wire_check',
    description: `检查 MCP 服务与常驻 COM 宿主的桥接往返（不读写 WPS，不启动 WPS）。

使用场景：
- "检查 MCP 宿主往返"
- "诊断桥接通信问题"

特点：
- 返回桥接固定响应；不检查 WPS 文档是否可操作`,
    category: tools_1.ToolCategory.COMMON,
    inputSchema: {
        type: 'object',
        properties: {},
        required: [],
    },
};
const wireCheckHandler = async (_args) => {
    try {
        const response = await wps_client_1.wpsClient.executeMethod('wireCheck', {});
        if (response.success && response.data) {
            const data = response.data;
            let info = '通信线路正常！';
            if (data.latency !== undefined) {
                info += `\n延迟: ${data.latency}ms`;
            }
            if (data.protocol) {
                info += `\n协议: ${data.protocol}`;
            }
            if (data.message) {
                info += `\n${data.message}`;
            }
            return {
                id: '',
                success: true,
                content: [{ type: 'text', text: info }],
            };
        }
        else {
            return {
                id: '',
                success: false,
                content: [{ type: 'text', text: `通信线路检查失败: ${response.error}` }],
                error: response.error,
            };
        }
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return {
            id: '',
            success: false,
            content: [{ type: 'text', text: `通信线路检查出错: ${errMsg}` }],
            error: errMsg,
        };
    }
};
exports.wireCheckHandler = wireCheckHandler;
// ============================================================
// 5. wps_common_get_app_info - 获取WPS应用信息
// ============================================================
exports.getAppInfoDefinition = {
    name: 'wps_common_get_app_info',
    description: `获取当前 WPS 应用的基本信息。

使用场景：
- "WPS是什么版本"
- "查看WPS信息"
- "WPS 窗口是不是真的能看见"
- "获取应用状态"

特点：
- 返回应用类型与名称（表格 / 文字 / 演示）
- 返回版本：「版本」是 Office 兼容值；「文件版本」才是 exe 的真实版本，版本下限比的是它
- 返回当前是否有选区，以及主窗口是否可见
- 只报告已经存在的实例，不会为了取信息而启动 WPS`,
    category: tools_1.ToolCategory.COMMON,
    inputSchema: {
        type: 'object',
        properties: {},
        required: [],
    },
};
// 桥返回哪几个字段，这里就报哪几个（mcp/scripts/wps-com.ps1 的 getAppInfo 分支）—— FIXES 105。
// 此前 handler 只读 version/build，另外声明了 platform/activeDocument/message 三个**桥从不返回**的
// 字段：那三行永远不会打印，而 appType/appName/hasSelection/fileVersion/visible 被整段丢掉
// （同一类缺陷的另一次发作见 FIXES 101）。读不到就整行不打印，不编默认值。
const getAppInfoHandler = async (_args) => {
    try {
        const response = await wps_client_1.wpsClient.executeMethod('getAppInfo', {});
        if (response.success && response.data) {
            const data = response.data;
            const lines = ['WPS应用信息：'];
            const kind = data.appType ? APP_KIND_LABELS[data.appType] || data.appType : '';
            if (data.appName || kind)
                lines.push(`应用: ${data.appName || '(名字读不到)'}${kind ? '（' + kind + '）' : ''}`);
            if (data.version)
                lines.push(`版本: ${data.version}（Office 兼容值，真实版本看下面一行）`);
            if (data.fileVersion)
                lines.push(`文件版本: ${data.fileVersion}（exe 的真实版本，版本下限比的是它）`);
            if (data.build)
                lines.push(`构建号: ${data.build}`);
            if (typeof data.hasSelection === 'boolean')
                lines.push(`当前选区: ${data.hasSelection ? '有' : '无'}`);
            if (typeof data.visible === 'boolean')
                lines.push(`主窗口可见: ${data.visible ? '是' : '否（实例在运行，但桌面上看不到它）'}`);
            return {
                id: '',
                success: true,
                content: [{ type: 'text', text: lines.join('\n') }],
            };
        }
        else {
            return {
                id: '',
                success: false,
                content: [{ type: 'text', text: `获取应用信息失败: ${response.error}` }],
                error: response.error,
            };
        }
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return {
            id: '',
            success: false,
            content: [{ type: 'text', text: `获取应用信息出错: ${errMsg}` }],
            error: errMsg,
        };
    }
};
exports.getAppInfoHandler = getAppInfoHandler;
// ============================================================
// 6. wps_common_get_selected_text - 获取选中文本
// ============================================================
exports.getSelectedTextDefinition = {
    name: 'wps_common_get_selected_text',
    description: `获取当前文档中选中的文本内容。

使用场景：
- "读取我选中的内容"
- "获取当前选区的文字"
- "看看我选了什么"

特点：
- 返回当前选区的纯文本内容
- 适用于Word、Excel、PPT；多个 WPS 应用同时运行时请用 appType 指定目标，否则会拒绝而不是猜`,
    category: tools_1.ToolCategory.COMMON,
    inputSchema: {
        type: 'object',
        properties: {
            appType: {
                type: 'string',
                enum: ['word', 'excel', 'ppt'],
                description: '选择哪个 WPS 应用（word/excel/ppt）。只运行一个 WPS 应用时可省略；多个同时运行或应用未运行时会明确报错，不会自动启动或改错应用。',
            },
        },
        required: [],
    },
};
const getSelectedTextHandler = async (args) => {
    const appType = typeof args.appType === 'string' ? args.appType : undefined;
    try {
        const response = await wps_client_1.wpsClient.executeMethod('getSelectedText', appType ? { appType } : {});
        if (response.success && response.data) {
            const text = response.data.text;
            if (!text || text.length === 0) {
                return {
                    id: '',
                    success: true,
                    content: [{ type: 'text', text: '当前没有选中任何文本。' }],
                };
            }
            return {
                id: '',
                success: true,
                content: [
                    { type: 'text', text: `选中的文本内容：\n${text}` },
                ],
            };
        }
        else {
            return {
                id: '',
                success: false,
                content: [{ type: 'text', text: `获取选中文本失败: ${response.error}` }],
                error: response.error,
            };
        }
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return {
            id: '',
            success: false,
            content: [{ type: 'text', text: `获取选中文本出错: ${errMsg}` }],
            error: errMsg,
        };
    }
};
exports.getSelectedTextHandler = getSelectedTextHandler;
// ============================================================
// 7. wps_common_set_selected_text - 替换选中文本
// ============================================================
exports.setSelectedTextDefinition = {
    name: 'wps_common_set_selected_text',
    description: `替换当前文档中选中的文本内容。

使用场景：
- "把选中的内容替换成xxx"
- "修改选区的文字"
- "用新内容替换选中部分"

特点：
- 将当前选区的文本替换为指定内容
- 适用于Word、Excel、PPT；多个 WPS 应用同时运行时必须用 appType 指定目标，绝不会猜错应用`,
    category: tools_1.ToolCategory.COMMON,
    inputSchema: {
        type: 'object',
        properties: {
            text: {
                type: 'string',
                description: '要替换为的新文本内容',
            },
            appType: {
                type: 'string',
                enum: ['word', 'excel', 'ppt'],
                description: '选择要替换选区的 WPS 应用（word/excel/ppt）。只运行一个 WPS 应用时可省略；多个同时运行或应用未运行时会明确报错，不会自动启动或改错应用。',
            },
        },
        required: ['text'],
    },
};
const setSelectedTextHandler = async (args) => {
    const { text, appType } = args;
    if (text === undefined || text === null) {
        return {
            id: '',
            success: false,
            content: [{ type: 'text', text: '替换文本不能为空，请指定要替换的内容' }],
            error: '替换文本为空',
        };
    }
    try {
        const response = await wps_client_1.wpsClient.executeMethod('setSelectedText', { text, ...(appType ? { appType } : {}) });
        if (response.success) {
            return {
                id: '',
                success: true,
                content: [
                    { type: 'text', text: `选中文本已替换成功！${response.data?.message || ''}` },
                ],
            };
        }
        else {
            return {
                id: '',
                success: false,
                content: [{ type: 'text', text: `替换选中文本失败: ${response.error}` }],
                error: response.error,
            };
        }
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return {
            id: '',
            success: false,
            content: [{ type: 'text', text: `替换选中文本出错: ${errMsg}` }],
            error: errMsg,
        };
    }
};
exports.setSelectedTextHandler = setSelectedTextHandler;
// ============================================================
// 导出所有通用操作Tools
// ============================================================
exports.generalTools = [
    { definition: exports.saveDefinition, handler: exports.saveHandler },
    { definition: exports.saveAsDefinition, handler: exports.saveAsHandler },
    { definition: exports.pingDefinition, handler: exports.pingHandler },
    { definition: exports.wireCheckDefinition, handler: exports.wireCheckHandler },
    { definition: exports.getAppInfoDefinition, handler: exports.getAppInfoHandler },
    { definition: exports.getSelectedTextDefinition, handler: exports.getSelectedTextHandler },
    { definition: exports.setSelectedTextDefinition, handler: exports.setSelectedTextHandler },
];
exports.default = exports.generalTools;
//# sourceMappingURL=general.js.map