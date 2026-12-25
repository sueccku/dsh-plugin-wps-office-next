import { ToolDefinition, ToolHandler, RegisteredTool } from '../../types/tools';
/** 允许导出的文本扩展名（大小写不敏感）。 */
export declare const EXPORT_NOTES_EXTENSIONS: readonly [".md", ".txt"];
/** 输出根白名单环境变量名（与 PowerShell 桥 `Get-WpsOverwriteGuard` 一致）。 */
export declare const OUTPUT_ROOTS_ENV = "WPS_OFFICE_OUTPUT_ROOTS";
/** 文案里的动作标签（与桥的 camelCase action 标签风格一致）。 */
export declare const EXPORT_NOTES_ACTION = "exportNotes";
export type ExportNotesTargetCheck = {
    ok: true;
    target: string;
    overwritten: boolean;
} | {
    ok: false;
    error: string;
};
/**
 * 解析 `WPS_OFFICE_OUTPUT_ROOTS`（分号/逗号分隔；两侧空白、成对引号忽略；%VAR% 展开；相对根按 cwd 归一）。
 * 返回归一化后的绝对根目录列表（去重）；未设置或全空白返回 null（= 不启用白名单，旧行为）。
 * 已设置但没有任何有效条目时返回 []（调用方按配置无效拒绝，fail-closed）。
 */
export declare function parseOutputRoots(raw?: string | undefined): string[] | null;
/**
 * target 是否位于 root（含 root 自身）之下。两边先归一成绝对路径；按路径段比较，
 * 大小写不敏感（Windows 盘符/目录名），不会把 C:\out 当成 C:\out-evil 的前缀。
 * Windows/Win32 会吞掉路径段末尾的点/空格（`...`、`.. ` 可能被当成 `.`/`..`）：归一化后若某段
 * 去掉尾部点/空格后变成空/`.`/`..`，保守拒绝（与桥 Test-WpsPathUnderRoot 一致；普通 `foo.`
 * 归成 `foo` 后仍在根内，不误伤）。
 */
export declare function isPathUnderOutputRoot(target: string, root: string): boolean;
/** 输出根拒绝文案：与桥 `Get-WpsOverwriteGuard` 逐字一致（仅动作标签不同）。 */
export declare function outputRootRefusal(target: string, roots: string[], action: string): string;
/** 输出根环境变量已设置但无有效条目的拒绝文案：与桥逐字一致。 */
export declare function invalidOutputRootsRefusal(action: string): string;
/** 启用输出根白名单后相对路径的拒绝文案：与桥逐字一致（COM/WPS 的 cwd 可能与 MCP 进程不同，只接受绝对路径）。 */
export declare function absolutePathRequiredRefusal(rawPath: string, action: string): string;
/**
 * 纯校验（只做路径解析与存在性检查，不写文件）：
 *   1. 解析成绝对路径后，扩展名必须是 .md / .txt（大小写不敏感），其余一律拒绝；
 *   2. 若设置了 WPS_OFFICE_OUTPUT_ROOTS：只接受绝对路径，且必须位于某个允许根下（overwrite:true 也不能绕过）；
 *   3. 目标已存在时必须显式 overwrite === true，否则拒绝（绝不自动覆盖）。
 * 返回的 overwritten 表示"目标此刻已存在、写入会覆盖它"，仅用于成功文案。
 */
export declare function checkExportNotesTarget(outputPath: string, overwrite: boolean): ExportNotesTargetCheck;
/**
 * 把导出内容写到 target：
 * - allowOverwrite=false：`flag:'wx'` 原子创建，目标已存在则抛 EEXIST（绝不覆盖竞态创建的文件）；
 * - allowOverwrite=true：先写同目录唯一临时文件（`.名字.<pid>.<uuid>.tmp`，flag:'wx'），写完整后
 *   `rename` 原子替换目标（同卷；Windows 上走 MoveFileEx REPLACE_EXISTING）。任一步失败都会清理
 *   临时文件并抛出原错误，原目标保持不动（读者只会看到旧内容或完整的新内容，不会看到半截文件）。
 * 返回本次写入方式（atomicReplace / 临时文件路径），供测试与诊断使用。
 */
export declare function writeExportNotesFile(target: string, content: string, allowOverwrite: boolean): {
    atomicReplace: boolean;
    tempPath?: string;
};
export declare const exportNotesDefinition: ToolDefinition;
export declare const exportNotesHandler: ToolHandler;
export declare const pptExportTools: RegisteredTool[];
//# sourceMappingURL=export-notes.d.ts.map