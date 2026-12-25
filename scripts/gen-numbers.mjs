const CHECK = process.argv.includes('--check');
const SELFTEST = process.argv.includes('--selftest');
/**
 * Input : spec/*.json + mcp/dist/spec/*.js + host/wps-actions.ps1（+ test/summary.json，只有跑过整轮的机器才有）
 * Output: docs/current-numbers.md（**机器无关**的权威快照，已入库）+ test/numbers-report.json（本机产物，.gitignore）
 * Pos   : 门禁层。文档里的数字以前靠手改，历史上漂了至少 5 次（918/928/949/982/1072…）。
 *         这里把能静态算出来的全部算出来（广告面、schema 字节、注册工具、桥 action、别名债务、
 *         未工具化 action、测试文件数），再逐项核对 README / HANDOFF 的声明值 —— 对不上就非零退出
 *         （CI 用 --check）。
 *
 *         **入库文档必须机器无关**：凡是由 test/summary.json 算出来的东西（断言数，以及涉及它的
 *         4 条声明）一律**不写进 docs/current-numbers.md** —— 否则同一份生成物在「跑过测试的机器」
 *         与「CI」上不一样，CI 的 --check / git diff 永远红（实测：该门禁上线起连续 8 次 CI 全红）。
 *         它们只进 gitignored 的 test/numbers-report.json，并照常参与本机退出码判定。
 *         一旦我被修改，请更新我的头部注释与 docs/HANDOFF.md 的契约管线那一节。
 *
 *         2026-12-22（设计评审第 5 项）：声明值核对改为**声明式 expected 清单**（EXPECTED_CLAIMS）：
 *           - 清单里每一条的正则**必须命中**；失配 = 缺声明 → 非零退出（不再静默跳过）。
 *           - README/HANDOFF 去掉了运行期数字（测试数/广告面字节等）后，清单只剩 README badge 的
 *             advertised/registered 两条（docs 改动后由这里同步 expected，不追旧文案）。
 *           - `test/summary.json` 与当前 `test/*.test.mjs` 清单/数量不一致时打印 **warning**（不 fail
 *             数字对账，因为本轮没有重跑整轮）：只进 stderr 与本机 test/numbers-report.json 的
 *             `warnings`；**不写进入库文档**（否则有/无 summary 的机器生成物不同）。
 *           - 用法：`node scripts/gen-numbers.mjs`（写生成物）；`--check`（只读核对，CI 用）；
 *             `--selftest`（用合成输入验证「声明缺失 → fail」的判定本身）。
 */
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');
const readJson = (p) => JSON.parse(read(p));

const advertised = readJson('spec/advertised.json');
const definitions = readJson('spec/tool-definitions.json');
const actionKeys = readJson('spec/action-keys.json');
const signatures = readJson('spec/signatures.json');

// schema 字节：从**真实 tools/list** 量（模型实际收到的载荷），不是从 spec 推
const { measureTiers } = await import('./lib/tool-face.mjs');
const tiers = await measureTiers();
if (!tiers.standard || tiers.standard.error) {
  console.error('无法测量 tools/list 载荷：' + JSON.stringify(tiers.standard));
  process.exit(2);
}
const schemaBytes = tiers.standard.bytes;
const approxTokensMeasured = tiers.standard.approxTokens;

// 桥 action：从生成的宿主键表读，而不是从 spec 读 —— 键表才是「桥真的认这些动作」的证据
const host = read('host/wps-actions.ps1');
const keysStart = host.indexOf('$script:ActionParamKeys');
// 用带 `$script:` 前缀的**赋值行**做终点：只找 'ActionParamAliases' 会先撞上注释里的提及。
const keysSeg = host.slice(keysStart, host.indexOf('$script:ActionParamAliases = @{', keysStart));
const bridgeActions = new Set();
let bridgeKeys = 0;
// 注意：别名表（`'addAnimation' = @{ ... }`）就在键表下面，形状同样是 `'名字' = `，
// 所以切片终点必须落在别名表**之前**（见上面 keysSeg 的算法）。
for (const m of keysSeg.matchAll(/^\s*'([A-Za-z][A-Za-z0-9_]*)'\s*=\s*@\(([^)]*)\)/gm)) {
  bridgeActions.add(m[1]);
  bridgeKeys += [...m[2].matchAll(/'([^']+)'/g)].length;
}
const untooled = [...bridgeActions].filter((a) => !(a in actionKeys)).sort();

