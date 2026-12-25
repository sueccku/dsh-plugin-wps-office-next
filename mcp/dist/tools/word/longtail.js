"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.wordLongTailTools = exports.mailMergeHandler = exports.mailMergeDefinition = exports.insertCrossReferenceHandler = exports.insertCrossReferenceDefinition = exports.insertIndexHandler = exports.insertIndexDefinition = exports.getNotesHandler = exports.getNotesDefinition = exports.addEndnoteHandler = exports.addEndnoteDefinition = exports.addFootnoteHandler = exports.addFootnoteDefinition = exports.addContentControlHandler = exports.addContentControlDefinition = exports.getContentControlsHandler = exports.getContentControlsDefinition = void 0;
/**
 * Input: Word 长尾工具的调用参数
 * Output: 内容控件 / 脚注尾注 / 索引 / 交叉引用 / 邮件合并 的执行结果
 * Pos: Word 长尾（P3-4，D2 的最后一块）。支持面已用裸 COM 量过（test/.artifacts/e2e/word-probe*.ps1）。
 *      一旦我被修改，请更新我的头部注释，并在 docs/FIXES.md 记账。
 */
const uuid_1 = require("uuid");
const tools_1 = require("../../types/tools");
const wps_client_1 = require("../../client/wps-client");
const wps_1 = require("../../types/wps");
const CONTROL_NAMES = { 0: '富文本', 1: '纯文本', 2: '复选框', 3: '组合框', 4: '下拉列表', 5: '日期选择器', 7: '图片' };
function longtailFail(prefix, error) {
    return { id: (0, uuid_1.v4)(), success: false, content: [{ type: 'text', text: prefix + ': ' + error }], error: error };
}
/** 内容控件（读） */
exports.getContentControlsDefinition = {
    name: 'wps_word_get_content_controls',
    description: '列出文档里的内容控件（可填写的结构化区域）：序号、类型、标题、标签、当前文本。使用场景：看清模板里有哪些可填字段，配合 wps_word_add_content_control 使用。',
    category: tools_1.ToolCategory.DOCUMENT,
    inputSchema: { type: 'object', properties: {} },
};
const getContentControlsHandler = async (_args) => {
    try {
        const response = await wps_client_1.wpsClient.executeMethod('getContentControls', {}, wps_1.WpsAppType.WRITER);
        if (!response.success)
            return longtailFail('读取内容控件失败', response.error);
        const controls = response.data?.controls || [];
        if (!controls.length)
            return { id: (0, uuid_1.v4)(), success: true, content: [{ type: 'text', text: '这个文档里没有内容控件。' }] };
        const lines = controls.map((c) => {
            const kind = CONTROL_NAMES[Number(c.type)] || ('类型 ' + String(c.type));
            const label = c.title || c.tag || '';
            return '  ' + String(c.index) + '. ' + kind + (label ? '「' + label + '」' : '') + '：' + String(c.text || '');
        });
        return { id: (0, uuid_1.v4)(), success: true, content: [{ type: 'text', text: '内容控件（' + controls.length + ' 个）:\n' + lines.join('\n') }] };
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return longtailFail('读取内容控件出错', errMsg);
    }
};
exports.getContentControlsHandler = getContentControlsHandler;
/** 内容控件（加） */
exports.addContentControlDefinition = {
    name: 'wps_word_add_content_control',
    description: '在光标处插入一个内容控件（可填写的结构化区域），可指定类型、标题、标签与初始文本。使用场景：做一份可复用的表单模板。',
    category: tools_1.ToolCategory.DOCUMENT,
    inputSchema: {
        type: 'object',
        properties: {
            type: { type: 'string', enum: ['richText', 'plainText', 'checkBox', 'comboBox', 'dropDownList', 'datePicker', 'picture'], description: '控件类型，默认 richText（富文本）' },
            title: { type: 'string', description: '标题（界面上显示的说明）' },
            tag: { type: 'string', description: '标签（给程序看的键名）' },
            text: { type: 'string', description: '初始文本' },
        },
    },
};
const addContentControlHandler = async (args) => {
    try {
        const response = await wps_client_1.wpsClient.executeMethod('addContentControl', { type: args.type, title: args.title, tag: args.tag, text: args.text }, wps_1.WpsAppType.WRITER);
        if (!response.success)
            return longtailFail('插入内容控件失败', response.error);
        const d = response.data || {};
        const kind = CONTROL_NAMES[Number(d.type)] || String(d.type);
        return { id: (0, uuid_1.v4)(), success: true, content: [{ type: 'text', text: '已插入' + kind + '内容控件' + (d.title ? '（标题 ' + d.title + '）' : '') + '，当前内容「' + String(d.text || '') + '」；文档里共 ' + String(d.total ?? 0) + ' 个' }] };
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return longtailFail('插入内容控件出错', errMsg);
    }
};
exports.addContentControlHandler = addContentControlHandler;
/** 脚注 / 尾注（加） */
exports.addFootnoteDefinition = {
    name: 'wps_word_add_footnote',
    description: '在光标处插入脚注（页面底部的注释）。使用场景：给一个术语加解释。',
    category: tools_1.ToolCategory.DOCUMENT,
    inputSchema: { type: 'object', properties: { text: { type: 'string', description: '脚注内容' } }, required: ['text'] },
};
const addFootnoteHandler = async (args) => {
    try {
        const response = await wps_client_1.wpsClient.executeMethod('addFootnote', { text: args.text }, wps_1.WpsAppType.WRITER);
        if (!response.success)
            return longtailFail('插入脚注失败', response.error);
        return { id: (0, uuid_1.v4)(), success: true, content: [{ type: 'text', text: '已插入脚注「' + String(response.data?.text || '') + '」；文档里共 ' + String(response.data?.total ?? 0) + ' 条' }] };
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return longtailFail('插入脚注出错', errMsg);
    }
};
exports.addFootnoteHandler = addFootnoteHandler;
exports.addEndnoteDefinition = {
    name: 'wps_word_add_endnote',
    description: '在光标处插入尾注（文档末尾的注释）。使用场景：给引用加出处，统一列在文末。',
    category: tools_1.ToolCategory.DOCUMENT,
    inputSchema: { type: 'object', properties: { text: { type: 'string', description: '尾注内容' } }, required: ['text'] },
};
const addEndnoteHandler = async (args) => {
    try {
        const response = await wps_client_1.wpsClient.executeMethod('addEndnote', { text: args.text }, wps_1.WpsAppType.WRITER);
        if (!response.success)
            return longtailFail('插入尾注失败', response.error);
        return { id: (0, uuid_1.v4)(), success: true, content: [{ type: 'text', text: '已插入尾注「' + String(response.data?.text || '') + '」；文档里共 ' + String(response.data?.total ?? 0) + ' 条' }] };
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return longtailFail('插入尾注出错', errMsg);
    }
};
exports.addEndnoteHandler = addEndnoteHandler;
/** 脚注 / 尾注（读） */
exports.getNotesDefinition = {
    name: 'wps_word_get_notes',
    description: '列出文档里的脚注与尾注及其内容。使用场景：核对注释有没有漏、内容对不对。',
    category: tools_1.ToolCategory.DOCUMENT,
    inputSchema: { type: 'object', properties: {} },
};
const getNotesHandler = async (_args) => {
    try {
        const response = await wps_client_1.wpsClient.executeMethod('getNotes', {}, wps_1.WpsAppType.WRITER);
        if (!response.success)
            return longtailFail('读取注释失败', response.error);
        const d = response.data || {};
        const footnotes = d.footnotes || [];
        const endnotes = d.endnotes || [];
        const lines = ['脚注 ' + String(d.footnoteCount ?? footnotes.length) + ' 条，尾注 ' + String(d.endnoteCount ?? endnotes.length) + ' 条'];
        for (const f of footnotes)
            lines.push('  脚注 ' + String(f.index) + ': ' + String(f.text || ''));
        for (const e of endnotes)
            lines.push('  尾注 ' + String(e.index) + ': ' + String(e.text || ''));
        return { id: (0, uuid_1.v4)(), success: true, content: [{ type: 'text', text: lines.join('\n') }] };
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return longtailFail('读取注释出错', errMsg);
    }
};
exports.getNotesHandler = getNotesHandler;
/** 索引 */
exports.insertIndexDefinition = {
    name: 'wps_word_insert_index',
    description: '在文档末尾插入索引（按索引项自动生成）。使用场景：长文档要一张术语/条目索引。注意：只有先用 Word 的「标记索引项」标记过内容，索引里才会有条目；没标记过会显示「未找到索引项」。',
    category: tools_1.ToolCategory.DOCUMENT,
    inputSchema: { type: 'object', properties: {} },
};
const insertIndexHandler = async (_args) => {
    try {
        const response = await wps_client_1.wpsClient.executeMethod('insertIndex', {}, wps_1.WpsAppType.WRITER);
        if (!response.success)
            return longtailFail('插入索引失败', response.error);
        return { id: (0, uuid_1.v4)(), success: true, content: [{ type: 'text', text: '已插入索引（文档里共 ' + String(response.data?.indexes ?? 0) + ' 个）。' + String(response.data?.message || '') }] };
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return longtailFail('插入索引出错', errMsg);
    }
};
exports.insertIndexHandler = insertIndexHandler;
/** 交叉引用 */
exports.insertCrossReferenceDefinition = {
    name: 'wps_word_insert_cross_reference',
    description: '在光标处插入交叉引用（引用标题/书签/脚注等）。参数直接对应 Word 的 InsertCrossReference(ReferenceType, ReferenceKind, ReferenceItem)：referenceType 1=标题 2=书签 3=脚注 4=尾注，referenceKind -1=正文文本，referenceItem 是要引用的编号或名字。这两个枚举在 WPS 上没有被验证过的友好映射，所以照实透传，不做猜测性翻译。',
    category: tools_1.ToolCategory.DOCUMENT,
    inputSchema: {
        type: 'object',
        properties: {
            referenceType: { type: 'number', description: '引用类型（Word 的 WdReferenceType）：1=标题 2=书签 3=脚注 4=尾注；默认 1' },
            referenceKind: { type: 'number', description: '引用内容（Word 的 WdReferenceKind）：-1=正文文本；默认 -1' },
            referenceItem: { type: 'string', description: '要引用的项目：编号（例如 1）或名字（例如书签名）' },
        },
        required: ['referenceItem'],
    },
};
const insertCrossReferenceHandler = async (args) => {
    try {
        const response = await wps_client_1.wpsClient.executeMethod('insertCrossReference', { referenceType: args.referenceType, referenceKind: args.referenceKind, referenceItem: args.referenceItem }, wps_1.WpsAppType.WRITER);
        if (!response.success)
            return longtailFail('插入交叉引用失败', response.error);
        const d = response.data || {};
        return { id: (0, uuid_1.v4)(), success: true, content: [{ type: 'text', text: '已插入交叉引用（类型 ' + String(d.referenceType) + '，内容 ' + String(d.referenceKind) + '，引用 ' + String(d.referenceItem) + '）' }] };
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return longtailFail('插入交叉引用出错', errMsg);
    }
};
exports.insertCrossReferenceHandler = insertCrossReferenceHandler;
/** 邮件合并 */
exports.mailMergeDefinition = {
    name: 'wps_word_mail_merge',
    description: '邮件合并：以当前文档为母版，接一个数据文件（CSV），把表格里的值填到母版的占位符处；默认合并成一份新文档，给了 splitDir 就每个数据行单独存一份（母版不动）。使用场景：一份通知模板 + 一张名单，每人一份。占位符在模板里写成 ⟨字段名⟩（也认 {{字段名}} / «字段名»）。单文档模式下 outputPath 已存在时默认拒绝（不覆盖已有文件），确认覆盖才传 overwrite:true；splitDir 模式遇到同名文件自动编号，不覆盖。',
    category: tools_1.ToolCategory.DOCUMENT,
    inputSchema: {
        type: 'object',
        properties: {
            dataFile: { type: 'string', description: '数据文件路径（CSV，UTF-8，第一行是字段名）' },
            fields: { type: 'array', description: '要替换的字段名列表，按顺序填到对应占位符，例如 Name、Dept；不填则用 CSV 表头里的全部字段' },
            splitDir: { type: 'string', description: '给了这个目录就每个数据行单独生成一份 docx 存进去（文件名用 fileNameField，缺省用第一个字段）；不给则合并成一份新文档' },
            fileNameField: { type: 'string', description: 'splitDir 模式下决定文件名的字段名（取该列的值），或一段带 {列名} 占位符的模板，例如 通知书_{部门}_{姓名}_{工号}；缺省用第一个字段' },
            outputPath: { type: 'string', description: '单文档模式下的保存路径（.docx）；不给则新文档留在内存里，由调用方自己另存' },
            imageField: { type: 'string', description: '图片域列名：该列单元格是图片路径时，占位符处插入图片而不是文本' },
            overwrite: { type: 'boolean', description: '单文档模式下 outputPath 已存在时默认拒绝；确认覆盖才传 true（默认 false）。splitDir 模式自动编号，不使用本参数' },
        },
        required: ['dataFile'],
    },
};
const mailMergeHandler = async (args) => {
    try {
        const response = await wps_client_1.wpsClient.executeMethod('mailMerge', {
            dataFile: args.dataFile,
            fields: args.fields,
            splitDir: args.splitDir,
            fileNameField: args.fileNameField,
            outputPath: args.outputPath,
            imageField: args.imageField,
            overwrite: args.overwrite === true,
        }, wps_1.WpsAppType.WRITER);
        const d = response.data || {};
        const isSplit = d.mode === 'splitByRecord';
        const failed = (Array.isArray(d.failed) ? d.failed : []).map((f) => String(f));
        const saveFailure = d.saveFailure ? String(d.saveFailure) : '';
        const written = typeof d.written === 'number' ? d.written : (Array.isArray(d.files) ? d.files.length : undefined);
        const notices = typeof d.notices === 'number' ? d.notices : undefined;
        // shortfalls 可能挂在响应根或 data 上；去重后用于正文与结构化结果。
        const shortfalls = [];
        for (const item of [
            ...(Array.isArray(response.shortfalls) ? response.shortfalls : []),
            ...(Array.isArray(d.shortfalls) ? d.shortfalls : []),
        ]) {
            const text = String(item);
            if (text && !shortfalls.includes(text))
                shortfalls.push(text);
        }
        // 前置条件失败（没有占位符、数据文件读不了等）：桥只有 error，没有 data.mode；不要拼出
        // 「新文档: ?」这类空壳明细，直接报失败原因。
        if (!response.success && !d.mode && failed.length === 0 && !saveFailure) {
            const detail = shortfalls.length ? shortfalls.join('；') : String(response.error || '未知原因');
            return {
                id: (0, uuid_1.v4)(),
                success: false,
                content: [{ type: 'text', text: `邮件合并失败: ${detail}` }],
                error: String(response.error || detail),
                ...(shortfalls.length ? { partial: true, shortfalls } : {}),
            };
        }
        // R11：只有桥明确 success、没有失败行、没有保存失败、也不是零产出时，才允许称成功。
        // 旧桥在「written=0 / saveFailure」时仍回 success:true，这里做第二道防线，绝不把未产出的合并报成成功。
        const zeroOutput = isSplit ? written === 0 : notices === 0;
        const succeeded = response.success === true && failed.length === 0 && !saveFailure && !zeroOutput && shortfalls.length === 0;
        const lines = [];
        if (succeeded) {
            lines.push(d.message || '邮件合并完成');
        }
        else {
            const reasons = [];
            if (failed.length)
                reasons.push(failed.length + ' 行未生成/未拼入');
            if (saveFailure)
                reasons.push('文档未保存');
            if (zeroOutput)
                reasons.push('零产出');
            lines.push('邮件合并未完成' + (reasons.length ? '（' + reasons.join('，') + '）' : '') + '：');
            if (!response.success && response.error && shortfalls.length === 0)
                lines.push('  原因: ' + String(response.error));
        }
        if (isSplit) {
            lines.push('  模式: 每个数据行一份文档（共 ' + String(d.records) + ' 行，已写出 ' + String(written ?? 0) + ' 份）');
            lines.push('  目录: ' + String(d.outputDir || '?'));
            for (const f of (d.files || []).slice(0, 30))
                lines.push('    ' + f);
            if ((d.files || []).length > 30)
                lines.push('    …其余 ' + ((d.files || []).length - 30) + ' 份未逐条列出');
            lines.push('  母版 ' + String(d.sourceDocument || '?') + ' 未改动');
        }
        else {
            const out = d.outputPath ? '（已存到 ' + String(d.outputPath) + '）' : (saveFailure ? '（未保存，见下方保存失败）' : '（未存盘）');
            lines.push('  新文档: ' + String(d.mergedDocument || '?') + out + '；母版 ' + String(d.sourceDocument || '?') + ' 未改动');
            lines.push('  数据行: ' + String(d.records) + (notices !== undefined ? '，已拼入: ' + notices + ' 行' : '') + '，替换字段: ' + ((d.fields || []).join(', ') || '无'));
        }
        // 失败明细不能吞：打印前 10 条（全量数量在标题里），并让结构化 error 带上原因。
        if (failed.length) {
            const shown = failed.slice(0, 10);
            lines.push('  失败行（共 ' + failed.length + ' 行' + (failed.length > shown.length ? '，只列前 ' + shown.length + ' 条' : '') + '）:');
            for (const f of shown)
                lines.push('    ' + f);
        }
        if (saveFailure)
            lines.push('  保存失败: ' + saveFailure);
        if (!succeeded && shortfalls.length) {
            lines.push('  未生效/未完成（' + shortfalls.length + ' 条）:');
            for (const s of shortfalls)
                lines.push('    - ' + s);
        }
        if (d.preview)
            lines.push('  开头: ' + String(d.preview).replace(/[\r\n]+/g, ' / '));
        if (succeeded)
            return { id: (0, uuid_1.v4)(), success: true, content: [{ type: 'text', text: lines.join('\n') }] };
        // 行动失败时把桥的 shortfalls（以及行失败/保存失败）一并放进结构化字段；注册表若按 shortfalls 改判，
        // 正文里已经逐条包含这些文本，不会重复追加。
        const structured = [...shortfalls];
        for (const reason of failed.slice(0, 10)) {
            if (!structured.some((s) => s.includes(reason)))
                structured.push(reason);
        }
        if (saveFailure && !structured.some((s) => s.includes(saveFailure)))
            structured.push(saveFailure);
        if (zeroOutput && structured.length === 0)
            structured.push('邮件合并零产出');
        const error = response.error || saveFailure || failed[0] || shortfalls[0] || '邮件合并未完成';
        return {
            id: (0, uuid_1.v4)(),
            success: false,
            content: [{ type: 'text', text: lines.join('\n') }],
            error: String(error),
            ...(structured.length ? { partial: true, shortfalls: structured } : {}),
        };
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return longtailFail('邮件合并出错', errMsg);
    }
};
exports.mailMergeHandler = mailMergeHandler;
exports.wordLongTailTools = [
    { definition: exports.getContentControlsDefinition, handler: exports.getContentControlsHandler },
    { definition: exports.addContentControlDefinition, handler: exports.addContentControlHandler },
    { definition: exports.addFootnoteDefinition, handler: exports.addFootnoteHandler },
    { definition: exports.addEndnoteDefinition, handler: exports.addEndnoteHandler },
    { definition: exports.getNotesDefinition, handler: exports.getNotesHandler },
    { definition: exports.insertIndexDefinition, handler: exports.insertIndexHandler },
    { definition: exports.insertCrossReferenceDefinition, handler: exports.insertCrossReferenceHandler },
    { definition: exports.mailMergeDefinition, handler: exports.mailMergeHandler },
];
exports.default = exports.wordLongTailTools;
//# sourceMappingURL=longtail.js.map