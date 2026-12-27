/**
 * Input: Excel 允许编辑区域 / 外部链接 / 分页符参数
 * Output: P1（2026-10-19）新增的 Excel 半步工具结果
 * Pos: 工具默认隐藏；COM 细节在 wps-com.ps1 的 allowEditRange/getWorkbookLinks/insertPageBreak。
 */
import { ToolDefinition, ToolHandler, RegisteredTool } from '../../types/tools';
export declare const allowEditRangeDefinition: ToolDefinition;
export declare const allowEditRangeHandler: ToolHandler;
export declare const getLinksDefinition: ToolDefinition;
export declare const getLinksHandler: ToolHandler;
export declare const insertPageBreakDefinition: ToolDefinition;
export declare const insertPageBreakHandler: ToolHandler;
export declare const disconnectLinkDefinition: ToolDefinition;
export declare const disconnectLinkHandler: ToolHandler;
export declare const changeLinkDefinition: ToolDefinition;
export declare const changeLinkHandler: ToolHandler;
export declare const getChartsDefinition: ToolDefinition;
export declare const getChartsHandler: ToolHandler;
export declare const setChartAxisDefinition: ToolDefinition;
export declare const setChartAxisHandler: ToolHandler;
export declare const excelGuardTools: RegisteredTool[];
//# sourceMappingURL=guards.d.ts.map