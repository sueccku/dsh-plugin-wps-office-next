/**
 * Input: 无（纯类型与校验工具）
 * Output: 操作拓扑（operation topology）的类型与构造器
 * Pos: P1 契约真源（2026-12-22 设计评审第 2 项后的形态）。
 *
 *      单一事实源分工：
 *        - **schema / description / required / enum** 的唯一真源 = TS ToolDefinition（`mcp/src/tools/**`，
 *          内置 5 个在 `mcp/src/server/mcp-server.ts`），由 `scripts/gen-tool-surface.mjs` 从 live
 *          `tools/list`（full）原样取出写进 `spec/tool-definitions.json`；`compactDescription` 的广告面
 *          快照写进 `spec/advertised-descriptions.json`。
 *        - **本文档的 operations** 只保留机器推不出来的「拓扑」：工具驱动哪个桥 action、属于哪个应用、
 *          效果分类（read/write/delete/lifecycle/export，供 annotations / capability / 文档），以及
 *          少数必须声明的例外（localParams / containers / aliases / sentKeys）。不再重复 summary、
 *          params、required、advertised。
 *        - 广告集（advertised）的唯一真源 = `mcp/src/server/toolset.ts` 的 STANDARD_TOOLS + FACADE_TOOLS，
 *          生成器从编译后的 `mcp/dist/server/toolset.js` 推导，不在本文件重复。
 *        - 每个 action 实际发送的键由 `scripts/lib/tool-action-map.mjs` 用 TypeScript AST 从 handler
 *          源码抽取（`spec/action-keys.json`）；本文件只在 AST 读不到时用 `sentKeys` 显式覆盖。
 *
 *      一旦我被修改，请更新我的头部注释，并在 docs/FIXES.md 记账。
 */

/** 操作类别：决定 MCP annotations、只读能力边界与安全提示。 */
export type OperationEffect = 'read' | 'write' | 'delete' | 'lifecycle' | 'export';

/** 一条操作拓扑（只列声明式数据；schema/description 不在这里重复）。 */
export interface OperationSpec {
  /** 模型看到的工具名，形如 wps_excel_write_range */
  tool: string;
  /** 桥里的 action 名；纯 JS 工具 / 内置门面为 null。必须与 AST 从 handler 解析出的 action 一致。 */
  action: string | null;
  app: 'excel' | 'word' | 'ppt' | 'common';
  effect: OperationEffect;
  /**
   * 执行引擎；缺省 = 'bridge'（handler 把参数交给桥 action）。
   *  - 'local'  ：纯本地工具（proofread_basic），或主体在本地写文件、附带一次桥读取（export_notes）；
   *  - 'opaque' ：内置门面 / 逃生舱（action 为 null，参数由运行期自行处理）。
   */
  engine?: 'bridge' | 'local' | 'opaque';
  /**
   * handler 自己消费、**不会以原名发给桥**的 schema 参数（如 read_range 的 include_header /
   * startRow / maxRows、set_cell_format 的 12 个扁平键、export_notes 的 outputPath/format/overwrite）。
   * 它们要么是本地分页/校验参数，要么在 handler 里被改名或折叠进别的桥键。
   */
  localParams?: string[];
  /** 会被 handler 打包成嵌套对象、由桥展平的 schema 参数名（如 set_cell_format 的 `format`）。 */
  containers?: string[];
  /** 公开参数名 → 桥实际读取的键；P1-4 后应为空，保留字段用于记录例外。 */
  aliases?: Record<string, string>;
  /**
   * 显式覆盖“该工具发给桥的键集”。仅当 AST 无法表达时才使用（例如 handler 动态拼键）；
   * 当前全部工具都由 AST 推导，没有使用。声明后仍须通过 action-keys / host 键表校验。
   */
  sentKeys?: string[];
}

/** 废弃名 → 规范工具：派发期解析，不占注册位。 */
export interface DeprecatedAlias {
  tool: string;
  canonical: string;
  reason: string;
  paramMap?: Record<string, string>;
}

/** 声明式构造器：唯一作用是让 tsc 检查每个条目的字段与类型。 */
export function op(spec: OperationSpec): OperationSpec {
  if (!spec.tool.startsWith('wps_')) throw new Error('tool name must start with wps_: ' + spec.tool);
  const engine = spec.engine || 'bridge';
  // 桥操作必须声明 action；本地/内置工具不得把 action 当占位符乱填（必须为 null）。
  if (engine === 'bridge' && !spec.action) throw new Error('a bridge operation needs an action: ' + spec.tool);
  // 'local' may still carry one bridge read (export_notes -> getSlideNotes); 'opaque' must not.
  if (engine === 'opaque' && spec.action) throw new Error('an opaque operation cannot carry a bridge action: ' + spec.tool);
  const bad = (list: string[] | undefined, label: string): void => {
    if (!list) return;
    if (!Array.isArray(list)) throw new Error(label + ' must be an array: ' + spec.tool);
    if (new Set(list).size !== list.length) throw new Error(label + ' has duplicates: ' + spec.tool);
  };
  bad(spec.localParams, 'localParams');
  bad(spec.containers, 'containers');
  bad(spec.sentKeys, 'sentKeys');
  if (spec.sentKeys && spec.action === null) throw new Error('sentKeys without a bridge action: ' + spec.tool);
  return spec;
}

/** 按 app 分组，供生成器与文档使用。 */
export const APP_ORDER: OperationSpec['app'][] = ['excel', 'word', 'ppt', 'common'];
