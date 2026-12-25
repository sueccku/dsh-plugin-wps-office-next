// 静态门禁的**唯一入口**。命令清单只在本文件维护：AGENTS.md / README.md / docs/release-checklist.md /
// docs/HANDOFF.md / .github/workflows/ci.yml 都只引用分组，不再各抄一份命令。
//
// 背景（2026-10-18）：这三份文档 + CI 各有一份门禁清单，已经漂过两次（README 的 verify 检查数、
// 静态测试文件数）。单点维护后，加/删一道门禁只改这里。
//
// 用法：
//   node scripts/run-gates.mjs [group]
//   npm run gates -- <group>
//   group = docs | verify | quick | code | bridge | package | release（默认）| ci（= release）
//   另有 `list`（列出每组步骤/对账方式/回归分层）与 `self-test`（验证哈希对账判定本身，不读写仓库）。
//
// 分组语义（2026-12-22，设计评审第 5 项）：
//   docs     只改文档：lint（含 Markdown 链接检查）+ 文档数字对账（只读）
//   verify   只读核对（**保证不写工作区**）：技能参考表只读 / lint / FIXES 只读 / verify --static /
//            参数契约只读 / spec 复现 / 数字对账（7 步）
//   quick    快速回归 = verify 的 7 个只读步骤 + test:static（不写生成物；测试只可能写被忽略的
//            test/.artifacts，测试里带独立临时状态目录 + 私有互斥量）
//   code     改 TS / 工具 / spec：tsc + mcp/dist 对账、spec 生成器 + 对账、技能参考表只读、工具覆盖矩阵 +
//            对账、lint、verify、参数契约（写入 + 对账）、spec 复现、test:static、数字对账
//   bridge   code + 重建 host/wps-actions.ps1 + 对账（tool-surface 在 build-host 之前——build-host 读
//            spec/param-*.json，那些是 tool-surface 写出的）
//   package  code + 打包冒烟 verify:package
//   release  全部（CI 跑的就是这一组；含生成器写入与对账）
//
// **生成物对账（2026-12-22 起重写）**：以前每个 diff 步骤是 `git diff --exit-code -- <paths>`，在未提交
// 工作树上必红（改了源码还没提交生成物 / 生成物本来就未提交都红）。现在改成：
//   - 生成步骤运行前对目标路径做递归 sha256 快照（文件内容；符号链接记目标）；
//   - 生成步骤运行后取新快照，相邻的 diff 步骤比较前后差异，**只对生成器实际改动的文件报错**：
//     改写 / 新增 / 删除都算改动（只 touch mtime 不算；内容相同不算）。
//   - 因此 clean 与 dirty 工作树语义一致：生成物与源码一致时，不论是否提交都通过；人为改坏生成物
//     后生成器把它写回正确内容 → 哈希变化 → diff 步骤失败（工作区已修好，确认 diff 后提交）。
//   - `gates:verify` 仍只读；`gates:code`/`bridge`/`release` 的生成步骤仍会重写已入库生成物。
//   快照目标：tsc→mcp/dist；tool-surface→spec；build-host→host/wps-actions.ps1；skill-tools→skills；
//   tool-coverage→docs/tool-coverage.md；param-contract→docs/param-contract.md。
//
// **回归测试分层**：`scripts/lib/regression-tiers.mjs` 是唯一来源（smoke/core/full）；
// `scripts/run-tests.ps1 -Tier smoke|core|full` 与 `scripts/suggest-regression.mjs` 都读它。`list` 也会打印。
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TIERS, allTestFiles, selectTier } from "./lib/regression-tiers.mjs";

const ROOT = process.cwd();
const requested = (process.argv[2] || "release").replace(/^--/, "");
const GROUP = requested === "ci" ? "release" : requested;

const node = (script, ...args) => ({ cmd: process.execPath, args: [script, ...args] });
const POWERSHELL = join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
const TSC = join(ROOT, "mcp", "node_modules", "typescript", "bin", "tsc");

