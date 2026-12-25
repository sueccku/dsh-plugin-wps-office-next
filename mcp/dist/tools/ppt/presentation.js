"use strict";
/**
 * Input: 演示文稿管理工具参数
 * Output: 演示文稿操作结果
 * Pos: PPT 演示文稿管理工具实现。一旦我被修改，请更新我的头部注释，并在 docs/FIXES.md 记账。
 *
 * 包含（9 个）：
 * - wps_ppt_create_presentation: 新建空白演示文稿
 * - wps_ppt_open_presentation: 打开指定路径的演示文稿
 * - wps_ppt_close_presentation: 关闭演示文稿
 * - wps_ppt_get_open_presentations: 获取所有已打开的演示文稿列表
 * - wps_ppt_switch_presentation: 切换到指定演示文稿
 * - wps_ppt_copy_slide: 复制幻灯片
 * - wps_ppt_insert_slides_from_file: 从另一个 PPT 文件插入整页幻灯片（保留原格式）
 * - wps_ppt_set_active_target: 锁定后续 PPT 操作的目标演示文稿
 * - wps_ppt_set_slide_theme: 套用主题模板（.thmx / .potx / .pptx）
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.presentationTools = exports.setSlideThemeHandler = exports.setSlideThemeDefinition = exports.setActiveTargetHandler = exports.setActiveTargetDefinition = exports.insertSlidesFromFileHandler = exports.insertSlidesFromFileDefinition = exports.copySlideHandler = exports.copySlideDefinition = exports.switchPresentationHandler = exports.switchPresentationDefinition = exports.getOpenPresentationsHandler = exports.getOpenPresentationsDefinition = exports.closePresentationHandler = exports.closePresentationDefinition = exports.openPresentationHandler = exports.openPresentationDefinition = exports.createPresentationHandler = exports.createPresentationDefinition = void 0;
const uuid_1 = require("uuid");
const tools_1 = require("../../types/tools");
const wps_client_1 = require("../../client/wps-client");
const wps_1 = require("../../types/wps");
/**
 * 新建空白演示文稿
 */
exports.createPresentationDefinition = {
    name: 'wps_ppt_create_presentation',
    description: `新建空白演示文稿。

使用场景：
- "新建一个PPT"
- "创建一个演示文稿"
- "打开一个新的PPT"`,
    category: tools_1.ToolCategory.PRESENTATION,
    inputSchema: {
        type: 'object',
        properties: {},
        required: [],
    },
};
const createPresentationHandler = async (_args) => {
    try {
        const response = await wps_client_1.wpsClient.executeMethod('createPresentation', {}, wps_1.WpsAppType.PRESENTATION);
        // A fresh WPS deck has zero slides and the action reports no name, so the message must not
        // depend on a payload field: it used to print "名称: undefined". Success is what matters.
        if (response.success) {
            return {
                id: (0, uuid_1.v4)(),
                success: true,
                content: [
                    {
                        type: 'text',
                        text: response.data?.slideCount
                            ? `新建演示文稿成功！\n幻灯片数: ${response.data.slideCount}`
                            : '新建演示文稿成功！（新文稿暂无幻灯片，请先 add_slide）',
                    },
                ],
            };
        }
        else {
            return {
                id: (0, uuid_1.v4)(),
                success: false,
                content: [{ type: 'text', text: `新建演示文稿失败: ${response.error}` }],
                error: response.error,
            };
        }
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return {
            id: (0, uuid_1.v4)(),
            success: false,
            content: [{ type: 'text', text: `新建演示文稿出错: ${errMsg}` }],
            error: errMsg,
        };
    }
};
exports.createPresentationHandler = createPresentationHandler;
/**
 * 打开指定路径的演示文稿
 */
