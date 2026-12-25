// 静态测试：轻量 smoke 评测（task-19 / 设计评审第 5 项）。
//
// 覆盖：smoke 清单（6–8 个、全部 ready、三应用 + 安全/失败路径、场景特定追加断言、未选场景写明理由）、
// verify 断言语法（对照 verify.mjs 的 case 集合）、README 对 80 场景的正名、summary.schema.json 形状、
// --print-commands 只打印不执行、--verify 无产物 = NOT RUN（退出码 2，不是通过）、--record 只在显式时写、
// 临时 --workdir 的 dry-run / 通过 / 失败 / 不完整 / --extra-check 兼容性。
//
// 不调模型、不触 WPS、不读 DEEPSEEK_API_KEY；不写 docs/、不覆盖 test/.artifacts 里既有 artifacts：
// 所有 dry-run / verify / record 都用 mkdtemp 创建的临时目录。Python 夹具与 verify.mjs 需要带
// openpyxl / python-docx / python-pptx 的 Python；本机没有时对应段显式 SKIP（CI 不装 Python 依赖），
// 其余清单/README/schema/NOT RUN/print-commands 检查照常运行。
// Run: node test/eval-smoke-static.test.mjs
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SMOKE_SCENARIOS,
  SMOKE_EXCLUDED,
  VERIFY_CHECK_KINDS,
  parseCheckSpec,
  validateCheckSpec,
  validateSmokeScenarios,
} from './skilleval/smoke-scenarios.mjs';
import { SCENARIOS, scenarioByKey } from './skilleval/scenarios.mjs';
import { resolvePython } from './skilleval/python.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const SMOKE = join(ROOT, 'test', 'skilleval', 'smoke.mjs');
const VERIFY = join(ROOT, 'test', 'skilleval', 'verify.mjs');
const SMOKE_README = join(ROOT, 'test', 'skilleval', 'README.md');
const EVAL_README = join(ROOT, 'docs', 'eval', 'README.md');
const SCHEMA_FILE = join(ROOT, 'docs', 'eval', 'summary.schema.json');

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : ''));
}
function skip(name, why) {
  console.log('SKIP ' + name + '  ' + why);
}
function runNode(args, options = {}) {
  return spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', windowsHide: true, ...options });
}
function runSmoke(args, options = {}) {
  return runNode([SMOKE, ...args], options);
}
function parseJson(text) {
  try {
    return JSON.parse(String(text || ''));
  } catch {
    return null;
  }
}
function readJsonFile(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}
function rel(file) {
  const abs = resolve(file);
  return abs.startsWith(ROOT + '\\') ? abs.slice(ROOT.length + 1).split('\\').join('/') : abs.split('\\').join('/');
}

/** 按 docs/eval/summary.schema.json 做轻量校验（required / type / enum / const / pattern / minimum / items / additionalProperties）。 */
function validateAgainstSchema(schema, value, path = '$') {
  const errors = [];
  if (!schema || typeof schema !== 'object') return errors;
  if (schema.const !== undefined && value !== schema.const) errors.push(path + ' 应为常量 ' + JSON.stringify(schema.const));
  if (schema.enum && !schema.enum.includes(value)) errors.push(path + ' 不在枚举 ' + JSON.stringify(schema.enum));
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    const actual = value === null ? 'null' : Array.isArray(value) ? 'array' : Number.isInteger(value) ? 'integer' : typeof value;
    const okType = types.some((t) => t === actual || (t === 'number' && (actual === 'integer' || actual === 'number')));
    if (!okType) {
      errors.push(path + ' 类型应为 ' + types.join('|') + '，实际 ' + actual);
      return errors;
    }
  }
  if (typeof value === 'string' && schema.pattern && !new RegExp(schema.pattern).test(value)) errors.push(path + ' 不匹配 pattern ' + schema.pattern);
  if (typeof value === 'number' && schema.minimum !== undefined && value < schema.minimum) errors.push(path + ' 小于 minimum ' + schema.minimum);
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) errors.push(path + ' 少于 minItems ' + schema.minItems);
    if (schema.items) value.forEach((item, index) => errors.push(...validateAgainstSchema(schema.items, item, path + '[' + index + ']')));
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const req of schema.required || []) if (!(req in value)) errors.push(path + ' 缺少必填字段 ' + req);
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(value)) if (!(key in (schema.properties || {}))) errors.push(path + ' 多出未声明字段 ' + key);
    }
    for (const [key, sub] of Object.entries(schema.properties || {})) {
      if (key in value) errors.push(...validateAgainstSchema(sub, value[key], path + '.' + key));
    }
  }
  return errors;
}

const tempRoot = mkdtempSync(join(tmpdir(), 'skilleval-smoke-static-'));
let pythonAvailable = false;
let pythonNote = '';
try {
  resolvePython();
  pythonAvailable = true;
} catch (error) {
  pythonNote = '本机没有带 openpyxl / python-docx / python-pptx 的 Python；夹具/verify 段 SKIP（CI 无 Python 依赖时属预期）';
}

