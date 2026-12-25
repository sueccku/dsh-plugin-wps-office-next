// 共享 harness 使用守卫（静态；不触 WPS、不启动 MCP）。
//
// 背景（2026-12-22，设计评审第 5 项）：test/lib/harness.mjs 提供按字节收帧的 JSON-RPC 客户端 + check()/收尾，
// 但此前只有 5 个测试用它；45 个旧测试各自内联 MCP spawn + `buf += d.toString()` 拼帧（中文会被 chunk 边界
// 切坏，产生部分假红）。新测试继续抄旧样板会把这个问题带回来，所以加一道静态守卫：
//
//   1) 白名单**只减不增**：INLINE_MCP_WHITELIST 是现存旧内联 MCP 客户端（逐文件写清理由，45 个）；
//      FRAME_PASTE_WHITELIST 是现存非 MCP 的旧 stdio 读取（host-lease：PowerShell host 管道，待按需迁移）。
//      名单外的新 test/*.test.mjs 只要自己 `spawn(process.execPath` 起 `mcp/dist` 的入口，或
//      `buf += d.toString()` 拼帧，就 FAIL —— 必须 import test/lib/harness.mjs，用 startServer/request/call
//      与 createReport；确需例外必须在名单里写理由（白名单条目被迁移/删除后若未从名单移除，本测试也 FAIL）。
//   2) 纯静态单元测试（不 spawn MCP、不拼帧）不强制 import harness —— 合理例外（文本检查/纯函数不需要起服务）；
//      一旦它自己起 MCP 或拼帧，就必须走 harness。
//   3) 已经 import harness 的文件不得同时保留内联 spawn/拼帧（旧代码可能残留）；迁移后从白名单移除。
//   4) 自检扫描器本身：合成一个「坏样本」（内联 MCP + buf += d.toString）必须被识别；合成一个 harness 样本
//      与纯静态样本必须放行，避免规则静默失效。
//
// 已知迁移样板：tool-schema-fixes.test.mjs（原 102 项静态内联测试 → 共享 harness 的 startServer + request("tools/list")）。
// 运行：node test/harness-usage-gate.test.mjs（也进静态测试清单 test:static / gates:quick）。
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const TEST_DIR = join(ROOT, 'test');
const HARNESS = join(TEST_DIR, 'lib', 'harness.mjs');

