"use strict";
/**
 * Input: 数据处理工具参数
 * Output: 读写/清洗结果
 * Pos: Excel 数据处理工具实现。一旦我被修改，请更新我的头部注释，并在 docs/FIXES.md 记账。
 * Excel数据处理Tools - 数据读写与清洗模块
 * 处理数据的读取、写入、去重、去空格、格式统一等操作
 *
 * 包含（11 个）：
 * - wps_excel_read_range: 读取指定范围数据
 * - wps_excel_write_range: 写入数据到指定范围
 * - wps_excel_clean_data: 数据清洗（核心功能）
 * - wps_excel_remove_duplicates: 删除重复行
 * - wps_excel_sort_range: 对选定区域排序
 * - wps_excel_find_replace: 查找并替换内容
 * - wps_excel_add_comment: 给单元格添加批注
 * - wps_excel_protect_sheet: 保护/取消保护工作表
 * - wps_excel_set_conditional_format: 设置条件格式
 * - wps_excel_protect_workbook: 保护/取消保护工作簿
 * - wps_excel_set_zoom: 设置工作表缩放比例
 *
 * 行的插入/删除在 row-column.ts。
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.dataTools = exports.setZoomHandler = exports.setZoomDefinition = exports.protectWorkbookHandler = exports.protectWorkbookDefinition = exports.setConditionalFormatHandler = exports.setConditionalFormatDefinition = exports.protectSheetHandler = exports.protectSheetDefinition = exports.addCommentHandler = exports.addCommentDefinition = exports.findReplaceHandler = exports.findReplaceDefinition = exports.sortRangeHandler = exports.sortRangeDefinition = exports.removeDuplicatesHandler = exports.removeDuplicatesDefinition = exports.cleanDataHandler = exports.cleanDataDefinition = exports.writeRangeHandler = exports.writeRangeDefinition = exports.readRangeHandler = exports.readRangeDefinition = void 0;
const impact_1 = require("../impact");
const tools_1 = require("../../types/tools");
const wps_client_1 = require("../../client/wps-client");
const wps_1 = require("../../types/wps");
const MAX_SHEET_ROWS = 1_048_576;
const MAX_SHEET_COLS = 16_384;
function columnNumber(letters) {
    let n = 0;
    for (const ch of letters.toUpperCase())
        n = n * 26 + (ch.charCodeAt(0) - 64);
    return n;
}
function columnLetters(n) {
    let out = '';
    for (let v = n; v > 0; v = Math.floor((v - 1) / 26)) {
        out = String.fromCharCode(65 + ((v - 1) % 26)) + out;
    }
    return out;
}
/** Parse an A1 range (cell range, whole columns, whole rows) into absolute sheet bounds. */
function parseRangeBounds(raw) {
    const range = String(raw || '').trim();
    let m = /^\$?([A-Za-z]{1,3})\$?(\d+)(?::\$?([A-Za-z]{1,3})\$?(\d+))?$/.exec(range);
    if (m) {
        const c1 = columnNumber(m[1]);
        const r1 = Number(m[2]);
        const c2 = m[3] ? columnNumber(m[3]) : c1;
        const r2 = m[4] ? Number(m[4]) : r1;
        if (r1 < 1 || r2 < 1 || c1 < 1 || c2 < 1 || r1 > MAX_SHEET_ROWS || r2 > MAX_SHEET_ROWS || c1 > MAX_SHEET_COLS || c2 > MAX_SHEET_COLS)
            return null;
        return { firstCol: Math.min(c1, c2), lastCol: Math.max(c1, c2), firstRow: Math.min(r1, r2), lastRow: Math.max(r1, r2) };
    }
    m = /^\$?([A-Za-z]{1,3}):\$?([A-Za-z]{1,3})$/.exec(range);
    if (m) {
        const c1 = columnNumber(m[1]);
        const c2 = columnNumber(m[2]);
        if (c1 < 1 || c2 < 1 || c1 > MAX_SHEET_COLS || c2 > MAX_SHEET_COLS)
            return null;
        return { firstCol: Math.min(c1, c2), lastCol: Math.max(c1, c2), firstRow: 1, lastRow: MAX_SHEET_ROWS };
    }
    m = /^(\d+):(\d+)$/.exec(range);
    if (m) {
        const r1 = Number(m[1]);
        const r2 = Number(m[2]);
        if (r1 < 1 || r2 < 1 || r1 > MAX_SHEET_ROWS || r2 > MAX_SHEET_ROWS)
            return null;
        return { firstCol: 1, lastCol: MAX_SHEET_COLS, firstRow: Math.min(r1, r2), lastRow: Math.max(r1, r2) };
    }
    return null;
}
function cellText(value) {
    if (value === null || value === undefined)
        return '';
    return String(value).replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, '\\n');
}
/**
 * 读取指定范围的单元格数据
 */
