/**
 * Input: Word 长尾工具的调用参数
 * Output: 内容控件 / 脚注尾注 / 索引 / 交叉引用 / 邮件合并 的执行结果
 * Pos: Word 长尾（P3-4，D2 的最后一块）。支持面已用裸 COM 量过（test/.artifacts/e2e/word-probe*.ps1）。
 *      一旦我被修改，请更新我的头部注释，并在 docs/FIXES.md 记账。
 */
import { ToolDefinition, ToolHandler, RegisteredTool } from '../../types/tools';
/** 内容控件（读） */
export declare const getContentControlsDefinition: ToolDefinition;
export declare const getContentControlsHandler: ToolHandler;
/** 内容控件（加） */
export declare const addContentControlDefinition: ToolDefinition;
export declare const addContentControlHandler: ToolHandler;
/** 脚注 / 尾注（加） */
export declare const addFootnoteDefinition: ToolDefinition;
export declare const addFootnoteHandler: ToolHandler;
export declare const addEndnoteDefinition: ToolDefinition;
export declare const addEndnoteHandler: ToolHandler;
/** 脚注 / 尾注（读） */
export declare const getNotesDefinition: ToolDefinition;
export declare const getNotesHandler: ToolHandler;
/** 索引 */
export declare const insertIndexDefinition: ToolDefinition;
export declare const insertIndexHandler: ToolHandler;
/** 交叉引用 */
export declare const insertCrossReferenceDefinition: ToolDefinition;
export declare const insertCrossReferenceHandler: ToolHandler;
/** 邮件合并 */
export declare const mailMergeDefinition: ToolDefinition;
export declare const mailMergeHandler: ToolHandler;
export declare const wordLongTailTools: RegisteredTool[];
export default wordLongTailTools;
//# sourceMappingURL=longtail.d.ts.map