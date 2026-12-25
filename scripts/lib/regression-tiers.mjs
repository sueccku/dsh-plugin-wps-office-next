/** 真机回归测试的**风险分层**与「改动 → 建议跑什么」的映射 —— 唯一来源。
 *
 * 背景（2026-12-22，设计评审第 5 项）：`scripts/run-tests.ps1` 以前只能整轮或 `-Filter <wildcard>`。
 * 整轮约 15 分钟，普通改动不值得；`-Filter` 又完全靠人记得哪些文件相关。这里给三层：
 *
 *   smoke  约 6–8 个文件 / ≤3 分钟：改到一个普通工具、想快速确认“核心安全语义没坏”时用；
 *   core   约 33 个文件：覆盖 2026-12-19/22 这一轮修复集（目标绑定/写前守卫、覆盖保护、
 *          error/warning 契约、诚实汇报、三应用契约修复、mail_merge 等），改桥/宿主/运行时必跑；
 *   full   全部 `test/*.test.mjs`（动态读目录，新测试自动进入）——等同整轮。
 *
 * 本文件只给**建议**，不改变 AGENTS.md 的授权：整轮 / e2e / install 验收仍只在 push 前由用户说「跑」。
 * `scripts/run-tests.ps1 -Tier smoke|core|full` 与 `scripts/suggest-regression.mjs` 都读这里。
 *
 * 维护规则：
 *   - `smoke`/`core` 是**显式清单**（可审计、可按耗时预算调整）；新增文件若未列入，只属于 `full`，
 *     `selectTier` 会跳过不存在的名字（测试可能尚未创建），但不会把未列出的文件塞进子集。
 *   - `full` 永远动态解析，不写死文件名 —— 新测试不需要改这里就会进入整轮。
 *   - 单工具 → 域的映射按 `mcp/src/tools/<app>/` 前缀 + 下面的 DOMAIN_TESTS；桥/宿主/运行时 →
 *     `core`；纯文档 → 建议不跑 WPS；spec/生成器/静态测试 → `gates:quick` 里的静态集合。
 */
import { readdirSync } from "node:fs";
import { join } from "node:path";

/** 风险分层（文件名相对于 `test/`）。`full` 是哨兵：由 `selectTier`/`allTestFiles` 动态解析。 */
export const TIERS = {
  smoke: Object.freeze([
    "open-safety.test.mjs",
    "close-safety.test.mjs",
    "destructive-guard.test.mjs",
    "error-wording.test.mjs",
    "honest-reporting.test.mjs",
    "target-identity.test.mjs",
    "target-binding.test.mjs",
    "excel-contract-fixes.test.mjs",
  ]),
  core: Object.freeze([
    // —— 与 smoke 重合的核心安全面 ——
    "open-safety.test.mjs",
    "close-safety.test.mjs",
    "destructive-guard.test.mjs",
    "error-wording.test.mjs",
    "honest-reporting.test.mjs",
    "target-identity.test.mjs",
    "target-binding.test.mjs",
    "excel-contract-fixes.test.mjs",
    // —— 本轮修复集：输出覆盖 / 只读 / 错误与警告契约 / 目标守卫 ——
    "output-safety.test.mjs",
    "error-contract.test.mjs",
    "warning-channel.test.mjs",
    "warnings.test.mjs",
    "target-ambiguity.test.mjs",
    "contract-gaps.test.mjs",
    // —— Excel 域 ——
    "cell-format.test.mjs",
    "excel-range.test.mjs",
    "excel-page-setup.test.mjs",
    "excel-remove-duplicates.test.mjs",
    "sheet-ops.test.mjs",
    "range-limits.test.mjs",
    "find-replace.test.mjs",
    // —— Word 域 ——
    "word-longtail.test.mjs",
    "word-range-format.test.mjs",
    "word-section-layout.test.mjs",
    "word-paragraph-units.test.mjs",
    "word-lifecycle.test.mjs",
    "word-produce.test.mjs",
    "word-common-coverage.test.mjs",
    // —— PPT 域 ——
    "ppt-contract-fixes.test.mjs",
    "ppt-shape-position.test.mjs",
    "ppt-slide-index.test.mjs",
    // —— 跨域 / 生命周期 ——
    "file-ops.test.mjs",
    "merged-tools.test.mjs",
  ]),
  /** `"all"` = 全部 `test/*.test.mjs`（动态；见 `selectTier("full")`）。 */
  full: "all",
};