exports.openPresentationDefinition = {
    name: 'wps_ppt_open_presentation',
    description: `打开指定路径的演示文稿文件。默认以只读打开（readOnly=true），防止读来源稿时误改原件；要编辑时显式传 readOnly:false。

支持的文件格式：
- .pptx: PowerPoint 演示文稿
- .ppt: 旧版 PowerPoint 格式
- .dps: WPS 演示格式

使用场景：
- "打开桌面上的演示文稿"
- "打开这个PPT文件"`,
    category: tools_1.ToolCategory.PRESENTATION,
    inputSchema: {
        type: 'object',
        properties: {
            path: {
                type: 'string',
                description: '演示文稿文件的完整路径',
            },
            readOnly: {
                type: 'boolean',
                description: '以只读方式打开（默认 true，安全默认）；要保存改动必须显式传 false。',
            },
        },
        required: ['path'],
    },
};
const openPresentationHandler = async (args) => {
    const { path, readOnly } = args;
    try {
        // 桥读的就是 path（FIXES 77 把公开名对齐到桥键），不再重复发送旧别名。
        const response = await wps_client_1.wpsClient.executeMethod('openPresentation', { path, readOnly: readOnly === undefined ? true : readOnly }, wps_1.WpsAppType.PRESENTATION);
        if (response.success && response.data) {
            return {
                id: (0, uuid_1.v4)(),
                success: true,
                content: [
                    {
                        type: 'text',
                        text: `演示文稿打开成功！\n名称: ${response.data.name}\n路径: ${response.data.path}\n` +
                            (readOnly === false
                                ? '生效模式：可写（readOnly:false）'
                                : '生效模式：只读（默认；要保存需 readOnly:false 重开或 save_as）'),
                    },
                ],
            };
        }
        else {
            return {
                id: (0, uuid_1.v4)(),
                success: false,
                content: [{ type: 'text', text: `打开演示文稿失败: ${response.error}` }],
                error: response.error,
            };
        }
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return {
            id: (0, uuid_1.v4)(),
            success: false,
            content: [{ type: 'text', text: `打开演示文稿出错: ${errMsg}` }],
            error: errMsg,
        };
    }
};
exports.openPresentationHandler = openPresentationHandler;
/**
 * 关闭演示文稿
 */
exports.closePresentationDefinition = {
    name: 'wps_ppt_close_presentation',
    description: `关闭演示文稿。可指定文稿名称，不指定则关闭当前活动文稿。默认不保存（save=false），避免批量收尾时回写源稿；要保存改动必须显式传 save:true。

使用场景：
- "关闭这个PPT"
- "关闭演示文稿不保存"
- "关闭指定的PPT"`,
    category: tools_1.ToolCategory.PRESENTATION,
    inputSchema: {
        type: 'object',
        properties: {
            name: {
                type: 'string',
                description: '要关闭的演示文稿名称，不填则关闭当前活动文稿',
            },
            save: {
                type: 'boolean',
                description: '关闭前是否保存，默认 false；要保存改动必须显式传 true',
            },
        },
        required: [],
    },
};
const closePresentationHandler = async (args) => {
    const { name, save } = args;
    try {
        const response = await wps_client_1.wpsClient.executeMethod('closePresentation', {
            name,
            save: save === true,
        }, wps_1.WpsAppType.PRESENTATION);
        if (response.success) {
            const closed = response.data?.closed ?? name ?? '(当前演示文稿)';
            const saveStatus = response.data?.saved ? '已保存' : '未保存';
            const warnNote = response.data?.warning ? `\n注意: ${response.data.warning}` : '';
            return {
                id: (0, uuid_1.v4)(),
                success: true,
                content: [
                    {
                        type: 'text',
                        text: `演示文稿已关闭！\n名称: ${closed}\n保存状态: ${saveStatus}${warnNote}`,
                    },
                ],
            };
        }
        else {
            return {
                id: (0, uuid_1.v4)(),
                success: false,
                content: [{ type: 'text', text: `关闭演示文稿失败: ${response.error}` }],
                error: response.error,
            };
        }
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return {
            id: (0, uuid_1.v4)(),
            success: false,
            content: [{ type: 'text', text: `关闭演示文稿出错: ${errMsg}` }],
            error: errMsg,
        };
    }
};
exports.closePresentationHandler = closePresentationHandler;
/**
 * 获取所有已打开的演示文稿列表
 */
