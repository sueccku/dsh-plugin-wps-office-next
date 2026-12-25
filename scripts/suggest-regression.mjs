#!/usr/bin/env node
// 按改动路径给「该跑哪些回归」的建议（**只是建议**；整轮 / e2e / install 验收仍按 AGENTS.md：
// 只在准备 push 前由用户说「跑」才跑）。唯一映射规则在 scripts/lib/regression-tiers.mjs。
//
// 用法：
//   node scripts/suggest-regression.mjs                        # 读 git diff --name-only HEAD + 未跟踪（非忽略）文件
//   node scripts/suggest-regression.mjs --paths mcp/scripts/wps-com.ps1 mcp/src/tools/excel/format.ts
//   node scripts/suggest-regression.mjs --paths=docs/HANDOFF.md,test/open-safety.test.mjs
//   node scripts/suggest-regression.mjs --json                 # 机器可读（给 lead / 脚本用）
//   node scripts/suggest-regression.mjs --help
//
// 映射规则摘要（详见 scripts/lib/regression-tiers.mjs 的 RULES / DOMAIN_TESTS）：
//   - 桥 mcp/scripts/**、宿主 host/**、mcp/src/{server,client,utils,types}/** → tier=core（本轮修复集，约 33 文件）；
//   - mcp/src/tools/{excel,word,ppt,common}/** → 对应域的直接相关测试（全在 smoke 层才建议 smoke，否则 core）；
//   - mcp/src/spec/**、spec/**、契约生成器/AST → core + 静态 spec/contract 测试（spec-reproduction / contract-drift 等）；
//   - skills/**、gen-skill-tools → 只建议静态 skill-quality（不跑 WPS）；
//   - docs/**、README/HANDOFF/AGENTS、gen-numbers/lint/fixes-index → 不跑 WPS（gates:docs）；
//   - test/<x>.test.mjs → 自身（静态测试 → 静态清单；WPS 测试 → files，即使不在 smoke/core 也会列出）；
//   - 门禁 / 测试基础设施 → 静态自检 + gates:quick；package.json → gates:package；.github → gates:release。
import { spawnSync } from "node:child_process";
import { loadStaticTests, suggestRegression } from "./lib/regression-tiers.mjs";

const argv = process.argv.slice(2);
const USAGE = [
  "用法：node scripts/suggest-regression.mjs [--paths <p> ...] [--json] [--help]",
  "",
  "  （无参数）   读 `git diff --name-only HEAD` + 未跟踪的非忽略文件",
  "  --paths ...  显式给改动路径（空格或逗号分隔；相对仓库根）",
  "  --json       输出机器可读 JSON",
  "  --help       显示本说明与映射规则摘要",
  "",
  "本工具只给建议，不执行测试，也不改变 AGENTS.md 的授权：",
  "整轮 / e2e / install 验收仍只在 push 前由用户明确说「跑」时才执行。",
  "默认建议：只改文档 → 跳过；改单个工具 → 对应域文件（或 smoke/core）；改桥/宿主/核心运行时 → core。",
].join("\n");

let paths = [];
let json = false;
let fromGit = true;

for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === "--help" || a === "-h") {
    console.log(USAGE);
    process.exit(0);
  }
  if (a === "--json") {
    json = true;
    continue;
  }
  if (a === "--paths" || a === "-p") {
    fromGit = false;
    let j = i + 1;
    let got = false;
    while (j < argv.length && !argv[j].startsWith("--")) {
      for (const p of argv[j].split(",")) if (p.trim()) paths.push(p.trim());
      got = true;
      j++;
    }
    if (!got) {
      console.error("error: --paths 需要至少一个路径");
      process.exit(2);
    }
    i = j - 1;
    continue;
  }
  if (a.startsWith("--paths=")) {
    fromGit = false;
    for (const p of a.slice("--paths=".length).split(",")) if (p.trim()) paths.push(p.trim());
    continue;
  }
  if (a.startsWith("--")) {
    console.error("error: 未知参数 " + a + "（用 --help 看用法）");
    process.exit(2);
  }
  // 位置参数也当路径（方便 `suggest-regression.mjs docs/HANDOFF.md`）。
  fromGit = false;
  paths.push(a);
}

