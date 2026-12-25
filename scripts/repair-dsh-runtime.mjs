// 历史环境修复：DSH 0.2.2-rc.x 桌面版「运行时载荷」缺失（与 WPS 插件本身无关；FIXES 128）。
//
// ⚠️ 2026-12-19（FIXES 129）：DSH 已升级到 0.3.0-rc.4，官方已恢复 resources\runtime（真实目录 +
//    command-manager.js + 官方 dsh.cmd）。本脚本只用于 0.2.2-rc.x 的缺失现场，并且**绝不覆盖
//    非本脚本维护的 dsh.cmd**（官方/用户自己的垫片一律保留）。官方垫片存在时运行本脚本是
//    无害的 no-op，不要把它当成 0.3.x 的常规修复命令。
//
// 症状：`dsh plugin add/remove` 报
//   Cannot find module '<app>\resources\runtime\primary-runtime\dependencies\pnpm\bin\pnpm.mjs'
// 原因：桌面版 CLI 入口（`dsh-desktop-host/lib/cli.js` 的 `runDesktopCli`）和主进程都按
//   `<app>\resources\runtime\primary-runtime` 取 node/pnpm；0.2.2 升级后这个目录是空的，而准备好的运行时
//   留在 `%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime`（其 runtime.json 的 desktopVersion 还是旧版）。
//   于是任何 `dsh plugin` 调用都会在 pnpm 启动前失败 —— 不是某个插件的问题。
//
// 做法（对 0.2.2-rc.x；幂等）：
//   1) 期望路径缺失时，把已准备好的运行时用 **junction** 接到 `resources\runtime\primary-runtime`
//      （不复制 271 MB；`--copy` 可改成真实目录）。
//   2) 仅当 `dsh.cmd` **不存在**（或内容确属本脚本旧版本，带 SHIM_MARKER）时，才写/更新
//      `<app>\resources\runtime\cli\bin\dsh.cmd` —— 官方或用户自己的垫片一律保留，不覆盖。
//   3) 验证 `dsh --version`；`--verify-plugin-add` 再跑一次 add → dump-config → remove 往返。
//
// Usage:
//   node scripts/repair-dsh-runtime.mjs [--dry-run] [--copy] [--verify-plugin-add] [--revert]
//   --dry-run            只报告要做什么，不落盘
//   --copy               用真实目录代替 junction（占 271 MB，但不再依赖 ~/.dsh 里那份）
//   --verify-plugin-add  写完实测一次本仓库的 plugin add/remove（只建唯一命名的临时 profile 并删掉；
//                        同名目录已存在则拒绝运行）
//   --revert             只删带本脚本标记的垫片与指向默认载荷的 junction（不动运行时数据）
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const argv = process.argv.slice(2);
const DRY = argv.includes('--dry-run');
const COPY = argv.includes('--copy');
const REVERT = argv.includes('--revert');
const VERIFY_ADD = argv.includes('--verify-plugin-add');
// Marker proving a shim was written by this script (see shimContent()); foreign shims are never touched.
const SHIM_MARKER = '由 dsh-plugin-wps-office-next 的 scripts/repair-dsh-runtime.mjs 维护';

const log = {
  ok: (message) => console.log('[ok]   ' + message),
  fix: (message) => console.log('[fix]  ' + message),
  warn: (message) => console.log('[warn] ' + message),
  skip: (message) => console.log('[skip] ' + message),
  fail: (message) => console.log('[fail] ' + message),
};
function die(message) {
  log.fail(message);
  process.exit(1);
}

// ---------- 定位 ----------
function appDir() {
  const candidates = [];
  if (process.env.DSH_DESKTOP_APP_DIR) candidates.push(process.env.DSH_DESKTOP_APP_DIR);
  if (process.env.LOCALAPPDATA) candidates.push(join(process.env.LOCALAPPDATA, 'Programs', 'DeepSeek Harness'));
  if (process.env.ProgramFiles) candidates.push(join(process.env.ProgramFiles, 'DeepSeek Harness'));
  const found = candidates.find((dir) => dir && existsSync(join(dir, 'DeepSeek Harness.exe')) && existsSync(join(dir, 'resources', 'app.asar')));
  if (!found) die('找不到 DeepSeek Harness 安装目录（试过：' + candidates.join(' | ') + '）；可用 DSH_DESKTOP_APP_DIR 指定');
  return found;
}