exports.readRangeDefinition = {
    name: 'wps_excel_read_range',
    description: '读取Excel指定范围的单元格数据。startRow/maxRows 只读取并返回请求的子区间（真正的分页，预算按子区间计算）；返回格式化文本（不是 JSON 数组）。',
    category: tools_1.ToolCategory.SPREADSHEET,
    inputSchema: {
        type: 'object',
        properties: {
            range: {
                type: 'string',
                description: '要读取的范围，如 A1:C10、B2:D5',
            },
            sheet: {
                type: 'string',
                description: '工作表名称，不填则使用当前活动工作表',
            },
            include_header: {
                type: 'boolean',
                description: '是否把范围的第一行作为表头输出（仅 startRow=1 时；分页到后续行时不会吞掉该页第一行数据），默认false',
            },
            startRow: {
                type: 'number',
                description: '从范围内的第几行开始返回（从1开始），默认1',
            },
            maxRows: {
                type: 'number',
                description: '本次最多返回几行，默认500，上限5000；超出会标 truncated 并给 nextStartRow',
            },
        },
        required: ['range'],
    },
};
const readRangeHandler = async (args) => {
    const { range, sheet, include_header, startRow, maxRows } = args;
    try {
        const requestedStart = typeof startRow === 'number' && Number.isFinite(startRow) ? Math.floor(startRow) : 1;
        const cap = typeof maxRows === 'number' && Number.isFinite(maxRows) ? Math.min(5000, Math.max(1, Math.floor(maxRows))) : 500;
        const bounds = parseRangeBounds(range);
        let totalRows;
        let from;
        let rows;
        if (bounds) {
            // True pagination: translate startRow/maxRows into a real subrange so the bridge's 50,000-cell
            // budget applies to THIS PAGE, not to the whole table. This also avoids serializing every row.
            totalRows = bounds.lastRow - bounds.firstRow + 1;
            from = Math.max(1, Math.min(requestedStart, totalRows));
            const want = Math.min(cap, totalRows - from + 1);
            const firstRow = bounds.firstRow + from - 1;
            const query = `${columnLetters(bounds.firstCol)}${firstRow}:${columnLetters(bounds.lastCol)}${firstRow + want - 1}`;
            const page = await wps_client_1.wpsClient.getRangeData(sheet, query);
            rows = Array.isArray(page) ? page.slice(0, want) : [];
        }
        else {
            // Unusual address syntax (e.g. 3D references): preserve the old read-then-slice fallback;
            // the bridge will enforce its full-range budget.
            const response = await wps_client_1.wpsClient.getRangeData(sheet, range);
            totalRows = Array.isArray(response) ? response.length : 0;
            if (totalRows === 0) {
                return {
                    id: '',
                    success: true,
                    content: [{ type: 'text', text: `范围 ${range} 是空的，没有数据` }],
                };
            }
            from = Math.max(1, Math.min(requestedStart, totalRows));
            rows = response.slice(from - 1, from - 1 + cap);
        }
        if (rows.length === 0) {
            return {
                id: '',
                success: true,
                content: [{ type: 'text', text: `范围 ${range} 在本次请求的页码内没有数据（总行数 ${totalRows}，startRow=${from}）` }],
            };
        }
        const truncated = from - 1 + rows.length < totalRows;
        const nextStartRow = truncated ? from + rows.length : null;
        // 格式化输出（真实形状是文本表格；转义 |、反斜杠与换行，避免单元格内容破坏列对齐）。
        let output = `范围 ${range} 的数据（共 ${totalRows} 行 x ${rows[0]?.length || 0} 列；本次返回第 ${from}-${from + rows.length - 1} 行${truncated ? '，已截断' : ''}）：\n\n`;
        if (truncated)
            output += `truncated=true nextStartRow=${nextStartRow}（继续读取请传 startRow=${nextStartRow}）\n\n`;
        // Header mode only applies to the actual first row of the range. A later page must not treat
        // its first data row as a header and drop it.
        if (include_header === true && from === 1) {
            output += `表头: ${rows[0].map(cellText).join(' | ')}\n`;
            output += '-'.repeat(50) + '\n';
            for (let i = 1; i < rows.length; i++) {
                output += `第${from + i}行: ${rows[i].map(cellText).join(' | ')}\n`;
            }
        }
        else {
            rows.forEach((row, index) => {
                output += `第${from + index}行: ${row.map(cellText).join(' | ')}\n`;
            });
        }
        return {
            id: '',
            success: true,
            content: [{ type: 'text', text: output }],
        };
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return {
            id: '',
            success: false,
            content: [{ type: 'text', text: `读取数据出错: ${errMsg}` }],
            error: errMsg,
        };
    }
};
exports.readRangeHandler = readRangeHandler;
/**
 * 向指定范围写入数据
 * 批量写入数据，比一个个单元格设置快多了
 */
