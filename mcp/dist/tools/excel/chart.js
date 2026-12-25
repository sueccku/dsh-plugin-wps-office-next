"use strict";
/**
 * Input: 图表工具参数
 * Output: 图表创建/更新/导出结果
 * Pos: Excel 图表工具实现。一旦我被修改，请更新我的头部注释，并在 docs/FIXES.md 记账。
 * Excel图表相关Tools - 数据可视化模块
 * 负责图表的创建、属性更新以及图表/区域导出为图片操作
 *
 * 包含：
 * - wps_excel_create_chart: 创建图表（柱状图、折线图、饼图、散点图等）
 * - wps_excel_update_chart: 更新图表属性（标题、颜色、图例等）
 * - wps_excel_export_chart_as_image: 将工作表中的图表导出为位图（Chart.Export 原生 API）
 * - wps_excel_export_range_as_image: 将指定区域导出为位图（Range.CopyPicture + 临时 ChartObject 经典做法）
 *
 * @date 2026-01-24
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.chartTools = exports.exportRangeAsImageHandler = exports.exportRangeAsImageDefinition = exports.exportChartAsImageHandler = exports.exportChartAsImageDefinition = exports.updateChartHandler = exports.updateChartDefinition = exports.createChartHandler = exports.createChartDefinition = exports.ChartType = void 0;
const uuid_1 = require("uuid");
const tools_1 = require("../../types/tools");
const wps_client_1 = require("../../client/wps-client");
const wps_1 = require("../../types/wps");
/**
 * 支持的图表类型枚举
 * WPS Excel支持的主流图表类型
 */
var ChartType;
(function (ChartType) {
    /** 簇状柱形图 - 最常用的，比较数值大小 */
    ChartType["COLUMN_CLUSTERED"] = "column_clustered";
    /** 堆积柱形图 - 看整体和部分关系 */
    ChartType["COLUMN_STACKED"] = "column_stacked";
    /** 簇状条形图 - 横着的柱形图 */
    ChartType["BAR_CLUSTERED"] = "bar_clustered";
    /** 折线图 - 看趋势变化 */
    ChartType["LINE"] = "line";
    /** 带数据标记的折线图 */
    ChartType["LINE_MARKERS"] = "line_markers";
    /** 饼图 - 看占比 */
    ChartType["PIE"] = "pie";
    /** 环形图 - 空心饼图 */
    ChartType["DOUGHNUT"] = "doughnut";
    /** 散点图 - 看相关性 */
    ChartType["SCATTER"] = "scatter";
    /** 面积图 - 强调数量变化的程度 */
    ChartType["AREA"] = "area";
    /** 雷达图 - 多维度对比 */
    ChartType["RADAR"] = "radar";
})(ChartType || (exports.ChartType = ChartType = {}));
/**
 * 图表类型到WPS常量的映射
 * WPS SDK用的是Excel的XlChartType常量
 */
const CHART_TYPE_MAP = {
    [ChartType.COLUMN_CLUSTERED]: 51, // xlColumnClustered
    [ChartType.COLUMN_STACKED]: 52, // xlColumnStacked
    [ChartType.BAR_CLUSTERED]: 57, // xlBarClustered
    [ChartType.LINE]: 4, // xlLine
    [ChartType.LINE_MARKERS]: 65, // xlLineMarkers
    [ChartType.PIE]: 5, // xlPie
    [ChartType.DOUGHNUT]: -4120, // xlDoughnut
    [ChartType.SCATTER]: -4169, // xlXYScatter
    [ChartType.AREA]: 1, // xlArea
    [ChartType.RADAR]: -4151, // xlRadar
};
/**
 * 创建图表工具
 * 根据数据范围创建各种类型的图表
 */