// 组名展开：后面的分组都包含 code 的所有步骤；quick = verify 的只读步骤 + test:static。
const CODE = ["code", "bridge", "package", "release"];
const GROUPS = ["docs", "verify", "quick", "code", "bridge", "package", "release"];
const ALL = ["docs", "verify", "quick", ...CODE];

// —— 哈希对账引擎 -----------------------------------------------------------------------------
// 目标路径是仓库相对路径（`/` 分隔）：文件或目录。目录递归所有文件（按相对路径排序，保证确定性）；
// 不存在 → 不记条目（生成后出现 = added；生成前存在生成后消失 = removed）；只改 mtime → 哈希不变。
function snapshotPaths(root, targets) {
  const snap = new Map();
  const hashFile = (abs) => createHash("sha256").update(readFileSync(abs)).digest("hex");
  const walk = (dirAbs, rel) => {
    let entries;
    try {
      entries = readdirSync(dirAbs, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const ent of entries) {
      const childAbs = join(dirAbs, ent.name);
      const childRel = rel + "/" + ent.name;
      if (ent.isSymbolicLink()) snap.set(childRel, "symlink:" + readlinkSync(childAbs));
      else if (ent.isDirectory()) walk(childAbs, childRel);
      else if (ent.isFile()) snap.set(childRel, hashFile(childAbs));
    }
  };
  for (const rawTarget of targets) {
    const target = String(rawTarget).replace(/\\/g, "/").replace(/\/+$/, "");
    const abs = join(root, ...target.split("/"));
    let st;
    try {
      st = lstatSync(abs);
    } catch {
      continue; // 尚不存在：不记
    }
    if (st.isSymbolicLink()) snap.set(target, "symlink:" + readlinkSync(abs));
    else if (st.isFile()) snap.set(target, hashFile(abs));
    else if (st.isDirectory()) walk(abs, target);
  }
  return snap;
}

function diffSnapshots(before, after) {
  const modified = [];
  const added = [];
  const removed = [];
  for (const [p, h] of after) {
    if (!before.has(p)) added.push(p);
    else if (before.get(p) !== h) modified.push(p);
  }
  for (const p of before.keys()) if (!after.has(p)) removed.push(p);
  const byName = (a, b) => a.localeCompare(b);
  modified.sort(byName);
  added.sort(byName);
  removed.sort(byName);
  return { modified, added, removed, changed: [...modified, ...added, ...removed], total: modified.length + added.length + removed.length };
}

function describeDiff(diff) {
  const parts = [];
  if (diff.modified.length) parts.push("改写 " + diff.modified.length + " 个：" + diff.modified.join("、"));
  if (diff.added.length) parts.push("新增 " + diff.added.length + " 个：" + diff.added.join("、"));
  if (diff.removed.length) parts.push("删除 " + diff.removed.length + " 个：" + diff.removed.join("、"));
  return parts.join("；");
}

/**
 * 运行一个生成步骤并做前后快照比较。`run()` 返回 spawnSync 风格结果（含 status / error）。
 * 返回 { result, before, after, diff }；即使 run 抛错/非零也照样取 after（部分写入也能被看到）。
 */
function runReconciled(root, targets, run) {
  const before = snapshotPaths(root, targets);
  let result;
  try {
    result = run();
  } catch (e) {
    result = { error: e };
  }
  const after = snapshotPaths(root, targets);
  return { result, before, after, diff: diffSnapshots(before, after) };
}

function reconcileFailureText(diffId, generatorId, targets, diff) {
  return [
    "GATES FAILED: " + diffId + " —— 生成器 " + generatorId + " 在本次运行中改动了生成物（与入库/工作区原内容不一致）",
    "  " + describeDiff(diff),
    "  快照目标：" + targets.join("、"),
    "  含义：源码/生成器与生成物原本就不一致（或有人手改了生成物，生成器把它写回了正确内容）。",
    "  下一步：生成器已把正确内容写到工作区；检查 `git diff -- " + targets.join(" ") + "`，确认后随源码更新一起提交；",
    "  若不该变化，检查源码/生成器或回退手改，再重跑本组。clean/dirty 工作树用同一套判定，不要求先 commit。",
  ].join("\n");
}

// —— 门禁步骤表 -------------------------------------------------------------------------------
// 生成步骤带 `diff: { id, targets }`：运行前/后快照由引擎完成，结果留给紧随其后的 diff 步骤判定。
// diff 步骤带 `checkDiff: <id>`：不需要命令，只比较生成步骤记录的 before/after。
// 其余步骤是普通命令（只读核对 / 测试 / 打包冒烟）。
const STEPS = [
  { id: "tsc", title: "tsc（编译 mcp/dist；源码与 dist 是否一致由下一步哈希对账）", ...node(TSC), cwd: join(ROOT, "mcp"), groups: CODE, diff: { id: "dist-diff", targets: ["mcp/dist"] } },
  { id: "dist-diff", title: "mcp/dist 对账（tsc 前后哈希；生成器未改文件即通过）", checkDiff: "dist-diff", groups: CODE },

  { id: "tool-surface", title: "重建 spec/*.json（含 param-*.json）", ...node("scripts/gen-tool-surface.mjs"), groups: CODE, diff: { id: "spec-diff", targets: ["spec"] } },
  { id: "spec-diff", title: "spec 对账（tool-surface 前后哈希）", checkDiff: "spec-diff", groups: CODE },

  { id: "build-host", title: "重建 host/wps-actions.ps1（读 spec/param-*.json；需先跑 tool-surface）", cmd: POWERSHELL, args: ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "scripts/build-host-actions.ps1"], groups: ["bridge", "release"], diff: { id: "host-diff", targets: ["host/wps-actions.ps1"] } },
  { id: "host-diff", title: "host/wps-actions.ps1 对账（build-host 前后哈希）", checkDiff: "host-diff", groups: ["bridge", "release"] },

  { id: "skill-tools-check", title: "技能参考表只读核对", ...node("scripts/gen-skill-tools.mjs", "--check"), groups: ["verify", "quick", "code", "bridge", "package"] },
  { id: "skill-tools", title: "重建技能参考表", ...node("scripts/gen-skill-tools.mjs"), groups: ["release"], diff: { id: "skills-diff", targets: ["skills"] } },
  { id: "skills-diff", title: "skills 对账（skill-tools 前后哈希）", checkDiff: "skills-diff", groups: ["release"] },

  { id: "tool-coverage", title: "重建工具覆盖矩阵", ...node("scripts/gen-tool-coverage.mjs"), groups: CODE, diff: { id: "coverage-diff", targets: ["docs/tool-coverage.md"] } },
  { id: "coverage-diff", title: "docs/tool-coverage.md 对账（tool-coverage 前后哈希）", checkDiff: "coverage-diff", groups: CODE },

  { id: "lint", title: "lint（含 Markdown 链接检查）", ...node("scripts/lint.mjs"), groups: ALL },
  { id: "fixes-index-check", title: "FIXES 索引只读核对", ...node("scripts/gen-fixes-index.mjs", "--check"), groups: ["verify", "quick", ...CODE] },
  { id: "verify-static", title: "verify --static", ...node("scripts/verify.mjs", "--static"), groups: ["verify", "quick", ...CODE] },

  { id: "param-contract-check", title: "参数契约只读核对", ...node("scripts/param-contract.mjs", "--check"), groups: ["verify", "quick"] },
  { id: "param-contract", title: "参数契约对账（写入 docs/param-contract.md）", ...node("scripts/param-contract.mjs"), groups: CODE, diff: { id: "param-contract-diff", targets: ["docs/param-contract.md"] } },
  { id: "param-contract-diff", title: "docs/param-contract.md 对账（param-contract 前后哈希）", checkDiff: "param-contract-diff", groups: CODE },

  { id: "spec-reproduction", title: "spec 复现（P1 验收）", ...node("test/spec-reproduction.test.mjs"), groups: ["verify", "quick", ...CODE] },
  { id: "test-static", title: "静态测试清单（scripts/lib/static-tests.mjs）", ...node("scripts/run-static-tests.mjs"), groups: ["quick", ...CODE] },
  { id: "verify-package", title: "打包冒烟 verify:package", cmd: process.env.ComSpec || "cmd.exe", args: ["/d", "/s", "/c", "npm run verify:package --silent"], groups: ["package", "release"] },

  { id: "numbers-check", title: "文档数字对账（只读；claims / summary 过期 warning）", ...node("scripts/gen-numbers.mjs", "--check"), groups: ALL },
];