function gitLines(args) {
  const r = spawnSync("git", args, { cwd: process.cwd(), encoding: "utf8", windowsHide: true });
  if (r.error || r.status !== 0) return null;
  return String(r.stdout || "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

if (fromGit) {
  const tracked = gitLines(["diff", "--name-only", "HEAD"]);
  if (tracked === null) {
    console.error("error: 读取 `git diff --name-only HEAD` 失败（不是 git 仓库？）；请用 --paths 指定改动路径。");
    process.exit(2);
  }
  const untracked = gitLines(["ls-files", "--others", "--exclude-standard"]) || [];
  paths = [...new Set([...tracked, ...untracked])];
}

paths = [...new Set(paths.map((p) => p.replace(/\\/g, "/").replace(/^\.\//, "")).filter(Boolean))];
const staticTests = await loadStaticTests();
const result = suggestRegression(paths, { root: process.cwd(), staticTests });

if (json) {
  console.log(JSON.stringify({ cwd: process.cwd(), paths, ...result }, null, 2));
  process.exit(0);
}

console.log("# 回归建议（只是建议；整轮 / e2e / install 验收仍只在用户说「跑」时才跑）");
console.log("");
if (paths.length === 0) {
  console.log("没有检测到改动路径（工作树干净）。无需 WPS 回归；可跑 `npm run gates:verify` 做只读核对。");
  process.exit(0);
}
console.log("改动路径（" + paths.length + "）：");
const showPaths = paths.length > 25 ? paths.slice(0, 25) : paths;
for (const p of showPaths) console.log("  - " + p);
if (paths.length > showPaths.length) console.log("  … 另有 " + (paths.length - showPaths.length) + " 个（--json 看全量）");
console.log("");
console.log("建议分层：" + result.tier + " — " + result.tierReason);
console.log("");
console.log("映射依据：");
const seen = new Set();
const shownReasons = result.reasons.slice(0, 40);
for (const r of shownReasons) {
  const key = r.reason;
  if (seen.has(key) && result.reasons.length > 40) continue;
  seen.add(key);
  console.log("  - " + r.path + " → " + r.reason);
}
if (result.reasons.length > shownReasons.length) console.log("  … 另有 " + (result.reasons.length - shownReasons.length) + " 条（--json 看全量）");
console.log("");
if (result.files.length) {
  console.log("直接相关的 WPS 测试（" + result.files.length + "）：");
  for (const f of result.files) console.log("  - " + f);
}
if (result.staticTests.length) {
  console.log("直接相关的静态测试（" + result.staticTests.length + "）：");
  for (const f of result.staticTests) console.log("  - " + f + "   （node test/" + f + "）");
}
const cmds = [...result.gates, ...result.directCommands];
if (cmds.length) {
  console.log("");
  console.log("建议命令（按需选择，先静态后真机；真机文件串行）：");
  for (const c of [...new Set(cmds)]) console.log("  " + c);
}
if (result.staticTests.length || result.gates.includes("npm run gates:quick")) {
  console.log("");
  console.log("  静态整组 = `npm run gates:quick`（verify 的 7 个只读步骤 + test:static；不写生成物）；");
  console.log("  `npm run test:static` 只跑静态测试清单。");
}
if (result.tier === "smoke" || result.tier === "core") {
  console.log("");
  console.log("  说明：`-Tier " + result.tier + "` 跑 scripts/lib/regression-tiers.mjs 的分层子集（不写 summary/baseline）；");
  console.log("  只想跑某一个相关文件时用 `node test/<文件>` 或 `scripts\\run-tests.ps1 -Filter <wildcard>`（同样不写整轮快照）。");
}
console.log("");
console.log("（是否跑、跑多少由用户决定；完整规则见 scripts/lib/regression-tiers.mjs。）");
