/**
 * Input: active toolset mode and the registered tool catalog
 * Output: the tool definitions advertised to the model
 * Pos: Single place where the model-facing tool surface is curated.
 *      Every registered tool stays callable through the wps_call dispatcher; only the
 *      advertised subset costs tokens on every request.
 *      D4（2026-10-11）：广告面按真实走查的调用数据从 86 扩到 95（依据写在 STANDARD_TOOLS 的 D4 注释块里）。
 *      2026-12-20 审计修复 B：compactDescription 改为「句/条目」级抽取（先保关键约束句，再补开头语境，
 *      默认最多 800 字符（2026-12-26 由 300 上调，FIXES 135：恢复新增规则后的完整工具描述），不再硬砍首句）；
 *      wps_help 评分加入工具名精确/前缀权重、首句命中权重、
 *      中文→英文词根同义词扩展（只做加分，不对原文失配的工具误报）与更稳定的排序辅助函数。
 *      2026-12-22 设计评审第 7 项：wps_help 默认分页（app 目录 30 / query 搜索 8）与摘要 ≤40 字
 *      （helpSummary：完整描述 >40 字时摘要必带 `…`；匹配/排序仍用完整描述）；跨应用场景改为
 *      已广告直达工具（recipe 现用 excel_read_range / ppt_add_slide / ppt_set_slide_content）。
 *      一旦我被修改，请更新我的头部注释。
 */
import { ToolDefinition } from '../types/tools';
/** Advertised surface presets. */
export type ToolsetMode = 'minimal' | 'standard' | 'full';
/** Mode used when WPS_OFFICE_TOOLSET is unset or invalid. */
export declare const DEFAULT_MODE: ToolsetMode;
/** Tools that are always advertised: the dispatcher facade. */
export declare const FACADE_TOOLS: string[];
/**
 * Curated high-frequency tools for the standard mode. Everything else stays reachable
 * through wps_call; wps_help lists and describes the hidden tail on demand.
 */
export declare const STANDARD_TOOLS: string[];
/** Resolve a raw environment value into a supported mode. */
export declare function resolveMode(raw?: string): ToolsetMode;
/** Names advertised for a mode, in catalog order. */
export declare function selectToolNames(mode: ToolsetMode, allNames: string[]): string[];
/** Tool definitions advertised for a mode. */
export declare function selectTools(mode: ToolsetMode, tools: ToolDefinition[]): ToolDefinition[];
/**
 * Shorten a tool description for the advertised surface. Full text stays available through wps_help.
 *
 * 2026-12-20 审计 P1-2：旧实现取「第一个句号前」的句子，29/100 个广告工具因此丢掉了安全默认/成功语义
 * （wps_batch 的 stopOnError/status/results[].success、open 默认只读、close 默认不保存、
 * set_page_setup 的「横向必须带 paperSize」、get_document_text 的 10,000 上限、replace_range 的修订模式…）。
 * 现在按「句/条目」挑，而不是按字符砍：
 *   1. 首句（工具用途）必留；
 *   2. 带硬约束关键词的句子/条目（DESCRIPTION_CONSTRAINT_RE）优先保留（单句过长/放不下才放弃）；
 *   3. 开头段落里其余的短句（用途/上下文）在预算内补回；
 *   4. 超出 max 时在句号处收尾；只有整个单元放不下才硬截断。默认 max 历史：110 → 300（2026-12-20 审计）
 *      → 800（2026-12-26，FIXES 135：300 让 wps_ppt_add_slide 新增写入规则后展平 318 字被抽成 30 字）：
 *      描述 <= 800 字符的工具原样展示（不再截断），超过的才抽取；standard 面总字节仍须 <= 120,000。
 */
