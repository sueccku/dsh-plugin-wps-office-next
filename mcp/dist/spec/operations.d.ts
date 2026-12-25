import { OperationSpec } from './types';
/**
 * 操作拓扑（手工维护）：工具名 → 桥 action / 应用 / effect，以及 AST 推不出的少数例外。
 *
 * 2026-12-22（设计评审第 2 项）由旧的 310 条全量 spec 一次性迁移为瘦身拓扑：summary / params /
 * required / advertised 全部删除——schema、description、required、enum 的唯一真源是 TS ToolDefinition
 * （`mcp/src/tools/**` 与内置工具所在的服务端源码），由 `scripts/gen-tool-surface.mjs` 从 live
 * `tools/list`（full 档）原样写入 `spec/tool-definitions.json`；广告集来自 `toolset.ts`；发送键
 * 由 `scripts/lib/tool-action-map.mjs` 的 AST 抽取决定（`spec/action-keys.json`）；annotations 由
 * 本文件的 `effect` 经 `annotationsFor()` 推导。**不要在这里重新加回 description/schema 副本。**
 *
 * 字段：
 *   - `tool` / `action` / `app` / `effect`：必填；纯本地或内置工具的 action 为 null。
 *   - `engine`：仅非 bridge 工具声明（local = 纯本地 / 本地为主；opaque = 内置门面/逃生舱）。
 *   - `localParams`：handler 自己消费、不以原名发给桥的 schema 参数（分页/校验/折叠/改名）。
 *   - `containers`：被 handler 打包成嵌套对象、由桥展平的 schema 参数。
 *   - `aliases` / `sentKeys`：保留的例外通道，当前没有条目（P1-4 已对齐公开名与桥键；AST 能读出全部发送键）。
 *
 * 维护约束（`test/spec-reproduction.test.mjs` + `test/contract-drift.test.mjs` 强制）：
 *   - 工具集合必须与 live `tools/list`（full）一一对应；
 *   - 有 action 的工具，其 action 必须与 AST 从 handler 解析出的一致；
 *   - 每个 schema 参数必须被发送、或列入 `localParams` / `containers`；
 *   - effect 只能取 read/write/delete/lifecycle/export，并直接决定 annotations 与 readonly 能力边界。
 *
 * 一旦我被修改，请更新此头部注释，并在 docs/FIXES.md 记账。
 */
export declare const operations: OperationSpec[];
//# sourceMappingURL=operations.d.ts.map