exports.writeRangeDefinition = {
    name: 'wps_excel_write_range',
    description: '向Excel指定范围写入数据。data 为二维数组，从指定单元格向右下方填充；单元格值可为字符串、数字或布尔值。',
    category: tools_1.ToolCategory.SPREADSHEET,
    inputSchema: {
        type: 'object',
        properties: {
            range: {
                type: 'string',
                description: '起始单元格地址，如 A1、B2',
            },
            data: {
                type: 'array',
                description: '二维数组数据，如 [["姓名","年龄"],["张三",25],["李四",30]]',
                items: {
                    type: 'array',
                    items: {
                        type: ['string', 'number', 'boolean'],
                    },
                },
            },
            sheet: {
                type: 'string',
                description: '工作表名称，不填则使用当前活动工作表',
            },
        },
        required: ['range', 'data'],
    },
};
const writeRangeHandler = async (args) => {
    const { range, data, sheet } = args;
    // 数据校验
    if (!Array.isArray(data) || data.length === 0) {
        const message = '写入数据不能为空，请提供有效的二维数组数据';
        return {
            id: '',
            success: false,
            content: [{ type: 'text', text: message }],
            error: message,
        };
    }
    try {
        const success = await wps_client_1.wpsClient.setRangeData(sheet, range, data);
        if (success) {
            return {
                id: '',
                success: true,
                content: [
                    {
                        type: 'text',
                        text: `数据写入成功！\n起始位置: ${range}\n写入规模: ${data.length}行 x ${data[0]?.length || 0}列`,
                    },
                ],
            };
        }
        else {
            const message = '写入数据失败（未返回具体原因，请检查范围、工作表与只读状态）';
            return {
                id: '',
                success: false,
                content: [{ type: 'text', text: message }],
                error: message,
            };
        }
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return {
            id: '',
            success: false,
            content: [{ type: 'text', text: `写入数据出错: ${errMsg}` }],
            error: errMsg,
        };
    }
};
exports.writeRangeHandler = writeRangeHandler;
/**
 * 数据清洗工具
 * 一键处理脏数据，支持多种清洗操作组合
 */