exports.getOpenPresentationsDefinition = {
    name: 'wps_ppt_get_open_presentations',
    description: `获取当前所有已打开的演示文稿列表。

使用场景：
- "有哪些PPT打开着"
- "列出所有演示文稿"
- "查看打开的PPT"`,
    category: tools_1.ToolCategory.PRESENTATION,
    inputSchema: {
        type: 'object',
        properties: {},
        required: [],
    },
};
const getOpenPresentationsHandler = async (_args) => {
    try {
        const response = await wps_client_1.wpsClient.executeMethod('getOpenPresentations', {}, wps_1.WpsAppType.PRESENTATION);
        if (response.success && response.data) {
            const { presentations, count } = response.data;
            if (count === 0) {
                return {
                    id: (0, uuid_1.v4)(),
                    success: true,
                    content: [{ type: 'text', text: '当前没有打开的演示文稿。' }],
                };
            }
            let output = `当前打开 ${count} 个演示文稿：\n\n`;
            presentations.forEach((p, i) => {
                const activeTag = p.isActive ? ' [当前活动]' : '';
                output += `${i + 1}. ${p.name}${activeTag}\n`;
                output += `   路径: ${p.path}\n`;
                output += `   页数: ${p.slideCount}\n`;
            });
            return {
                id: (0, uuid_1.v4)(),
                success: true,
                content: [{ type: 'text', text: output }],
            };
        }
        else {
            return {
                id: (0, uuid_1.v4)(),
                success: false,
                content: [{ type: 'text', text: `获取演示文稿列表失败: ${response.error}` }],
                error: response.error,
            };
        }
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return {
            id: (0, uuid_1.v4)(),
            success: false,
            content: [{ type: 'text', text: `获取演示文稿列表出错: ${errMsg}` }],
            error: errMsg,
        };
    }
};
exports.getOpenPresentationsHandler = getOpenPresentationsHandler;
/**
 * 切换到指定演示文稿
 */
exports.switchPresentationDefinition = {
    name: 'wps_ppt_switch_presentation',
    description: `切换到指定名称的演示文稿。

使用场景：
- "切换到另一个PPT"
- "打开那个叫xxx的演示文稿"
- "切换演示文稿"`,
    category: tools_1.ToolCategory.PRESENTATION,
    inputSchema: {
        type: 'object',
        properties: {
            name: {
                type: 'string',
                description: '要切换到的演示文稿名称',
            },
        },
        required: ['name'],
    },
};
const switchPresentationHandler = async (args) => {
    const { name } = args;
    try {
        const response = await wps_client_1.wpsClient.executeMethod('switchPresentation', { name }, wps_1.WpsAppType.PRESENTATION);
        if (response.success && response.data) {
            return {
                id: (0, uuid_1.v4)(),
                success: true,
                content: [
                    {
                        type: 'text',
                        text: `已切换到演示文稿: ${response.data.name}`,
                    },
                ],
            };
        }
        else {
            return {
                id: (0, uuid_1.v4)(),
                success: false,
                content: [{ type: 'text', text: `切换演示文稿失败: ${response.error}` }],
                error: response.error,
            };
        }
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return {
            id: (0, uuid_1.v4)(),
            success: false,
            content: [{ type: 'text', text: `切换演示文稿出错: ${errMsg}` }],
            error: errMsg,
        };
    }
};
exports.switchPresentationHandler = switchPresentationHandler;
exports.copySlideDefinition = {
    name: 'wps_ppt_copy_slide',
    description: `复制幻灯片到指定位置。

使用场景：
- "复制第2页幻灯片"
- "把这页复制到第5页后面"
- "克隆当前幻灯片"`,
    category: tools_1.ToolCategory.PRESENTATION,
    inputSchema: {
        type: 'object',
        properties: {
            slideIndex: {
                type: 'number',
                description: '要复制的幻灯片索引（从1开始）',
            },
            targetIndex: {
                type: 'number',
                description: '目标位置索引（从1开始），不填则在原位置后插入',
            },
        },
        required: ['slideIndex'],
    },
};
const copySlideHandler = async (args) => {
    const { slideIndex, targetIndex } = args;
    try {
        const response = await wps_client_1.wpsClient.executeMethod('duplicateSlide', { slideIndex, targetIndex }, wps_1.WpsAppType.PRESENTATION);
        if (response.success && response.data) {
            return {
                id: (0, uuid_1.v4)(),
                success: true,
                content: [
                    {
                        type: 'text',
                        text: `幻灯片已复制！\n源页: 第${slideIndex}页\n新页位置: 第${response.data.newIndex}页`,
                    },
                ],
            };
        }
        else {
            return {
                id: (0, uuid_1.v4)(),
                success: false,
                content: [{ type: 'text', text: `复制幻灯片失败: ${response.error}` }],
                error: response.error,
            };
        }
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return {
            id: (0, uuid_1.v4)(),
            success: false,
            content: [{ type: 'text', text: `复制幻灯片出错: ${errMsg}` }],
            error: errMsg,
        };
    }
};
exports.copySlideHandler = copySlideHandler;
/**
 * 从其它演示文稿导入整页幻灯片（跨PPT整合，保留来源格式）
 */
