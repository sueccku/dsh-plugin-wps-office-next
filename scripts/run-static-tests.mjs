// 按 scripts/lib/static-tests.mjs 的清单跑所有**不需要 WPS** 的测试文件；CI 与本地共用这份清单。
//
// 用法：node scripts/run-static-tests.mjs [--only=plugin,style-names]
// 关键（与 run-tests.ps1 一致）：把插件自己发布的两个环境变量钉到仓库内路径，否则从「已装本插件」的
// DSH 会话里起终端时测的是 profile 里那份副本，plugin.test.mjs 会报一处假失败。
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { STATIC_TESTS } from "./lib/static-tests.mjs";

// FIXES 129: static tests must not touch the real WPS session state. Give every child a throw-away
// state dir + private host mutex, and mark the run as static so tests that would otherwise open a
// real scratch workbook (deprecated.test.mjs) keep only their pure checks.
const runRoot = mkdtempSync(join(tmpdir(), "wps-static-"));
const stateDir = join(runRoot, "state");
const homeDir = join(runRoot, "home");
const logDir = join(runRoot, "logs");
mkdirSync(stateDir, { recursive: true });
mkdirSync(homeDir, { recursive: true });
mkdirSync(logDir, { recursive: true });

// Build the child environment from an explicit baseline instead of inheriting arbitrary WPS_OFFICE_*
// switches. The caller's real CAPABILITY/OUTPUT_ROOTS/TOOLSET/fault injection must not make static
// tests pass or fail for unrelated reasons, and HOME/USERPROFILE/LOG_DIR must not reach real user
// state. PATH/SystemRoot etc. are kept so Node and PowerShell still run normally.
const env = { ...process.env };
for (const key of [
  "WPS_OFFICE_CAPABILITY",
  "WPS_OFFICE_DISABLE_EXECUTE_METHOD",
  "WPS_OFFICE_OUTPUT_ROOTS",
  "WPS_OFFICE_FAULT_INJECT",
  "WPS_OFFICE_TIMEOUT_MS",
  "WPS_OFFICE_LONG_TIMEOUT_MS",
  "WPS_OFFICE_STARTUP_TIMEOUT_MS",
  "WPS_OFFICE_SUSPECT_TIMEOUT_MS",
  "WPS_OFFICE_BATCH_BUDGET_MS",
  "WPS_OFFICE_POWERSHELL",
  "WPS_OFFICE_TRACE",
  "LOG_LEVEL",
  "DEBUG",
  "MCP_CONSOLE_LOG",
]) {
  delete env[key];
}
Object.assign(env, {
  WPS_OFFICE_MCP_ENTRY: resolve("mcp/dist/index.js"),
  WPS_OFFICE_HOST_SCRIPT: resolve("host/wps-com-host.ps1"),
  WPS_OFFICE_STATE_DIR: stateDir,
  WPS_OFFICE_MUTEX_NAME: "Local\\dsh-plugin-wps-office-next-static-" + process.pid + "-" + Date.now(),
  WPS_OFFICE_STATIC: "1",
  WPS_OFFICE_TOOLSET: "standard",
  WPS_OFFICE_CAPABILITY: "standard",
  WPS_OFFICE_DISABLE_EXECUTE_METHOD: "0",
  LOG_LEVEL: "info",
  HOME: homeDir,
  USERPROFILE: homeDir,
  WPS_OFFICE_LOG_DIR: logDir,
});

const timeoutMs = (() => {
  const raw = Number(process.env.WPS_OFFICE_STATIC_TEST_TIMEOUT_MS);
  return Number.isFinite(raw) && raw >= 1000 ? raw : 120_000;
})();
const onlyArg = process.argv.find((a) => a.startsWith("--only="));
const only = onlyArg ? onlyArg.slice("--only=".length).split(",").filter(Boolean) : null;
const files = only ? STATIC_TESTS.filter((f) => only.some((o) => f.includes(o))) : STATIC_TESTS;

let failed = 0;
try {
  for (const file of files) {
    const started = Date.now();
    const r = spawnSync(process.execPath, [file], {
      encoding: "utf8",
      env,
      windowsHide: true,
      timeout: timeoutMs,
      killSignal: "SIGKILL",
    });
    const timedOut = r.error?.code === "ETIMEDOUT" || r.signal === "SIGKILL";
    const output = (r.stdout || "") + (r.stderr || "") + (timedOut ? "\nTIMEOUT after " + timeoutMs + "ms" : "");
    const pass = (output.match(/^PASS /gm) || []).length;
    const fail = (output.match(/^FAIL /gm) || []).length;
    const bad = timedOut || r.status !== 0 || fail > 0;
    if (bad) failed++;
    console.log(
      (bad ? "FAIL " : "ok   ") + file.padEnd(38) +
      " PASS=" + String(pass).padEnd(4) + " FAIL=" + String(fail).padEnd(3) +
      " exit=" + String(timedOut ? "TIMEOUT" : r.status).padEnd(7) + " " + ((Date.now() - started) / 1000).toFixed(1) + "s",
    );
    if (bad) {
      const lines = output.split(/\r?\n/).filter((l) => /^FAIL |TIMEOUT|Error|error/i.test(l)).slice(0, 8);
      if (lines.length) console.log("      " + lines.join("\n      "));
    }
  }
} finally {
  console.log("static tests: " + (files.length - failed) + "/" + files.length + " green" + (only ? " (filtered)" : ""));
  try { rmSync(runRoot, { recursive: true, force: true }); } catch { /* best effort */ }
}
process.exit(failed ? 1 : 0);
