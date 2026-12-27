// Static regression tests for the 2026-12-26 design-review fixes that do not need WPS:
//   - model-visible error codes / retry semantics / corrected over-broad classifications
//   - parameter enum/range/default validation
//   - read_range true pagination, write_range boolean schema, set_print_area optional range
//   - count:0 stays 0 for insert/delete columns
//   - help summary boundaries and negated "undo" matching
//   - LONG_ACTIONS coverage, suggest-regression mapping, and destructive-test gates
// Run: node test/review-fixes-static.test.mjs
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { startServer } from './lib/harness.mjs';

const require = createRequire(import.meta.url);
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : ''));
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---------- error contract ----------
{
  const env = require('../mcp/dist/server/result-envelope.js');
  check('Sheet already exists is a NAME_CONFLICT, not OVERWRITE_EXISTS', env.errorCodeFor('Sheet already exists') === 'NAME_CONFLICT');
  check('cannot lease object from collection is not misclassified as LEASE_BUSY', env.errorCodeFor('cannot lease object from collection') !== 'LEASE_BUSY');
  check('real host-lease wording still maps to LEASE_BUSY', env.errorCodeFor('the host lease is held by another process') === 'LEASE_BUSY' && env.errorCodeFor('检测到另一个 DSH 会话正在控制 WPS') === 'LEASE_BUSY');
  check('HOST_EXITED carries stateUnknown', env.errorMetaFor('HOST_EXITED').stateUnknown === true && env.errorMetaFor('HOST_EXITED').retryable === true);
  check('COM busy errors are retryable COM_BUSY', env.errorCodeFor('RPC_E_CALL_REJECTED (0x80010001)') === 'COM_BUSY' && env.errorMetaFor('COM_BUSY').retryable === true);
  check('unsaved-target wording has its own non-retryable code', env.errorCodeFor('这个工作簿还没有保存过，不能直接保存') === 'UNSAVED_TARGET');

  const json = JSON.stringify({ success: false, error: 'owner changed' });
  const annotated = env.exposeErrorCodeInContent({ success: false, content: [{ type: 'text', text: json }] }, 'TARGET_MISMATCH');
  const parsed = JSON.parse(annotated.content[0].text);
  check('JSON failure gains visible errorCode/retryable without losing the original fields',
    parsed.errorCode === 'TARGET_MISMATCH' && parsed.retryable === false && parsed.error === 'owner changed' && annotated.errorCode === 'TARGET_MISMATCH');
  const plain = env.exposeErrorCodeInContent({ success: false, content: [{ type: 'text', text: '缺少排序键' }] }, 'INVALID_PARAMS');
  check('plain-text failure gets a first-line code readable by the model', plain.content[0].text.startsWith('错误码：INVALID_PARAMS（retryable=false）\n缺少排序键'));
}

// ---------- parameter semantics ----------
{
  const shape = require('../mcp/dist/server/arg-shape.js');
  const schema = {
    type: 'object',
    properties: {
      mode: { type: 'string', enum: ['a', 'b'] },
      n: { type: 'number', minimum: 1, maximum: 5, default: 2 },
      flag: { type: 'boolean', default: false },
    },
  };
  check('enum values outside the declared list are rejected before the handler', shape.findArgumentProblem(schema, { mode: 'c' })?.kind === 'value');
  check('numeric minimum/maximum are enforced', shape.findArgumentProblem(schema, { n: 0 })?.kind === 'value' && shape.findArgumentProblem(schema, { n: 6 })?.kind === 'value' && shape.findArgumentProblem(schema, { n: 3 }) === null);
  check('schema defaults are applied without mutating the caller object', (() => {
    const input = { mode: 'a' };
    const out = shape.applySchemaDefaults(schema, input);
    return out.n === 2 && out.flag === false && !('n' in input);
  })());
  const row = require('../mcp/dist/tools/excel/row-column.js');
  check('insert_columns keeps count:0 (no silent default to 1)', (() => {
    const { wpsClient } = require('../mcp/dist/client/wps-client.js');
    const old = wpsClient.executeMethod;
    let seen = null;
    wpsClient.executeMethod = async (_m, p) => { seen = p; return { success: true, data: {} }; };
    return row.insertColumnsHandler({ column: 'A', count: 0 }).then((r) => { wpsClient.executeMethod = old; return seen?.count === 0 && /0列/.test(r.content[0].text); });
  })());
  check('set_print_area no longer requires range (omitting it clears)', (() => {
    const formula = require('../mcp/dist/tools/excel/formula.js');
    return !(formula.setPrintAreaDefinition.inputSchema.required || []).includes('range');
  })());
}