exports.insertSlidesFromFileDefinition = {
    name: 'wps_ppt_insert_slides_from_file',
    description: `从另一个 PPT 文件把整页幻灯片插入到【当前活动演示文稿】，并保留来源幻灯片的原始格式（字体/配色/版式/图片）。用于把多个 PPT 整合成一个。

使用场景：
- "把可行性报告.pptx 的第3到5页插到当前PPT第10页后面"
- "整合多个PPT：把另一个演示文稿的所有幻灯片合并进来"
- "从某个PPT复制整页过来，保持原样式"

说明：
- 先用 wps_ppt_switch_presentation 切换到【目标/接收页】演示文稿，再调用本工具
- afterIndex 表示插入到第几页之后（0=插到最前，不填=追加到末尾）
- slideStart/slideEnd 指定只导入来源文件的某段页码范围，不填则导入全部
- 底层调用 WPS COM Slides.InsertFromFile，原样保留来源格式，避免AI重排导致的版式失真`,
    category: tools_1.ToolCategory.PRESENTATION,
    inputSchema: {
        type: 'object',
        properties: {
            path: {
                type: 'string',
                description: '来源 PPT 文件的完整路径',
            },
            afterIndex: {
                type: 'number',
                description: '插入到当前演示文稿第几页之后（0=最前，不填=末尾追加）',
            },
            slideStart: {
                type: 'number',
                description: '来源文件起始页码（从1开始，可选）',
            },
            slideEnd: {
                type: 'number',
                description: '来源文件结束页码（可选，与slideStart配合）',
            },
        },
        required: ['path'],
    },
};
const insertSlidesFromFileHandler = async (args) => {
    const { path, afterIndex, slideStart, slideEnd } = args;
    try {
        const response = await wps_client_1.wpsClient.executeMethod('insertSlidesFromFile', { path, afterIndex, slideStart, slideEnd }, wps_1.WpsAppType.PRESENTATION);
        if (response.success && response.data) {
            return {
                id: (0, uuid_1.v4)(),
                success: true,
                content: [
                    {
                        type: 'text',
                        text: `已从来源文件导入 ${response.data.inserted} 页幻灯片（保留来源格式）！\n来源: ${path}\n插入位置: 第 ${response.data.afterIndex} 页之后\n当前演示文稿总页数: ${response.data.totalSlides}`,
                    },
                ],
            };
        }
        else {
            return {
                id: (0, uuid_1.v4)(),
                success: false,
                content: [{ type: 'text', text: `导入幻灯片失败: ${response.error}` }],
                error: response.error,
            };
        }
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return {
            id: (0, uuid_1.v4)(),
            success: false,
            content: [{ type: 'text', text: `导入幻灯片出错: ${errMsg}` }],
            error: errMsg,
        };
    }
};
exports.insertSlidesFromFileHandler = insertSlidesFromFileHandler;
/**
 * 锁定后续所有 PPT 操作的目标演示文稿（避免多文稿打开时活动文稿漂移改错文件）
 */
