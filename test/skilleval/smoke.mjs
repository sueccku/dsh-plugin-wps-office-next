// 轻量 smoke 评测 CLI（设计评审第 5 项）。
//
// 用法（三种模式，必须显式选一个；不会自动跑模型）：
//   node test/skilleval/smoke.mjs --dry-run [--workdir <dir>] [--scenario <key|all>] [--python <exe>] [--json]
//       为 8 个 smoke 场景准备夹具 + 输入指纹 + 提示 + 断言清单（不调模型、不触 WPS）。
//       默认写到 test/.artifacts/skill-eval/（被 .gitignore 忽略）；已有 input/ 默认不重建、不覆盖
//       （也不提供 --force）；要干净重建请用新的 --workdir。
//   node test/skilleval/smoke.mjs --print-commands [--profile <name>] [--workdir <dir>] [--scenario <key|all>]
//       只打印每个场景「真实模型一轮 + 离线 verify」的确切命令，**不执行任何 dsh/rounds/probe**。
//   node test/skilleval/smoke.mjs --verify [--dir <run-dir>] [--workdir <dir>] [--label <label>] [--round <n>]
//                                      [--scenario <key|all>] [--python <exe>] [--record] [--record-dir <dir>]
//                                      [--date <YYYY-MM-DD>] [--json]
//       对已有产物做确定性判定：对每个场景调用 verify.mjs（原场景 checks + smoke 追加的 extraChecks，
//       后者通过 verify.mjs --extra-check 传入），汇总成 JSON/人类可读结果。**没有产物就是 NOT RUN**
//       （退出码 2），绝不当通过；有产物但缺少轨迹/基线（SKIP）记 incomplete，也不算通过。
//       --record 才把汇总写进 docs/eval/smoke-<date>.json（默认不写 docs；--record-dir 可改目录，
//       --date 可固定日期；非默认 label/round 时文件名带 -<label>-r<round> 防止多轮互相覆盖）。
//
// 边界（AGENTS.md §1）：本脚本不读 DEEPSEEK_API_KEY、不调用模型、不启动 WPS/dsh；真实模型轮次会花真钱，
// 按 --print-commands 打印的命令由取得用户明确同意的人执行。产物目录 test/.artifacts/ 被忽略，不入库。
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SMOKE_SCENARIOS, SMOKE_EXCLUDED, smokeByKey, smokeScenarioDirName, validateSmokeScenarios } from './smoke-scenarios.mjs';
import { resolvePython } from './python.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const DEFAULT_WORKDIR = join(ROOT, 'test', '.artifacts', 'skill-eval');
const FIXTURES = join(HERE, 'fixtures.py');
const VERIFY = join(HERE, 'verify.mjs');
const DOCS_EVAL = join(ROOT, 'docs', 'eval');

const argv = process.argv.slice(2);
const VALUE_FLAGS = new Set(['--workdir', '--scenario', '--profile', '--dir', '--label', '--round', '--date', '--record-dir', '--python']);
const FLAG_FLAGS = new Set(['--dry-run', '--print-commands', '--print-command', '--verify', '--record', '--json', '--help', '-h']);
const USAGE = [
  '用法（必须显式选一个模式；不会自动跑模型）：',
  '  node test/skilleval/smoke.mjs --dry-run [--workdir <dir>] [--scenario <key|all>] [--python <exe>] [--json]',
  '  node test/skilleval/smoke.mjs --print-commands [--profile <name>] [--workdir <dir>] [--scenario <key|all>] [--label <label>] [--round <n>]',
  '  node test/skilleval/smoke.mjs --verify [--dir <run-dir>] [--workdir <dir>] [--label <label>] [--round <n>]',
  '                                      [--scenario <key|all>] [--python <exe>] [--record] [--record-dir <dir>]',
  '                                      [--date <YYYY-MM-DD>] [--json]',
  '',
  'smoke 场景：' + SMOKE_SCENARIOS.map((s) => s.key).join(', '),
  '默认 workdir：test/.artifacts/skill-eval（被忽略）；--dry-run 不重建已有 input/，不删除任何 run-*。',
  '--verify 无产物时输出 NOT RUN（退出码 2）；有产物时退出码 0=全部 passed，1=有失败/不完整/未运行齐全。',
].join('\n');
const jsonMode = argv.includes('--json');
const log = (...parts) => { if (!jsonMode) console.log(...parts); };
const opt = (flag) => { const i = argv.indexOf(flag); return i >= 0 ? argv[i + 1] : undefined; };
function usageError(message) {
  console.error(message);
  console.error('');
  console.error(USAGE);
  process.exit(2);
}

