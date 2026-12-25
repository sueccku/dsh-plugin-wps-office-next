/**
 * Input: 导出备注的路径/格式
 * Output: 备注文本文件
 * Pos: P1-7（2026-10-21）备注/讲义门面的第一步：把全部备注导出成 text/markdown。
 *      不新增桥 action：复用 getSlideNotes({all:true})，文件写入由 MCP 进程完成。
 *      2026-12-20（2026-12-19 审计 P0 任意路径写）：只允许 .md/.txt（大小写不敏感）；
 *      目标已存在时默认拒绝，只有显式 overwrite:true 才替换（非覆盖用 wx 原子创建兜底）；
 *      路径/覆盖校验在调用 WPS 之前完成，读取失败或没有备注时不建目录、不写文件。
 *      2026-12-22（设计评审第 1 项）：新增可选 `WPS_OFFICE_OUTPUT_ROOTS` 输出根白名单
 *      （分号/逗号分隔；启用时只接受绝对路径，归一后必须在某个根下；未设置则行为不变；与桥
 *      Get-WpsOverwriteGuard 使用同一文案/语义，overwrite:true 也不能绕过）；overwrite:true 改为
 *      同目录唯一临时文件 + rename 原子替换（失败清理临时文件、原目标不动；非覆盖仍用 flag:'wx' 原子创建）。
 */
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import {
  ToolDefinition,
  ToolHandler,
  ToolCallResult,
  ToolCategory,
  RegisteredTool,
} from '../../types/tools';
import { wpsClient } from '../../client/wps-client';
import { WpsAppType } from '../../types/wps';

/** 允许导出的文本扩展名（大小写不敏感）。 */
export const EXPORT_NOTES_EXTENSIONS = ['.md', '.txt'] as const;

/** 输出根白名单环境变量名（与 PowerShell 桥 `Get-WpsOverwriteGuard` 一致）。 */
export const OUTPUT_ROOTS_ENV = 'WPS_OFFICE_OUTPUT_ROOTS';

/** 文案里的动作标签（与桥的 camelCase action 标签风格一致）。 */
export const EXPORT_NOTES_ACTION = 'exportNotes';

export type ExportNotesTargetCheck =
  | { ok: true; target: string; overwritten: boolean }
  | { ok: false; error: string };

function stripSurroundingQuotes(value: string): string {
  const s = value.trim();
  if (s.length >= 2 && ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'")))) {
    return s.slice(1, -1).trim();
  }
  return s;
}

/** 展开 %VAR% 形式的 Windows 环境变量（与桥的 [Environment]::ExpandEnvironmentVariables 对齐）。 */
function expandEnvVars(value: string): string {
  return value.replace(/%([^%]+)%/g, (whole: string, name: string) => {
    const v = process.env[name];
    return v === undefined ? whole : v;
  });
}

/**
 * 解析 `WPS_OFFICE_OUTPUT_ROOTS`（分号/逗号分隔；两侧空白、成对引号忽略；%VAR% 展开；相对根按 cwd 归一）。
 * 返回归一化后的绝对根目录列表（去重）；未设置或全空白返回 null（= 不启用白名单，旧行为）。
 * 已设置但没有任何有效条目时返回 []（调用方按配置无效拒绝，fail-closed）。
 */
export function parseOutputRoots(raw: string | undefined = process.env[OUTPUT_ROOTS_ENV]): string[] | null {
  if (raw === undefined || raw.trim() === '') return null;
  const roots: string[] = [];
  for (const part of raw.split(/[;,]/)) {
    const cleaned = stripSurroundingQuotes(expandEnvVars(part));
    if (!cleaned) continue;
    const abs = resolve(cleaned);
    if (!roots.includes(abs)) roots.push(abs);
  }
  return roots;
}