// —— self-test：验证哈希对账判定本身（不读写仓库；临时目录用完即删） ---------------------------
function selfTest() {
  const dir = mkdtempSync(join(tmpdir(), "run-gates-selftest-"));
  const results = [];
  const check = (name, ok, detail) => {
    results.push(ok);
    console.log((ok ? "PASS " : "FAIL ") + "run-gates selftest: " + name + (detail ? "  " + detail : ""));
  };
  try {
    const outDir = join(dir, "out");
    mkdirSync(join(outDir, "nested"), { recursive: true });
    writeFileSync(join(outDir, "a.txt"), "original\n");
    writeFileSync(join(outDir, "nested", "b.bin"), Buffer.from([0, 1, 2, 255]));
    const targets = ["out"];
    const base = snapshotPaths(dir, targets);
    check("snapshot recursively hashes files", base.size === 2 && base.has("out/a.txt") && base.has("out/nested/b.bin"));

    // 1) 生成器没改内容（只 touch mtime，甚至重写同样字节）→ 哈希不变 → 通过
    let rec = runReconciled(dir, targets, () => {
      writeFileSync(join(outDir, "a.txt"), "original\n");
      return { status: 0 };
    });
    check("generator that rewrites identical bytes passes (content hash, not mtime)", rec.result.status === 0 && rec.diff.total === 0);

    // 2) 生成器实际改写了文件 → 报 modified
    rec = runReconciled(dir, targets, () => {
      writeFileSync(join(outDir, "a.txt"), "regenerated\n");
      return { status: 0 };
    });
    check("generator modification is detected as MODIFIED", rec.diff.modified.length === 1 && rec.diff.modified[0] === "out/a.txt" && rec.diff.added.length === 0 && rec.diff.removed.length === 0, JSON.stringify(rec.diff));

    // 3) 人为改坏生成物后生成器写回正确内容 → 同样被算作改动（对「人为改坏生成物」失败）
    writeFileSync(join(outDir, "a.txt"), "hand-corrupted\n");
    const corrupt = snapshotPaths(dir, targets);
    writeFileSync(join(outDir, "a.txt"), "regenerated\n");
    const restored = diffSnapshots(corrupt, snapshotPaths(dir, targets));
    check("hand-corrupted generated file rewritten by generator is detected", restored.total === 1 && restored.modified[0] === "out/a.txt", JSON.stringify(restored));
    writeFileSync(join(outDir, "a.txt"), "original\n");
    writeFileSync(join(outDir, "nested", "b.bin"), Buffer.from([0, 1, 2, 255]));

    // 4) 新增 / 删除文件也算改动
    rec = runReconciled(dir, targets, () => {
      writeFileSync(join(outDir, "added.txt"), "new\n");
      return { status: 0 };
    });
    check("generator ADDED file is detected", rec.diff.added.length === 1 && rec.diff.added[0] === "out/added.txt", JSON.stringify(rec.diff));
    rec = runReconciled(dir, targets, () => {
      rmSync(join(outDir, "added.txt"));
      return { status: 0 };
    });
    check("generator REMOVED file is detected", rec.diff.removed.length === 1 && rec.diff.removed[0] === "out/added.txt", JSON.stringify(rec.diff));

    // 5) 嵌套/二进制内容变化被检测（不是只看文件大小或文本；生成器改了最后一字节）
    rec = runReconciled(dir, targets, () => {
      writeFileSync(join(outDir, "nested", "b.bin"), Buffer.from([0, 1, 2, 254]));
      return { status: 0 };
    });
    check("nested binary change is detected", rec.diff.total === 1 && rec.diff.modified[0] === "out/nested/b.bin", JSON.stringify(rec.diff));

    // 6) 生成器非零退出时仍记录 diff 并保留 status（引擎会先按生成器失败退出）
    writeFileSync(join(outDir, "a.txt"), "original\n");
    rec = runReconciled(dir, targets, () => {
      writeFileSync(join(outDir, "a.txt"), "half-written\n");
      return { status: 3 };
    });
    check("failing generator keeps its status and still records partial writes", rec.result.status === 3 && rec.diff.total === 1, JSON.stringify(rec.diff));

    // 7) 失败文案列出具体文件与目标路径
    const text = reconcileFailureText("dist-diff", "tsc", ["mcp/dist"], { modified: ["mcp/dist/a.js"], added: [], removed: [], changed: ["mcp/dist/a.js"], total: 1 });
    check("failure text names the diff step, generator and changed files", text.includes("dist-diff") && text.includes("tsc") && text.includes("mcp/dist/a.js") && text.includes("git diff"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const failed = results.filter((ok) => !ok).length;
  console.log("run-gates selftest " + (failed === 0 ? "OK (" + results.length + ")" : "FAILED (" + failed + "/" + results.length + ")"));
  process.exit(failed === 0 ? 0 : 1);
}

// —— 输出：--list / --help / 未知分组校验 -------------------------------------------------------
const LIST_NOTE = [
  "",
  "对账方式（2026-12-22）：生成步骤前后对目标路径做递归 sha256 快照；diff 步骤只对「生成器实际改动的文件」失败（改写/新增/删除），不看 git 提交状态 —— dirty 与 clean 工作树语义一致。",
  "  快照目标：tsc → mcp/dist；tool-surface → spec；build-host → host/wps-actions.ps1；skill-tools → skills；tool-coverage → docs/tool-coverage.md；param-contract → docs/param-contract.md。",
  "  只读核对：skill-tools-check（--check）与 param-contract-check（--check）不走写入；gates:verify 不写仓库。",
  "  gates:quick = gates:verify 的 7 个只读步骤 + test:static（不写生成物；测试只写被忽略的 test/.artifacts）。",
];
LIST_NOTE[1] = LIST_NOTE[1].replace("skill-tools → host? no：skills", "skill-tools → skills");

function printList() {
  for (const group of GROUPS) {
    console.log("\n" + group + ":");
    for (const step of STEPS.filter((s) => s.groups.includes(group))) {
      console.log("  - " + step.id + "  " + step.title + (step.checkDiff ? "  [哈希对账]" : ""));
    }
  }
  console.log("\n" + LIST_NOTE.join("\n"));
  console.log("");
  console.log("回归测试分层（scripts/lib/regression-tiers.mjs；只建议，不改变「用户说跑才跑」的授权）：");
  try {
    const all = allTestFiles(ROOT);
    const smokeNow = selectTier("smoke", { root: ROOT, allFiles: all }).length;
    const coreNow = selectTier("core", { root: ROOT, allFiles: all }).length;
    console.log("  smoke: " + TIERS.smoke.length + " 个文件（当前存在 " + smokeNow + " 个；≤3 分钟）→ powershell -NoProfile -ExecutionPolicy Bypass -File scripts\\run-tests.ps1 -Tier smoke");
    console.log("  core:  " + TIERS.core.length + " 个文件（当前存在 " + coreNow + " 个；覆盖本轮修复集）→ ...\\run-tests.ps1 -Tier core");
    console.log("  full:  test/*.test.mjs 全量（当前 " + all.length + " 个；动态解析）→ ...\\run-tests.ps1 [-Tier full]（= 整轮，写 summary/baseline）");
    console.log("  按当前 diff 建议：node scripts/suggest-regression.mjs（或 --paths <p>... / --json）");
  } catch (e) {
    console.log("  （无法读取分层信息：" + e.message + "）");
  }
}

if (requested === "list") {
  printList();
  process.exit(0);
}
if (requested === "help" || requested === "-h") {
  console.log("用法：node scripts/run-gates.mjs <" + GROUPS.join(" | ") + " | ci | list | self-test>");
  console.log("分组：docs | verify | quick | code | bridge | package | release（默认=release）；ci=release。");
  printList();
  process.exit(0);
}
if (requested === "self-test") {
  selfTest();
}

if (!GROUPS.includes(GROUP)) {
  console.error("未知分组: " + requested + "（可用：docs | verify | quick | code | bridge | package | release | ci | list | self-test）");
  process.exit(2);
}

const steps = STEPS.filter((s) => s.groups.includes(GROUP));
if (steps.length === 0) {
  console.error("分组 " + GROUP + " 没有步骤");
  process.exit(2);
}

console.log("GATES group=" + GROUP + " steps=" + steps.length + (GROUP === "release" ? "（= CI）" : ""));
const started = Date.now();
const reconcileResults = new Map(); // diffId -> { targets, diff, generatorId }

for (let index = 0; index < steps.length; index++) {
  const step = steps[index];
  const label = "[" + (index + 1) + "/" + steps.length + "] " + step.title;
  console.log("\n▶ " + label);
  const t0 = Date.now();

  // diff 步骤：只比较生成步骤记录的前后快照，不跑命令。
  if (step.checkDiff) {
    const rec = reconcileResults.get(step.checkDiff);
    if (!rec) {
      console.error("\nGATES FAILED: " + step.id + " 找不到生成步骤 " + step.checkDiff + " 的快照记录");
      process.exit(1);
    }
    if (rec.diff.total > 0) {
      console.error("\n" + reconcileFailureText(step.id, rec.generatorId, rec.targets, rec.diff));
      process.exit(1);
    }
    console.log("✓ " + step.id + "（0 个文件被生成器改动；" + ((Date.now() - t0) / 1000).toFixed(2) + "s）");
    continue;
  }

  const runGenerator = () =>
    spawnSync(step.cmd, step.args || [], {
      cwd: step.cwd || ROOT,
      stdio: "inherit",
      windowsHide: true,
    });

  const rec = step.diff ? runReconciled(ROOT, step.diff.targets, runGenerator) : null;
  const result = rec ? rec.result : runGenerator();
  const secs = ((Date.now() - t0) / 1000).toFixed(2);

  if (result.error) {
    console.error("\nGATES FAILED: 无法启动 " + step.id + ": " + result.error.message);
    if (rec && rec.diff.total > 0) console.error("  注意：失败前已有生成物被改动 —— " + describeDiff(rec.diff));
    process.exit(1);
  }
  if (result.status !== 0) {
    console.error("\nGATES FAILED: " + step.id + " (exit " + result.status + ", " + secs + "s)");
    if (rec && rec.diff.total > 0) console.error("  注意：失败前生成器已改动生成物 —— " + describeDiff(rec.diff));
    process.exit(result.status || 1);
  }

  if (rec) {
    reconcileResults.set(step.diff.id, { targets: step.diff.targets, diff: rec.diff, generatorId: step.id });
    if (rec.diff.total > 0) {
      console.log("⚠ " + step.id + " 运行完成，但改动了 " + rec.diff.total + " 个生成物（由下一步 " + step.diff.id + " 判定）");
    }
  }
  console.log("✓ " + step.id + " (" + secs + "s)");
}

console.log("\nGATES OK (group=" + GROUP + ", " + steps.length + " steps, " + ((Date.now() - started) / 1000).toFixed(1) + "s)");
