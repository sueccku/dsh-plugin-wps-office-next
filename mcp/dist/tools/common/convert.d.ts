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
import { ToolDefinition, ToolHandler, RegisteredTool } from '../../types/tools';
/**
 * 转换为PDF格式
 * 支持Word、Excel、PPT文档一键转PDF
 */
export declare const convertToPdfDefinition: ToolDefinition;
export declare const convertToPdfHandler: ToolHandler;
/**
 * 格式互转
 * 支持docx<->doc, xlsx<->xls, pptx<->ppt等多种格式转换
 */
export declare const convertFormatDefinition: ToolDefinition;
export declare const convertFormatHandler: ToolHandler;
/**
 * 导出所有转换相关的Tools
 */
export declare const convertTools: RegisteredTool[];
export default convertTools;
//# sourceMappingURL=convert.d.ts.map