exports.createChartDefinition = {
    name: 'wps_excel_create_chart',
    description: `在Excel中创建图表。支持柱状图、折线图、饼图、散点图等多种类型。

使用场景：
- "帮我用A1:B10的数据画个柱状图" -> 创建 column_clustered
- "把这些数据做成折线图看趋势" -> 创建 line
- "显示各部门占比" -> 创建 pie 饼图
- "分析两个变量的相关性" -> 创建 scatter 散点图

支持的图表类型：
- column_clustered: 簇状柱形图（默认，最常用）
- column_stacked: 堆积柱形图
- bar_clustered: 簇状条形图
- line: 折线图
- line_markers: 带标记的折线图
- pie: 饼图
- doughnut: 环形图
- scatter: 散点图
- area: 面积图
- radar: 雷达图`,
    category: tools_1.ToolCategory.SPREADSHEET,
    inputSchema: {
        type: 'object',
        properties: {
            range: {
                type: 'string',
                description: '数据范围，如 A1:C10，图表数据的来源',
            },
            chartType: {
                type: 'string',
                description: '图表类型，默认 column_clustered（簇状柱形图）',
                enum: Object.values(ChartType),
            },
            title: {
                type: 'string',
                description: '图表标题，如 "销售趋势图"',
            },
            position: {
                type: 'object',
                description: '图表位置，不填则自动放在数据右侧',
                properties: {
                    left: {
                        type: 'number',
                        description: '左边距（像素）',
                    },
                    top: {
                        type: 'number',
                        description: '上边距（像素）',
                    },
                    width: {
                        type: 'number',
                        description: '图表宽度（像素），默认480',
                    },
                    height: {
                        type: 'number',
                        description: '图表高度（像素），默认300',
                    },
                },
            },
            sheet: {
                type: 'string',
                description: '工作表名称，不填则使用当前活动工作表',
            },
            showLegend: {
                type: 'boolean',
                description: '是否显示图例，默认true',
            },
            showDataLabels: {
                type: 'boolean',
                description: '是否显示数据标签，默认false',
            },
        },
        required: ['range'],
    },
};
const createChartHandler = async (args) => {
    const { range, chartType = ChartType.COLUMN_CLUSTERED, title, position, sheet, showLegend = true, showDataLabels = false, } = args;
    // 校验数据范围格式
    if (!range || !/^[A-Z]+[0-9]+(:[A-Z]+[0-9]+)?$/i.test(range)) {
        return {
            id: (0, uuid_1.v4)(),
            success: false,
            content: [
                {
                    type: 'text',
                    text: `数据范围格式无效，应为类似 A1:C10 的格式，当前传入: ${range}`,
                },
            ],
            error: '数据范围格式无效',
        };
    }
    // 校验图表类型
    const validChartTypes = Object.values(ChartType);
    if (!validChartTypes.includes(chartType)) {
        return {
            id: (0, uuid_1.v4)(),
            success: false,
            content: [
                {
                    type: 'text',
                    text: `不支持的图表类型: ${chartType}\n支持的类型: ${validChartTypes.join(', ')}`,
                },
            ],
            error: '无效的图表类型',
        };
    }
    try {
        // 获取WPS图表类型常量
        const wpsChartType = CHART_TYPE_MAP[chartType];
        const response = await wps_client_1.wpsClient.executeMethod('createChart', {
            range: range,
            chartType: wpsChartType,
            chartTypeName: chartType,
            title: title || '',
            position: {
                left: position?.left,
                top: position?.top,
                width: position?.width || 480,
                height: position?.height || 300,
            },
            sheet,
            showLegend: showLegend,
            showDataLabels: showDataLabels,
        }, wps_1.WpsAppType.SPREADSHEET);
        if (!response.success || !response.data) {
            return {
                id: (0, uuid_1.v4)(),
                success: false,
                content: [
                    { type: 'text', text: `创建图表失败: ${response.error || '未知错误'}` },
                ],
                error: response.error,
            };
        }
        const result = response.data;
        const pos = result.position || { left: 0, top: 0, width: 400, height: 300 };
        return {
            id: (0, uuid_1.v4)(),
            success: true,
            content: [
                {
                    type: 'text',
                    text: `图表创建成功！
图表名称: ${result.chartName || 'Chart'}
图表索引: ${result.chartIndex || 1}
数据范围: ${result.range || range}
图表类型: ${chartType}
位置: 左${pos.left}px, 上${pos.top}px
尺寸: ${pos.width}x${pos.height}px

提示: 可以使用 wps_excel_update_chart 工具修改图表的标题、颜色等属性`,
                },
            ],
        };
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return {
            id: (0, uuid_1.v4)(),
            success: false,
            content: [{ type: 'text', text: `创建图表出错: ${errMsg}` }],
            error: errMsg,
        };
    }
};
exports.createChartHandler = createChartHandler;
/**
 * 更新图表属性工具
 * 支持修改标题、颜色、图例、数据标签等属性
 */