exports.setActiveTargetDefinition = {
    name: 'wps_ppt_set_active_target',
    description: `锁定后续所有 PPT 操作的【目标演示文稿】（按文件名）。锁定后，本服务器会给所有演示类调用自动注入该文稿名，底层精确定位，**彻底避免同时打开多个 PPT 时"活动文稿漂移"导致改错文件**。

使用场景：
- 批量改某个 PPT 前先锁定："把目标锁定为 关节模组申报PPT-生成版.pptx"
- 传 clear=true 或留空 name 取消锁定，恢复使用当前活动文稿

强烈建议：在对一个特定 PPT 做成批增改前，先调用本工具锁定它。`,
    category: tools_1.ToolCategory.PRESENTATION,
    inputSchema: {
        type: 'object',
        properties: {
            name: {
                type: 'string',
                description: '目标演示文稿文件名（如 关节模组申报PPT-生成版.pptx）；留空或 clear=true 则取消锁定',
            },
            clear: {
                type: 'boolean',
                description: '为 true 时清除锁定，恢复使用当前活动文稿',
            },
        },
        required: [],
    },
};
const setActiveTargetHandler = async (args) => {
    const { name, clear } = args;
    if (clear || !name) {
        (0, wps_client_1.setPptTarget)(undefined);
        // 手工锁定与自动绑定是同一份会话目标：取消锁定时把 ppt 绑定一起清掉，
        // 否则写前守卫仍会按旧绑定拦截“当前活动文稿”。
        (0, wps_client_1.setTargetBinding)('ppt', undefined);
        return {
            id: (0, uuid_1.v4)(),
            success: true,
            content: [{ type: 'text', text: '已取消目标文稿锁定，后续 PPT 操作使用当前活动文稿。' }],
        };
    }
    try {
        const resp = await wps_client_1.wpsClient.executeMethod('getOpenPresentations', {});
        const names = resp.success && resp.data ? resp.data.presentations.map((x) => x.name) : [];
        const matched = names.includes(name);
        (0, wps_client_1.setPptTarget)(name);
        // 记录锁定（即使没校验通过也照记，见下方 FIXES 88 说明）并同步进会话级目标绑定：
        // 之后活动文稿不是它时，宿主会回 TARGET_MISMATCH 并提示先 switch 到目标。
        (0, wps_client_1.setTargetBinding)('ppt', name);
        if (!matched) {
            // FIXES 88（L9）：名字对不上以前也回 success:true（只在正文里挂个 ⚠️），调用方看不见。
            // 锁已经按名字记下了 —— 文件可能稍后才打开 —— 但"没校验通过"这件事必须如实报成失败。
            return {
                id: (0, uuid_1.v4)(),
                success: false,
                error: `没有找到名为「${name}」的已打开演示文稿`,
                content: [
                    {
                        type: 'text',
                        text: `未找到名为「${name}」的已打开演示文稿。已打开：${names.join(' / ') || '(无)'}\n` +
                            `已按该名字记录锁定（文件稍后打开也能生效），但**校验未通过**：后续 PPT 操作可能报「未找到目标文稿」。\n` +
                            '下一步：用 wps_ppt_get_open_presentations 核对文件名（含扩展名），或先打开目标文稿再锁定。',
                    },
                ],
            };
        }
        return {
            id: (0, uuid_1.v4)(),
            success: true,
            content: [
                {
                    type: 'text',
                    text: `已锁定目标演示文稿：${name}\n后续所有 PPT 操作都会定位到该文稿（不受活动窗口切换影响）。`,
                },
            ],
        };
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        (0, wps_client_1.setPptTarget)(name);
        (0, wps_client_1.setTargetBinding)('ppt', name);
        // FIXES 88（L9）：校验失败不再伪装成成功。锁照记（名字仍会被注入后续调用），但结论是"未校验通过"。
        return {
            id: (0, uuid_1.v4)(),
            success: false,
            error: errMsg,
            content: [
                {
                    type: 'text',
                    text: `已按「${name}」记录锁定，但**打开列表校验失败**：${errMsg}\n` +
                        '下一步：先用 wps_ppt_get_open_presentations 确认能读到打开列表（可能需要先打开一个演示文稿），再重新锁定。',
                },
            ],
        };
    }
};
exports.setActiveTargetHandler = setActiveTargetHandler;
/**
 * 应用演示文稿主题（模板文件）
 */