/**
 * target 是否位于 root（含 root 自身）之下。两边先归一成绝对路径；按路径段比较，
 * 大小写不敏感（Windows 盘符/目录名），不会把 C:\out 当成 C:\out-evil 的前缀。
 * Windows/Win32 会吞掉路径段末尾的点/空格（`...`、`.. ` 可能被当成 `.`/`..`）：归一化后若某段
 * 去掉尾部点/空格后变成空/`.`/`..`，保守拒绝（与桥 Test-WpsPathUnderRoot 一致；普通 `foo.`
 * 归成 `foo` 后仍在根内，不误伤）。
 */
export function isPathUnderOutputRoot(target: string, root: string): boolean {
  const resolvedTarget = resolve(target);
  const dangerousSegment = resolvedTarget.split(/[\\/]+/).some((seg) => {
    if (seg === '' || seg === '.' || seg === '..') return false;
    const stripped = seg.replace(/[. ]+$/, '');
    return stripped === '' || stripped === '.' || stripped === '..';
  });
  if (dangerousSegment) return false;
  const rel = relative(resolve(root), resolvedTarget);
  if (rel === '') return true;
  if (isAbsolute(rel)) return false;
  return rel.split(sep)[0] !== '..';
}

/** 输出根拒绝文案：与桥 `Get-WpsOverwriteGuard` 逐字一致（仅动作标签不同）。 */
export function outputRootRefusal(target: string, roots: string[], action: string): string {
  return (
    `输出路径不在 ${OUTPUT_ROOTS_ENV} 允许的根目录内：${target}（允许的根：${roots.join('、')}；动作：${action}）` +
    `下一步：把输出改到允许根目录下的路径，或由用户调整环境变量 ${OUTPUT_ROOTS_ENV}（分号/逗号分隔）。`
  );
}

/** 输出根环境变量已设置但无有效条目的拒绝文案：与桥逐字一致。 */
export function invalidOutputRootsRefusal(action: string): string {
  return (
    `${OUTPUT_ROOTS_ENV} 已设置但没有有效的根目录（动作：${action}）。` +
    `下一步：用分号/逗号分隔的绝对目录路径设置它，或取消该环境变量。`
  );
}

/** 启用输出根白名单后相对路径的拒绝文案：与桥逐字一致（COM/WPS 的 cwd 可能与 MCP 进程不同，只接受绝对路径）。 */
export function absolutePathRequiredRefusal(rawPath: string, action: string): string {
  return (
    `启用 ${OUTPUT_ROOTS_ENV} 时输出路径必须是绝对路径：${rawPath}（动作：${action}）` +
    `下一步：把输出路径改成允许根目录下的绝对路径后重试。`
  );
}

/**
 * 纯校验（只做路径解析与存在性检查，不写文件）：
 *   1. 解析成绝对路径后，扩展名必须是 .md / .txt（大小写不敏感），其余一律拒绝；
 *   2. 若设置了 WPS_OFFICE_OUTPUT_ROOTS：只接受绝对路径，且必须位于某个允许根下（overwrite:true 也不能绕过）；
 *   3. 目标已存在时必须显式 overwrite === true，否则拒绝（绝不自动覆盖）。
 * 返回的 overwritten 表示"目标此刻已存在、写入会覆盖它"，仅用于成功文案。
 */
export function checkExportNotesTarget(outputPath: string, overwrite: boolean): ExportNotesTargetCheck {
  const target = resolve(outputPath);
  const ext = extname(target).toLowerCase();
  if (!(EXPORT_NOTES_EXTENSIONS as readonly string[]).includes(ext)) {
    return {
      ok: false,
      error:
        `不支持的输出文件类型: ${target}（只允许 ${EXPORT_NOTES_EXTENSIONS.join(' / ')} 文本文件，当前扩展名: ${ext || '无'}）。` +
        '下一步：把 outputPath 改成 .md 或 .txt 结尾的文件后重试。',
    };
  }
  const roots = parseOutputRoots();
  if (roots !== null) {
    if (roots.length === 0) return { ok: false, error: invalidOutputRootsRefusal(EXPORT_NOTES_ACTION) };
    // 与桥一致：启用白名单时只接受绝对路径（相对路径的归一本在 MCP cwd，COM/WPS 侧未必相同）。
    const rawPath = outputPath.trim();
    if (!isAbsolute(rawPath)) return { ok: false, error: absolutePathRequiredRefusal(rawPath, EXPORT_NOTES_ACTION) };
    if (!roots.some((root) => isPathUnderOutputRoot(target, root))) {
      return { ok: false, error: outputRootRefusal(target, roots, EXPORT_NOTES_ACTION) };
    }
  }
  const exists = existsSync(target);
  if (exists && overwrite !== true) {
    return {
      ok: false,
      error:
        `目标文件已存在，默认不覆盖: ${target}。` +
        '下一步：确认要覆盖时传 overwrite:true 重试；不想覆盖就换一个输出路径。',
    };
  }
  return { ok: true, target, overwritten: exists };
}