// ---------- read_range true pagination / write schema ----------
{
  const data = require('../mcp/dist/tools/excel/data.js');
  const { wpsClient } = require('../mcp/dist/client/wps-client.js');
  const old = wpsClient.getRangeData;
  let calls = [];
  wpsClient.getRangeData = async (sheet, range) => {
    calls.push({ sheet, range });
    return [['h1', 'h2'], ['v1', 'v2']];
  };
  try {
    const paged = await data.readRangeHandler({ range: 'A1:C10', startRow: 2, maxRows: 2, include_header: true });
    const text = paged.content[0].text;
    check('read_range asks the bridge only for the requested page subrange', calls[0]?.range === 'A2:C3', JSON.stringify(calls));
    check('read_range page metadata uses total rows and nextStartRow', /共 10 行/.test(text) && /本次返回第 2-3 行/.test(text) && /nextStartRow=4/.test(text), text.slice(0, 140));
    check('include_header does not swallow the first data row on a later page', !/表头:/.test(text) && /第2行: h1 \| h2/.test(text) && /第3行: v1 \| v2/.test(text), text.replace(/\n/g, ' | ').slice(0, 160));
    calls = [];
    const first = await data.readRangeHandler({ range: 'A1:C10', maxRows: 2, include_header: true });
    const firstText = first.content[0].text;
    check('first page can still use its first row as header', calls[0]?.range === 'A1:C2' && /表头: h1 \| h2/.test(firstText) && /第2行: v1 \| v2/.test(firstText));
    calls = [];
    await data.readRangeHandler({ range: 'A:A', maxRows: 3 });
    check('whole-column range is paginated instead of rejected wholesale', calls[0]?.range === 'A1:A3', JSON.stringify(calls));
  } finally {
    wpsClient.getRangeData = old;
  }
  const cellSchema = data.writeRangeDefinition.inputSchema.properties.data.items.items;
  const cellTypes = Array.isArray(cellSchema.type) ? cellSchema.type : [cellSchema.type];
  check('write_range schema accepts string/number/boolean cells', ['string', 'number', 'boolean'].every((t) => cellTypes.includes(t)), JSON.stringify(cellTypes));
}

// ---------- help summaries / negated capability search ----------
{
  const toolset = require('../mcp/dist/server/toolset.js');
  const long = '这是一个很长的工具描述，用来验证摘要在标点边界处截断，而不是把一个短语从中间切断。后面还有更多说明。';
  const summary = toolset.helpSummary(long, 40);
  check('help summary respects max and ends with ellipsis when truncated', summary.length <= 40 && summary.endsWith('…'), summary);
  check('help summary cuts at a punctuation boundary instead of mid-phrase', /[，。；、]…$/.test(summary) && !summary.includes('从中间切…'), summary);
  check('negated 不可撤销 is not scored as an undo capability', toolset.scoreToolHelpMatch('wps_excel_delete_sheet', '删除工作表，不可撤销。', '撤销', ['撤销']) === 0);
}