exports.updateChartDefinition = {
    name: 'wps_excel_update_chart',
    description: `更新Excel图表的属性，包括标题、颜色、图例、数据标签等。

使用场景：
- "把图表标题改成销售报表" -> 更新 title
- "隐藏图例" -> 设置 showLegend: false
- "显示数据标签" -> 设置 showDataLabels: true
- "改变图表类型为折线图" -> 设置 chartType: line

注意：需要先通过 wps_excel_create_chart 创建图表，或者指定已存在图表的名称/索引`,
    category: tools_1.ToolCategory.SPREADSHEET,
    inputSchema: {
        type: 'object',
        properties: {
            chartIndex: {
                type: 'number',
                description: '图表索引（从1开始），与chartName二选一',
            },
            chartName: {
                type: 'string',
                description: '图表名称，与chartIndex二选一',
            },
            title: {
                type: 'string',
                description: '新的图表标题',
            },
            chartType: {
                type: 'string',
                description: '更改图表类型',
                enum: Object.values(ChartType),
            },
            showLegend: {
                type: 'boolean',
                description: '是否显示图例',
            },
            legendPosition: {
                type: 'string',
                description: '图例位置：bottom（下）、top（上）、left（左）、right（右）',
                enum: ['bottom', 'top', 'left', 'right'],
            },
            showDataLabels: {
                type: 'boolean',
                description: '是否显示数据标签',
            },
            range: {
                type: 'string',
                description: '更改数据源范围',
            },
            colors: {
                type: 'array',
                description: '系列颜色数组，如 ["#FF0000", "#00FF00", "#0000FF"]',
                items: {
                    type: 'string',
                },
            },
            sheet: {
                type: 'string',
                description: '图表所在的工作表名称',
            },
        },
        required: [],
    },
};
const updateChartHandler = async (args) => {
    const { chartIndex, chartName, title, chartType, showLegend, legendPosition, showDataLabels, range, colors, sheet, } = args;
    // 必须指定图表索引或名称
    if (chartIndex === undefined && !chartName) {
        return {
            id: (0, uuid_1.v4)(),
            success: false,
            content: [
                {
                    type: 'text',
                    text: '请指定目标图表，chartIndex 或 chartName 至少填写一个',
                },
            ],
            error: '未指定目标图表',
        };
    }
    // 校验图表类型（如果指定了）
    if (chartType) {
        const validChartTypes = Object.values(ChartType);
        if (!validChartTypes.includes(chartType)) {
            return {
                id: (0, uuid_1.v4)(),
                success: false,
                content: [
                    {
                        type: 'text',
                        text: `不支持的图表类型: ${chartType}\n支持的类型: ${validChartTypes.join(', ')}`,
                    },
                ],
                error: '无效的图表类型',
            };
        }
    }
    // 校验颜色格式
    if (colors && colors.length > 0) {
        const colorRegex = /^#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})$/;
        const invalidColors = colors.filter((c) => !colorRegex.test(c));
        if (invalidColors.length > 0) {
            return {
                id: (0, uuid_1.v4)(),
                success: false,
                content: [
                    {
                        type: 'text',
                        text: `颜色格式不对！应该是十六进制格式如 #FF0000，无效的颜色: ${invalidColors.join(', ')}`,
                    },
                ],
                error: '颜色格式无效',
            };
        }
    }
    try {
        // 构建更新参数
        const updateParams = {
            chartIndex: chartIndex,
            chartName: chartName,
            sheet,
        };
        // 只添加需要更新的属性
        if (title !== undefined)
            updateParams.title = title;
        if (chartType !== undefined) {
            // The bridge's updateChart reads a numeric chartType only; chartTypeName had no reader and was
            // dropped silently by the host key guard (2026-12-22 AST contract sweep).
            updateParams.chartType = CHART_TYPE_MAP[chartType];
        }
        if (showLegend !== undefined)
            updateParams.showLegend = showLegend;
        if (legendPosition !== undefined)
            updateParams.legendPosition = legendPosition;
        if (showDataLabels !== undefined)
            updateParams.showDataLabels = showDataLabels;
        if (range !== undefined)
            updateParams.range = range;
        if (colors !== undefined)
            updateParams.colors = colors;
        const response = await wps_client_1.wpsClient.executeMethod('updateChart', updateParams, wps_1.WpsAppType.SPREADSHEET);
        if (!response.success || !response.data) {
            return {
                id: (0, uuid_1.v4)(),
                success: false,
                content: [
                    { type: 'text', text: `更新图表失败: ${response.error || '未知错误'}` },
                ],
                error: response.error,
            };
        }
        const result = response.data;
        return {
            id: (0, uuid_1.v4)(),
            success: true,
            content: [
                {
                    type: 'text',
                    text: `图表更新成功！
图表名称: ${result.chartName}
更新的属性: ${result.updatedProperties.join(', ')}`,
                },
            ],
        };
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return {
            id: (0, uuid_1.v4)(),
            success: false,
            content: [{ type: 'text', text: `更新图表出错: ${errMsg}` }],
            error: errMsg,
        };
    }
};
exports.updateChartHandler = updateChartHandler;
// ==================== 3. 导出图表为图片 ====================
/**
 * 将指定图表导出为位图图片
 *
 * 底层调用 WPS Excel 原生 Chart.Export(FileName, FilterName)：
 * - 最简单可靠的图表导出方案
 * - 不经过剪贴板，无 PDF/截屏中转造成的失真
 *
 * 与 PPT 的 wps_ppt_export_slide_as_image 形成 Issue #15 Roadmap 双子工具，
 * 解决 Claude 通过 Python 转图片造成结构失真的痛点。
 */