exports.setSlideThemeDefinition = {
    name: 'wps_ppt_set_slide_theme',
    description: `把演示文稿套用为指定的主题模板（.thmx / .potx / .pptx）。

使用场景：
- "换成这套主题" / "套用这个模板"
- 按公司模板统一整套演示的字体与配色

注意：theme 必须是**磁盘上存在的模板文件路径**，不是"商务/简约"这类名称；
按名称换肤请改用配色、母版与形状样式类工具逐个调整。`,
    category: tools_1.ToolCategory.PRESENTATION,
    inputSchema: {
        type: 'object',
        properties: {
            theme: { type: 'string', description: '模板文件路径（.thmx / .potx / .pptx），必须存在' },
            presentationName: { type: 'string', description: '目标演示文稿名称；不填则用当前活动文稿' },
        },
        required: ['theme'],
    },
};
const setSlideThemeHandler = async (args) => {
    const theme = typeof args.theme === 'string' ? args.theme.trim() : '';
    const presentationName = typeof args.presentationName === 'string' ? args.presentationName : undefined;
    if (!theme) {
        return { id: (0, uuid_1.v4)(), success: false, content: [{ type: 'text', text: 'theme 不能为空：需要一个存在的模板文件路径' }], error: 'theme 为空' };
    }
    try {
        const response = await wps_client_1.wpsClient.executeMethod('setSlideTheme', { theme, presentationName }, wps_1.WpsAppType.PRESENTATION);
        if (response.success) {
            return {
                id: (0, uuid_1.v4)(),
                success: true,
                content: [{ type: 'text', text: `主题已应用: ${response.data && response.data.applied ? response.data.applied : theme}` }],
            };
        }
        return { id: (0, uuid_1.v4)(), success: false, content: [{ type: 'text', text: `应用主题失败: ${response.error}` }], error: response.error };
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return { id: (0, uuid_1.v4)(), success: false, content: [{ type: 'text', text: `应用主题出错: ${errMsg}` }], error: errMsg };
    }
};
exports.setSlideThemeHandler = setSlideThemeHandler;
/**
 * 导出所有演示文稿管理相关的Tools
 */
exports.presentationTools = [
    { definition: exports.createPresentationDefinition, handler: exports.createPresentationHandler },
    { definition: exports.openPresentationDefinition, handler: exports.openPresentationHandler },
    { definition: exports.closePresentationDefinition, handler: exports.closePresentationHandler },
    { definition: exports.getOpenPresentationsDefinition, handler: exports.getOpenPresentationsHandler },
    { definition: exports.switchPresentationDefinition, handler: exports.switchPresentationHandler },
    { definition: exports.copySlideDefinition, handler: exports.copySlideHandler },
    { definition: exports.insertSlidesFromFileDefinition, handler: exports.insertSlidesFromFileHandler },
    { definition: exports.setActiveTargetDefinition, handler: exports.setActiveTargetHandler },
    { definition: exports.setSlideThemeDefinition, handler: exports.setSlideThemeHandler },
];
exports.default = exports.presentationTools;
//# sourceMappingURL=presentation.js.map