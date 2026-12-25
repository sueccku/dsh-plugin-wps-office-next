"use strict";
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
Object.defineProperty(exports, "__esModule", { value: true });
exports.APP_ORDER = void 0;
exports.op = op;
/** 声明式构造器：唯一作用是让 tsc 检查每个条目的字段与类型。 */
function op(spec) {
    if (!spec.tool.startsWith('wps_'))
        throw new Error('tool name must start with wps_: ' + spec.tool);
    const engine = spec.engine || 'bridge';
    // 桥操作必须声明 action；本地/内置工具不得把 action 当占位符乱填（必须为 null）。
    if (engine === 'bridge' && !spec.action)
        throw new Error('a bridge operation needs an action: ' + spec.tool);
    // 'local' may still carry one bridge read (export_notes -> getSlideNotes); 'opaque' must not.
    if (engine === 'opaque' && spec.action)
        throw new Error('an opaque operation cannot carry a bridge action: ' + spec.tool);
    const bad = (list, label) => {
        if (!list)
            return;
        if (!Array.isArray(list))
            throw new Error(label + ' must be an array: ' + spec.tool);
        if (new Set(list).size !== list.length)
            throw new Error(label + ' has duplicates: ' + spec.tool);
    };
    bad(spec.localParams, 'localParams');
    bad(spec.containers, 'containers');
    bad(spec.sentKeys, 'sentKeys');
    if (spec.sentKeys && spec.action === null)
        throw new Error('sentKeys without a bridge action: ' + spec.tool);
    return spec;
}
/** 按 app 分组，供生成器与文档使用。 */
exports.APP_ORDER = ['excel', 'word', 'ppt', 'common'];
//# sourceMappingURL=types.js.map