exports.cleanDataDefinition = {
    name: 'wps_excel_clean_data',
    description: `数据清洗工具，支持多种清洗操作的组合。

使用场景：
- "把A列的前后空格去掉" -> 使用 trim 操作
- "把日期格式统一成年-月-日" -> 使用 unify_date 操作
- "删除空行" -> 使用 remove_empty_rows 操作

支持的操作：
- trim: 去除单元格前后空格
- remove_duplicates: 删除重复行
- unify_date: 统一日期格式为 yyyy-mm-dd
- remove_empty_rows: 删除空行`,
    category: tools_1.ToolCategory.SPREADSHEET,
    inputSchema: {
        type: 'object',
        properties: {
            range: {
                type: 'string',
                description: '要清洗的数据范围，如 A1:D100',
            },
            operations: {
                type: 'array',
                description: '要执行的清洗操作列表',
                items: {
                    type: 'string',
                    enum: ['trim', 'remove_duplicates', 'unify_date', 'remove_empty_rows'],
                },
            },
            sheet: {
                type: 'string',
                description: '工作表名称，不填则使用当前活动工作表',
            },
        },
        required: ['range', 'operations'],
    },
};
const cleanDataHandler = async (args) => {
    const { range, operations, sheet } = args;
    // 校验操作列表
    const validOperations = ['trim', 'remove_duplicates', 'unify_date', 'remove_empty_rows'];
    const invalidOps = operations.filter((op) => !validOperations.includes(op));
    if (invalidOps.length > 0) {
        return {
            id: '',
            success: false,
            content: [
                {
                    type: 'text',
                    text: `不支持的操作: ${invalidOps.join(', ')}\n支持的操作: ${validOperations.join(', ')}`,
                },
            ],
            error: '无效的操作类型',
        };
    }
    try {
        const response = await wps_client_1.wpsClient.executeMethod('cleanData', { range, operations, sheet }, wps_1.WpsAppType.SPREADSHEET);
        if (!response.success || !response.data) {
            return {
                id: '',
                success: false,
                content: [{ type: 'text', text: `数据清洗失败: ${response.error}` }],
                error: response.error,
            };
        }
        const result = response.data;
        let output = `数据清洗完成！\n范围: ${result.range}\n\n操作结果：\n`;
        result.operations.forEach((op) => {
            const status = op.success ? '成功' : '失败';
            output += `- ${op.operation}: ${status} - ${op.message}\n`;
        });
        return {
            id: '',
            success: true,
            content: [{ type: 'text', text: output }],
        };
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return {
            id: '',
            success: false,
            content: [{ type: 'text', text: `数据清洗出错: ${errMsg}` }],
            error: errMsg,
        };
    }
};
exports.cleanDataHandler = cleanDataHandler;
/**
 * 删除重复行
 * 单独拎出来，因为这个功能用得太多了
 */
exports.removeDuplicatesDefinition = {
    name: 'wps_excel_remove_duplicates',
    description: '删除指定范围内的重复行。可以指定根据哪些列判断重复。',
    category: tools_1.ToolCategory.SPREADSHEET,
    inputSchema: {
        type: 'object',
        properties: {
            range: {
                type: 'string',
                description: '要处理的数据范围，如 A1:D100',
            },
            columns: {
                type: 'array',
                description: '用于判断重复的列，如 ["A", "B"]。不填则根据所有列判断',
                items: {
                    type: 'string',
                },
            },
            hasHeader: {
                type: 'boolean',
                description: '第一行是否为表头，默认true',
            },
            sheet: {
                type: 'string',
                description: '工作表名称，不填则使用当前活动工作表',
            },
        },
        required: ['range'],
    },
};
const removeDuplicatesHandler = async (args) => {
    const { range, columns, hasHeader, sheet } = args;
    try {
        const response = await wps_client_1.wpsClient.executeMethod('removeDuplicates', {
            range,
            columns: columns || [],
            hasHeader: hasHeader !== false, // 默认true
            sheet,
        }, wps_1.WpsAppType.SPREADSHEET);
        if (!response.success || !response.data) {
            return {
                id: '',
                success: false,
                content: [{ type: 'text', text: `删除重复行失败: ${response.error}` }],
                error: response.error,
            };
        }
        const result = response.data;
        return {
            id: '',
            success: true,
            content: [
                {
                    type: 'text',
                    text: `删除重复行完成！
原始行数: ${result.originalCount}
删除行数: ${result.removedCount}
剩余行数: ${result.remainingCount}`,
                },
            ],
        };
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return {
            id: '',
            success: false,
            content: [{ type: 'text', text: `删除重复行出错: ${errMsg}` }],
            error: errMsg,
        };
    }
};
exports.removeDuplicatesHandler = removeDuplicatesHandler;
/**
 * 对选定区域排序
 */