// —— 扫描规则 ---------------------------------------------------------------------------------
const SPAWN_PROCESS_EXEC = /spawn(?:Sync)?\s*\(\s*process\.execPath\b/;
const FRAME_PASTE = /\bbuf\s*\+=\s*(?:d|chunk|data)\.toString\s*\(\s*\)/;
const HARNESS_IMPORT = /(?:from\s+|import\s*\(\s*|require\s*\(\s*|import\s+)['"][^'"]*lib\/harness\.mjs['"]/;
function mentionsMcpEntry(text) {
  return /mcp[/\\]dist[/\\]index\.js/.test(text) ||
    (/mcp[/\\]dist/.test(text) && /dist\s*\(\s*['"]index\.js['"]\s*\)/.test(text));
}
/** 对一个测试源码做分类；真实扫描与合成自检共用同一规则。 */
function classifyHarnessSource(text) {
  return {
    usesHarness: HARNESS_IMPORT.test(text),
    inlineMcp: SPAWN_PROCESS_EXEC.test(text) && mentionsMcpEntry(text),
    framePaste: FRAME_PASTE.test(text),
  };
}

// —— 白名单（只减不增；每条写清理由） ---------------------------------------------------------
// 旧内联 MCP 客户端 = 既有文件里自己 spawn MCP + 自己拼帧的测试（45 个，按实际扫描生成）。
// 迁移一个就从名单删一条；新测试不得加入（除非评审里说明合理例外）。
// 静态/桩场景 7 个（arg-shape-guard、deprecated、encrypted-preflight、error-contract、mcp-runtime-rules、
// p1-surface、spec-reproduction）；其余 38 个是 WPS 回归场景。
const STATIC_LEGACY = [
  'arg-shape-guard.test.mjs',
  'deprecated.test.mjs',
  'encrypted-preflight.test.mjs',
  'error-contract.test.mjs',
  'mcp-runtime-rules.test.mjs',
  'p1-surface.test.mjs',
  'spec-reproduction.test.mjs',
];
const WPS_LEGACY = [
  'cell-format.test.mjs',
  'close-safety.test.mjs',
  'contract-gaps.test.mjs',
  'destructive-guard.test.mjs',
  'error-wording.test.mjs',
  'excel-advanced.test.mjs',
  'excel-contract-fixes.test.mjs',
  'excel-coverage.test.mjs',
  'excel-list-object.test.mjs',
  'excel-missing-halves-2.test.mjs',
  'excel-missing-halves.test.mjs',
  'excel-page-setup.test.mjs',
  'excel-remove-duplicates.test.mjs',
  'file-ops.test.mjs',
  'find-replace.test.mjs',
  'honest-reporting.test.mjs',
  'merged-tools.test.mjs',
  'open-safety.test.mjs',
  'orphan-reclaim.test.mjs',
  'output-safety.test.mjs',
  'ppt-contract-fixes.test.mjs',
  'ppt-coverage.test.mjs',
  'ppt-shape-position.test.mjs',
  'ppt-slide-index.test.mjs',
  'ppt-slimming.test.mjs',
  'range-limits.test.mjs',
  'sheet-ops.test.mjs',
  'target-ambiguity.test.mjs',
  'target-identity.test.mjs',
  'warning-channel.test.mjs',
  'warnings.test.mjs',
  'word-common-coverage.test.mjs',
  'word-deep.test.mjs',
  'word-lifecycle.test.mjs',
  'word-longtail.test.mjs',
  'word-paragraph-units.test.mjs',
  'word-produce.test.mjs',
  'word-range-format.test.mjs',
];
const INLINE_MCP_WHITELIST = Object.freeze(Object.fromEntries([
  ...STATIC_LEGACY.map((f) => [f, '既有内联 MCP 客户端（静态/桩场景；待按需迁移到 harness）']),
  ...WPS_LEGACY.map((f) => [f, '既有内联 MCP 客户端（WPS 回归场景；待按需迁移到 harness）']),
]));

// 非 MCP 的旧 stdio 读取：host-lease 直接 pipe PowerShell host 的输出并拼字符串（同样有 UTF-8 切分风险）。
// 它不是 MCP client，所以单列；按需迁移后同样从这里删掉。
const FRAME_PASTE_WHITELIST = Object.freeze({
  'host-lease.test.mjs': '既有非 MCP 帧拼接（PowerShell host 管道）；待按需迁移，不得新增',
});

// 已从旧内联迁移到 harness 的样板：必须保持 import harness，且不再出现内联模式。
const MIGRATED_SAMPLES = ['tool-schema-fixes.test.mjs'];

// —— 判定收集器 -------------------------------------------------------------------------------
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + String(detail).slice(0, 240) : ''));
}

// 本守卫自身不参与扫描：它故意内嵌“坏样本”字符串来验证扫描器（不是 MCP client，也不应被要求 import harness）。
const SELF = 'harness-usage-gate.test.mjs';
const names = readdirSync(TEST_DIR).filter((f) => f.endsWith('.test.mjs') && f !== SELF).sort();
const scans = new Map(names.map((n) => [n, classifyHarnessSource(readFileSync(join(TEST_DIR, n), 'utf8'))]));
const inlineActual = names.filter((n) => scans.get(n).inlineMcp && !scans.get(n).usesHarness);
const frameActual = names.filter((n) => scans.get(n).framePaste && !scans.get(n).usesHarness && !scans.get(n).inlineMcp);
const harnessUsers = names.filter((n) => scans.get(n).usesHarness);
const pureTests = names.filter((n) => !scans.get(n).usesHarness && !scans.get(n).inlineMcp && !scans.get(n).framePaste);

// 1) 扫描器自检：合成坏样本必须被识别；合成 harness / 纯静态样本必须放行。
const badSample = [
  "import { spawn } from 'node:child_process';",
  "const child = spawn(process.execPath, ['mcp/dist/index.js']);",
  "let buf = ''; child.stdout.on('data', (d) => { buf += d.toString(); });",
].join('\n');
const badClass = classifyHarnessSource(badSample);
check('scanner flags synthetic inline MCP client + buf += d.toString frame paste',
  badClass.usesHarness === false && badClass.inlineMcp === true && badClass.framePaste === true);
const goodSample = "import { startServer } from './lib/harness.mjs';\nconst s = startServer();\n";
const goodClass = classifyHarnessSource(goodSample);
check('scanner accepts synthetic harness import (no inline patterns)',
  goodClass.usesHarness === true && goodClass.inlineMcp === false && goodClass.framePaste === false);
const pureSample = "import { readFileSync } from 'node:fs';\nconsole.log(readFileSync('docs/HANDOFF.md', 'utf8').length);\n";
const pureClass = classifyHarnessSource(pureSample);
check('scanner treats pure static tests as reasonable exception (no harness required)',
  pureClass.usesHarness === false && pureClass.inlineMcp === false && pureClass.framePaste === false);

// 2) 白名单与实际扫描一致：白名单里每条仍存在、仍命中旧模式、且没迁到 harness；否则是陈旧条目 → FAIL。
const inlineStale = Object.keys(INLINE_MCP_WHITELIST).filter((n) => {
  const c = scans.get(n);
  return !c || !c.inlineMcp || c.usesHarness;
});
check('inline whitelist has no stale entries (migrated/deleted files must be removed from whitelist)',
  inlineStale.length === 0,
  inlineStale.length ? 'remove: ' + inlineStale.join(', ') : Object.keys(INLINE_MCP_WHITELIST).length + ' entries all still legacy inline clients');

const frameStale = Object.keys(FRAME_PASTE_WHITELIST).filter((n) => {
  const c = scans.get(n);
  return !c || !c.framePaste || c.usesHarness || c.inlineMcp;
});
check('frame-paste whitelist has no stale entries',
  frameStale.length === 0,
  frameStale.length ? 'remove: ' + frameStale.join(', ') : Object.keys(FRAME_PASTE_WHITELIST).length + ' entries still legacy frame pasters');

const unlistedInline = inlineActual.filter((n) => !(n in INLINE_MCP_WHITELIST));
check('every legacy inline MCP client is in the whitelist (no unapproved inline client)',
  unlistedInline.length === 0,
  unlistedInline.length ? 'not whitelisted: ' + unlistedInline.join(', ') : inlineActual.length + ' legacy inline clients');

const unlistedFrame = frameActual.filter((n) => !(n in FRAME_PASTE_WHITELIST));
check('every legacy buf += d.toString frame paster is in the whitelist (no unapproved framer)',
  unlistedFrame.length === 0,
  unlistedFrame.length ? 'not whitelisted: ' + unlistedFrame.join(', ') : frameActual.length + ' legacy frame paster');

// 3) 逐文件规则：名单外的新测试不得内联 MCP / 拼帧；import harness 的文件不得同时保留内联模式。
const violations = [];
for (const n of names) {
  const c = scans.get(n);
  if (c.usesHarness && (c.inlineMcp || c.framePaste)) {
    violations.push(`${n}: imports harness but still has ${c.inlineMcp ? 'inline MCP spawn' : 'buf += d.toString()'} — use startServer/request/call only`);
  }
  if (!c.usesHarness && c.inlineMcp && !(n in INLINE_MCP_WHITELIST)) {
    violations.push(`${n}: new inline MCP client (spawn(process.execPath + mcp/dist/index.js) without harness — import { startServer } from './lib/harness.mjs' + request()/call()/createReport(), or add a reviewed exception to INLINE_MCP_WHITELIST`);
  }
  if (!c.usesHarness && c.framePaste && !(n in INLINE_MCP_WHITELIST) && !(n in FRAME_PASTE_WHITELIST)) {
    violations.push(`${n}: buf += d.toString() string framing without harness (multi-byte UTF-8 breaks on chunk boundaries) — use test/lib/harness.mjs or add a reviewed exception`);
  }
}
check('no test file bypasses harness with inline MCP spawn or buf += d.toString framing',
  violations.length === 0,
  violations.length ? violations.join(' | ') : 'all non-whitelisted tests are harness users or pure static (reasonable exception)');

// 4) 迁移样板：tool-schema-fixes 必须用 harness（且不再命中旧模式）。
for (const sample of MIGRATED_SAMPLES) {
  const c = scans.get(sample);
  check('migrated sample ' + sample + ' uses harness and has no inline patterns',
    !!c && c.usesHarness && !c.inlineMcp && !c.framePaste,
    c ? JSON.stringify(c) : 'file missing');
}

// 5) 共享 harness 自身：导出 startServer/request/call/createReport，按字节收帧而不再用 buf += d.toString()。
const harnessSrc = readFileSync(HARNESS, 'utf8');
check('shared harness exports startServer/request/call/createReport',
  /export function startServer\b/.test(harnessSrc) && /const request = async\b/.test(harnessSrc) &&
  /const call = async\b/.test(harnessSrc) && /export function createReport\b/.test(harnessSrc));
check('shared harness frames bytes (Buffer concat + 0x0a split)',
  /Buffer\.concat\(\[raw, d\]\)/.test(harnessSrc) && /raw\.indexOf\(0x0a\)/.test(harnessSrc));

// 6) 总数断言：白名单数量必须与实际扫描数一致（白名单只减不增的棘轮）。
check('scan coverage: ' + names.length + ' test files = ' + inlineActual.length + ' legacy inline + ' +
  frameActual.length + ' legacy frame-paste + ' + harnessUsers.length + ' harness users + ' + pureTests.length + ' pure/other',
  inlineActual.length === Object.keys(INLINE_MCP_WHITELIST).length &&
  frameActual.length === Object.keys(FRAME_PASTE_WHITELIST).length &&
  harnessUsers.length >= 6);

const failed = results.filter((r) => !r.ok).length;
console.log(failed === 0 ? 'HARNESS USAGE GATE OK (' + results.length + ')' : 'HARNESS USAGE GATE FAILED (' + failed + '/' + results.length + ')');
process.exit(failed === 0 ? 0 : 1);