// ---------- long actions / regression suggestions ----------
{
  const { LONG_ACTIONS } = require('../mcp/dist/client/com-host.js');
  check('LONG_ACTIONS covers slow export/merge/picture/font actions', ['exportPdf', 'mailMerge', 'cleanData', 'compressImages', 'embedFonts'].every((a) => LONG_ACTIONS.has(a)));
  const { STATIC_TESTS } = await import(pathToFileURL('scripts/lib/static-tests.mjs').href);
  const tiers = await import(pathToFileURL('scripts/lib/regression-tiers.mjs').href);
  const all = readdirSync('test', { withFileTypes: true }).filter((e) => e.isFile() && e.name.endsWith('.test.mjs')).map((e) => e.name);
  const staticNames = STATIC_TESTS.map((f) => f.replace(/^test\//, ''));
  const harness = tiers.suggestRegression(['test/lib/harness.mjs'], { allFiles: all, staticTests: STATIC_TESTS });
  check('suggest-regression never reports live WPS tests as static tests', harness.staticTests.every((f) => staticNames.includes(f)), JSON.stringify(harness.staticTests));
  check('harness change still exposes its live consumers', ['advertised-surface.test.mjs', 'excel-sheet-resolve.test.mjs'].every((f) => harness.files.includes(f) || harness.directCommands.some((c) => c.includes(f))), JSON.stringify(harness.files));
  const chart = tiers.suggestRegression(['mcp/src/tools/excel/chart.ts'], { allFiles: all, staticTests: STATIC_TESTS });
  const direct = chart.directCommands.join('\n');
  check('domain tests outside the core tier are not silently dropped from suggestions', ['excel-advanced.test.mjs', 'excel-coverage.test.mjs'].every((f) => chart.files.includes(f) && direct.includes(f)), direct);
}

// ---------- MCP stdin EOF shuts down the host (no living-zombie pair) ----------
{
  const dir = mkdtempSync(join(tmpdir(), 'wps-review-eof-'));
  for (const sub of ['home', 'logs', 'state']) mkdirSync(join(dir, sub), { recursive: true });
  const srv = startServer({
    clientName: 'eof-test',
    env: {
      HOME: join(dir, 'home'), USERPROFILE: join(dir, 'home'),
      WPS_OFFICE_LOG_DIR: join(dir, 'logs'), WPS_OFFICE_STATE_DIR: join(dir, 'state'),
      WPS_OFFICE_MUTEX_NAME: 'Local\\dsh-review-eof-' + process.pid + '-' + Date.now(),
      WPS_OFFICE_TOOLSET: 'standard', WPS_OFFICE_CAPABILITY: 'standard',
    },
  });
  try {
    const ping = await srv.call('wps_common_ping', {});
    check('ping answers before the stdin EOF lifecycle probe', srv.ok(ping) === true);
    const exited = new Promise((resolve) => srv.child.once('exit', (code) => resolve(code)));
    srv.child.stdin.end();
    const code = await Promise.race([exited, new Promise((resolve) => setTimeout(() => resolve('TIMEOUT'), 9000))]);
    check('closing MCP stdin terminates the server and releases its resident host', code === 0, 'exit=' + String(code));
  } catch (error) {
    check('closing MCP stdin terminates the server and releases its resident host', false, String(error && error.message || error));
    try { srv.child.kill(); } catch { /* gone */ }
  } finally {
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 }); } catch { /* best effort */ }
  }
}

// ---------- test-safety invariants ----------
{
  const read = (f) => readFileSync(join('test', f), 'utf8');
  check('open-safety has no close-all helper and only closes its own fixture paths', !/const closeAll\s*=/.test(read('open-safety.test.mjs')) && /closeOwnedDocs/.test(read('open-safety.test.mjs')) && /closeOwnedWbs/.test(read('open-safety.test.mjs')));
  check('target-identity has no close-all helper', !/closeAll/.test(read('target-identity.test.mjs')));
  const amb = read('target-ambiguity.test.mjs');
  check('target-ambiguity has no closeAll and refuses to run with pre-existing documents', !/closeAll/.test(amb) && /precondition: no user workbook is open/.test(amb) && /closeCreated/.test(amb));
  for (const f of ['orphan-reclaim.test.mjs', 'orphan-identity.test.mjs']) {
    const src = read(f);
    const gate = src.indexOf('WPS_OFFICE_LIVE_ORPHAN_TESTS');
    const firstSpawnCall = f === 'orphan-reclaim.test.mjs' ? src.indexOf('spawn(') : src.indexOf('spawnSync(');
    check(f + ' destructive live scenario is gated behind explicit opt-in before any COM call', gate >= 0 && firstSpawnCall > gate);
  }
}

const failed = results.filter((r) => !r.ok).length;
console.log(failed === 0 ? 'REVIEW FIXES STATIC TESTS OK (' + results.length + ')' : 'REVIEW FIXES STATIC TESTS FAILED (' + failed + '/' + results.length + ')');
process.exit(failed === 0 ? 0 : 1);