exports.sortRangeDefinition = {
    name: 'wps_excel_sort_range',
    description: '对Excel区域排序。单键用 column/ascending；多键用 keys:[{column,ascending}]（最多3键）。hasHeader 控制是否把首行当表头。',
    category: tools_1.ToolCategory.SPREADSHEET,
    inputSchema: {
        type: 'object',
        properties: {
            range: { type: 'string', description: '要排序的范围，如 A1:D100' },
            column: { type: 'number', description: '排序依据的列号（从1开始）；单键时用' },
            ascending: { type: 'boolean', description: '单键是否升序，默认true' },
            keys: {
                type: 'array',
                description: '多键排序，最多3项，如 [{column:2,ascending:false},{column:3}]',
                items: {
                    type: 'object',
                    properties: {
                        column: { type: 'number', description: '列号（从1开始）' },
                        ascending: { type: 'boolean', description: '是否升序，默认true' },
                        order: { type: 'string', enum: ['asc', 'desc'], description: 'asc/desc；与 ascending 二选一' },
                    },
                    required: ['column'],
                },
            },
            hasHeader: { type: 'boolean', description: '首行是否表头，默认 true' },
            sheet: { type: 'string', description: '工作表名称，不填用活动表' },
        },
        required: ['range'],
    },
};
const sortRangeHandler = async (args) => {
    const { range, column, ascending, keys, hasHeader, sheet } = args;
    if ((!keys || keys.length === 0) && column === undefined) {
        return { id: '', success: false, content: [{ type: 'text', text: '单键排序需要 column；多键排序需要 keys' }], error: '缺少排序键' };
    }
    try {
        const params = { range };
        if (keys && keys.length) {
            params.keys = keys;
        }
        else {
            params.column = column;
            params.ascending = ascending !== false;
        }
        if (hasHeader !== undefined)
            params.hasHeader = hasHeader;
        if (sheet !== undefined)
            params.sheet = sheet;
        const response = await wps_client_1.wpsClient.executeMethod('sortRange', params, wps_1.WpsAppType.SPREADSHEET);
        if (!response.success) {
            return { id: '', success: false, content: [{ type: 'text', text: `排序失败: ${response.error}` }], error: response.error };
        }
        const desc = keys && keys.length ? `多键（${keys.length} 键）` : `第${column}列${ascending !== false ? '升序' : '降序'}`;
        return { id: '', success: true, content: [{ type: 'text', text: `排序完成！范围: ${range}，${desc}` }] };
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return { id: '', success: false, content: [{ type: 'text', text: `排序出错: ${errMsg}` }], error: errMsg };
    }
};
exports.sortRangeHandler = sortRangeHandler;
/**
 * 查找并替换内容
 */
exports.findReplaceDefinition = {
    name: 'wps_excel_find_replace',
    description: '在Excel中查找并替换内容。可限定 range/sheet（不填则整张活动表的已用区域），支持全字匹配。',
    category: tools_1.ToolCategory.SPREADSHEET,
    inputSchema: {
        type: 'object',
        properties: {
            find: { type: 'string', description: '要查找的文本' },
            replace: { type: 'string', description: '替换为的文本' },
            matchCase: { type: 'boolean', description: '是否区分大小写，默认false' },
            matchWholeWord: { type: 'boolean', description: '是否全字匹配，默认false' },
            range: { type: 'string', description: '限定查找区域，如 A1:Z5000；不填则用已用区域' },
            sheet: { type: 'string', description: '工作表名称，不填则使用当前活动工作表' },
        },
        required: ['find', 'replace'],
    },
};
const findReplaceHandler = async (args) => {
    const { find, replace, matchCase, matchWholeWord, range, sheet } = args;
    try {
        // Excel must not reuse the Word findReplace action: that one only touches Word documents.
        const response = await wps_client_1.wpsClient.executeMethod('findReplaceExcel', { findText: find, replaceText: replace, matchCase: matchCase || false, matchWholeWord: matchWholeWord || false, range, sheet }, wps_1.WpsAppType.SPREADSHEET);
        if (!response.success) {
            return { id: '', success: false, content: [{ type: 'text', text: `查找替换失败: ${response.error}` }], error: response.error };
        }
        const cells = response.data?.cells ?? 0;
        return { id: '', success: true, content: [{ type: 'text', text: `查找替换完成！将"${find}"替换为"${replace}"，涉及 ${cells} 个单元格` }] };
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return { id: '', success: false, content: [{ type: 'text', text: `查找替换出错: ${errMsg}` }], error: errMsg };
    }
};
exports.findReplaceHandler = findReplaceHandler;
/**
 * 给单元格添加批注
 */
