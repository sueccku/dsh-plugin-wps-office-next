"use strict";
/**
 * Input: 转换工具参数
 * Output: 文档转换结果
 * Pos: 通用文档转换工具实现。一旦我被修改，请更新我的头部注释，并在 docs/FIXES.md 记账。
 * 文档转换Tools - 跨应用格式转换模块
 * 负责Word/Excel/PPT文档的格式转换操作
 *
 * 包含：
 * - wps_convert_to_pdf: 转换为PDF格式
 * - wps_convert_format: 格式互转（docx<->doc, xlsx<->xls, pptx<->ppt等）
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.convertTools = exports.convertFormatHandler = exports.convertFormatDefinition = exports.convertToPdfHandler = exports.convertToPdfDefinition = void 0;
const tools_1 = require("../../types/tools");
const wps_client_1 = require("../../client/wps-client");
/** 桥返回的应用键（excel/word/ppt）对应的中文名。 */
const APP_KIND_LABELS = { excel: '表格', word: '文字', ppt: '演示' };
/**
 * 转换为PDF格式
 * 支持Word、Excel、PPT文档一键转PDF
 */
exports.convertToPdfDefinition = {
    name: 'wps_convert_to_pdf',
    description: `将当前文档转换为PDF格式。支持Word、Excel、PPT文档。

使用场景：
- "把这个Word转成PDF"
- "导出PDF给客户看"
- "把表格保存成PDF格式"
- "PPT转PDF方便打印"

特点：
- 自动检测当前打开的文档类型
- 可以指定输出路径，不指定则使用原文件名.pdf
- 保持原文档格式和排版

输出覆盖保护：目标 PDF 已存在时默认拒绝（包括不指定 outputPath 时派生出的同名 .pdf）；确认覆盖才传 overwrite:true。`,
    category: tools_1.ToolCategory.COMMON,
    inputSchema: {
        type: 'object',
        properties: {
            outputPath: {
                type: 'string',
                description: 'PDF输出路径（包含文件名），如不指定则使用原文件路径，把扩展名改为.pdf',
            },
            openAfterExport: {
                type: 'boolean',
                description: '导出后是否自动打开PDF，默认false',
            },
            appType: {
                type: 'string',
                enum: ['excel', 'word', 'ppt'],
                description: '要导出的应用；不填则按 Excel→Word→PPT 选第一个正在运行的文档',
            },
            overwrite: {
                type: 'boolean',
                description: '目标 PDF 已存在时默认拒绝；确认覆盖才传 true（默认 false）',
            },
        },
        required: [],
    },
};
const convertToPdfHandler = async (args) => {
    const { outputPath, openAfterExport, appType, overwrite } = args;
    try {
        // 调用WPS加载项执行转换
        const response = await wps_client_1.wpsClient.executeMethod('convertToPDF', {
            // The bridge reads outputPath. The path/filePath aliases carried the same value and were
            // never read; the parameter guard now rejects them outright.
            outputPath: outputPath || '',
            openAfterExport: openAfterExport === true,
            appType: appType,
            overwrite: overwrite === true,
        }
        // 不指定appType，让WPS加载项自动检测当前活动的应用
        );
        if (response.success && response.data) {
            const result = response.data;
            // 桥把「导出后自动打开」的结果放在 openAfterExport（"opened" / "failed: 原因" / null）。
            // 以前 handler 不打印它，SKILL 却承诺会回报；这里按实际结果如实回报，不假装已打开。
            const openState = result.openAfterExport || result.opened || (result.failed ? `failed: ${result.failed}` : '');
            let openNote = '';
            if (openState === 'opened')
                openNote = '\n自动打开: 已打开导出的 PDF';
            else if (openState.startsWith('failed'))
                openNote = `\n注意: PDF 已导出，但自动打开失败（${openState.replace(/^failed:\s*/i, '')}）`;
            const overwriteNote = result.overwritten ? '\n提示: 已覆盖原已存在的目标文件（按 overwrite:true 确认覆盖）。' : '';
            return {
                id: '',
                success: true,
                content: [
                    {
                        type: 'text',
                        text: `PDF导出成功！
源文件: ${result.sourcePath}
输出路径: ${result.outputPath}
文档类型: ${result.appType}${result.pageCount ? `\n页数: ${result.pageCount}` : ''}${overwriteNote}${openNote}`,
                    },
                ],
            };
        }
        else {
            return {
                id: '',
                success: false,
                content: [{ type: 'text', text: `PDF导出失败: ${response.error}` }],
                error: response.error,
            };
        }
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return {
            id: '',
            success: false,
            content: [{ type: 'text', text: `PDF导出出错: ${errMsg}` }],
            error: errMsg,
        };
    }
};
exports.convertToPdfHandler = convertToPdfHandler;
/**
 * 格式互转
 * 支持docx<->doc, xlsx<->xls, pptx<->ppt等多种格式转换
 */