const APP = appDir();
const RESOURCES = join(APP, 'resources');
const RUNTIME_DIR = join(RESOURCES, 'runtime');
const RUNTIME_LINK = join(RUNTIME_DIR, 'primary-runtime');
const EXE = join(APP, 'DeepSeek Harness.exe');
const CLI = join(RESOURCES, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'cli.js');
const SHIM_DIR = join(RUNTIME_DIR, 'cli', 'bin');
const SHIM = join(SHIM_DIR, 'dsh.cmd');

/** 载荷是否可用：pnpm 与 node 两个入口都在（0.2.2 的 CLI 只要求这两个）。 */
const payloadOk = (dir) => existsSync(join(dir, 'dependencies', 'pnpm', 'bin', 'pnpm.mjs'))
  && existsSync(join(dir, 'dependencies', 'node', 'bin', 'node.exe'));

function lstatOrUndefined(path) {
  try {
    return lstatSync(path);
  } catch {
    return undefined;
  }
}

function payloadSource() {
  const candidates = [];
  if (process.env.DSH_PRIMARY_RUNTIME) candidates.push(process.env.DSH_PRIMARY_RUNTIME);
  if (process.env.DSH_HOME && process.env.DSH_HOME.trim()) candidates.push(join(process.env.DSH_HOME, 'dsh-runtimes', 'dsh-primary-runtime'));
  if (process.env.USERPROFILE) candidates.push(join(process.env.USERPROFILE, '.dsh', 'dsh-runtimes', 'dsh-primary-runtime'));
  const found = candidates.find((dir) => dir && payloadOk(dir));
  if (!found) die('找不到已准备好的运行时载荷（需要 dependencies/pnpm/bin/pnpm.mjs 与 dependencies/node/bin/node.exe）；'
    + '可先启动一次 DeepSeek Harness Desktop 让它自己准备，或用 DSH_PRIMARY_RUNTIME 指定');
  return found;
}

function shimContent() {
  return [
    '@echo off',
    'rem dsh 命令垫片：由 dsh-plugin-wps-office-next 的 scripts/repair-dsh-runtime.mjs 维护（FIXES 128）。',
    'rem 桌面版本应自己生成它；本机 resources\\runtime\\cli\\command-manager.js 缺失，故直接调用桌面版 CLI 入口。',
    'setlocal',
    'set "ELECTRON_RUN_AS_NODE=1"',
    '"' + EXE + '" --expose-internals "' + CLI + '" %*',
    '',
  ].join('\r\n');
}

function runShim(args, timeout = 120000) {
  return spawnSync('cmd.exe', ['/c', SHIM].concat(args), { encoding: 'utf8', windowsHide: true, timeout });
}

function linkWith(source) {
  if (DRY) {
    log.fix('将建 junction ' + RUNTIME_LINK + ' -> ' + source + '（dry-run）');
    return false;
  }
  if (COPY) {
    console.log('       复制运行时载荷（271 MB 量级，可能要十几秒）...');
    cpSync(source, RUNTIME_LINK, { recursive: true });
    log.fix('已复制真实目录 ' + RUNTIME_LINK + ' <- ' + source);
  } else {
    symlinkSync(source, RUNTIME_LINK, 'junction');
    log.fix('已建 junction ' + RUNTIME_LINK + ' -> ' + source);
  }
  return true;
}

/** The DSH home the CLI uses: DSH_HOME when set, else %USERPROFILE%\.dsh. */
function dshHome() {
  if (process.env.DSH_HOME && process.env.DSH_HOME.trim()) return process.env.DSH_HOME.trim();
  return join(process.env.USERPROFILE || '', '.dsh');
}