export declare function compactDescription(text: string, max?: number): string;
/** wps_help 列表摘要上限（2026-12-22 设计评审第 7 项：默认分页 30 / query 前 8 / 摘要 ≤40 字）。 */
export declare const HELP_SUMMARY_MAX = 40;
/** wps_help {app}（无 query、无显式 limit）默认每页条数。 */
export declare const HELP_APP_DEFAULT_LIMIT = 30;
/** wps_help {query}（无显式 limit）默认返回条数。 */
export declare const HELP_QUERY_DEFAULT_LIMIT = 8;
/** wps_help 显式 limit 的上限（与旧行为一致）。 */
export declare const HELP_LIMIT_MAX = 500;
/**
 * wps_help 列表里的摘要：≤ max（默认 40）字符，且只要完整描述被截短就**必带 `…` 截断标记**。
 * 选句仍复用 compactDescription（优先保留硬约束句），但不再让「恰好以句号收尾」的短摘要伪装成完整描述。
 * 注意：匹配/排序（scoreToolHelpMatchExpanded）用的是完整 description，不经这里，摘要截断不影响排序。
 */
export declare function helpSummary(text: string, max?: number): string;
/**
 * Split a wps_help free-text query into searchable tokens.
 * Whitespace and punctuation separate tokens; CJK runs stay whole because there is
 * nothing to split on, and the bigram path below covers those.
 */
export declare function tokenizeHelpQuery(query: string): string[];
/**
 * Relevance score for a wps_help query against one tool; 0 means "not a match".
 *
 * A model asks in whatever words fit its task ("close workbook 关闭", "新建 文档 create
 * new"), so a whole-phrase substring test answered "matched: 0" for queries a human would
 * call obvious. Score per token instead, and give CJK queries a bigram path: a space-less
 * query like "关闭工作簿" is not a substring of "关闭指定的Excel工作簿" but shares three of
 * its four bigrams.
 */
export declare function scoreToolHelpMatch(name: string, description: string, query: string, tokens: string[]): number;
/**
 * User words that do not appear in any tool name/description but are the normal way a Chinese
 * office user names the task. Expanded terms are scored in addition to the original query; this
 * keeps the original bigram behaviour while letting "题注/文献/母版" reach the right family.
 */
export declare const HELP_SYNONYMS: Record<string, string[]>;
/** Expand a free-text query with the synonym groups it contains (deduplicated, original first). */
export declare function expandHelpQuery(query: string): string[];
/**
 * Score a query with synonym expansion（2026-12-20 审计 P1-10）。
 *
 * 旧实现取「原文与各扩展词得分中的最大值」：对「保存」这种原文只在描述里顺带出现的查询，
 * 所有命中工具都是同一个分数，排序只能靠 hidden-first + 字母序。现在改为：
 *   - 原文命中（工具名/首句/token/bigram）拿满分；
 *   - 同义词扩展中最好的一个只按 60% 加分（`0.6 * bestExpanded`），作为「语义相关」的加权；
 * 这样「工具名/首句就写着 save/export/format/protect/compare」的直达工具会稳定排前，
 * 而只有扩展词能命中的工具仍能出现（原文得分为 0 时 `0.6 * expanded > 0`）。
 */
export declare function scoreToolHelpMatchExpanded(name: string, description: string, query: string, tokens: string[]): number;
/**
 * 查询词根（ASCII 同义词/token，规范化成无分隔小写）：用于同分排序时判断「工具名里是否就带查询词根」。
 * 中文词根本身无法在英文工具名里做子串匹配，由评分里的中文 bigram/描述命中处理。
 */
export declare function helpQueryNameRoots(query: string): string[];
/** 工具名（去分隔小写）是否包含任一词根。 */
export declare function helpNameMatchesQueryRoot(name: string, roots: string[]): boolean;
/** Scenario entry: a natural-language task -> the tools + recipe that implement it. */
export interface HelpScenarioHint {
    keywords: string[];
    tools: string[];
    recipe: string;
    note?: string;
}
export declare const HELP_SCENARIOS: HelpScenarioHint[];
/** Return scenario hints matching a user query. */
export declare function matchHelpScenarios(query: string): HelpScenarioHint[];
//# sourceMappingURL=toolset.d.ts.map