// ---- 参数校验 ----
if (argv.includes('--help') || argv.includes('-h')) {
  console.log(USAGE);
  process.exit(0);
}
for (let i = 0; i < argv.length; i++) {
  const arg = argv[i];
  if (VALUE_FLAGS.has(arg)) {
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) usageError('参数 ' + arg + ' 需要一个值');
    i++;
    continue;
  }
  if (!FLAG_FLAGS.has(arg)) usageError('未知参数：' + arg);
}
const modes = [
  argv.includes('--dry-run') && 'dry-run',
  (argv.includes('--print-commands') || argv.includes('--print-command')) && 'print-commands',
  argv.includes('--verify') && 'verify',
].filter(Boolean);
if (modes.length !== 1) usageError(modes.length > 1 ? '一次只能选一个模式：' + modes.join(' / ') : '必须显式指定 --dry-run、--print-commands 或 --verify 之一');
const MODE = modes[0];
if (argv.includes('--record') && MODE !== 'verify') usageError('--record 只能和 --verify 一起用');
if (opt('--dir') !== undefined && MODE !== 'verify') usageError('--dir 只能和 --verify 一起用');
if (opt('--profile') !== undefined && MODE !== 'print-commands') usageError('--profile 只能和 --print-commands 一起用');
if (opt('--label') !== undefined && MODE === 'dry-run') usageError('--label 只能和 --verify / --print-commands 一起用');
if (opt('--round') !== undefined && MODE === 'dry-run') usageError('--round 只能和 --verify / --print-commands 一起用');

const tableErrors = validateSmokeScenarios();
if (tableErrors.length) {
  console.error('smoke 场景表不合法：');
  for (const error of tableErrors) console.error('  x ' + error);
  process.exit(1);
}

const workdir = resolve(opt('--workdir') || DEFAULT_WORKDIR);
const labelExplicit = argv.includes('--label');
const roundExplicit = argv.includes('--round');
let label = opt('--label') || 'smoke';
let round = opt('--round') !== undefined ? Number(opt('--round')) : 1;
if (!/^[A-Za-z0-9._-]+$/.test(label)) usageError('--label 只允许字母/数字/._-：' + label);
if (!Number.isInteger(round) || round < 1) usageError('--round 必须是正整数：' + opt('--round'));
const record = argv.includes('--record');
const recordDir = opt('--record-dir') !== undefined ? resolve(opt('--record-dir')) : DOCS_EVAL;
const date = opt('--date') !== undefined ? opt('--date') : localDate();
if (record && !/^\d{4}-\d{2}-\d{2}$/.test(date)) usageError('--date 必须是 YYYY-MM-DD：' + date);
const onlyArg = opt('--scenario');
let filtered = [...SMOKE_SCENARIOS];
if (onlyArg && onlyArg !== 'all') {
  const one = smokeByKey(onlyArg);
  if (!one) usageError('未知 smoke 场景：' + onlyArg + '（可用：' + SMOKE_SCENARIOS.map((s) => s.key).join(', ') + '）');
  filtered = [one];
}

function localDate(d = new Date()) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function padId(id) {
  return String(id).padStart(2, '0');
}

/** 展示用路径：仓内路径用 posix 相对路径；仓外（例如静态测试的临时目录）用绝对路径。 */
function displayPath(target) {
  const abs = resolve(target);
  const rel = relative(ROOT, abs);
  if (rel && !rel.startsWith('..') && !isAbsolute(rel)) return rel.split(sep).join('/');
  return abs.split(sep).join('/');
}

function scenarioDir(scenario, base = workdir) {
  return join(base, smokeScenarioDirName(scenario));
}

function runDirName(scenario, runLabel, runRound) {
  return 'run-' + runLabel + '-r' + runRound;
}