export const TIER_NAMES = Object.freeze(["smoke", "core", "full"]);

/** 运行期宽松取整：smoke 约 8 个；core 约 33 个。测试新增/删除后只影响实际存在的文件。 */
export function allTestFiles(root = process.cwd()) {
  return readdirSync(join(root, "test"), { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith(".test.mjs"))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));
}

/** `tier` 清单里在当前目录**不存在**的文件（用于提示；不会让 `-Tier` 失败）。 */
export function missingTierFiles(tier, allFiles) {
  if (tier === "full") return [];
  const have = new Set(allFiles);
  return TIERS[tier].filter((f) => !have.has(f));
}

/**
 * 选出一个 tier 的实际文件清单（相对 `test/` 的文件名，已排序）。
 * - `full`：当前 `test/*.test.mjs` 全量（新测试自动进入）；
 * - `smoke` / `core`：显式清单 ∩ 当前存在的文件（未创建的测试静默跳过，由 missingTierFiles 报告）。
 * @param {"smoke"|"core"|"full"} tier
 * @param {{root?: string, allFiles?: string[]}} [opts]
 */
export function selectTier(tier, opts = {}) {
  if (!TIER_NAMES.includes(tier)) {
    throw new Error("未知 tier: " + tier + "（可用：" + TIER_NAMES.join(" | ") + "）");
  }
  const all = opts.allFiles || allTestFiles(opts.root || process.cwd());
  if (tier === "full") return all.slice();
  const have = new Set(all);
  return TIERS[tier].filter((f) => have.has(f)).sort((a, b) => a.localeCompare(b));
}

// —— DOMAIN_TESTS：单工具 → 域的直接相关测试 -------------------------------------------------
// 前缀规则（excel-* / word-* / ppt-*）自动并入；这里补不按前缀命名的跨域测试。
// 只做建议；实际运行时文件必须存在于 test/ 才会被列出。
export const DOMAIN_TESTS = Object.freeze({
  excel: Object.freeze([
    "cell-format.test.mjs",
    "sheet-ops.test.mjs",
    "range-limits.test.mjs",
    "find-replace.test.mjs",
    "excel-sheet-resolve.test.mjs",
    "merged-tools.test.mjs",
    "output-safety.test.mjs",
    "contract-gaps.test.mjs",
  ]),
  word: Object.freeze([
    "find-replace.test.mjs",
    "file-ops.test.mjs",
    "merged-tools.test.mjs",
    "output-safety.test.mjs",
    "word-common-coverage.test.mjs",
  ]),
  ppt: Object.freeze([
    "target-ambiguity.test.mjs",
    "output-safety.test.mjs",
    "ppt-coverage.test.mjs",
  ]),
  common: Object.freeze([
    "open-safety.test.mjs",
    "close-safety.test.mjs",
    "destructive-guard.test.mjs",
    "confirm-dialog.test.mjs",
    "file-ops.test.mjs",
    "output-safety.test.mjs",
    "error-wording.test.mjs",
    "error-contract.test.mjs",
    "honest-reporting.test.mjs",
    "target-identity.test.mjs",
    "target-binding.test.mjs",
    "warning-channel.test.mjs",
    "warnings.test.mjs",
    "merged-tools.test.mjs",
  ]),
});

/** 某域的**当前存在**测试（前缀 + 显式清单，去重排序）。 */
export function domainTests(domain, allFiles) {
  const have = new Set(allFiles);
  const prefix = domain + "-";
  const out = new Set();
  for (const f of allFiles) if (f.startsWith(prefix)) out.add(f);
  for (const f of DOMAIN_TESTS[domain] || []) if (have.has(f)) out.add(f);
  return [...out].sort((a, b) => a.localeCompare(b));
}

