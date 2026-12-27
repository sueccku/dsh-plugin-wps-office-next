/**
 * Input: Word 域 / 选区 / 保护的参数
 * Output: 这些能力的工具结果
 * Pos: P1（2026-10-19）新增的 Word 结构能力。工具默认隐藏，不占广告面。
 *      每个 handler 都只做 dispatch；COM 细节在 mcp/scripts/wps-com.ps1 的对应 action。
 */
import { ToolDefinition, ToolHandler, RegisteredTool } from '../../types/tools';
export declare const getFieldsDefinition: ToolDefinition;
export declare const getFieldsHandler: ToolHandler;
export declare const updateFieldsDefinition: ToolDefinition;
export declare const updateFieldsHandler: ToolHandler;
export declare const selectRangeDefinition: ToolDefinition;
export declare const selectRangeHandler: ToolHandler;
export declare const protectDocumentDefinition: ToolDefinition;
export declare const protectDocumentHandler: ToolHandler;
export declare const getProtectionDefinition: ToolDefinition;
export declare const getProtectionHandler: ToolHandler;
export declare const insertCaptionDefinition: ToolDefinition;
export declare const insertCaptionHandler: ToolHandler;
export declare const setTableFormulaDefinition: ToolDefinition;
export declare const setTableFormulaHandler: ToolHandler;
export declare const insertTableOfFiguresDefinition: ToolDefinition;
export declare const insertTableOfFiguresHandler: ToolHandler;
export declare const compareDocumentsDefinition: ToolDefinition;
export declare const compareDocumentsHandler: ToolHandler;
export declare const updateStyleDefinition: ToolDefinition;
export declare const updateStyleHandler: ToolHandler;
export declare const setContentControlDefinition: ToolDefinition;
export declare const setContentControlHandler: ToolHandler;
export declare const resolveRevisionsDefinition: ToolDefinition;
export declare const resolveRevisionsHandler: ToolHandler;
export declare const createLabelSheetDefinition: ToolDefinition;
export declare const createLabelSheetHandler: ToolHandler;
export declare const createEnvelopeDefinition: ToolDefinition;
export declare const createEnvelopeHandler: ToolHandler;
export declare const wordStructureTools: RegisteredTool[];
//# sourceMappingURL=structure.d.ts.map