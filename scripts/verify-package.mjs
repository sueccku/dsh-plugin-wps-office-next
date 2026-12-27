// 打包产物的运行时冒烟测试：真的把打包出来的 MCP server 拉起来，做一次 JSON-RPC 握手。
//
// 为什么需要它（FIXES 84）：0.6.0 把 `files` 从整个 `mcp` 目录改成 `mcp/dist` + `mcp/scripts`，漏掉了
// `mcp/package.json`。那份文件是 `mcp/` 的模块边界声明，没有它，`mcp/dist/*.js`（CommonJS 编译产物）
// 会继承根 `package.json` 的 `"type": "module"`，一启动就抛 `exports is not defined in ES module scope`。
// 当时的验证只看「文件在不在」，所以全绿 —— 这个脚本补的就是那一关：真的把 server 拉起来握手。
//
// 不需要 WPS：握手与 tools/list 只用 MCP 协议本身。
// Usage: node scripts/verify-package.mjs [--plugin-root <解开的包目录>]
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const argv = process.argv.slice(2);
const rootArg = argv.indexOf("--plugin-root");
const KEEP = argv.includes('--keep');

let checks = 0;
let failed = 0;
function check(name, ok, detail) {
  checks++;
  if (!ok) failed++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : ''));
}

/** Resolve (or build) the plugin root that should be smoke-tested. */
function resolvePluginRoot() {
  if (rootArg >= 0 && argv[rootArg + 1]) return argv[rootArg + 1];
  // npm must run with a *clean* child environment: when this script is started through "npm run", npm exports its own
  // npm_config_* / npm_lifecycle_* variables into the environment, the nested npm inherits them, and the install aborts
  // in a couple hundred ms (observed: exit 1, 222ms, nothing installed, then "Cannot find module .../mcp/dist/index.js").
  // Direct invocation - how docs/release-checklist.md §3.1 used to call it - never exposed that. Stripping them is what
  // makes this script safe to run from an npm script, i.e. from CI (FIXES 85).
  const childEnv = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !/^npm_(config|lifecycle|package)_/i.test(k)),
  );
  childEnv.NODE_OPTIONS = '--no-deprecation'; // keeps DEP0190 out of the output
  // shell: true because npm on Windows is a .cmd shim.
  const npmOpts = { cwd: ROOT, encoding: 'utf8', shell: true, env: childEnv };
  const packed = spawnSync('npm', ['pack', '--dry-run', '--json'], npmOpts);
  if (packed.status !== 0) { console.log('FAIL npm pack --dry-run'); console.log(packed.stderr); process.exit(1); }
  const manifest = JSON.parse(packed.stdout)[0];
  check("packed manifest lists mcp/package.json (the module boundary)", manifest.files.some((f) => f.path === "mcp/package.json"),
    "entries=" + manifest.entryCount);
  // 打包读数以这一行为准（release-checklist §2 不再手抄数字）：entries / packed / unpacked。
  const kb = (n) => (n / 1024).toFixed(1) + "KB";
  const mb = (n) => (n / 1048576).toFixed(2) + "MB";
  console.log("PACKAGE SIZE entries=" + manifest.entryCount + " packed=" + manifest.size + "B (" + kb(manifest.size) + ") unpacked=" + manifest.unpackedSize + "B (" + mb(manifest.unpackedSize) + ")");
  const staging = mkdtempSync(join(tmpdir(), "wps-verify-package-"));
  const tarball = spawnSync("npm", ["pack", "--pack-destination", staging], npmOpts);
  if (tarball.status !== 0) { console.log("FAIL npm pack"); console.log(tarball.stderr); process.exit(1); }
  const tgz = readdirSync(staging).find((f) => f.endsWith(".tgz"));
  // Install the tarball the way a consumer does: the pack output has no node_modules, and the
  // runtime dependencies come from the root package.json, so an unpacked tree alone cannot boot.
  const consumer = join(staging, "consumer");
  mkdirSync(consumer, { recursive: true });
  writeFileSync(join(consumer, "package.json"), JSON.stringify({ name: "verify-package-consumer", version: "1.0.0", private: true }));
  const install = spawnSync("npm", ["install", "--no-audit", "--no-fund", "--ignore-scripts", join(staging, tgz)],
    { ...npmOpts, cwd: consumer, timeout: 300000 });
  check("npm install of the packed tarball succeeds", install.status === 0, install.status === 0 ? "" : String(install.stderr).slice(-200));
  const installed = join(consumer, "node_modules", "dsh-plugin-wps-office-next");
  if (KEEP) console.log("kept staging dir: " + staging);
  return { root: installed, cleanup: () => { if (!KEEP) rmSync(staging, { recursive: true, force: true }); } };
}