// —— 路径 → 建议映射 -------------------------------------------------------------------------
// 说明（也用于 `node scripts/suggest-regression.mjs --help`）：
//   * mcp/scripts/**、host/**、mcp/src/{server,client,utils,types}/**、mcp/src/tools/<未知域> →
//     建议 tier=core（核心运行时/桥/宿主，改动影响面大；整轮由用户决定）；
//   * mcp/src/tools/{excel,word,ppt,common}/** → 该域的直接相关测试（tier 视文件集合：全在 smoke 才建议 smoke，否则 core）；
//   * mcp/src/spec/**、spec/**、gen-tool-surface/tool-action-map/param-contract/extract-spec/build-host-actions
//     → core（契约变更影响全工具面）+ 静态 spec/contract 测试；
//   * skills/**、gen-skill-tools → 只建议静态 skill-quality（不跑 WPS）；
//   * docs/**、README/HANDOFF/AGENTS、gen-numbers/lint/fixes-index → 不跑 WPS（gates:docs）；
//   * test/<x>.test.mjs → 自身（静态测试 → staticTests；WPS 测试 → files）；新测试即使不在 smoke/core 也会被列出；
//   * 门禁/测试基础设施（run-gates/run-tests/tiers/harness 等）→ 静态自检 + gates:quick；
//   * 其它（package.json → gates:package、ci.yml → gates:release 等）。
// 输出只是**建议**：是否跑、跑多少，仍按 AGENTS.md（用户说「跑」才跑整轮 / e2e / install）。

const STATIC_FILES = [
  "spec-reproduction.test.mjs",
  "contract-drift.test.mjs",
  "runtime-contract.test.mjs",
  "mcp-runtime-rules.test.mjs",
  "p1-surface.test.mjs",
  "tool-schema-fixes.test.mjs",
  "contract-gaps.test.mjs",
  "watchdog.test.mjs",
  "write-policy-gate.test.mjs",
  "logging-safety.test.mjs",
  "target-binding-unit.test.mjs",
  "eval-smoke-static.test.mjs",
  "harness-usage-gate.test.mjs",
];