function gitHead() {
  const git = spawnSync('git', ['-C', ROOT, 'rev-parse', 'HEAD'], { encoding: 'utf8', windowsHide: true });
  const head = String(git.stdout || '').trim();
  return git.status === 0 && /^[0-9a-f]{7,40}$/.test(head) ? head : 'unknown';
}

function readJsonFile(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function sha256File(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function listFiles(dir, prefix = '') {
  const out = [];
  for (const entry of readdirSync(dir).sort()) {
    const full = join(dir, entry);
    const rel = prefix ? prefix + '/' + entry : entry;
    if (statSync(full).isDirectory()) out.push(...listFiles(full, rel));
    else out.push(rel);
  }
  return out;
}

function collectFiles(input) {
  const files = {};
  for (const rel of listFiles(input)) {
    const file = join(input, rel);
    files[rel] = { size: statSync(file).size, sha256: sha256File(file) };
  }
  return files;
}

/** 输入指纹：对 `rel + NUL + sha256` 排序后做 sha256；无夹具场景是空集合的哈希。 */
function fixtureHashOf(files) {
  const payload = Object.keys(files || {})
    .sort()
    .map((rel) => rel + '\u0000' + String((files[rel] && files[rel].sha256) || ''))
    .join('\n');
  return 'sha256:' + createHash('sha256').update(payload).digest('hex');
}

function renderChecksTxt(scenario) {
  return [
    '# smoke 场景 ' + scenario.id + ' ' + scenario.title + '（' + scenario.key + '）',
    '# 提示：' + scenario.prompt,
    '# 断言（共 ' + scenario.checks.length + ' 条 = 原场景 ' + scenario.baseChecks.length + ' 条 + smoke 追加 ' + scenario.extraChecks.length + ' 条）：',
    ...scenario.checks.map((c) => '  - ' + c),
    '# 成功标准：' + scenario.coreCheck,
    '# 为什么选进 smoke：' + scenario.why,
    '',
  ].join('\n');
}

function baseRecord(scenario, status, extra = {}) {
  return {
    id: scenario.id,
    key: scenario.key,
    title: scenario.title,
    app: scenario.app,
    status,
    fixtureHash: null,
    fixtureFiles: [],
    plannedChecks: scenario.checks.length,
    baseChecks: scenario.baseChecks.length,
    extraChecks: scenario.extraChecks.length,
    ...extra,
  };
}

// ---- --dry-run ----
function runDryRun() {
  mkdirSync(workdir, { recursive: true });
  let python = null;
  const ensurePython = () => {
    if (!python) python = resolvePython(opt('--python'));
    return python;
  };
  const records = [];
  const manifestScenarios = [];
  let failed = 0;
  for (const scenario of filtered) {
    const dir = scenarioDir(scenario);
    const input = join(dir, 'input');
    let createdInput = false;
    try {
      if (existsSync(input)) {
        // 已有夹具目录：默认不重建、不删除（与 run.mjs 的 keep 语义一致；这里不提供 --force）。
        const fpPath = join(dir, 'fingerprint.json');
        const existing = readJsonFile(fpPath);
        if (existing && existing.files && typeof existing.files === 'object') {
          const hash = typeof existing.fixtureHash === 'string' ? existing.fixtureHash : fixtureHashOf(existing.files);
          const record = baseRecord(scenario, 'kept', { fixtureHash: hash, fixtureFiles: Object.keys(existing.files).sort(), repaired: false });
          records.push(record);
          manifestScenarios.push(manifestEntry(scenario, record));
          log('keep  ' + padId(scenario.id) + ' ' + scenario.key.padEnd(20) + ' 已存在（不重建/不覆盖）| 夹具=' + (Object.keys(existing.files).join(',') || '无') + ' | 断言 ' + scenario.checks.length + ' 条');
          continue;
        }
        // input 在但 fingerprint 缺失/损坏：只补写缺失文件，不动已有文件（更不删）。
        const files = collectFiles(input);
        const repaired = { scenario: scenario.key, id: scenario.id, files, fixtureHash: fixtureHashOf(files), generatedBy: 'test/skilleval/smoke.mjs' };
        if (!existing) writeFileSync(fpPath, JSON.stringify(repaired, null, 1) + '\n', 'utf8');
        if (!existsSync(join(dir, 'prompt.txt'))) writeFileSync(join(dir, 'prompt.txt'), scenario.prompt + '\n', 'utf8');
        if (!existsSync(join(dir, 'checks.txt'))) writeFileSync(join(dir, 'checks.txt'), renderChecksTxt(scenario), 'utf8');
        const record = baseRecord(scenario, 'kept', { fixtureHash: repaired.fixtureHash, fixtureFiles: Object.keys(files).sort(), repaired: true });
        records.push(record);
        manifestScenarios.push(manifestEntry(scenario, record));
        log('keep  ' + padId(scenario.id) + ' ' + scenario.key.padEnd(20) + ' 已存在（补写缺失的指纹/清单，不重建 input）| 夹具=' + (Object.keys(files).join(',') || '无') + ' | 断言 ' + scenario.checks.length + ' 条');
        continue;
      }
      // 全新生成：input 原本不存在才允许在失败时回收（绝不动已有目录）。
      createdInput = true;
      mkdirSync(input, { recursive: true });
      if (scenario.fixture) {
        const run = spawnSync(ensurePython(), [FIXTURES, scenario.fixture, input], {
          encoding: 'utf8',
          windowsHide: true,
          env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
        });
        if (run.status !== 0) {
          throw new Error('夹具生成失败（' + scenario.fixture + '）：' + String(run.stderr || run.stdout || '').trim().slice(0, 500));
        }
      }
      const files = collectFiles(input);
      if (scenario.fixture && Object.keys(files).length === 0) throw new Error('夹具生成成功但没有产出任何文件：' + scenario.fixture);
      const fingerprint = { scenario: scenario.key, id: scenario.id, files, fixtureHash: fixtureHashOf(files), generatedBy: 'test/skilleval/smoke.mjs' };
      writeFileSync(join(dir, 'fingerprint.json'), JSON.stringify(fingerprint, null, 1) + '\n', 'utf8');
      writeFileSync(join(dir, 'prompt.txt'), scenario.prompt + '\n', 'utf8');
      writeFileSync(join(dir, 'checks.txt'), renderChecksTxt(scenario), 'utf8');
      const record = baseRecord(scenario, 'prepared', { fixtureHash: fingerprint.fixtureHash, fixtureFiles: Object.keys(files).sort(), repaired: false });
      records.push(record);
      manifestScenarios.push(manifestEntry(scenario, record));
      log('ready ' + padId(scenario.id) + ' ' + scenario.key.padEnd(20) + ' 夹具=' + (Object.keys(files).join(',') || '无') + ' | 断言 ' + scenario.checks.length + ' 条（原 ' + scenario.baseChecks.length + ' + smoke ' + scenario.extraChecks.length + '）');
    } catch (error) {
      failed++;
      if (createdInput) {
        // 只回收本次新建、尚未成功完成的 input；已有 input/ 永远不会走到这里。
        try { rmSync(input, { recursive: true, force: true }); } catch { /* 清理失败留给下一次重试 */ }
      }
      const message = error && error.message ? error.message : String(error);
      const record = baseRecord(scenario, 'failed', { error: message });
      records.push(record);
      manifestScenarios.push(manifestEntry(scenario, record));
      console.error('FAIL  ' + padId(scenario.id) + ' ' + scenario.key.padEnd(20) + ' ' + message);
    }
  }
  const manifest = {
    schemaVersion: 1,
    kind: 'skilleval-smoke-manifest',
    workdir: displayPath(workdir),
    note: '由 smoke.mjs --dry-run 生成；记录 smoke 清单、断言与夹具指纹（产物目录被忽略，不入库）。',
    scenarios: manifestScenarios,
  };
  const manifestPath = join(workdir, 'smoke-manifest.json');
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  const prepared = records.filter((r) => r.status === 'prepared').length;
  const kept = records.filter((r) => r.status === 'kept').length;
  if (jsonMode) {
    console.log(JSON.stringify({ command: 'dry-run', workdir: displayPath(workdir), prepared, kept, failed, manifestPath: displayPath(manifestPath), scenarios: records }, null, 2));
  } else {
    console.log('');
    console.log('dry-run 完成：prepared=' + prepared + ' kept=' + kept + ' failed=' + failed + '  产物目录=' + displayPath(workdir));
    console.log('夹具/断言清单在 ' + displayPath(workdir) + '（被 .gitignore 忽略）；已有 input/ 不重建、不覆盖，本命令不删除任何 run-*。');
  }
  process.exit(failed ? 1 : 0);
}

function manifestEntry(scenario, record) {
  return {
    id: scenario.id,
    key: scenario.key,
    app: scenario.app,
    tags: scenario.tags,
    status: record.status,
    fixture: scenario.fixture,
    fixtureHash: record.fixtureHash,
    fixtureFiles: record.fixtureFiles,
    promptFile: scenarioDir(scenario) + sep + 'prompt.txt',
    checksFile: scenarioDir(scenario) + sep + 'checks.txt',
    fingerprintFile: scenarioDir(scenario) + sep + 'fingerprint.json',
    plannedChecks: scenario.checks.length,
    checks: scenario.checks,
    env: scenario.env,
    timeoutSec: scenario.timeoutSec,
    generallyRunsTo: scenarioDir(scenario) + sep + 'run-<label>-r<round>',
    why: scenario.why,
  };
}

// ---- --print-commands ----
function shellSingleQuote(value) {
  return "'" + String(value).replace(/'/g, "''") + "'";
}

function runPrintCommands() {
  const profile = opt('--profile') || '<profile>';
  const usingDefault = resolve(workdir) === resolve(DEFAULT_WORKDIR);
  console.log('# 以下命令**不会被执行**，只是把 smoke 一轮（每个场景 1 次模型会话）的确切动作写清楚。');
  console.log('# 真实模型会话会花真钱、并可能让 Agent 改动工作目录里的文件；按 AGENTS.md §1 先取得用户明确同意。');
  console.log('# smoke.mjs 自己不读凭据、不启动 dsh；缺凭据时由 dsh/probe 报 MISSING_CREDENTIAL: llm-deepseek（见 test/skilleval/README.md）。');
  if (usingDefault) {
    console.log('# 先准备夹具：node test/skilleval/smoke.mjs --dry-run');
    console.log('# 真实轮次由 rounds.mjs 执行（它负责复制 input/ → run-<label>-r<N>、注入故障、采轨迹/tokens 并落 result.json）。');
  } else {
    console.log('# 注意：--workdir 指向自定义目录时 rounds.mjs 不适用（它固定读 test/.artifacts/skill-eval）；');
    console.log('#       下面用 probe.mjs 给出等价手工序列。真实模型轮次推荐用默认 workdir + rounds.mjs。');
    console.log('# 先准备夹具：node test/skilleval/smoke.mjs --dry-run --workdir "' + displayPath(workdir) + '"');
    console.log('# probe.mjs 的会话轨迹落在 <runDir>/probe-r<N>/transcript.txt；需复制到 <runDir>/transcript.txt，');
    console.log('# 否则 transcript-* 断言会 SKIP，smoke --verify 会把该场景判为 incomplete（不算通过）。');
  }
  console.log('');
  for (const scenario of filtered) {
    const dir = scenarioDir(scenario);
    const runDir = join(dir, runDirName(scenario, label, round));
    console.log('# [' + padId(scenario.id) + '] ' + scenario.key + ' — ' + scenario.why);
    if (usingDefault) {
      if (round > 1) console.log('# 注意：rounds.mjs --rounds N 会从 r1 依次跑到 rN；这里 N=' + round + '，只想补跑 r' + round + ' 时请改用 --dir 或自定义 workdir 的 probe 序列。');
      // rounds.mjs 的 --rounds 是「从 r1 跑到 rN」；smoke 默认只跑 1 轮。
      console.log('node test/skilleval/rounds.mjs --profile ' + profile + ' --label ' + label + ' --rounds ' + round + ' --scenario ' + scenario.key);
      // rounds.mjs 只按原 scenarios.mjs 的 checks 判；smoke 追加断言与汇总用下面的 smoke --verify。
      const verifyArgs = ['node test/skilleval/smoke.mjs', '--verify', '--dir "' + runDir + '"'];
      if (label !== 'smoke' || round !== 1) verifyArgs.push('--label ' + label, '--round ' + round);
      console.log(verifyArgs.join(' '));
    } else {
      console.log('Copy-Item -Recurse -Force "' + join(dir, 'input') + '" "' + runDir + '"');
      for (const [name, value] of Object.entries(scenario.env || {})) console.log('$env:' + name + ' = ' + shellSingleQuote(value));
      console.log('node test/skilleval/probe.mjs --profile ' + profile + ' --prompt "' + join(dir, 'prompt.txt') + '" --dir "' + runDir + '" --label r' + round + ' --timeout ' + scenario.timeoutSec);
      for (const name of Object.keys(scenario.env || {})) console.log('Remove-Item Env:' + name);
      console.log('Copy-Item "' + join(runDir, 'probe-r' + round, 'transcript.txt') + '" "' + join(runDir, 'transcript.txt') + '" -ErrorAction SilentlyContinue');
      const verifyArgs = ['node test/skilleval/smoke.mjs', '--verify', '--workdir "' + workdir + '"', '--dir "' + runDir + '"'];
      if (label !== 'smoke' || round !== 1) verifyArgs.push('--label ' + label, '--round ' + round);
      console.log(verifyArgs.join(' '));
    }
    console.log('');
  }
  console.log('# 没产物时 --verify 输出 NOT RUN（退出码 2），不是通过；以上 dsh/rounds/probe 都不会被执行。');
  console.log('# 需要入库本轮小汇总时给 --verify 加 --record --date <YYYY-MM-DD>（默认写 docs/eval/smoke-<date>.json；仅显式才写）。');
  console.log('# 多轮对比：--label smoke --round 2 会找 run-smoke-r2（默认期望先有 run-smoke-r1）；记录文件名会带 -smoke-r2 后缀。');
  process.exit(0);
}

// ---- --verify ----
function inferScenarioFromPath(runDir) {
  const parts = resolve(runDir).split(/[\\/]+/);
  const matches = SMOKE_SCENARIOS.filter((s) => parts.includes(smokeScenarioDirName(s)));
  return matches.length === 1 ? matches[0] : null;
}

function baselineFor(scenario, runDir) {
  const parts = resolve(runDir).split(/[\\/]+/);
  const index = parts.lastIndexOf(smokeScenarioDirName(scenario));
  const candidates = [];
  if (index >= 0) candidates.push(join(parts.slice(0, index + 1).join(sep), 'fingerprint.json'));
  candidates.push(join(scenarioDir(scenario), 'fingerprint.json'));
  for (const candidate of candidates) if (existsSync(candidate)) return candidate;
  return null;
}

function readTokens(runDir) {
  const result = readJsonFile(join(runDir, 'result.json'));
  if (result && result.usage && Number.isFinite(Number(result.usage.totalTokens))) return Number(result.usage.totalTokens);
  // 自定义 workdir 走 probe.mjs 时没有 result.json；probe-*/metrics.json 的 usage 同样可用。
  try {
    for (const name of readdirSync(runDir).sort()) {
      if (!/^probe-/.test(name)) continue;
      const metrics = readJsonFile(join(runDir, name, 'metrics.json'));
      if (metrics && metrics.usage && Number.isFinite(Number(metrics.usage.totalTokens))) return Number(metrics.usage.totalTokens);
    }
  } catch { /* runDir 不可读时按无 tokens 处理 */ }
  return null;
}

function verifyOne(target, commit) {
  const { scenario, runDir, baselinePath } = target;
  const baseline = baselinePath ? readJsonFile(baselinePath) : null;
  const fixtureHash = baseline && baseline.files ? fixtureHashOf(baseline.files) : null;
  const row = {
    id: scenario.id,
    key: scenario.key,
    title: scenario.title,
    app: scenario.app,
    round,
    status: 'not-run',
    commit,
    fixtureHash,
    plannedChecks: scenario.checks.length,
    checksTotal: 0,
    checksPassed: 0,
    checksFailed: 0,
    checksSkipped: 0,
    failedChecks: [],
    tokens: null,
    runDir: displayPath(runDir),
  };
  if (!existsSync(runDir)) {
    row.note = '未找到运行目录：' + displayPath(runDir) + '（未运行，不计通过）';
    return row;
  }
  const args = [VERIFY, scenario.key, '--dir', runDir];
  if (baselinePath && baseline) args.push('--baseline', baselinePath);
  if (opt('--python') !== undefined) args.push('--python', opt('--python'));
  for (const extra of scenario.extraChecks) args.push('--extra-check', extra);
  const run = spawnSync(process.execPath, args, { encoding: 'utf8', windowsHide: true });
  const stdout = String(run.stdout || '');
  const stderr = String(run.stderr || '');
  const lines = stdout.split(/\r?\n/).filter((line) => /^(PASS|FAIL|SKIP) /.test(line));
  const passed = lines.filter((line) => line.startsWith('PASS ')).length;
  const failedLines = lines.filter((line) => line.startsWith('FAIL '));
  const skipped = lines.filter((line) => line.startsWith('SKIP ')).length;
  row.checksTotal = lines.length;
  row.checksPassed = passed;
  row.checksFailed = failedLines.length;
  row.checksSkipped = skipped;
  row.failedChecks = failedLines;
  row.tokens = readTokens(runDir);
  const notes = [];
  if (run.error) notes.push('verify 进程错误：' + String(run.error.message || run.error).slice(0, 160));
  if (skipped > 0) notes.push('存在 ' + skipped + ' 条 SKIP（缺轨迹/基线等证据），不计通过');
  if (!baseline && scenario.checks.some((c) => c.startsWith('unchanged:'))) notes.push('缺少 fingerprint.json 基线');
  if (lines.length !== scenario.checks.length) notes.push('verify 输出 ' + lines.length + ' 条 ≠ 计划 ' + scenario.checks.length + ' 条');
  if (run.status !== 0 && failedLines.length === 0) {
    notes.push('verify exit=' + run.status + (stderr ? '：' + stderr.replace(/\s+/g, ' ').trim().slice(0, 200) : ''));
  }
  if (run.status === 0 && failedLines.length === 0 && skipped === 0 && passed === scenario.checks.length && lines.length === scenario.checks.length) {
    row.status = 'passed';
  } else if (failedLines.length > 0) {
    row.status = 'failed';
  } else {
    row.status = 'incomplete';
  }
  if (notes.length && row.status !== 'passed') row.note = notes.join('；');
  return row;
}

function runVerify() {
  const commit = gitHead();
  const dirArg = opt('--dir');
  let targets = [];
  // --dir 时允许从 run-<label>-r<N> 自动推断 label/round（显式 --label/--round 优先）。
  if (dirArg !== undefined) {
    const runDir = resolve(dirArg);
    const match = /^run-(.+)-r(\d+)$/.exec(basename(runDir));
    if (match) {
      if (!labelExplicit) label = match[1];
      if (!roundExplicit) round = Number(match[2]);
      if (!/^[A-Za-z0-9._-]+$/.test(label)) usageError('从 --dir 推断出的 label 非法：' + label);
      if (!Number.isInteger(round) || round < 1) usageError('从 --dir 推断出的 round 非法：' + match[2]);
    }
    const inferred = inferScenarioFromPath(runDir);
    if (!inferred) {
      usageError('无法从 --dir 推断 smoke 场景：' + runDir + '\n  路径需包含 <NN>-<key> 目录（例如 03-two-word-target/run-smoke-r1）；可用 --scenario 显式指定（仅当路径含场景目录时）。');
    }
    if (!filtered.some((s) => s.key === inferred.key)) {
      usageError('--dir 推断出的场景 ' + inferred.key + ' 不在当前 --scenario 过滤的 smoke 集合里');
    }
    targets = [{ scenario: inferred, runDir, baselinePath: baselineFor(inferred, runDir) }];
  } else {
    for (const scenario of filtered) {
      const runDir = join(scenarioDir(scenario), runDirName(scenario, label, round));
      targets.push({ scenario, runDir, baselinePath: baselineFor(scenario, runDir) });
    }
  }
  const rows = targets.map((target) => verifyOne(target, commit));
  const notRun = rows.filter((r) => r.status === 'not-run').length;
  const passed = rows.filter((r) => r.status === 'passed').length;
  const failed = rows.filter((r) => r.status === 'failed').length;
  const incomplete = rows.filter((r) => r.status === 'incomplete').length;
  const sum = (key) => rows.reduce((total, row) => total + (Number(row[key]) || 0), 0);
  const summary = {
    schemaVersion: 1,
    kind: 'skilleval-smoke-summary',
    generatedAt: new Date().toISOString(),
    commit,
    workdir: displayPath(workdir),
    label,
    round,
    status: notRun === rows.length ? 'not-run' : rows.every((r) => r.status !== 'not-run') ? 'complete' : 'partial',
    scenarios: rows,
    totals: {
      scenarios: rows.length,
      ran: passed + failed + incomplete,
      passed,
      failed,
      incomplete,
      notRun,
      checksTotal: sum('checksTotal'),
      checksPassed: sum('checksPassed'),
      checksFailed: sum('checksFailed'),
      checksSkipped: sum('checksSkipped'),
      tokens: sum('tokens'),
    },
  };
  let exitCode;
  if (summary.status === 'not-run') exitCode = 2;
  else if (rows.every((r) => r.status === 'passed')) exitCode = 0;
  else exitCode = 1;

  let recordPath = null;
  if (record) {
    // 默认（label=smoke, round=1）写 docs/eval/smoke-<date>.json；非默认加后缀，避免多轮/旧臂互相覆盖。
    const suffix = label === 'smoke' && round === 1 ? '' : '-' + label + '-r' + round;
    recordPath = join(recordDir, 'smoke-' + date + suffix + '.json');
    mkdirSync(recordDir, { recursive: true });
    writeFileSync(recordPath, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  }

  if (jsonMode) {
    console.log(JSON.stringify(summary, null, 2));
    if (recordPath) console.error('已写入汇总：' + displayPath(recordPath));
  } else {
    console.log('# skilleval smoke verify：label=' + label + ' round=' + round + ' workdir=' + displayPath(workdir) + ' commit=' + commit.slice(0, 12));
    for (const row of rows) {
      const tag = row.status === 'not-run' ? 'NOT RUN   ' : row.status === 'passed' ? 'PASSED    ' : row.status === 'failed' ? 'FAILED    ' : 'INCOMPLETE';
      const counts = row.status === 'not-run'
        ? '计划 ' + row.plannedChecks + ' 条 checks，未运行'
        : row.checksPassed + '/' + row.checksTotal + ' checks' + (row.checksSkipped ? '（' + row.checksSkipped + ' skip）' : '') + (row.tokens !== null ? '  tokens=' + row.tokens : '');
      console.log(tag + ' [' + padId(row.id) + '] ' + row.key.padEnd(20) + ' ' + counts + '  ' + row.runDir);
      for (const line of row.failedChecks) console.log('           ' + line);
      if (row.note) console.log('           note: ' + row.note);
    }
    console.log('');
    if (summary.status === 'not-run') {
      console.log('NOT RUN：没有任何 smoke 运行产物被判定（0/' + rows.length + ' 场景已运行）；这不是通过。');
      console.log('先按 --print-commands 在取得用户明确同意后跑真实模型轮次；已有旧轮次可用 --dir <run-dir> 或 --label/--round 指定。');
    } else {
      console.log('smoke 判定：' + passed + '/' + rows.length + ' 场景通过；已运行 ' + summary.totals.ran + '（failed ' + failed + ' / incomplete ' + incomplete + '），未运行 ' + notRun + '；checks ' + summary.totals.checksPassed + '/' + summary.totals.checksTotal + ' 通过（fail ' + summary.totals.checksFailed + ' / skip ' + summary.totals.checksSkipped + '）。');
      console.log(exitCode === 0 ? '全部通过（以 verify.mjs 确定性断言为准，不看模型自述）。' : '未全部通过或未全部运行，不能算通过。');
    }
    if (recordPath) console.log('已写入汇总：' + displayPath(recordPath));
  }
  process.exit(exitCode);
}

try {
  if (MODE === 'dry-run') runDryRun();
  else if (MODE === 'print-commands') runPrintCommands();
  else runVerify();
} catch (error) {
  console.error('smoke 失败：' + (error && error.stack ? error.stack : String(error)));
  process.exit(2);
}