/** Drive one JSON-RPC session against the pack output. Never needs WPS. */
function handshake(pluginRoot, runtimeDir, extraEnv = {}) {
  return new Promise((resolve) => {
    const entry = join(pluginRoot, "mcp", "dist", "index.js");
    const hostScript = join(pluginRoot, "host", "wps-com-host.ps1");
    const childEnv = { ...process.env };
    for (const key of [
      'WPS_OFFICE_CAPABILITY', 'WPS_OFFICE_DISABLE_EXECUTE_METHOD', 'WPS_OFFICE_OUTPUT_ROOTS',
      'WPS_OFFICE_FAULT_INJECT', 'WPS_OFFICE_TIMEOUT_MS', 'WPS_OFFICE_LONG_TIMEOUT_MS',
      'WPS_OFFICE_STARTUP_TIMEOUT_MS', 'WPS_OFFICE_SUSPECT_TIMEOUT_MS', 'WPS_OFFICE_BATCH_BUDGET_MS',
      'DEEPSEEK_API_KEY', 'MCP_CONSOLE_LOG', 'DEBUG',
    ]) delete childEnv[key];
    const logDir = join(runtimeDir, 'logs');
    mkdirSync(logDir, { recursive: true });
    Object.assign(childEnv, {
      HOME: join(runtimeDir, 'home'),
      USERPROFILE: join(runtimeDir, 'home'),
      WPS_OFFICE_LOG_DIR: logDir,
      WPS_OFFICE_STATE_DIR: join(runtimeDir, 'state'),
      WPS_OFFICE_MUTEX_NAME: 'Local\\dsh-verify-package-' + process.pid + '-' + Date.now() + '-' + Math.random().toString(16).slice(2),
      WPS_OFFICE_HOST_SCRIPT: hostScript,
      WPS_OFFICE_TOOLSET: 'standard',
      ...extraEnv,
    });
    mkdirSync(join(runtimeDir, 'home'), { recursive: true });
    mkdirSync(join(runtimeDir, 'state'), { recursive: true });
    const child = spawn(process.execPath, [entry], {
      stdio: ["pipe", "pipe", "pipe"],
      env: childEnv,
    });
    const stderr = [];
    child.stderr.on("data", (d) => { for (const l of String(d).split(/\r?\n/)) if (l.trim()) stderr.push(l.trim()); });
    let buf = "";
    const pending = new Map();
    child.stdout.on("data", (d) => {
      buf += d.toString();
      let idx;
      while ((idx = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line) continue;
        try { const msg = JSON.parse(line); if (msg.id !== undefined && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); } }
        catch { stderr.push("NON-JSON STDOUT: " + line.slice(0, 160)); }
      }
    });
    let id = 0;
    const send = (method, params) => new Promise((res, rej) => {
      const n = ++id;
      pending.set(n, res);
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: n, method, params }) + "\n");
      setTimeout(() => { if (pending.has(n)) { pending.delete(n); rej(new Error("timeout waiting for " + method)); } }, 60000);
    });
    const done = (value) => { try { child.kill(); } catch { /* already gone */ } resolve(value); };
    setTimeout(() => done({ timeout: true, stderr }), 90000);
    (async () => {
      try {
        const init = await send("initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "verify-package", version: "1.0.0" } });
        child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized", params: {} }) + "\n");
        const tools = await send("tools/list", {});
        const names = ((tools.result && tools.result.tools) || []).map((t) => t.name);
        done({ ok: true, serverInfo: init.result && init.result.serverInfo, toolCount: names.length, names, hasStatus: names.includes("wps_status"), stderr });
      } catch (e) { done({ ok: false, error: e.message, stderr }); }
    })();
  });
}

const resolved = resolvePluginRoot();
const pluginRoot = typeof resolved === "string" ? resolved : resolved.root;
const cleanup = typeof resolved === "string" ? () => {} : resolved.cleanup;
const runtimeDir = mkdtempSync(join(tmpdir(), "wps-verify-package-runtime-"));
console.log("plugin root: " + pluginRoot);

for (const rel of [
  "mcp/package.json", "mcp/dist/index.js", "host/wps-com-host.ps1", "host/wps-actions.ps1",
  "plugin.js", "scripts/lib/mcp-node.mjs", "scripts/doctor.mjs", "cordis.patch.yml",
  "skills/wps-office-next/SKILL.md", "skills/wps-excel/SKILL.md", "skills/wps-word/SKILL.md", "skills/wps-ppt/SKILL.md",
]) {
  check("pack output carries " + rel, existsSync(join(pluginRoot, rel)));
}
for (const rel of ["skills/wps-office-next/reference.md", "skills/wps-excel/reference.md", "skills/wps-word/reference.md", "skills/wps-ppt/reference.md"]) {
  check("pack output carries generated " + rel, existsSync(join(pluginRoot, rel)) && statSync(join(pluginRoot, rel)).size > 0);
}
if (existsSync(join(pluginRoot, "mcp", "package.json"))) {
  const type = JSON.parse(readFileSync(join(pluginRoot, "mcp", "package.json"), "utf8")).type;
  check("mcp/package.json declares a CommonJS boundary", type === undefined || type === "commonjs", "type=" + String(type));
}