const RULES = [
  // 桥 / 宿主
  { match: /^(mcp\/scripts\/|host\/)/, tier: "core", static: ["write-policy-gate.test.mjs", "com-boundary-gate.test.mjs"], gates: ["npm run gates:quick"], reason: "桥 / 宿主源码：core（覆盖写策略、错误契约、目标守卫；整轮由用户决定）" },
  // 工具域
  { match: /^mcp\/src\/tools\/excel\//, domain: "excel", reason: "Excel 工具 → Excel 域测试" },
  { match: /^mcp\/src\/tools\/word\//, domain: "word", reason: "Word 工具 → Word 域测试" },
  { match: /^mcp\/src\/tools\/ppt\/export-notes\.ts$/, domain: "ppt", static: ["export-notes-safety.test.mjs"], reason: "PPT export_notes（TS 写文件 + 覆盖/根目录策略）→ 静态安全测试 + PPT 域" },
  { match: /^mcp\/src\/tools\/ppt\//, domain: "ppt", reason: "PPT 工具 → PPT 域测试" },
  { match: /^mcp\/src\/tools\/common\//, domain: "common", reason: "通用工具 → 公共安全/文件域测试" },
  { match: /^mcp\/src\/tools\//, tier: "core", static: ["tool-schema-fixes.test.mjs"], gates: ["npm run gates:quick"], reason: "未归域的工具源码：core" },
  // 客户端 / 服务端 / 日志 / 类型
  { match: /^mcp\/src\/utils\/logger\.ts$/, tier: "none", static: ["logging-safety.test.mjs"], gates: ["npm run gates:quick"], reason: "日志脱敏/轮转：静态 logging-safety 即可（不跑 WPS）" },
  { match: /^mcp\/src\/client\/com-host\.ts$/, tier: "core", static: ["watchdog.test.mjs", "target-binding-unit.test.mjs", "write-policy-gate.test.mjs"], gates: ["npm run gates:quick"], reason: "COM 客户端 / 超时 / 错误分类：core + 静态 watchdog" },
  { match: /^mcp\/src\/client\//, tier: "core", static: ["target-binding-unit.test.mjs", "runtime-contract.test.mjs", "watchdog.test.mjs"], gates: ["npm run gates:quick"], reason: "客户端（目标绑定 / 超时）：core + 静态单测" },
  { match: /^mcp\/src\/(server|utils|types)\//, tier: "core", static: ["runtime-contract.test.mjs", "mcp-runtime-rules.test.mjs", "p1-surface.test.mjs", "error-contract.test.mjs", "logging-safety.test.mjs"], gates: ["npm run gates:quick"], reason: "MCP 运行时 / 结果信封 / 能力边界：core + 静态运行时测试" },
  // 契约 / 生成器
  { match: /^(mcp\/src\/spec\/|spec\/)/, tier: "core", static: ["spec-reproduction.test.mjs", "contract-drift.test.mjs", "runtime-contract.test.mjs", "p1-surface.test.mjs", "tool-schema-fixes.test.mjs"], gates: ["npm run gates:quick"], reason: "契约单一事实源（TS 定义 / 拓扑 / spec 生成物）：core + 静态 spec/contract 测试" },
  { match: /^scripts\/(build-host-actions\.ps1|lib\/tool-action-map\.mjs|gen-tool-surface\.mjs|param-contract\.mjs|extract-spec\.mjs)$/, tier: "core", static: ["spec-reproduction.test.mjs", "contract-drift.test.mjs", "com-boundary-gate.test.mjs"], gates: ["npm run gates:code"], reason: "契约生成器 / AST 抽取：core + 静态 spec 复现" },
  // Skills
  { match: /^(skills\/|scripts\/gen-skill-tools\.mjs)/, tier: "none", static: ["skill-quality.test.mjs"], gates: ["npm run gates:quick"], reason: "Skills 参考表（生成物）：只跑静态 skill-quality，不跑 WPS" },
  // 文档 / 数字
  { match: /^(docs\/|README\.md$|AGENTS\.md$|CHANGELOG\.md$|LICENSE$|THIRD_PARTY_NOTICES\.md$)/, tier: "none", gates: ["npm run gates:docs"], reason: "文档：不需要 WPS，必要时 gates:docs（lint + 数字对账）" },
  { match: /^scripts\/(gen-numbers\.mjs|gen-fixes-index\.mjs|lint\.mjs)$/, tier: "none", gates: ["npm run gates:docs"], reason: "文档类门禁脚本：gates:docs" },
  // 门禁 / 测试基础设施
  { match: /^(scripts\/run-gates\.mjs|scripts\/run-tests\.ps1|scripts\/run-static-tests\.mjs|scripts\/lib\/(regression-tiers|static-tests)\.mjs|scripts\/suggest-regression\.mjs|test\/baseline\.json)$/, tier: "none", static: ["harness-usage-gate.test.mjs"], gates: ["npm run gates:quick"], reason: "门禁 / 测试分层基础设施：gates:quick 的静态自检（不跑 WPS）" },
  { match: /^test\/lib\/harness\.mjs$/, tier: "core", static: ["harness-usage-gate.test.mjs", "advertised-surface.test.mjs", "excel-sheet-resolve.test.mjs", "word-page-setup-gaps.test.mjs", "word-section-layout.test.mjs", "wps-version.test.mjs", "target-binding-unit.test.mjs"], gates: ["npm run gates:quick"], reason: "共享 harness：静态守卫 + 使用 harness 的测试（core）" },
  { match: /^scripts\/verify(-package)?\.mjs$|^package\.json$|^package-lock\.json$|^mcp\/package\.json$/, tier: "none", gates: ["npm run gates:package"], reason: "打包 / verify 脚本或包清单：gates:package（含 verify:package 冒烟）" },
  { match: /^scripts\/(e2e|accept-install|doctor|repair-dsh-runtime)\.mjs$|^plugin\.js$|^cordis\.patch\.yml$/, tier: "none", static: ["plugin.test.mjs"], gates: ["npm run gates:quick"], reason: "安装 / e2e / 插件入口：只做静态 plugin 测试；真机验收需用户同意" },
  { match: /^scripts\//, tier: "none", gates: ["npm run gates:quick"], reason: "其它脚本：先跑 gates:quick 静态自检（不跑 WPS）" },
  { match: /^test\/skilleval\//, tier: "none", static: ["eval-smoke-static.test.mjs"], gates: ["npm run gates:quick"], reason: "评测脚本 / 场景：静态 eval-smoke-static（真实模型轮次需用户同意、花真钱）" },
  { match: /^\.github\//, tier: "none", gates: ["npm run gates:release"], reason: "CI 配置：等价 gates:release（CI 在 push/PR 时跑）" },
];

function toPosix(p) {
  return String(p).replace(/\\/g, "/").replace(/^\.\//, "");
}

/**
 * 把若干改动路径映射成可读建议。
 * @param {string[]} paths 仓库相对路径（`/` 或 `\` 均可）
 * @param {{root?: string, allFiles?: string[], staticTests?: string[]}} [opts]
 *        staticTests：静态测试清单（完整相对路径，如 `test/p1-surface.test.mjs`）；缺省用 STATIC_TESTS 的懒加载结果。
 * @returns {{tier: "none"|"smoke"|"core", tierReason: string, files: string[], staticTests: string[], gates: string[], reasons: {path: string, reason: string}[], directCommands: string[]}}
 */
export function suggestRegression(paths, opts = {}) {
  const root = opts.root || process.cwd();
  const all = opts.allFiles || allTestFiles(root);
  const have = new Set(all);
  const staticSet = new Set((opts.staticTests || []).map((f) => f.replace(/^test\//, "")));
  const smoke = new Set(TIERS.smoke);
  const core = new Set(TIERS.core);

  const files = new Set();
  const domainFiles = new Set();
  const staticTests = new Set();
  const gates = new Set();
  const reasons = [];
  let needCore = false;
  let coreReason = "";

  for (const raw of paths.map(toPosix).filter(Boolean)) {
    if (raw.startsWith("test/") && raw.endsWith(".test.mjs")) {
      const name = raw.slice("test/".length);
      if (staticSet.has(name)) {
        staticTests.add(name);
        reasons.push({ path: raw, reason: "静态测试 → 跑它自己（test:static / gates:quick）" });
      } else if (have.has(name)) {
        files.add(name);
        reasons.push({ path: raw, reason: "WPS 测试 → 跑它自己（" + (smoke.has(name) ? "smoke" : core.has(name) ? "core" : "直接运行该文件") + "）" });
      } else {
        reasons.push({ path: raw, reason: "测试文件当前不在 test/ 下（未创建 / 已删除）" });
      }
      continue;
    }
    let matched = false;
    for (const rule of RULES) {
      if (!rule.match.test(raw)) continue;
      matched = true;
      let ruleFiles = [];
      if (rule.domain) ruleFiles = domainTests(rule.domain, all);
      for (const f of ruleFiles) domainFiles.add(f);
      for (const s of rule.static || []) if (have.has(s)) staticTests.add(s);
      for (const g of rule.gates || []) gates.add(g);
      if (rule.tier === "core" || rule.tier === "smoke") {
        if (rule.tier === "core") { needCore = true; if (!coreReason) coreReason = rule.reason; }
      }
      reasons.push({ path: raw, reason: rule.reason });
      break;
    }
    if (!matched) {
      // 未知路径：落在 mcp/ 或 host/ 下按核心运行时处理，其余只提示静态自检。
      if (/^(mcp|host)\//.test(raw)) {
        needCore = true;
        if (!coreReason) coreReason = "未分类的 mcp/ 源码：按 core 处理";
        gates.add("npm run gates:quick");
        reasons.push({ path: raw, reason: "未分类的 mcp/ 源码：保守建议 core" });
      } else {
        gates.add("npm run gates:quick");
        reasons.push({ path: raw, reason: "未分类路径：保守建议只跑 gates:quick（不跑 WPS）" });
      }
    }
  }

  // 显式测试也参与 tier 判定：不在 smoke/core 的 WPS 测试只建议直接运行（不强行塞进 core）。
  const explicitWps = [...files].sort((a, b) => a.localeCompare(b));
  let tier = "none";
  let tierReason = "";
  if (needCore) {
    tier = "core";
    tierReason = coreReason || "核心运行时 / 桥 / 宿主变更：建议 core";
  } else {
    const eligible = [...new Set([...explicitWps, ...domainFiles])].filter((f) => smoke.has(f) || core.has(f));
    if (eligible.length > 0) {
      const allSmoke = eligible.every((f) => smoke.has(f)) && explicitWps.every((f) => smoke.has(f));
      tier = allSmoke ? "smoke" : "core";
      tierReason = allSmoke ? "相关测试全部在 smoke 层：可先跑 smoke（≤3 分钟）" : "相关测试含 core 层文件：建议 core";
    } else if (explicitWps.length + domainFiles.size > 0) {
      tier = "none";
      tierReason = "相关 WPS 测试不在 smoke/core 分层里：直接运行列出的文件即可";
    } else {
      tier = "none";
      tierReason = "没有需要 WPS 的改动（静态检查 / 文档类）";
    }
  }
  // 列出的相关文件 = 显式改动的 WPS 测试 + 域测试里属于所选分层的那些（避免把整域 17 个文件都塞给 `-Tier core`）。
  let wpsFiles;
  if (tier === "smoke" || tier === "core") {
    const tierSet = tier === "smoke" ? smoke : core;
    wpsFiles = [...new Set([...explicitWps, ...[...domainFiles].filter((f) => tierSet.has(f))])]
      .sort((a, b) => a.localeCompare(b));
  } else {
    wpsFiles = [...new Set([...explicitWps, ...domainFiles])].sort((a, b) => a.localeCompare(b));
  }
  if (tier === "none" && wpsFiles.length > 0 && !tierReason.includes("直接运行")) {
    tierReason = "相关 WPS 测试不在 smoke/core 分层里：直接运行列出的文件即可";
  }
  const inTier = wpsFiles.filter((f) => smoke.has(f) || core.has(f));

  const directCommands = [];
  for (const f of wpsFiles) {
    // 不在所选分层里的（显式改动的新/重用例）才需要单独 node；域测试在 tier 内时由 -Tier 覆盖。
    if (tier === "none" || !inTier.includes(f)) directCommands.push("node test/" + f);
  }
  if (tier === "smoke" || tier === "core") {
    directCommands.unshift("powershell -NoProfile -ExecutionPolicy Bypass -File scripts\\run-tests.ps1 -Tier " + tier);
  } else if (wpsFiles.length > 0 && directCommands.length === 0) {
    directCommands.push("node test/" + wpsFiles[0]);
  }
  // 静态测试清单是**建议**：若 manifest 里已有静态测试，输出 npm run test:static；否则 gates:quick 仍覆盖。
  const staticList = [...staticTests].sort((a, b) => a.localeCompare(b));
  // 只改了静态测试 / 静态相关源码时也必须给出一条可执行的门禁命令（gates:quick = 只读检查 + test:static）。
  if (staticList.length > 0 && !gates.has("npm run gates:quick")) gates.add("npm run gates:quick");

  return { tier, tierReason, files: wpsFiles, staticTests: staticList, gates: [...gates], reasons, directCommands };
}

/** 读取静态测试清单（完整相对路径）；失败时返回 []（suggest 不应因 manifest 读不了而崩）。 */
export async function loadStaticTests() {
  try {
    const mod = await import("./static-tests.mjs");
    return [...(mod.STATIC_TESTS || []), ...(mod.STATIC_TESTS_SEPARATE || [])];
  } catch {
    return [];
  }
}