exports.exportChartAsImageDefinition = {
    name: 'wps_excel_export_chart_as_image',
    description: `将工作表中指定的图表导出为位图图片（PNG/JPG/JPEG/GIF/BMP）。

调用底层 WPS Excel 原生接口 Chart.Export(FileName, FilterName)，最简单可靠，
实现 1:1 像素级还原，避免通过 PDF + pdf2image 中转造成的版式/字体/坐标轴失真。

支持的 format（FilterName）取值：
- PNG（默认，推荐用于截图与无损展示）
- JPG / JPEG（自动按 JPG 滤镜处理，体积更小）
- GIF（限 256 色，适合简单图形）
- BMP（无压缩位图，文件最大）

使用场景：
- "把 Sheet1 上的 Chart 1 导出成 PNG"
- "导出销售分析柱状图给我"
- "把图表保存为高清图片用于报告"

注意：
- outputPath 必须是绝对路径
- 目标图片已存在时默认拒绝（不覆盖已有文件）；确认覆盖才传 overwrite:true
- chartName 可以给**名字**（"Chart 1"、"图表 1"）或**序号**（从 1 开始）；整张表只有一张图时可以**省略**
- 名字找不到时不会给一句裸 COM 报错，而是**列出这张表上现有的图表名**，照着重试即可
- macOS 上建议输出到 ~/Downloads 等用户可写目录，避免沙箱权限拒绝`,
    category: tools_1.ToolCategory.SPREADSHEET,
    inputSchema: {
        type: 'object',
        properties: {
            chartName: {
                type: 'string',
                description: '图表名称（如 "Chart 1"）或序号（从 1 开始）；整张表只有一张图时可省略，会在找不到时列出可选图表',
            },
            outputPath: {
                type: 'string',
                description: '输出图片文件的绝对路径（如 /Users/xxx/Downloads/chart1.png）',
            },
            format: {
                type: 'string',
                enum: ['PNG', 'JPG', 'JPEG', 'GIF', 'BMP'],
                description: '图片格式，默认 PNG',
            },
            sheet: {
                type: 'string',
                description: '工作表名称，不填则使用当前活动工作表',
            },
            overwrite: {
                type: 'boolean',
                description: '目标图片已存在时默认拒绝；确认覆盖才传 true（默认 false）',
            },
        },
        // FIXES 94（W4-1）：chartName 由必填**改为可选**，与同族的 delete_chart 对齐 ——
        // 整张表只有一张图时不必猜名字；名字/序号找不到时会回报可选列表。
        required: ['outputPath'],
    },
};
const exportChartAsImageHandler = async (args) => {
    const { chartName, outputPath, format, sheet, overwrite } = args;
    // 归一化 format：JPEG 在 WPS COM 滤镜表中按 JPG 处理（参考 PPT 同款工具）
    const rawFormat = (format || 'PNG').toUpperCase();
    const filterName = rawFormat === 'JPEG' ? 'JPG' : rawFormat;
    try {
        // 泛型是 data 的类型（WpsApiResponse<T> 自带 success / data / error）。
        const response = await wps_client_1.wpsClient.executeMethod('exportChartAsImage', {
            chartName,
            outputPath,
            format: filterName,
            sheet,
            overwrite: overwrite === true,
        }, wps_1.WpsAppType.SPREADSHEET);
        if (response.success) {
            // FIXES 94（W4-1）：桥回报的是**实际解析到**的那张图（可能是省略 chartName 后自动选中的，
            // 也可能是序号解析出来的），文案用它，调用方才知道自己导出的是哪张。
            const appliedChart = response.data?.chartName || chartName || '';
            const text = `图表导出图片成功！\n` +
                `图表: ${appliedChart}\n` +
                `格式: ${filterName}\n` +
                `输出路径: ${outputPath}` +
                (sheet ? `\n工作表: ${sheet}` : '') +
                (response.data?.overwritten ? '\n提示: 已覆盖原已存在的目标文件（按 overwrite:true 确认覆盖）。' : '');
            return {
                id: (0, uuid_1.v4)(),
                success: true,
                content: [{ type: 'text', text }],
            };
        }
        else {
            return {
                id: (0, uuid_1.v4)(),
                success: false,
                content: [{ type: 'text', text: `导出图表为图片失败: ${response.error}` }],
                error: response.error,
            };
        }
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return {
            id: (0, uuid_1.v4)(),
            success: false,
            content: [{ type: 'text', text: `导出图表为图片出错: ${errMsg}` }],
            error: errMsg,
        };
    }
};
exports.exportChartAsImageHandler = exportChartAsImageHandler;
// ==================== 4. 导出区域为图片 ====================
/**
 * 将指定区域导出为位图图片
 *
 * 经典做法：Range.CopyPicture + 临时 ChartObject + Chart.Paste + Chart.Export：
 * 1. range.CopyPicture(xlScreen=1, xlBitmap=2) 复制区域为位图到剪贴板
 * 2. sheet.ChartObjects.Add(0, 0, range.Width, range.Height) 创建同尺寸临时图表
 * 3. tempChart.Chart.Paste() 把剪贴板位图粘贴到图表
 * 4. tempChart.Chart.Export(outputPath, format) 导出图表为图片
 * 5. tempChart.Delete() 清理临时图表
 *
 * 注意：headless 模式与某些 WPS 版本可能因剪贴板冲突失败，handler 内部需 try/catch + 清理。
 */