// 桥 action 的权威口径与 verify.mjs 一致：**桥源文件里的 case 块**（键表会漏掉那几个
// 「参数读不出来」的 action —— 它们只有别名条目，没有键表条目）。
const bridgeSrc = read('mcp/scripts/wps-com.ps1');
const caseRe = /^ {4}"([A-Za-z][A-Za-z0-9_.]*)" \{\s*$/gm;
const bridgeActionCases = (bridgeSrc.match(caseRe) || []).length;

const testFiles = readdirSync(path.join(ROOT, 'test'))
  .filter((f) => f.endsWith('.test.mjs'))
  .sort((a, b) => a.localeCompare(b));
const summaryPath = path.join(ROOT, 'test', 'summary.json');
const summary = existsSync(summaryPath) ? JSON.parse(readFileSync(summaryPath, 'utf8')) : null;

const numbers = {
  note: '由 scripts/gen-numbers.mjs 生成。文档里的数字请引用这里，不要手写（FIXES 91）。',
  // 按**天**取，不按秒：这个文件里的每个字节都会进 CI 的生成物对账，秒级时间戳只会制造噪音。
  generatedAt: new Date().toISOString().slice(0, 10),
  advertisedTools: advertised.length,
  registeredTools: definitions.length,
  schemaBytes,
  approxTokens: approxTokensMeasured,
  tiers,
  bridgeActions: bridgeActionCases,
  bridgeActionCases,
  keyTableActions: bridgeActions.size,
  bridgeKeys,
  actionKeyTables: Object.keys(actionKeys).length,
  untooledActions: untooled.length,
  untooledActionNames: untooled,
  signatures: signatures.length,
  testFiles: testFiles.length,
  testAssertions: summary ? summary.assertions : null,
  testRunAt: summary ? summary.generatedAt : null,
  testFailures: summary ? summary.fail : null,
};

// —— summary 过期 warning（不 fail 对账；只在本机 stdout + numbers-report.json，绝不写进入库文档） ——
// test/summary.json 是 .gitignore 的本机产物：CI 上没有它。所以这里的任何判断都只能影响本机输出与
// 退出码之外的提示，不能影响 docs/current-numbers.md 的字节，否则同一源码在两种机器上生成物不同。
const warnings = [];
if (summary) {
  const ran = (summary.perFile || []).map((f) => f.file).sort((a, b) => a.localeCompare(b));
  const current = testFiles.slice();
  const notRun = current.filter((f) => !ran.includes(f));
  const gone = ran.filter((f) => !current.includes(f));
  if (Number(summary.files) !== current.length || notRun.length > 0 || gone.length > 0) {
    const parts = [];
    if (notRun.length) parts.push('新增未跑 ' + notRun.length + ' 个：' + notRun.join('、'));
    if (gone.length) parts.push('已不在目录 ' + gone.length + ' 个：' + gone.join('、'));
    warnings.push(
      'test/summary.json 是旧快照：记录 ' + summary.files + ' 个文件 / ' + summary.assertions + ' 项（' +
      summary.generatedAt + '），当前目录有 ' + current.length + ' 个 test/*.test.mjs' +
      (parts.length ? '（' + parts.join('；') + '）' : '') +
      '。最近整轮尚未重跑，旧读数不等于目录当前值；本 warning 不影响数字对账。',
    );
  }
  if (Number(summary.fail) > 0) {
    warnings.push('test/summary.json 记录最近整轮 fail=' + summary.fail + '（非全绿）；其中的断言数不是可信读数。');
  }
}

// —— 声明值核对：**声明式 expected 清单**；expected 正则未命中 = 缺声明 → fail（不再静默跳过） ——
// 2026-12-22（设计评审第 5 项）：README/HANDOFF 去掉了运行期数字（工具数表、广告面字节、测试计数等，
// 统一指向本文件 / test/summary.json / 命令输出），所以清单只剩 README badge 两条稳定声明。
// 以后若在 README / HANDOFF 恢复写死的现值数字，在这里加一条 { label, source, pattern, group, actual }；
// 只要清单里有、文档里却匹配不到，--check 就会以「CLAIM MISSING」非零退出。
const EXPECTED_CLAIMS = [
  {
    label: 'README badge advertised',
    source: 'readme',
    pattern: /advertised%20tools-(\d+)%20%2F%20(\d+)-blue/,
    group: 1,
    actual: (n) => n.advertisedTools,
  },
  {
    label: 'README badge registered',
    source: 'readme',
    pattern: /advertised%20tools-(\d+)%20%2F%20(\d+)-blue/,
    group: 2,
    actual: (n) => n.registeredTools,
  },
];

const readme = read('README.md');
const handoff = read('docs/HANDOFF.md');

/** 纯函数：按声明清单核对文档；返回 { claims: 已命中并核对, missing: 正则未命中 }。 */
function evaluateClaimSpecs(specs, docs, nums) {
  const checked = [];
  const missing = [];
  for (const spec of specs) {
    const text = docs[spec.source] || '';
    const m = spec.pattern.exec(text);
    if (!m) {
      missing.push({ label: spec.label, source: spec.source, pattern: String(spec.pattern), hint: spec.hint || '' });
      continue;
    }
    const expected = Number(spec.group === undefined ? m[1] : m[spec.group]);
    const actual = spec.actual(nums);
    checked.push({ label: spec.label, expected, actual, ok: expected === actual });
  }
  return { claims: checked, missing };
}

// `--selftest`：用合成输入验证「命中/失配/缺失」三种判定本身，不读也不写仓库文件。
if (SELFTEST) {
  const specs = [
    { label: 'demo badge advertised', source: 'readme', pattern: /demo-(\d+)%2F(\d+)/, group: 1, actual: (n) => n.a },
    { label: 'demo badge registered', source: 'readme', pattern: /demo-(\d+)%2F(\d+)/, group: 2, actual: (n) => n.b },
    { label: 'demo handoff number', source: 'handoff', pattern: /工具 (\d+) 个/, group: 1, actual: (n) => n.a },
  ];
  const nums = { a: 100, b: 310 };
  const good = evaluateClaimSpecs(specs, { readme: 'demo-100%2F310', handoff: '工具 100 个' }, nums);
  const wrong = evaluateClaimSpecs(specs, { readme: 'demo-99%2F310', handoff: '工具 100 个' }, nums);
  const absent = evaluateClaimSpecs(specs, { readme: '没有徽章', handoff: '没有数字' }, nums);
  const cases = [
    ['matching claims pass', good.claims.length === 3 && good.claims.every((c) => c.ok) && good.missing.length === 0],
    ['mismatching value fails', wrong.claims.length === 3 && wrong.claims.filter((c) => !c.ok).length === 1 && wrong.missing.length === 0],
    ['absent claim is reported missing (not silently skipped)', absent.claims.length === 0 && absent.missing.length === 3],
  ];
  for (const [name, ok] of cases) console.log((ok ? 'PASS ' : 'FAIL ') + 'gen-numbers selftest: ' + name);
  process.exit(cases.every(([, ok]) => ok) ? 0 : 1);
}

const { claims, missing } = evaluateClaimSpecs(EXPECTED_CLAIMS, { readme, handoff }, numbers);
const failed = claims.filter((c) => !c.ok);
const lines = [];
lines.push('# 当前数字（自动生成，勿手改）');
lines.push('');
lines.push('> 由 `node scripts/gen-numbers.mjs` 生成；CI 跑 `--check` 核对文档里的声明值。');
lines.push('> 本文件只放**从干净检出就能复现**的数字。需要「跑测试才知道」的断言数**不在本文件** ——');
lines.push('> 它随本机是否跑过整轮而变，只写进 `test/numbers-report.json`（本机产物，.gitignore，CI 不核对）。');
lines.push('');
lines.push('| 项 | 值 | 来源 |');
lines.push('| --- | --- | --- |');
const row = (k, v, src) => lines.push('| ' + k + ' | **' + v + '** | ' + src + ' |');
row('广告面工具', numbers.advertisedTools + ' / ' + numbers.registeredTools, 'spec/advertised.json + spec/tool-definitions.json');
row('广告面 schema 字节', numbers.schemaBytes.toLocaleString('en-US') + '（≈' + numbers.approxTokens.toLocaleString('en-US') + ' tokens）', '真实 tools/list 载荷');
row('minimal 档', tiers.minimal.tools + ' 工具 / ' + tiers.minimal.bytes.toLocaleString('en-US') + ' 字节', '同上');
row('full 档', tiers.full.tools + ' 工具 / ' + tiers.full.bytes.toLocaleString('en-US') + ' 字节', '同上');
row('桥 action', String(numbers.bridgeActions), 'mcp/scripts/wps-com.ps1 的 case 块（与 verify.mjs 同口径）');
row('其中带键表', String(numbers.keyTableActions), 'host/wps-actions.ps1 键表');
row('桥参数键', String(numbers.bridgeKeys), '同上');
row('带键表的 action', String(numbers.actionKeyTables), 'spec/action-keys.json');
row('未工具化 action', numbers.untooledActions + (numbers.untooledActionNames.length ? '（' + numbers.untooledActionNames.join(' / ') + '）' : ''), '键表 − spec');
row('测试文件', String(numbers.testFiles), 'test/*.test.mjs');
// 这里**刻意没有**「测试断言」行：它只有跑过整轮才算得出来，写进入库快照就等于把"本机状态"刻进
// 生成物 —— CI 上没有 test/summary.json，生成出来的文档必然与入库那份不同，--check 从上线起一直红。
lines.push('');
lines.push('> 「测试文件」数的是目录里**现有**的 `test/*.test.mjs`，不是某个已跑整轮的读数。');
lines.push('> 「最近一次整轮」的断言数 / 文件数只在本机 `test/summary.json`（不入库）；`gen-numbers` 发现它与目录');
lines.push('> 不一致时会打印 warning 并记入 `test/numbers-report.json` 的 `warnings`（不影响本文件，也不让对账失败）。');
lines.push('> README / HANDOFF 的现值数字统一指向本文件 / `test/summary.json` / 命令输出，不再手写；只核对 README badge。');
lines.push('');
lines.push('## 声明值核对');
lines.push('');
lines.push('| 位置 | 文档里写的 | 实际 | 结果 |');
lines.push('| --- | --- | --- | --- |');
for (const c of claims) lines.push('| ' + c.label + ' | ' + c.expected + ' | ' + c.actual + ' | ' + (c.ok ? '✅' : '❌') + ' |');
if (missing.length) {
  lines.push('');
  lines.push('> ⚠️ 缺失声明（expected 正则未命中，`--check` 判失败）：' + missing.map((m) => m.label + '（' + m.source + '）').join('、'));
}
lines.push('');
lines.push('> 声明清单在 `scripts/gen-numbers.mjs` 的 `EXPECTED_CLAIMS`。expected 正则**未命中 = 缺声明 → 非零退出**，');
lines.push('> 不再静默跳过；没有写死在文档里的现值数字就不在清单里（现值看本文件与 `test/summary.json`）。');
lines.push('');

// FIXES 91（发版审计发现）：`--check` 以前**照样覆写**生成物，只影响退出码 —— 于是文档把它归进
// 「只读核对」，实际却会先改写已入库的快照再返回非零。现在 --check 是**真只读**：
// 只把"会写成什么"与本机现存的比，报告有没有差异，不落盘。
const nextDoc = lines.join('\n');
const nextReport = JSON.stringify({ numbers, claims, missing, warnings }, null, 1) + '\n';
const docPath = path.join(ROOT, 'docs', 'current-numbers.md');
const reportPath = path.join(ROOT, 'test', 'numbers-report.json');
const onDisk = (p) => { try { return readFileSync(p, 'utf8'); } catch { return null; } };
// 只有**入库快照**才参与 drift 判定。test/numbers-report.json 是 .gitignore 的本机产物：每跑一次整轮
// 它就会变，CI 上又根本不存在 —— 拿它当判据会让 --check 在干净检出上必红（这就是该 gate 长期失败的另一半原因）。
const drift = [];
if (onDisk(docPath) !== nextDoc) drift.push('docs/current-numbers.md');
const reportOnDisk = onDisk(reportPath);
if (CHECK && reportOnDisk !== null && reportOnDisk !== nextReport) {
  console.log('note: test/numbers-report.json 落后于当前生成值（本机产物，不入库，不影响退出码）');
}

if (CHECK) {
  console.log('check 模式：不写文件。与磁盘比对的差异：' + (drift.length ? drift.join(', ') : '(无)'));
} else {
  writeFileSync(docPath, nextDoc, 'utf8');
  writeFileSync(reportPath, nextReport, 'utf8');
  console.log('docs/current-numbers.md written');
}
console.log('  advertised=' + numbers.advertisedTools + ' registered=' + numbers.registeredTools +
  ' schemaBytes=' + numbers.schemaBytes + ' bridgeActions=' + numbers.bridgeActions +
  ' untooled=' + numbers.untooledActions + ' testFiles=' + numbers.testFiles +
  ' assertions=' + (numbers.testAssertions === null ? 'n/a' : numbers.testAssertions));
for (const w of warnings) console.warn('WARN ' + w);
if (failed.length) {
  console.log('CLAIM MISMATCH (' + failed.length + '):');
  for (const c of failed) console.log('  x ' + c.label + ': doc=' + c.expected + ' actual=' + c.actual);
}
if (missing.length) {
  console.error('CLAIM MISSING (' + missing.length + '): expected 正则未命中（不是跳过）');
  for (const m of missing) console.error('  x ' + m.label + '（' + m.source + '）：' + m.pattern + (m.hint ? '；' + m.hint : ''));
}
if (!failed.length && !missing.length) {
  console.log('CLAIMS OK (' + claims.length + ' checked, 0 missing)');
}
if (failed.length || missing.length || (CHECK && drift.length)) {
  if (drift.length) console.log('GENERATED FILES OUT OF DATE: ' + drift.join(', ') + '（跑不带 --check 的 gen-numbers 刷新）');
  process.exit(1);
}