/**
 * 把导出内容写到 target：
 * - allowOverwrite=false：`flag:'wx'` 原子创建，目标已存在则抛 EEXIST（绝不覆盖竞态创建的文件）；
 * - allowOverwrite=true：先写同目录唯一临时文件（`.名字.<pid>.<uuid>.tmp`，flag:'wx'），写完整后
 *   `rename` 原子替换目标（同卷；Windows 上走 MoveFileEx REPLACE_EXISTING）。任一步失败都会清理
 *   临时文件并抛出原错误，原目标保持不动（读者只会看到旧内容或完整的新内容，不会看到半截文件）。
 * 返回本次写入方式（atomicReplace / 临时文件路径），供测试与诊断使用。
 */
export function writeExportNotesFile(
  target: string,
  content: string,
  allowOverwrite: boolean
): { atomicReplace: boolean; tempPath?: string } {
  if (!allowOverwrite) {
    writeFileSync(target, content, { encoding: 'utf8', flag: 'wx' });
    return { atomicReplace: false };
  }
  const tempPath = join(dirname(target), `.${basename(target)}.${process.pid}.${uuidv4()}.tmp`);
  try {
    writeFileSync(tempPath, content, { encoding: 'utf8', flag: 'wx' });
  } catch (error) {
    // wx 撞名（uuid 冲突）时绝不删除别人的文件；其它写入错误（如磁盘满）留下半截临时文件，清掉。
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
      try { rmSync(tempPath, { force: true }); } catch { /* best effort */ }
    }
    throw error;
  }
  try {
    renameSync(tempPath, target);
  } catch (error) {
    try { rmSync(tempPath, { force: true }); } catch { /* best effort */ }
    throw error;
  }
  return { atomicReplace: true, tempPath };
}

export const exportNotesDefinition: ToolDefinition = {
  name: 'wps_ppt_export_notes',
  description:
    '把演示文稿全部演讲者备注导出为 text/markdown 文件（每页一节，空备注跳过）。用于交付讲稿/提词稿；不做 Word 排版。' +
    '安全约束：只允许写 .md/.txt 文本文件；目标文件已存在时默认拒绝，只有显式传 overwrite:true 才覆盖（同目录临时文件+原子替换；非覆盖用 wx 原子创建）；' +
    '父目录不存在时会自动创建；若设置了 WPS_OFFICE_OUTPUT_ROOTS（分号/逗号分隔的允许根目录），输出必须是允许根目录内的绝对路径。',
  category: ToolCategory.PRESENTATION,
  inputSchema: {
    type: 'object',
    properties: {
      outputPath: {
        type: 'string',
        description:
          '输出文件路径，必须以 .md 或 .txt 结尾（大小写不敏感）；父目录不存在时会自动创建；若设置了 WPS_OFFICE_OUTPUT_ROOTS，必须是允许根目录内的绝对路径',
      },
      format: { type: 'string', enum: ['markdown', 'text'], description: 'markdown（默认）或 text' },
      overwrite: {
        type: 'boolean',
        description:
          '目标文件已存在时是否允许覆盖；默认 false（拒绝写入并保留原文件）。只有确认要替换已有文件时才传 true；覆盖采用同目录临时文件+重命名原子替换',
      },
    },
    required: ['outputPath'],
  },
};