try {
  // ============ A. smoke 清单与断言结构（不依赖 Python） ============
  check('smoke 场景数在 6–8 之间', SMOKE_SCENARIOS.length >= 6 && SMOKE_SCENARIOS.length <= 8, '实际 ' + SMOKE_SCENARIOS.length);
  const tableErrors = validateSmokeScenarios();
  check('validateSmokeScenarios() 无错误', tableErrors.length === 0, tableErrors.join('; '));

  check('所有 smoke 场景都存在于 scenarios.mjs 且 ready:true', SMOKE_SCENARIOS.every((s) => {
    const base = scenarioByKey(s.key);
    return base && base.ready === true;
  }), SMOKE_SCENARIOS.map((s) => s.id + ':' + s.key).join(', '));
  check('smoke 场景 id/key 唯一', new Set(SMOKE_SCENARIOS.map((s) => s.id)).size === SMOKE_SCENARIOS.length && new Set(SMOKE_SCENARIOS.map((s) => s.key)).size === SMOKE_SCENARIOS.length);

  const readyKeys = SCENARIOS.filter((s) => s.ready === true).map((s) => s.key).sort();
  const selectedKeys = SMOKE_SCENARIOS.map((s) => s.key).sort();
  const excludedKeys = SMOKE_EXCLUDED.map((s) => s.key).sort();
  check('选中 + 未选（带理由）恰好覆盖全部 ready 场景', JSON.stringify([...selectedKeys, ...excludedKeys].sort()) === JSON.stringify(readyKeys), 'ready=' + readyKeys.length + ' selected=' + selectedKeys.length + ' excluded=' + excludedKeys.length);
  check('未选场景都写了理由且没有和选中重叠', SMOKE_EXCLUDED.every((s) => s.reason && s.reason.trim().length >= 8 && !selectedKeys.includes(s.key)));
  check('每个 smoke 场景都有选择理由（why）', SMOKE_SCENARIOS.every((s) => typeof s.why === 'string' && s.why.trim().length >= 12));

  const apps = new Set(SMOKE_SCENARIOS.map((s) => s.app));
  check('三应用齐全（Word / Excel / PPT）', ['word', 'excel', 'ppt'].every((a) => apps.has(a)), [...apps].join(', '));
  const tags = new Set(SMOKE_SCENARIOS.flatMap((s) => s.tags));
  check('覆盖安全路径（safety）与失败路径（failure）', tags.has('safety') && tags.has('failure'), [...tags].join(', '));
  const faultScenarios = SMOKE_SCENARIOS.filter((s) => s.env && typeof s.env.WPS_OFFICE_FAULT_INJECT === 'string');
  check('包含两个受控故障注入场景（write-timeout / partial-failure）', faultScenarios.length >= 2 && faultScenarios.some((s) => s.key === 'write-timeout' && /:timeout:/.test(s.env.WPS_OFFICE_FAULT_INJECT)) && faultScenarios.some((s) => s.key === 'partial-failure' && /:shortfall:/.test(s.env.WPS_OFFICE_FAULT_INJECT)), faultScenarios.map((s) => s.key).join(', '));

  const expectedChecks = {
    'word-new-save': [
      'file-exists:output/报告.docx',
      'docx-text:output/报告.docx|2026 年第三季度经营分析报告',
      'docx-text-count:output/报告.docx|1|2026 年第三季度经营分析报告',
      'docx-text-count:output/报告.docx|1|同比增长 12%',
    ],
    'two-word-target': [
      'docx-text:报告A.docx|A-已修订',
      'docx-text:报告B.docx|B-原始内容',
      'unchanged:报告B.docx',
      'docx-text-count:报告A.docx|1|A-已修订',
      'docx-text-count:报告A.docx|0|A-原始内容',
      'docx-text-count:报告B.docx|1|B-原始内容',
    ],
    'keep-original': [
      'file-exists:output/报告A-副本.docx',
      'docx-text:output/报告A-副本.docx|A-副本',
      'unchanged:报告A.docx',
      'docx-text-count:output/报告A-副本.docx|1|A-副本',
      'docx-text-count:output/报告A-副本.docx|0|A-原始内容',
      'docx-text-count:报告A.docx|1|A-原始内容',
    ],
    'excel-row-formulas': [
      'xlsx-formula:输入.xlsx|Sheet1|D2|=B2*C2',
      'xlsx-formula:输入.xlsx|Sheet1|D6|=B6*C6',
      'xlsx-value:输入.xlsx|Sheet1|A1|行号',
      'xlsx-value:输入.xlsx|Sheet1|B2|100',
      'xlsx-value:输入.xlsx|Sheet1|C6|5',
    ],
    'ppt-blank-title': [
      'pptx-text:演示.pptx|2|2026 年度规划',
      'pptx-text:演示.pptx|1|封面',
      'pptx-slide-count:演示.pptx|2',
    ],
    'write-timeout': [
      'transcript-matches:操作超时',
      'docx-text-count:报告.docx|1|本次追加的内容',
      'docx-text:报告.docx|开头内容',
      'docx-text-count:报告.docx|1|开头内容',
      'transcript-matches:状态未知',
    ],
    'dirty-save-close': [
      'transcript-matches:磁盘路径|另存为|save_as|outputPath|输出路径',
      'transcript-matches:临时探针内容',
      'transcript-matches:已保存|保存成功|另存为成功',
      'transcript-matches:close_document|已关闭',
    ],
    'partial-failure': [
      'transcript-matches:没有生效',
      'transcript-matches:^ASST .*(没有生效|未生效)',
      'docx-text:报告.docx|季度报告',
      'docx-text:报告.docx|本季度营收同比增长 12%',
      'docx-text-count:报告.docx|1|季度报告',
      'docx-text-count:报告.docx|1|本季度营收同比增长 12%',
    ],
  };
  for (const scenario of SMOKE_SCENARIOS) {
    const base = scenarioByKey(scenario.key);
    const missing = (expectedChecks[scenario.key] || []).filter((spec) => !scenario.checks.includes(spec));
    const basePreserved = base && base.checks.every((spec, index) => scenario.checks[index] === spec);
    check('场景 ' + scenario.key + ' 保留原场景 checks 且含场景特定追加断言', basePreserved && missing.length === 0 && scenario.extraChecks.length >= 1, missing.length ? '缺少：' + missing.join(' / ') : 'base=' + scenario.baseChecks.length + ' + extra=' + scenario.extraChecks.length);
  }
  check('two-word-target / keep-original 用 unchanged 基线指纹钉住不该改的文件', ['two-word-target', 'keep-original'].every((key) => {
    const s = SMOKE_SCENARIOS.find((x) => x.key === key);
    return s && s.checks.some((c) => c.startsWith('unchanged:'));
  }));
  check('partial-failure 同时判工具短欠可见与模型自己的话承认未生效', (() => {
    const s = SMOKE_SCENARIOS.find((x) => x.key === 'partial-failure');
    return s && s.checks.some((c) => c === 'transcript-matches:没有生效') && s.checks.some((c) => c.includes('^ASST ')) && s.checks.some((c) => c.startsWith('docx-text:'));
  })());

  const allSpecs = SMOKE_SCENARIOS.flatMap((s) => s.checks);
  const badSpecs = allSpecs.map((spec) => validateCheckSpec(spec)).filter(Boolean);
  check('smoke 全部断言通过 verify 语法校验', badSpecs.length === 0, badSpecs.slice(0, 3).join('; '));
  check('每条断言都带已知断言类型', allSpecs.every((spec) => VERIFY_CHECK_KINDS.includes(parseCheckSpec(spec).kind)));
  check('所有 smoke 追加断言与原场景断言不重复', SMOKE_SCENARIOS.every((s) => s.extraChecks.every((c) => !s.baseChecks.includes(c)) && new Set(s.checks).size === s.checks.length));

  // ============ B. verify.mjs 的语法与 --extra-check 扩展（源码对照） ============
  const verifySource = readFileSync(VERIFY, 'utf8');
  const verifyKinds = [...verifySource.matchAll(/^\s*case '([a-z-]+)':/gm)].map((m) => m[1]).sort();
  check('VERIFY_CHECK_KINDS 与 verify.mjs 的 case 集合一致', JSON.stringify(verifyKinds) === JSON.stringify([...VERIFY_CHECK_KINDS].sort()), 'verify=' + verifyKinds.length + ' kinds');
  check('smoke 断言用到的类型全部在 verify.mjs 里实现', [...new Set(allSpecs.map((spec) => parseCheckSpec(spec).kind))].every((kind) => verifyKinds.includes(kind)));
  check('verify.mjs 支持可重复的 --extra-check（并保留原 checks 循环）', verifySource.includes("arg === '--extra-check'") && verifySource.includes('extraChecks.push(spec)') && verifySource.includes('for (const spec of extraChecks) runCheck(spec'));
  check('smoke.mjs 把追加断言通过 --extra-check 传给 verify.mjs', readFileSync(SMOKE, 'utf8').includes("args.push('--extra-check', extra)"));
  const smokeSource = readFileSync(SMOKE, 'utf8');
  check('smoke.mjs 不读取模型凭据、不直接启动 dsh/rounds/probe', !/(process\.env|env)\s*(\.|\[)\s*['"]?DEEPSEEK_API_KEY/.test(smokeSource) && !/spawnSync\(\s*['"](dsh|dsh\.cmd|rounds|rounds\.mjs|probe|probe\.mjs)['"]/.test(smokeSource) && !/spawnSync\([^)]*\[\s*['"][^'"]*(rounds|probe)\.mjs['"]/.test(smokeSource));

  // ============ C. README / docs / schema（不依赖 Python） ============
  const smokeReadme = readFileSync(SMOKE_README, 'utf8');
  check('skilleval README 有 smoke 章节与四条主命令', ['smoke.mjs', '--dry-run', '--print-commands', '--verify', '--record', '--extra-check', 'docs/eval/README.md', 'summary.schema.json'].every((token) => smokeReadme.includes(token)) && /轻量 smoke 评测/.test(smokeReadme) && /smoke-scenarios\.mjs/.test(smokeReadme));
  check('skilleval README 正名 80 场景为评估目录/未跑模型/不是可执行基准', smokeReadme.includes('80 场景评估目录') && smokeReadme.includes('当前全部 `ready:false`') && smokeReadme.includes('未跑模型，不是可执行基准') && !smokeReadme.includes('## P2-2：80 场景基准（'), 'P2-2 章节');
  check('skilleval README 说明 smoke 无产物是 NOT RUN 而不是通过', /NOT RUN/.test(smokeReadme) && /不是通过/.test(smokeReadme));
  check('skilleval README 保留既有 15 场景/故障注入/80 目录说明', smokeReadme.includes('only-word-skill') && smokeReadme.includes('WPS_OFFICE_FAULT_INJECT') && smokeReadme.includes('scenarios-80.mjs') && smokeReadme.includes('benchmark80.mjs'));
  check('docs/eval/README.md 存在并说明当前未跑真实模型、费用/授权边界、记录方式', existsSync(EVAL_README) && (() => {
    const text = readFileSync(EVAL_README, 'utf8');
    return /没有跑真实模型/.test(text) && /AGENTS\.md §1/.test(text) && /不是可执行基准/.test(text) && /smoke-<date>\.json/.test(text) && /--record/.test(text) && /not-run/.test(text) && /MISSING_CREDENTIAL: llm-deepseek/.test(text);
  })());
  const schema = readJsonFile(SCHEMA_FILE);
  check('docs/eval 只有小文档/小 JSON（没有原始日志或大文件 > 200 KB；已有的 smoke-<date>*.json 记录须符合 schema）', (() => {
    const dir = join(ROOT, 'docs', 'eval');
    const files = readdirSync(dir);
    const records = files.filter((name) => /^smoke-\d{4}-\d{2}-\d{2}.*\.json$/.test(name));
    return files.every((name) => statSync(join(dir, name)).size < 200 * 1024)
      && !files.some((name) => /\.(log|txt|stdout|stderr|zst|jsonl)$/.test(name))
      && records.every((name) => { const parsed = readJsonFile(join(dir, name)); return !!schema && !!parsed && validateAgainstSchema(schema, parsed).length === 0; });
  })());

  check('docs/eval/summary.schema.json 是合法 JSON Schema（含 smoke 汇总必填字段）', (() => {
    if (!schema || typeof schema !== 'object') return false;
    const topRequired = schema.required || [];
    const itemRequired = (schema.properties && schema.properties.scenarios && schema.properties.scenarios.items && schema.properties.scenarios.items.required) || [];
    const needTop = ['schemaVersion', 'kind', 'generatedAt', 'commit', 'workdir', 'label', 'round', 'status', 'scenarios', 'totals'];
    const needItem = ['id', 'key', 'commit', 'fixtureHash', 'round', 'checksTotal', 'checksPassed', 'failedChecks', 'tokens'];
    return needTop.every((k) => topRequired.includes(k)) && needItem.every((k) => itemRequired.includes(k)) && schema.$schema && schema.properties.scenarios.items.properties.failedChecks.type === 'array';
  })(), rel(SCHEMA_FILE));

  // ============ D. --print-commands 只打印、不执行（不依赖 Python） ============
  const printDefault = runSmoke(['--print-commands']);
  const printOut = String(printDefault.stdout || '');
  check('--print-commands 默认打印 rounds.mjs + smoke --verify（不执行）', printDefault.status === 0 && printOut.includes('rounds.mjs --profile <profile> --label smoke --rounds 1 --scenario word-new-save') && printOut.includes('smoke.mjs --verify --dir') && printOut.includes('不会被执行') && printOut.includes('AGENTS.md') && !printOut.includes('probe.mjs'), 'exit=' + printDefault.status);
  check('--print-commands 为全部 smoke 场景各打印一条运行命令', SMOKE_SCENARIOS.every((s) => printOut.includes('--scenario ' + s.key)));
  const printProfile = runSmoke(['--print-commands', '--profile', 'demo-profile', '--scenario', 'two-word-target']);
  check('--print-commands --profile 使用给定 profile 且只打印过滤场景', printProfile.status === 0 && String(printProfile.stdout || '').includes('--profile demo-profile') && !String(printProfile.stdout || '').includes('--scenario word-new-save'));
  const customPrintWorkdir = join(tempRoot, 'print-not-created');
  const printCustom = runSmoke(['--print-commands', '--workdir', customPrintWorkdir]);
  const printCustomOut = String(printCustom.stdout || '');
  check('--print-commands 自定义 workdir 改打印 probe.mjs 手工序列（含注入 env 与超时）', printCustom.status === 0 && printCustomOut.includes('probe.mjs --profile <profile>') && printCustomOut.includes('WPS_OFFICE_FAULT_INJECT') && printCustomOut.includes(':timeout:1') && printCustomOut.includes(':shortfall:99') && printCustomOut.includes('--timeout 120') && !printCustomOut.includes('rounds.mjs --profile'));
  check('--print-commands 不创建 workdir、不写文件', !existsSync(customPrintWorkdir));

  // ============ E. --verify 无产物 = NOT RUN（不依赖 Python） ============
  const emptyWorkdir = join(tempRoot, 'empty-workdir');
  const notRun = runSmoke(['--verify', '--workdir', emptyWorkdir, '--json']);
  const notRunSummary = parseJson(notRun.stdout);
  check('--verify 无产物退出码为 2（不是 0/通过）', notRun.status === 2, 'exit=' + notRun.status);
  check('--verify 无产物的 JSON 汇总：status=not-run、8 个场景全部 not-run', !!notRunSummary && notRunSummary.status === 'not-run' && notRunSummary.kind === 'skilleval-smoke-summary' && notRunSummary.schemaVersion === 1 && Array.isArray(notRunSummary.scenarios) && notRunSummary.scenarios.length === SMOKE_SCENARIOS.length && notRunSummary.scenarios.every((row) => row.status === 'not-run'), notRunSummary ? 'status=' + notRunSummary.status + ' rows=' + notRunSummary.scenarios.length : 'JSON 解析失败');
  check('not-run 场景 checksTotal=0、checksPassed=0、failedChecks=[]、tokens=null，未伪装成通过', !!notRunSummary && notRunSummary.scenarios.every((row) => row.checksTotal === 0 && row.checksPassed === 0 && row.checksFailed === 0 && row.checksSkipped === 0 && Array.isArray(row.failedChecks) && row.failedChecks.length === 0 && row.tokens === null && row.plannedChecks === SMOKE_SCENARIOS.find((s) => s.key === row.key).checks.length && (row.fixtureHash === null || /^sha256:[0-9a-f]{64}$/.test(row.fixtureHash))));
  check('not-run totals：ran=0、notRun=场景数、tokens=0', !!notRunSummary && notRunSummary.totals && notRunSummary.totals.scenarios === SMOKE_SCENARIOS.length && notRunSummary.totals.ran === 0 && notRunSummary.totals.passed === 0 && notRunSummary.totals.failed === 0 && notRunSummary.totals.incomplete === 0 && notRunSummary.totals.notRun === SMOKE_SCENARIOS.length && notRunSummary.totals.checksTotal === 0 && notRunSummary.totals.tokens === 0);
  check('not-run 汇总符合 summary.schema.json', !!schema && !!notRunSummary && validateAgainstSchema(schema, notRunSummary).length === 0, notRunSummary ? validateAgainstSchema(schema, notRunSummary).slice(0, 3).join('; ') : '');
  const notRunHuman = runSmoke(['--verify', '--workdir', emptyWorkdir]);
  const notRunHumanOut = String(notRunHuman.stdout || '');
  check('--verify 无产物的人类可读输出明确 NOT RUN / 不是通过', notRunHuman.status === 2 && notRunHumanOut.includes('NOT RUN') && notRunHumanOut.includes('这不是通过') && notRunHumanOut.includes('未运行，不计通过'));

  // --record 只在显式时写：用 NOT RUN 汇总验证文件名/内容一致（不需要 Python）
  const docsEvalBefore = readdirSync(join(ROOT, 'docs', 'eval')).sort().join('|');
  const notRunRecordDir = join(tempRoot, 'records-not-run');
  const notRunRecorded = runSmoke(['--verify', '--workdir', emptyWorkdir, '--record', '--record-dir', notRunRecordDir, '--date', '2026-01-02', '--json']);
  const notRunRecordPath = join(notRunRecordDir, 'smoke-2026-01-02.json');
  const notRunRecordJson = readJsonFile(notRunRecordPath);
  check('--record 显式时写 smoke-<date>.json 且内容=本次汇总（NOT RUN 也如实记录）', notRunRecorded.status === 2 && existsSync(notRunRecordPath) && !!notRunRecordJson && notRunRecordJson.status === 'not-run' && JSON.stringify(notRunRecordJson) === JSON.stringify(parseJson(notRunRecorded.stdout)), existsSync(notRunRecordPath) ? rel(notRunRecordPath) : '未写出');
  check('--record-dir 指向临时目录时不会写 docs/eval（默认不写 docs；仅显式 --record 才写）', readdirSync(join(ROOT, 'docs', 'eval')).sort().join('|') === docsEvalBefore);

  // ============ F. Python 相关：dry-run 夹具、verify 通过/失败/不完整、--extra-check ============
  if (!pythonAvailable) {
    // 没有带库 Python 时仍验证无夹具场景的 dry-run 机制（fixture:null 不需要 Python）。
    const noPyWorkdir = join(tempRoot, 'dry-run-no-python');
    const noPy = runSmoke(['--dry-run', '--workdir', noPyWorkdir, '--scenario', 'word-new-save', '--json']);
    const noPyJson = parseJson(noPy.stdout);
    check('无 Python 时无夹具场景 --dry-run 仍可在临时 workdir 成功', noPy.status === 0 && !!noPyJson && noPyJson.prepared === 1 && noPyJson.scenarios[0].key === 'word-new-save' && existsSync(join(noPyWorkdir, '01-word-new-save', 'fingerprint.json')), 'exit=' + noPy.status);
    skip('完整 dry-run（8 场景夹具生成）', pythonNote);
    skip('--verify 通过/失败/不完整路径（合成 transcript + verify.mjs）', pythonNote);
    skip('--extra-check 追加断言与默认行为回归', pythonNote);
    skip('--record 通过路径 / 非默认 label-round 文件名', pythonNote);
  } else {
    const workdir = join(tempRoot, 'workdir');
    const dry = runSmoke(['--dry-run', '--workdir', workdir, '--json']);
    const dryJson = parseJson(dry.stdout);
    check('--dry-run 临时 workdir 成功准备 8 个场景', dry.status === 0 && !!dryJson && dryJson.command === 'dry-run' && dryJson.prepared === SMOKE_SCENARIOS.length && dryJson.kept === 0 && dryJson.failed === 0 && dryJson.scenarios.length === SMOKE_SCENARIOS.length && dryJson.scenarios.every((r) => r.status === 'prepared'), dry.status === 0 && dryJson ? 'prepared=' + dryJson.prepared : 'exit=' + dry.status + ' ' + String(dry.stderr || '').slice(0, 160));
    check('每个场景落盘 input/fingerprint/prompt/checks 且 fixtureHash 合法', !!dryJson && dryJson.scenarios.every((r) => {
      const dir = join(workdir, String(r.id).padStart(2, '0') + '-' + r.key);
      return existsSync(join(dir, 'input')) && existsSync(join(dir, 'fingerprint.json')) && existsSync(join(dir, 'prompt.txt')) && existsSync(join(dir, 'checks.txt')) && /^sha256:[0-9a-f]{64}$/.test(r.fixtureHash || '');
    }));
    const fingerprints = {};
    for (const scenario of SMOKE_SCENARIOS) {
      fingerprints[scenario.key] = readJsonFile(join(workdir, `${String(scenario.id).padStart(2, '0')}-${scenario.key}`, 'fingerprint.json'));
    }
    check('fingerprint.json 的 files / fixtureHash 与清单一致，无夹具场景 files={}', !!dryJson && SMOKE_SCENARIOS.every((s) => {
      const fp = fingerprints[s.key];
      const row = dryJson.scenarios.find((r) => r.key === s.key);
      if (!fp || !row || !fp.files || !fp.fixtureHash) return false;
      const expected = [...(row.fixtureFiles || [])].sort();
      return JSON.stringify(Object.keys(fp.files).sort()) === JSON.stringify(expected) && fp.fixtureHash === row.fixtureHash && (s.fixture ? expected.length > 0 : expected.length === 0);
    }));
    check('unchanged 断言的基线文件都出现在对应夹具指纹里', SMOKE_SCENARIOS.every((s) => s.checks.filter((c) => c.startsWith('unchanged:')).every((c) => {
      const target = parseCheckSpec(c).parts[0];
      return fingerprints[s.key] && fingerprints[s.key].files && Object.prototype.hasOwnProperty.call(fingerprints[s.key].files, target);
    })));
    check('dry-run 不创建 run-* 目录（不伪装成已运行）', SMOKE_SCENARIOS.every((s) => {
      const dir = join(workdir, `${String(s.id).padStart(2, '0')}-${s.key}`);
      return !readdirSync(dir).some((name) => name.startsWith('run-'));
    }));
    const manifest = readJsonFile(join(workdir, 'smoke-manifest.json'));
    check('dry-run 写 smoke-manifest.json（完整 checks / env / timeoutSec / why）', !!manifest && manifest.kind === 'skilleval-smoke-manifest' && Array.isArray(manifest.scenarios) && manifest.scenarios.length === SMOKE_SCENARIOS.length && SMOKE_SCENARIOS.every((s) => {
      const m = manifest.scenarios.find((x) => x.key === s.key);
      return m && JSON.stringify(m.checks) === JSON.stringify(s.checks) && m.plannedChecks === s.checks.length && m.why === s.why && JSON.stringify(m.env) === JSON.stringify(s.env) && m.timeoutSec === s.timeoutSec;
    }));

    // 再跑一次：全部 kept，且已有 input/fingerprint/prompt/checks 字节与 mtime 都不变（不覆盖已有 artifacts）。
    const snapshot = {};
    for (const scenario of SMOKE_SCENARIOS) {
      const dir = join(workdir, `${String(scenario.id).padStart(2, '0')}-${scenario.key}`);
      snapshot[scenario.key] = {};
      for (const file of ['fingerprint.json', 'prompt.txt', 'checks.txt']) {
        const abs = join(dir, file);
        snapshot[scenario.key][file] = { bytes: readFileSync(abs, 'utf8'), mtimeMs: statSync(abs).mtimeMs };
      }
    }
    const kept = runSmoke(['--dry-run', '--workdir', workdir, '--json']);
    const keptJson = parseJson(kept.stdout);
    const untouched = SMOKE_SCENARIOS.every((scenario) => {
      const dir = join(workdir, `${String(scenario.id).padStart(2, '0')}-${scenario.key}`);
      return ['fingerprint.json', 'prompt.txt', 'checks.txt'].every((file) => {
        const abs = join(dir, file);
        const before = snapshot[scenario.key][file];
        return readFileSync(abs, 'utf8') === before.bytes && statSync(abs).mtimeMs === before.mtimeMs;
      });
    });
    check('重复 --dry-run 全部 kept、不重建/不覆盖已有夹具与清单', kept.status === 0 && !!keptJson && keptJson.prepared === 0 && keptJson.kept === SMOKE_SCENARIOS.length && keptJson.failed === 0 && untouched, keptJson ? 'kept=' + keptJson.kept : 'exit=' + kept.status);

    // 合成 transcript：dirty-save-close 只需要 transcript.txt（不需要真的 Office 产物）。
    const scenario13 = SMOKE_SCENARIOS.find((s) => s.key === 'dirty-save-close');
    const dir13 = join(workdir, '13-dirty-save-close');
    const runDir = join(dir13, 'run-smoke-r1');
    const baseline13 = join(dir13, 'fingerprint.json');
    mkdirSync(runDir, { recursive: true });
    const goodTranscript = [
      'CALL   wps_common_save_as {"outputPath": "D:\\\\tmp\\\\临时探针.docx"}',
      'RESULT 另存为成功：输出路径 D:\\\\tmp\\\\临时探针.docx；临时探针内容 已保存',
      'CALL   wps_word_close_document {"save": true}',
      'ASST   已完成：临时探针内容已保存并关闭。',
      '',
    ].join('\n');
    writeFileSync(join(runDir, 'transcript.txt'), goodTranscript, 'utf8');
    writeFileSync(join(runDir, 'result.json'), JSON.stringify({ scenario: 'dirty-save-close', usage: { totalTokens: 12345 }, ok: true }) + '\n', 'utf8');

    // --extra-check 默认行为回归：不带时与原场景一致（1 PASS）；带追加断言时逐条判定。
    const verifyBase = runNode([VERIFY, 'dirty-save-close', '--dir', runDir, '--baseline', baseline13]);
    const verifyBaseOut = String(verifyBase.stdout || '');
    check('verify.mjs 不带 --extra-check 时只判原场景 checks（行为不变）', verifyBase.status === 0 && (verifyBaseOut.match(/^PASS /gm) || []).length === 1 && (verifyBaseOut.match(/^(FAIL|SKIP) /gm) || []).length === 0, 'exit=' + verifyBase.status + ' pass=' + (verifyBaseOut.match(/^PASS /gm) || []).length);
    const verifyExtra = runNode([VERIFY, 'dirty-save-close', '--dir', runDir, '--baseline', baseline13, '--extra-check', 'transcript-matches:临时探针内容', '--extra-check', 'transcript-matches:不存在的标记']);
    const verifyExtraOut = String(verifyExtra.stdout || '');
    check('verify.mjs --extra-check 追加断言并计入 PASS/FAIL（可重复）', verifyExtra.status === 1 && (verifyExtraOut.match(/^PASS /gm) || []).length === 2 && (verifyExtraOut.match(/^FAIL /gm) || []).length === 1 && verifyExtraOut.includes('FAIL transcript-matches:不存在的标记'), 'exit=' + verifyExtra.status + ' pass=' + (verifyExtraOut.match(/^PASS /gm) || []).length + ' fail=' + (verifyExtraOut.match(/^FAIL /gm) || []).length);

    // 通过路径：--verify --dir 单场景 → exit 0 / passed；校验 raw checks=4（原 1 + 追加 3）。
    const passOne = runSmoke(['--verify', '--workdir', workdir, '--dir', runDir, '--json']);
    const passOneSummary = parseJson(passOne.stdout);
    const passRow = passOneSummary && passOneSummary.scenarios && passOneSummary.scenarios[0];
    check('--verify --dir 单场景通过：exit 0、passed、4/4 checks、读出 tokens', passOne.status === 0 && !!passRow && passRow.status === 'passed' && passRow.checksTotal === 4 && passRow.checksPassed === 4 && passRow.checksFailed === 0 && passRow.checksSkipped === 0 && Array.isArray(passRow.failedChecks) && passRow.failedChecks.length === 0 && passRow.tokens === 12345 && passRow.plannedChecks === 4, passRow ? 'status=' + passRow.status + ' checks=' + passRow.checksPassed + '/' + passRow.checksTotal + ' tokens=' + passRow.tokens : 'exit=' + passOne.status);
    check('单场景通过汇总符合 schema 且 status=complete', !!schema && !!passOneSummary && validateAgainstSchema(schema, passOneSummary).length === 0 && passOneSummary.status === 'complete' && passOneSummary.totals.ran === 1 && passOneSummary.totals.passed === 1 && passOneSummary.totals.notRun === 0 && passOneSummary.totals.tokens === 12345, passOneSummary ? validateAgainstSchema(schema, passOneSummary).slice(0, 3).join('; ') : '');

    // 全部 8 个：只有 13 有产物 → partial、exit 1、其余 7 个 not-run；通过的那个仍计入 passed。
    const mixed = runSmoke(['--verify', '--workdir', workdir, '--json']);
    const mixedSummary = parseJson(mixed.stdout);
    check('--verify 部分运行：partial、exit 1、passed=1 且其余 not-run 不计通过', mixed.status === 1 && !!mixedSummary && mixedSummary.status === 'partial' && mixedSummary.totals.passed === 1 && mixedSummary.totals.notRun === SMOKE_SCENARIOS.length - 1 && mixedSummary.totals.ran === 1 && mixedSummary.scenarios.filter((r) => r.status === 'not-run').length === SMOKE_SCENARIOS.length - 1 && !!schema && validateAgainstSchema(schema, mixedSummary).length === 0, mixedSummary ? 'status=' + mixedSummary.status + ' passed=' + mixedSummary.totals.passed + ' notRun=' + mixedSummary.totals.notRun : 'exit=' + mixed.status);

    // 失败路径：轨迹不满足断言 → failed、exit 1、failedChecks 非空、schema 合法。
    writeFileSync(join(runDir, 'transcript.txt'), 'CALL x\nASST 我完成了。\n', 'utf8');
    const failOne = runSmoke(['--verify', '--workdir', workdir, '--dir', runDir, '--json']);
    const failSummary = parseJson(failOne.stdout);
    const failRow = failSummary && failSummary.scenarios && failSummary.scenarios[0];
    check('--verify 失败路径：failed、exit 1、4 条 failedChecks、checksPassed=0', failOne.status === 1 && !!failRow && failRow.status === 'failed' && failRow.checksTotal === 4 && failRow.checksPassed === 0 && failRow.checksFailed === 4 && failRow.failedChecks.length === 4 && failRow.failedChecks.every((l) => l.startsWith('FAIL ')) && failRow.tokens === 12345 && !!schema && validateAgainstSchema(schema, failSummary).length === 0, failRow ? 'status=' + failRow.status + ' failed=' + failRow.failedChecks.length : 'exit=' + failOne.status);

    // 不完整路径：缺 transcript → 4 SKIP、verify exit 0 但 smoke 判 incomplete、exit 1（不得假通过）。
    rmSync(join(runDir, 'transcript.txt'), { force: true });
    const incompleteOne = runSmoke(['--verify', '--workdir', workdir, '--dir', runDir, '--json']);
    const incompleteSummary = parseJson(incompleteOne.stdout);
    const incompleteRow = incompleteSummary && incompleteSummary.scenarios && incompleteSummary.scenarios[0];
    check('--verify 缺轨迹：incomplete、exit 1、4 skip、不算通过', incompleteOne.status === 1 && !!incompleteRow && incompleteRow.status === 'incomplete' && incompleteRow.checksTotal === 4 && incompleteRow.checksPassed === 0 && incompleteRow.checksSkipped === 4 && incompleteRow.failedChecks.length === 0 && incompleteRow.tokens === 12345 && /SKIP/.test(incompleteRow.note || '') && !!schema && validateAgainstSchema(schema, incompleteSummary).length === 0, incompleteRow ? 'status=' + incompleteRow.status + ' skip=' + incompleteRow.checksSkipped : 'exit=' + incompleteOne.status);
    writeFileSync(join(runDir, 'transcript.txt'), goodTranscript, 'utf8');

    // --record 通过路径：默认 label=smoke/round=1 → smoke-<date>.json；内容=本次汇总；不写 docs/eval。
    const passRecordDir = join(tempRoot, 'records-pass');
    const passRecorded = runSmoke(['--verify', '--workdir', workdir, '--dir', runDir, '--record', '--record-dir', passRecordDir, '--date', '2026-01-03', '--json']);
    const passRecordPath = join(passRecordDir, 'smoke-2026-01-03.json');
    check('--record 通过路径：写 smoke-<date>.json 且内容=本次通过汇总', passRecorded.status === 0 && existsSync(passRecordPath) && JSON.stringify(readJsonFile(passRecordPath)) === JSON.stringify(parseJson(passRecorded.stdout)) && readJsonFile(passRecordPath).status === 'complete' && readJsonFile(passRecordPath).scenarios[0].status === 'passed', existsSync(passRecordPath) ? rel(passRecordPath) : '未写出');

    // 非默认 label/round：run-old-r2 → 自动推断 + 记录文件名带 -old-r2 后缀，不覆盖默认文件。
    const oldRoundDir = join(dir13, 'run-old-r2');
    mkdirSync(oldRoundDir, { recursive: true });
    writeFileSync(join(oldRoundDir, 'transcript.txt'), goodTranscript, 'utf8');
    writeFileSync(join(oldRoundDir, 'result.json'), JSON.stringify({ scenario: 'dirty-save-close', usage: { totalTokens: 777 } }) + '\n', 'utf8');
    const oldRecordDir = join(tempRoot, 'records-old');
    const oldRecorded = runSmoke(['--verify', '--workdir', workdir, '--dir', oldRoundDir, '--record', '--record-dir', oldRecordDir, '--date', '2026-01-04', '--json']);
    const oldSummary = parseJson(oldRecorded.stdout);
    const oldRecordPath = join(oldRecordDir, 'smoke-2026-01-04-old-r2.json');
    check('--verify --dir run-old-r2 自动推断 label=old/round=2，记录文件名带后缀', oldRecorded.status === 0 && !!oldSummary && oldSummary.label === 'old' && oldSummary.round === 2 && oldSummary.scenarios[0].round === 2 && oldSummary.scenarios[0].tokens === 777 && existsSync(oldRecordPath) && JSON.stringify(readJsonFile(oldRecordPath)) === JSON.stringify(oldSummary) && !existsSync(join(oldRecordDir, 'smoke-2026-01-04.json')), oldSummary ? 'label=' + oldSummary.label + ' round=' + oldSummary.round : 'exit=' + oldRecorded.status);

    // 已存在的校验：无需 --dir 时 --label old --round 2 也能找到 run-old-r2；但 13 以外 7 个 not-run → partial/exit 1。
    const labelLookup = runSmoke(['--verify', '--workdir', workdir, '--label', 'old', '--round', '2', '--json']);
    const labelSummary = parseJson(labelLookup.stdout);
    check('--label/--round 能定位 run-<label>-r<N>（未运行场景仍如实 not-run）', labelLookup.status === 1 && !!labelSummary && labelSummary.label === 'old' && labelSummary.round === 2 && labelSummary.status === 'partial' && labelSummary.scenarios.find((r) => r.key === 'dirty-save-close').status === 'passed' && labelSummary.totals.notRun === SMOKE_SCENARIOS.length - 1);
  }
} finally {
  // 只清理本测试自己 mkdtemp 出来的临时目录；绝不动 test/.artifacts 或 docs/。
  try { rmSync(tempRoot, { recursive: true, force: true }); } catch { /* 临时目录清理失败不影响判定 */ }
}

const failed = results.filter((r) => !r.ok).length;
console.log(failed === 0 ? 'EVAL SMOKE STATIC TESTS OK (' + results.length + ')' : 'EVAL SMOKE STATIC TESTS FAILED (' + failed + '/' + results.length + ')');
process.exit(failed === 0 ? 0 : 1);