exports.addCommentDefinition = {
    name: 'wps_excel_add_comment',
    description: '给单元格添加批注。',
    category: tools_1.ToolCategory.SPREADSHEET,
    inputSchema: {
        type: 'object',
        properties: {
            cell: { type: 'string', description: '单元格地址，如 A1、B2' },
            comment: { type: 'string', description: '批注内容' },
        },
        required: ['cell', 'comment'],
    },
};
const addCommentHandler = async (args) => {
    const { cell, comment } = args;
    try {
        const response = await wps_client_1.wpsClient.executeMethod('addCellComment', { cell, comment }, wps_1.WpsAppType.SPREADSHEET);
        if (!response.success) {
            return { id: '', success: false, content: [{ type: 'text', text: `添加批注失败: ${response.error}` }], error: response.error };
        }
        return { id: '', success: true, content: [{ type: 'text', text: `批注添加成功！单元格: ${cell}${(0, impact_1.impactText)(response.data?.impact)}` }] };
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return { id: '', success: false, content: [{ type: 'text', text: `添加批注出错: ${errMsg}` }], error: errMsg };
    }
};
exports.addCommentHandler = addCommentHandler;
/**
 * 保护/取消保护工作表
 */
exports.protectSheetDefinition = {
    name: 'wps_excel_protect_sheet',
    description: '保护或取消保护工作表。',
    category: tools_1.ToolCategory.SPREADSHEET,
    inputSchema: {
        type: 'object',
        properties: {
            password: { type: 'string', description: '保护密码（可选）' },
            protect: { type: 'boolean', description: '是否保护，默认true' },
        },
        required: [],
    },
};
const protectSheetHandler = async (args) => {
    const { password, protect } = args;
    const doProtect = protect !== false;
    try {
        const response = await wps_client_1.wpsClient.executeMethod('protectSheet', { password, protect: doProtect }, wps_1.WpsAppType.SPREADSHEET);
        if (!response.success) {
            return { id: '', success: false, content: [{ type: 'text', text: `${doProtect ? '保护' : '取消保护'}工作表失败: ${response.error}` }], error: response.error };
        }
        return { id: '', success: true, content: [{ type: 'text', text: `工作表${doProtect ? '保护' : '取消保护'}成功！` }] };
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return { id: '', success: false, content: [{ type: 'text', text: `${doProtect ? '保护' : '取消保护'}工作表出错: ${errMsg}` }], error: errMsg };
    }
};
exports.protectSheetHandler = protectSheetHandler;
/**
 * 设置条件格式
 */
exports.setConditionalFormatDefinition = {
    name: 'wps_excel_set_conditional_format',
    description: '设置条件格式：cellValue 比较（condition/format）、色阶（type=colorScale）、数据条（type=dataBar）。',
    category: tools_1.ToolCategory.SPREADSHEET,
    inputSchema: {
        type: 'object',
        properties: {
            range: { type: 'string', description: '要设置条件格式的范围，如 A1:D100' },
            condition: { type: 'string', description: '条件表达式，如 ">100"、"=0"、"between(1,10)"；cellValue 类型必填' },
            format: { type: 'string', description: '格式描述，如 "red_fill"、"bold"、"green_font"；cellValue 类型必填' },
            type: { type: 'string', enum: ['cellValue', 'colorScale', 'dataBar'], description: '条件格式类型，默认 cellValue' },
            operator: { type: 'string', description: '比较运算符（condition 之外的直传形式）：greaterThan/lessThan/equal/between 等' },
            value1: { type: 'string', description: '比较值 1（与 operator 配用）' },
            value2: { type: 'string', description: '比较值 2（between 配用）' },
            colorScaleType: { type: 'number', description: '色阶类型（1=双色，2=三色；默认 3 由桥处理）' },
            sheet: { type: 'string', description: '工作表名称，不填则使用当前活动工作表' },
        },
        required: ['range'],
    },
};
const setConditionalFormatHandler = async (args) => {
    const { range, condition, format, type, operator, value1, value2, colorScaleType, sheet } = args;
    try {
        const params = { range };
        for (const [key, value] of Object.entries({ condition, format, type, operator, value1, value2, colorScaleType, sheet })) {
            if (value !== undefined)
                params[key] = value;
        }
        const response = await wps_client_1.wpsClient.executeMethod('addConditionalFormat', params, wps_1.WpsAppType.SPREADSHEET);
        if (!response.success) {
            return { id: '', success: false, content: [{ type: 'text', text: `设置条件格式失败: ${response.error}` }], error: response.error };
        }
        const summary = [type || 'cellValue', condition ? `条件 ${condition}` : '', format ? `格式 ${format}` : ''].filter(Boolean).join('，');
        return { id: '', success: true, content: [{ type: 'text', text: `条件格式设置成功！范围: ${range}，${summary}` }] };
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return { id: '', success: false, content: [{ type: 'text', text: `设置条件格式出错: ${errMsg}` }], error: errMsg };
    }
};
exports.setConditionalFormatHandler = setConditionalFormatHandler;
/**
 * 保护/取消保护工作簿
 */