exports.exportRangeAsImageDefinition = {
    name: 'wps_excel_export_range_as_image',
    description: `将工作表中指定区域导出为位图图片（PNG/JPG/JPEG/GIF/BMP）。

实现原理（经典临时图表法）：
1. Range.CopyPicture 把区域复制为位图到剪贴板
2. 临时插入一个等尺寸 ChartObject
3. Chart.Paste 把剪贴板位图贴入图表
4. Chart.Export 导出图表为图片
5. 删除临时图表

效果：1:1 还原单元格内容、字体、边框、合并单元格、单元格背景色等所有视觉元素，
避免通过 PDF + pdf2image 中转造成的版式失真。

支持的 format 取值：
- PNG（默认）/ JPG / JPEG / GIF / BMP（JPEG 在底层归一化为 JPG）

使用场景：
- "把 A1:F20 表格导出成 PNG"
- "导出当前月份的销售统计表为图片用于报告"
- "把这块数据区域保存为图片粘贴到 PPT"

注意：
- outputPath 必须是绝对路径
- 目标图片已存在时默认拒绝（不覆盖已有文件）；确认覆盖才传 overwrite:true
- 此方法依赖剪贴板，并发或 headless 模式下可能失败，handler 内部已包含临时图表清理与异常回滚
- range 必须为合法 A1 范围格式（如 "A1:F20"），不支持命名范围`,
    category: tools_1.ToolCategory.SPREADSHEET,
    inputSchema: {
        type: 'object',
        properties: {
            range: {
                type: 'string',
                description: '区域地址（如 "A1:F20"）',
            },
            outputPath: {
                type: 'string',
                description: '输出图片文件的绝对路径（如 /Users/xxx/Downloads/range.png）',
            },
            format: {
                type: 'string',
                enum: ['PNG', 'JPG', 'JPEG', 'GIF', 'BMP'],
                description: '图片格式，默认 PNG',
            },
            sheet: {
                type: 'string',
                description: '工作表名称，不填则使用当前活动工作表',
            },
            overwrite: {
                type: 'boolean',
                description: '目标图片已存在时默认拒绝；确认覆盖才传 true（默认 false）',
            },
        },
        required: ['range', 'outputPath'],
    },
};
const exportRangeAsImageHandler = async (args) => {
    const { range, outputPath, format, sheet, overwrite } = args;
    // 校验 range 格式（与 createChart 保持一致）
    if (!range || !/^[A-Z]+[0-9]+(:[A-Z]+[0-9]+)?$/i.test(range)) {
        return {
            id: (0, uuid_1.v4)(),
            success: false,
            content: [
                {
                    type: 'text',
                    text: `区域格式无效，应为类似 A1:F20 的格式，当前传入: ${range}`,
                },
            ],
            error: '区域格式无效',
        };
    }
    // 归一化 format：JPEG → JPG
    const rawFormat = (format || 'PNG').toUpperCase();
    const filterName = rawFormat === 'JPEG' ? 'JPG' : rawFormat;
    try {
        const response = await wps_client_1.wpsClient.executeMethod('exportRangeAsImage', {
            range,
            outputPath,
            format: filterName,
            sheet,
            overwrite: overwrite === true,
        }, wps_1.WpsAppType.SPREADSHEET);
        if (response.success) {
            const text = `区域导出图片成功！\n` +
                `区域: ${range}\n` +
                `格式: ${filterName}\n` +
                `输出路径: ${outputPath}` +
                (sheet ? `\n工作表: ${sheet}` : '') +
                (response.data?.overwritten ? '\n提示: 已覆盖原已存在的目标文件（按 overwrite:true 确认覆盖）。' : '');
            return {
                id: (0, uuid_1.v4)(),
                success: true,
                content: [{ type: 'text', text }],
            };
        }
        else {
            return {
                id: (0, uuid_1.v4)(),
                success: false,
                content: [{ type: 'text', text: `导出区域为图片失败: ${response.error}` }],
                error: response.error,
            };
        }
    }
    catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        return {
            id: (0, uuid_1.v4)(),
            success: false,
            content: [{ type: 'text', text: `导出区域为图片出错: ${errMsg}` }],
            error: errMsg,
        };
    }
};
exports.exportRangeAsImageHandler = exportRangeAsImageHandler;
/**
 * 导出所有图表相关的Tools
 */
exports.chartTools = [
    { definition: exports.createChartDefinition, handler: exports.createChartHandler },
    { definition: exports.updateChartDefinition, handler: exports.updateChartHandler },
    { definition: exports.exportChartAsImageDefinition, handler: exports.exportChartAsImageHandler },
    { definition: exports.exportRangeAsImageDefinition, handler: exports.exportRangeAsImageHandler },
];
exports.default = exports.chartTools;
//# sourceMappingURL=chart.js.map