exports.convertFormatDefinition = {
    name: 'wps_convert_format',
    description: `将当前文档转换为其他格式。

使用场景：
- "把docx转成doc格式"
- "保存为旧版Excel格式兼容老系统"
- "把PPT转成pptx"
- "导出为RTF格式"
- "转换成HTML网页格式"

支持的格式：
- Word: doc, docx, rtf, txt, html, xml
- Excel: xls, xlsx, xlsm, xlsb, csv, html
- PPT: ppt, pptx, pptm, html, png, jpg, gif, bmp

注意：
- 转换时会保留原文档，另存为新格式
- 某些格式转换可能会丢失部分效果（如doc不支持的新特性）

输出覆盖保护：目标文件已存在时默认拒绝；确认覆盖才传 overwrite:true。`,
    category: tools_1.ToolCategory.COMMON,
    inputSchema: {
        type: 'object',
        properties: {
            targetFormat: {
                type: 'string',
                description: '目标格式扩展名，如 doc, xlsx, ppt, rtf, csv, html 等',
            },
            outputPath: {
                type: 'string',
                description: '输出路径（包含文件名），如不指定则使用原文件名改为新扩展名',
            },
            appType: {
                type: 'string',
                enum: ['excel', 'word', 'ppt'],
                description: '要转换的应用；不填则按 Excel→Word→PPT 选第一个正在运行的文档',
            },
            overwrite: {
                type: 'boolean',
                description: '目标文件已存在时默认拒绝；确认覆盖才传 true（默认 false）',
            },
        },
        required: ['targetFormat'],
    },
};
const convertFormatHandler = async (args) => {
    const { targetFormat, outputPath, appType, overwrite } = args;
    if (!targetFormat || targetFormat.trim() === '') {
        return {
            id: '',
            success: false,
            content: [{ type: 'text', text: '目标格式不能为空，请指定目标格式（如 doc、xlsx、pdf 等）' }],
            error: '目标格式为空',
        };
    }
    try {
        // 调用WPS加载项执行格式转换
        const response = await wps_client_1.wpsClient.executeMethod('convertFormat', {
            targetFormat: targetFormat.toLowerCase().replace(/^\./, ''), // 去掉开头的点
            outputPath: outputPath || '',
            appType: appType,
            overwrite: overwrite === true,
        }
        // 不指定appType，让WPS加载项自动检测
        );
        if (response.success && response.data) {
            const result = response.data;
            // 桥的 convertFormat 实际返回 sourcePath/outputPath/appType/overwritten/targetFormat，
            // 不含 sourceFormat：插件以前会打印「源格式: undefined」，现在只在有值时打印。
            const lines = ['格式转换成功！', `源文件: ${result.sourcePath}`];
            if (result.sourceFormat)
                lines.push(`源格式: ${result.sourceFormat}`);
            lines.push(`目标格式: ${result.targetFormat}`);
            lines.push(`输出路径: ${result.outputPath}`);
            if (result.appType)
                lines.push(`应用: ${APP_KIND_LABELS[result.appType] || result.appType}（${result.appType}）`);
            if (result.overwritten)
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
                content: [{ type: 'text', text: `格式转换失败: ${response.error}` }],
                error: response.error,
            };
        }
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return {
            id: '',
            success: false,
            content: [{ type: 'text', text: `格式转换出错: ${errMsg}` }],
            error: errMsg,
        };
    }
};
exports.convertFormatHandler = convertFormatHandler;
/**
 * 导出所有转换相关的Tools
 */
exports.convertTools = [
    { definition: exports.convertToPdfDefinition, handler: exports.convertToPdfHandler },
    { definition: exports.convertFormatDefinition, handler: exports.convertFormatHandler },
];
exports.default = exports.convertTools;
//# sourceMappingURL=convert.js.map