exports.protectWorkbookDefinition = {
    name: 'wps_excel_protect_workbook',
    description: '保护或取消保护工作簿，防止结构被修改（如添加/删除工作表）。',
    category: tools_1.ToolCategory.SPREADSHEET,
    inputSchema: {
        type: 'object',
        properties: {
            password: { type: 'string', description: '保护密码' },
            protect: { type: 'boolean', description: '是否保护，true为保护，false为取消保护' },
        },
        required: ['password', 'protect'],
    },
};
const protectWorkbookHandler = async (args) => {
    const { password, protect } = args;
    try {
        const response = await wps_client_1.wpsClient.executeMethod('protectWorkbook', { password, protect }, wps_1.WpsAppType.SPREADSHEET);
        if (!response.success) {
            return { id: '', success: false, content: [{ type: 'text', text: `${protect ? '保护' : '取消保护'}工作簿失败: ${response.error}` }], error: response.error };
        }
        return { id: '', success: true, content: [{ type: 'text', text: `工作簿${protect ? '保护' : '取消保护'}成功！` }] };
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return { id: '', success: false, content: [{ type: 'text', text: `${protect ? '保护' : '取消保护'}工作簿出错: ${errMsg}` }], error: errMsg };
    }
};
exports.protectWorkbookHandler = protectWorkbookHandler;
/**
 * 设置工作表缩放比例
 */
exports.setZoomDefinition = {
    name: 'wps_excel_set_zoom',
    description: '设置当前工作表的缩放比例（10-400%）。',
    category: tools_1.ToolCategory.SPREADSHEET,
    inputSchema: {
        type: 'object',
        properties: {
            percent: { type: 'number', description: '缩放百分比，范围10-400' },
        },
        required: ['percent'],
    },
};
const setZoomHandler = async (args) => {
    const { percent } = args;
    if (percent < 10 || percent > 400) {
        return { id: '', success: false, content: [{ type: 'text', text: '缩放比例必须在10-400之间' }], error: '缩放比例超出范围' };
    }
    try {
        const response = await wps_client_1.wpsClient.executeMethod('setZoom', { percent }, wps_1.WpsAppType.SPREADSHEET);
        if (!response.success) {
            return { id: '', success: false, content: [{ type: 'text', text: `设置缩放失败: ${response.error}` }], error: response.error };
        }
        return { id: '', success: true, content: [{ type: 'text', text: `缩放比例已设置为${percent}%` }] };
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return { id: '', success: false, content: [{ type: 'text', text: `设置缩放出错: ${errMsg}` }], error: errMsg };
    }
};
exports.setZoomHandler = setZoomHandler;
/**
 * 导出所有数据处理相关的Tools
 */
exports.dataTools = [
    { definition: exports.readRangeDefinition, handler: exports.readRangeHandler },
    { definition: exports.writeRangeDefinition, handler: exports.writeRangeHandler },
    { definition: exports.cleanDataDefinition, handler: exports.cleanDataHandler },
    { definition: exports.removeDuplicatesDefinition, handler: exports.removeDuplicatesHandler },
    { definition: exports.sortRangeDefinition, handler: exports.sortRangeHandler },
    { definition: exports.findReplaceDefinition, handler: exports.findReplaceHandler },
    { definition: exports.addCommentDefinition, handler: exports.addCommentHandler },
    { definition: exports.protectSheetDefinition, handler: exports.protectSheetHandler },
    { definition: exports.setConditionalFormatDefinition, handler: exports.setConditionalFormatHandler },
    { definition: exports.protectWorkbookDefinition, handler: exports.protectWorkbookHandler },
    { definition: exports.setZoomDefinition, handler: exports.setZoomHandler },
];
exports.default = exports.dataTools;
//# sourceMappingURL=data.js.map