/** True only when the shim file carries this script's own marker; official shims never do. */
const isOwnShim = (stat) => !!stat && stat.isFile() && readFileSync(SHIM, 'utf8').includes(SHIM_MARKER);

// ---------- 回滚 ----------
if (REVERT) {
  let changed = 0;
  const shimStat = lstatOrUndefined(SHIM);
  if (isOwnShim(shimStat)) {
    if (!DRY) rmSync(SHIM, { force: true });
    log.fix('删除垫片 ' + SHIM + (DRY ? '（dry-run）' : ''));
    changed += 1;
  } else {
    log.skip(shimStat ? '垫片不是本脚本写的，保留：' + SHIM : '没有垫片：' + SHIM);
  }
  const linkStat = lstatOrUndefined(RUNTIME_LINK);
  if (linkStat && linkStat.isSymbolicLink()) {
    const target = readlinkSync(RUNTIME_LINK);
    // Only remove the link this script would have created (same resolved target as payloadSource()).
    // A junction pointing somewhere else belongs to the user/another tool: keep it.
    let expected = null;
    try { expected = payloadSource(); } catch { expected = null; }
    if (expected && resolve(target) === resolve(expected)) {
      if (!DRY) unlinkSync(RUNTIME_LINK);
      log.fix('删除 junction ' + RUNTIME_LINK + ' -> ' + target + (DRY ? '（dry-run）' : ''));
      changed += 1;
    } else {
      log.skip('junction 指向 ' + target + '，不是本脚本的目标载荷；保留');
    }
  } else {
    log.skip(linkStat ? '期望路径是真实目录，不属于本脚本创建，保留' : '期望路径不存在');
  }
  console.log(changed === 0 ? 'REPAIR REVERT: 没有需要回滚的东西' : 'REPAIR REVERT OK（运行时数据未动）');
  process.exit(0);
}

// ---------- 1) 运行时载荷 ----------
console.log('app      ' + APP);
console.log('runtime  ' + RUNTIME_LINK);
let fixedSomething = false;

const linkStat = lstatOrUndefined(RUNTIME_LINK);
if (linkStat && !linkStat.isSymbolicLink() && payloadOk(RUNTIME_LINK)) {
  log.ok('运行时载荷就位（真实目录）：' + RUNTIME_LINK);
} else if (linkStat && linkStat.isSymbolicLink() && payloadOk(RUNTIME_LINK)
  && resolve(readlinkSync(RUNTIME_LINK)) === resolve(payloadSource())) {
  log.ok('junction 已指向 ' + readlinkSync(RUNTIME_LINK));
} else if (linkStat && linkStat.isSymbolicLink() && payloadOk(RUNTIME_LINK)) {
  // Valid junction to a different source: the user (or another tool) set it up; do not repoint it.
  log.warn('已有可用的运行时 junction，指向 ' + readlinkSync(RUNTIME_LINK) + '；保留现有配置');
} else if (linkStat && !linkStat.isSymbolicLink()) {
  log.warn('期望路径存在但不是 junction 且载荷不全，保留原样：' + RUNTIME_LINK);
} else {
  const source = payloadSource();
  if (linkStat) {
    // 断掉的旧 junction（目标已不存在或改址）：先拆再建
    if (DRY) {
      log.fix('将替换失效 junction 指向 ' + source + '（dry-run）');
    } else {
      unlinkSync(RUNTIME_LINK);
      fixedSomething = linkWith(source) || fixedSomething;
    }
  } else {
    mkdirSync(dirname(RUNTIME_LINK), { recursive: true });
    fixedSomething = linkWith(source) || fixedSomething;
  }
}