export const exportNotesHandler: ToolHandler = async (args: Record<string, unknown>): Promise<ToolCallResult> => {
  const { outputPath, format, overwrite } = args as { outputPath?: string; format?: string; overwrite?: boolean };
  if (!outputPath || !outputPath.trim()) {
    return { id: uuidv4(), success: false, content: [{ type: 'text', text: 'outputPath 不能为空' }], error: '缺少输出路径' };
  }
  // 只认真正的 true：即使绕过注册层直接传 "false"/1，也按"不覆盖"处理（PowerShell [bool]'false' 为 true）。
  const allowOverwrite = overwrite === true;
  // 路径/扩展名/输出根/覆盖校验必须在调用 WPS 之前：被拒绝的调用不启动宿主、不碰文件。
  const checked = checkExportNotesTarget(outputPath, allowOverwrite);
  if (!checked.ok) {
    return { id: uuidv4(), success: false, content: [{ type: 'text', text: checked.error }], error: checked.error };
  }
  const target = checked.target;
  try {
    const response = await wpsClient.executeMethod<{
      total?: number;
      withNotes?: number;
      slides?: Array<{ slideIndex: number; notes: string; hasNotes: boolean }>;
    }>('getSlideNotes', { all: true }, WpsAppType.PRESENTATION);
    if (!response.success) {
      return { id: uuidv4(), success: false, content: [{ type: 'text', text: `读取备注失败: ${response.error}` }], error: response.error };
    }
    const slides = response.data?.slides || [];
    const isMarkdown = (format || 'markdown') !== 'text';
    const lines: string[] = [];
    if (isMarkdown) lines.push('# 演讲备注\n');
    let exported = 0;
    for (const slide of slides) {
      if (!slide.hasNotes) continue;
      exported++;
      const title = isMarkdown ? `## 第 ${slide.slideIndex} 页` : `== 第 ${slide.slideIndex} 页 ==`;
      lines.push(title, '', slide.notes.trim(), '');
    }
    if (exported === 0) {
      // 没有备注时不建目录、不写文件，也不改动已存在的目标（即使 overwrite:true）。
      return { id: uuidv4(), success: true, content: [{ type: 'text', text: `没有可导出的备注（共 ${slides.length} 页），未写入任何文件` }] };
    }
    // 保留自动建目录行为：只有确定要写允许的文本文件时才创建父目录。
    mkdirSync(dirname(target), { recursive: true });
    const overwritten = allowOverwrite && existsSync(target);
    try {
      // 未显式 overwrite 时用 wx 原子创建：即使校验之后目标才被别的进程创建，也绝不覆盖。
      // 显式 overwrite:true 时用同目录临时文件 + rename 原子替换（失败清理临时文件、原目标不动）。
      writeExportNotesFile(target, lines.join('\n'), allowOverwrite);
    } catch (error) {
      if (!allowOverwrite && (error as NodeJS.ErrnoException).code === 'EEXIST') {
        const raced = checkExportNotesTarget(target, false);
        const message = raced.ok ? `目标文件已存在，默认不覆盖: ${target}` : raced.error;
        return { id: uuidv4(), success: false, content: [{ type: 'text', text: message }], error: message };
      }
      throw error;
    }
    return {
      id: uuidv4(),
      success: true,
      content: [
        {
          type: 'text',
          text:
            `备注已导出: ${target}\n有备注 ${exported}/${slides.length} 页\n` +
            (overwritten ? '已覆盖已有文件（overwritten=true）' : '已写入新文件（overwritten=false）'),
        },
      ],
    };
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : String(error);
    return { id: uuidv4(), success: false, content: [{ type: 'text', text: `导出备注出错: ${errMsg}` }], error: errMsg };
  }
};

export const pptExportTools: RegisteredTool[] = [
  { definition: exportNotesDefinition, handler: exportNotesHandler },
];