// Every shipped .ps1 that contains non-ASCII must have a UTF-8 BOM (Windows PowerShell 5.1 reads
// BOM-less scripts as ANSI and corrupts every Chinese string). Plain-ASCII scripts need no BOM.
function walkFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, ent.name);
    if (ent.isDirectory()) walkFiles(p, out);
    else if (ent.isFile()) out.push(p);
  }
  return out;
}
const psFiles = walkFiles(pluginRoot).filter((f) => f.toLowerCase().endsWith(".ps1"));
const badPs = [];
for (const f of psFiles) {
  const buf = readFileSync(f);
  const hasNonAscii = buf.some((b) => b > 0x7f);
  const hasBom = buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;
  if (hasNonAscii && !hasBom) badPs.push(f.slice(pluginRoot.length + 1));
}
check("every non-ASCII PowerShell script in the package has a UTF-8 BOM", badPs.length === 0, badPs.join(", ") || psFiles.length + " ps1 checked");

// Every relative Markdown link in shipped skills must resolve to a file that is also shipped.
const mdLinks = [];
const badLinks = [];
for (const file of walkFiles(join(pluginRoot, "skills")).filter((f) => f.toLowerCase().endsWith(".md"))) {
  const text = readFileSync(file, "utf8");
  for (const m of text.matchAll(/\]\(([^)\s]+)(?:\s+["'][^)]*["'])?\)/g)) {
    const target = m[1].trim();
    if (!target || target.startsWith("#") || /^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
    mdLinks.push({ file, target });
    const clean = decodeURIComponent(target.split("#")[0]);
    const dest = resolve(dirname(file), clean);
    const rel = dest.startsWith(pluginRoot) ? dest : "";
    if (!rel || !existsSync(dest) || !statSync(dest).isFile()) badLinks.push(file.slice(pluginRoot.length + 1) + " -> " + target);
  }
}
check("all relative Markdown links in shipped skills resolve inside the package", badLinks.length === 0, badLinks.slice(0, 6).join(" ; ") || mdLinks.length + " links checked");

// Really load the DSH entry and call apply(): a broken package must fail here, not in a user's DSH.
try {
  const plugin = await import(pathToFileURL(join(pluginRoot, "plugin.js")).href + "?verify=" + Date.now());
  let provided = null;
  const registered = [];
  const ctx = {
    provide(name, value) { provided = { name, value }; },
    skills: { register(definition) { registered.push(definition); return () => {}; } },
  };
  const dispose = plugin.apply(ctx);
  check("plugin.apply exposes the wpsOfficeNextRuntime service", !!provided && provided.name === "wpsOfficeNextRuntime" && !!provided.value);
  if (provided && provided.value) {
    const r = provided.value;
    check("runtime service paths exist in the installed package",
      existsSync(r.mcpEntry) && existsSync(r.hostScript) && typeof r.nodeExecutable === "string" && existsSync(r.nodeExecutable) && typeof r.cwd === "string");
  }
  const names = registered.map((s) => s.name).sort();
  check("plugin.apply registers all four shipped skills", names.join(",") === "wps-excel,wps-office-next,wps-ppt,wps-word", names.join(","));
  check("registered skills are non-empty and point at packaged directories",
    registered.length === 4 && registered.every((s) => typeof s.content === "string" && s.content.length > 200 && s.resourceBase && existsSync(s.resourceBase.path)));
  check("plugin.apply returns a disposer", typeof dispose === "function");
  if (typeof dispose === "function") dispose();
} catch (error) {
  check("plugin.apply loads and runs from the installed package", false, String((error && error.stack) || error).slice(0, 400));
}

const result = await handshake(pluginRoot, join(runtimeDir, "standard"));
check("MCP server answers initialize", Boolean(result.ok), result.ok ? "" : String(result.error || "timeout"));
if (result.ok) {
  check("wps_status is advertised", result.hasStatus === true);
  // Expected standard set is derived from the PACKAGE's own toolset module + full tool list, not
  // from the checkout's spec/ directory (so testing another package root is meaningful).
  const full = await handshake(pluginRoot, join(runtimeDir, "full"), { WPS_OFFICE_TOOLSET: "full" });
  check("full tools/list answers with a larger catalog", full.ok === true && Array.isArray(full.names) && full.names.length > result.toolCount, full.ok ? ("full=" + full.names.length + " standard=" + result.toolCount) : String(full.error || "timeout"));
  if (full.ok && Array.isArray(full.names)) {
    const requirePkg = createRequire(import.meta.url);
    const toolset = requirePkg(join(pluginRoot, "mcp", "dist", "server", "toolset.js"));
    const expected = toolset.selectToolNames("standard", full.names);
    check("tools/list advertises exactly the package's standard toolset",
      result.names.join("\n") === expected.join("\n"),
      "tools=" + result.toolCount + " expected=" + expected.length);
  }
}
if (!result.ok || result.stderr.length) {
  console.log("--- server stderr ---");
  console.log(result.stderr.slice(-25).join("\n"));
}
cleanup();
try { rmSync(runtimeDir, { recursive: true, force: true }); } catch { /* best effort */ }
console.log(failed === 0 ? "PACKAGE RUNTIME OK (" + checks + ")" : "PACKAGE RUNTIME FAILED (" + failed + "/" + checks + ")");
process.exit(failed === 0 ? 0 : 1);