// ---------- 2) dsh 命令垫片 ----------
const wanted = shimContent();
const shimStat = lstatOrUndefined(SHIM);
if (shimStat && readFileSync(SHIM, 'utf8') === wanted) {
  log.ok('dsh 垫片已是最新：' + SHIM);
} else if (shimStat && isOwnShim(shimStat)) {
  // Our own older shim: safe to back up and refresh.
  if (DRY) {
    log.fix('将重写垫片 ' + SHIM + '（dry-run）');
  } else {
    const backup = SHIM + '.bak-' + new Date().toISOString().replace(/[:.]/g, '-');
    renameSync(SHIM, backup);
    writeFileSync(SHIM, wanted, 'utf8');
    log.fix('旧版本脚本垫片已备份为 ' + backup + ' 并更新');
    fixedSomething = true;
  }
} else if (shimStat) {
  // Official DSH shim (or a user-provided one): never overwrite. On DSH 0.3.x this is the healthy case.
  log.skip('已存在非本脚本维护的 dsh.cmd（官方或用户自己的），保留原样：' + SHIM);
} else if (DRY) {
  log.fix('将写垫片 ' + SHIM + '（dry-run）');
} else {
  mkdirSync(SHIM_DIR, { recursive: true });
  writeFileSync(SHIM, wanted, 'utf8');
  log.fix('已写 dsh 垫片 ' + SHIM);
  fixedSomething = true;
}

const onPath = (process.env.PATH || '').split(';')
  .some((entry) => entry && resolve(entry).toLowerCase() === resolve(SHIM_DIR).toLowerCase());
if (onPath) log.ok('垫片目录在 PATH 上：' + SHIM_DIR);
else log.warn('垫片目录不在当前 PATH 上；用户 PATH 里应含 ' + SHIM_DIR + '（新开终端才生效）');

// ---------- 3) 验证 ----------
if (DRY) {
  console.log('REPAIR DRY-RUN: 未落盘');
  process.exit(0);
}

const version = runShim(['--version'], 60000);
const versionText = String(version.stdout || '').trim();
if (version.status === 0 && /^\d+\.\d+\.\d+/.test(versionText)) {
  log.ok('dsh --version = ' + versionText);
} else {
  die('dsh --version 失败（exit=' + version.status + '）：' + (String(version.stderr || '') + versionText).trim().slice(0, 400));
}

if (VERIFY_ADD) {
  // Unique name + refuse-if-exists: a real profile that happened to be called "dsh-runtime-probe"
  // must never be deleted by this script's cleanup.
  const probe = 'dsh-runtime-probe-' + process.pid + '-' + Date.now();
  const probeDir = join(dshHome(), 'profiles', probe);
  console.log('       实测 plugin add/remove（临时 profile ' + probe + '）...');
  let failure = '';
  try {
    if (existsSync(probeDir)) throw new Error('临时 profile 目录已存在，拒绝运行：' + probeDir);
    const add = runShim(['plugin', '--profile', probe, 'add', ROOT], 600000);
    if (add.status !== 0) throw new Error('plugin add 失败：' + (String(add.stderr || '') + String(add.stdout || '')).trim().slice(-500));
    const dump = runShim(['--profile', probe, '--dump-config'], 300000);
    const dumped = String(dump.stdout || '') + String(dump.stderr || '');
    if (!dumped.includes('wps-office-next-plugin') || !dumped.includes('mcp-wps-office-next')) {
      throw new Error('dump-config 里没有两个接线 id：' + dumped.slice(0, 400));
    }
    const remove = runShim(['plugin', '--profile', probe, 'remove', 'dsh-plugin-wps-office-next'], 300000);
    if (remove.status !== 0) throw new Error('plugin remove 失败：' + (String(remove.stderr || '') + String(remove.stdout || '')).trim().slice(-500));
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error);
  } finally {
    // Only the uniquely named directory this run just initialised; safe even after a mid-way failure.
    try { if (existsSync(probeDir)) rmSync(probeDir, { recursive: true, force: true }); } catch { /* best effort */ }
  }
  if (failure) die(failure);
  log.ok('plugin add → dump-config → remove 往返通过，临时 profile 已删除');
}

console.log('REPAIR OK' + (fixedSomething ? '' : '（本来就没坏）'));
