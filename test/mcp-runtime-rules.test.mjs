// 2026-12-20 审计修复 B：MCP 运行时面的静态/桩测试（不需要 WPS，不启动真实宿主）。
//
// 覆盖：
//   ① tools/list（standard 档）的描述压缩：关键约束仍在 description 里，总字节 <= 120,000；
//   ② wps_help 中文检索排序：保存 / 文档比较 / 限制编辑 的直达工具进前 3，既有查询不回归；
//   ③ wps_execute_method 边界：__* 内部 action 与非法 method 被工具层拒绝（桥收不到）、
//      appType 仅对 save/saveAs/convertToPDF/convertFormat 映射（close* 不注入）、wpp 的 presentationName
//      注入语义保留、失败带结构化 error/partial/shortfalls、正文仍是合法 JSON；
//   ④ wps_status 语义：hostReachable（ping）/ wpsRunning（getAppInfo）/ connected=wpsRunning /
//      hasActiveDocument（检测到的应用是否有打开的文档）；WPS 没跑时仍 isError=false 且不启动 WPS；
//   ⑤ tool-registry 的 JSON 安全附注：短欠/警告含引号/换行时不破坏 JSON；JSON 对象缺说明时合并
//      warnings/shortfalls/partial/error/notes 字段；纯文本仍按旧文案追加；已承载的不重复。
//
// 需要 mcp/dist 已编译（lead 统一编译后运行）。Run: node test/mcp-runtime-rules.test.mjs
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const ARTIFACTS = resolve('test/.artifacts/mcp-runtime-rules');
mkdirSync(ARTIFACTS, { recursive: true });
const home = join(ARTIFACTS, 'home');
mkdirSync(home, { recursive: true });
const stubPath = join(ARTIFACTS, 'stub-host.ps1');
const logFile = join(ARTIFACTS, 'requests.log');
const appFile = join(ARTIFACTS, 'app.txt');
const docsFile = join(ARTIFACTS, 'docs.txt');
const stateDir = join(ARTIFACTS, 'state');
mkdirSync(stateDir, { recursive: true });
for (const stale of [logFile, stubPath]) rmSync(stale, { force: true });
writeFileSync(appFile, 'excel', 'utf8');
writeFileSync(docsFile, '1', 'utf8');

// 桩宿主：只实现本测试需要的协议帧；所有测试文案保持 ASCII，避免 PowerShell 5.1 读无 BOM 脚本的编码问题。
const STUB = `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
$log = $env:WPS_OFFICE_STUB_LOG
$appFile = $env:WPS_OFFICE_STUB_APP_FILE
$docsFile = $env:WPS_OFFICE_STUB_DOCS_FILE
$nl = [string][char]10
function Send($id, $result) {
    $payload = '{"id":' + $id + ',"ok":true,"result":' + ($result | ConvertTo-Json -Depth 12 -Compress) + ',"ms":1}'
    [Console]::Out.WriteLine($payload)
    [Console]::Out.Flush()
}
[Console]::Out.WriteLine('{"ready":true,"pid":1,"protocol":1,"psVersion":"5.1.0.0"}')
[Console]::Out.Flush()
while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }
    $line = $line.Trim()
    if ($line.Length -eq 0) { continue }
    if ($log) { Add-Content -LiteralPath $log -Value $line -Encoding UTF8 }
    $req = $line | ConvertFrom-Json
    $action = [string]$req.action
    $p = $req.params
    $app = 'excel'
    if ($appFile -and (Test-Path -LiteralPath $appFile)) { $app = (Get-Content -LiteralPath $appFile -Raw).Trim() }
    $docs = 1
    if ($docsFile -and (Test-Path -LiteralPath $docsFile)) { $docs = [int](Get-Content -LiteralPath $docsFile -Raw).Trim() }
    if ($action -eq 'ping') { Send $req.id @{ success = $true; data = @{ message = 'pong' } }; continue }
    if ($action -eq 'getAppInfo') {
        if ($app -eq 'none') { Send $req.id @{ success = $false; error = 'No WPS application running' }; continue }
        Send $req.id @{ success = $true; data = @{ appType = $app; appName = 'Stub WPS'; version = '12.0'; build = '1'; fileVersion = '12.1.0.28488'; visible = $true; hasSelection = $false } }
        continue
    }
    if ($action -eq 'getOpenWorkbooks') {
        $wbs = @()
        for ($i = 0; $i -lt $docs; $i++) { $wbs += @{ name = ('Book' + ($i + 1) + '.xlsx'); path = ('C:\\tmp\\Book' + ($i + 1) + '.xlsx'); sheets = 1; active = ($i -eq 0) } }
        Send $req.id @{ success = $true; data = @{ workbooks = $wbs; count = $docs } }
        continue
    }
    if ($action -eq 'getOpenDocuments') { Send $req.id @{ success = $true; data = @{ documents = @(); count = $docs } }; continue }
    if ($action -eq 'getOpenPresentations') { Send $req.id @{ success = $true; data = @{ presentations = @(@{ name = 'deck.pptx'; path = 'C:\\tmp\\deck.pptx'; slideCount = 1 }); count = $docs } }; continue }
    if ($action -eq 'setFont') {
        $sf = 'style "Danger" did not apply' + $nl + 'second line of shortfall'
        $warn = 'font read-back warning "quoted"' + $nl + 'second line of warning'
        Send $req.id @{ success = $false; error = ('partial: ' + $sf); partial = $true; shortfalls = @($sf); warnings = @($warn); data = @{ shortfalls = @($sf); warnings = @($warn); fontName = 'Arial' } }
        continue
    }
    if ($action -eq 'getRangeData') {
        $warn = 'font read-back warning "quoted"' + $nl + 'second line of warning'
        Send $req.id @{ success = $true; warnings = @($warn); data = @{ range = 'A1'; warnings = @($warn) } }
        continue
    }
    if ($action -eq 'replaceRange' -and $null -ne $p -and $p.boom) {
        Send $req.id @{ success = $false; error = ('boom-test "quoted"' + $nl + 'second line') }
        continue
    }
    if ($action -eq 'getSlideCount') { Send $req.id @{ success = $true; data = @{ count = 3; echo = $action; params = $p } }; continue }
    if ($action -eq 'closeWorkbook' -or $action -eq 'closeDocument' -or $action -eq 'closePresentation') { Send $req.id @{ success = $true; data = @{ echo = $action; params = $p } }; continue }
    if ($action -eq 'save' -or $action -eq 'saveAs' -or $action -eq 'convertToPDF' -or $action -eq 'convertFormat') { Send $req.id @{ success = $true; data = @{ echo = $action; params = $p } }; continue }
    if ($action -eq '__env' -or $action -eq '__validateParams' -or $action -eq '__shutdown') { Send $req.id @{ success = $true; data = @{ leaked = $action } }; continue }
    Send $req.id @{ success = $false; error = ('Unknown action: ' + $action) }
}
`;
writeFileSync(stubPath, STUB.replace(/\n/g, '\r\n'), 'utf8');

// 子进程（mcp/dist/index.js）与 in-process 的 tool-registry 都要把日志/状态目录指到临时位置。
process.env.HOME = home;
process.env.USERPROFILE = home;
process.env.WPS_OFFICE_STATE_DIR = stateDir;
process.env.WPS_OFFICE_MUTEX_NAME = 'Local\\dsh-plugin-wps-office-next-fixb-test-' + process.pid + '-' + Date.now();
process.env.WPS_OFFICE_HOST_SCRIPT = stubPath;
process.env.WPS_OFFICE_STUB_LOG = logFile;
process.env.WPS_OFFICE_STUB_APP_FILE = appFile;
process.env.WPS_OFFICE_STUB_DOCS_FILE = docsFile;
process.env.WPS_OFFICE_TIMEOUT_MS = '15000';
process.env.WPS_OFFICE_STARTUP_TIMEOUT_MS = '20000';

const results = [];
const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : ''));
}

// ==================== 一、启动真实 MCP server（桩宿主） ====================
const child = spawn(process.execPath, ['mcp/dist/index.js'], {
  stdio: ['pipe', 'pipe', 'pipe'],
  windowsHide: true,
  env: { ...process.env, HOME: home, USERPROFILE: home, WPS_OFFICE_TOOLSET: 'standard' },
});
let buf = '';
let stderr = '';
const pending = new Map();
let nextId = 10;
child.stderr.on('data', (d) => { stderr += d.toString(); });
child.stdout.on('data', (d) => {
  buf += d.toString();
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    let m;
    try { m = JSON.parse(line); } catch { continue; }
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  }
});
function rpc(method, params) {
  return new Promise((resolveRpc) => {
    const id = nextId++;
    pending.set(id, resolveRpc);
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
}
const callTool = (name, args) => rpc('tools/call', { name, arguments: args || {} });
const resultOf = (res) => (res && res.result) || {};
const textOf = (res) => String((resultOf(res).content && resultOf(res).content[0] && resultOf(res).content[0].text) || '');
const isErr = (res) => resultOf(res).isError === true;
const parseText = (res) => { try { return JSON.parse(textOf(res)); } catch { return null; } };
// 桩宿主把收到的 params 原样 echo 回 data.params —— 这比读日志更可靠（不受文件写入时机影响）。
const receivedParams = (res) => {
  const payload = parseText(res);
  return payload && payload.data ? payload.data.params : undefined;
};
function requestLog() {
  if (!existsSync(logFile)) return [];
  return readFileSync(logFile, 'utf8').split(/\r?\n/).filter(Boolean).map((line) => { try { return JSON.parse(line); } catch { return null; } }).filter(Boolean);
}
function lastRequest(action) {
  return requestLog().filter((r) => r.action === action).pop();
}

const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'mcp-runtime-rules', version: '1' } });
child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
check('MCP initialize succeeds', !!(init && init.result && init.result.serverInfo), JSON.stringify(init && init.result && init.result.serverInfo || init).slice(0, 100));

// ---------- ① tools/list（standard）：关键约束与预算 ----------
const listed = await rpc('tools/list', {});
const tools = (listed && listed.result && listed.result.tools) || [];
const byName = new Map(tools.map((t) => [t.name, t]));
const desc = (name) => String((byName.get(name) || {}).description || '');
const bytes = Buffer.byteLength(JSON.stringify(tools), 'utf8');
check('standard tools/list has 100 advertised tools', tools.length === 100, String(tools.length));
check('standard tools/list fits the 120-tool budget', tools.length <= 120, tools.length + '/120');
check('standard tools/list fits the 120,000-byte budget', bytes <= 120000, bytes + ' B (approx ' + Math.round(bytes / 3.5) + ' tokens)');
check('wps_batch description keeps stopOnError/status/results[].success', /默认遇到第一个失败就停止/.test(desc('wps_batch')) && /stopOnError=true/.test(desc('wps_batch')) && /status: completed\/partial\/failed/.test(desc('wps_batch')) && /results\[\]\.success/.test(desc('wps_batch')), desc('wps_batch').slice(0, 100));
check('wps_word_open_document keeps default readOnly=true', /默认以只读打开/.test(desc('wps_word_open_document')) && /readOnly=true/.test(desc('wps_word_open_document')) && /readOnly:false/.test(desc('wps_word_open_document')), desc('wps_word_open_document').slice(0, 90));
check('wps_ppt_open_presentation keeps default readOnly=true', /默认以只读打开/.test(desc('wps_ppt_open_presentation')) && /readOnly:false/.test(desc('wps_ppt_open_presentation')), desc('wps_ppt_open_presentation').slice(0, 90));
check('wps_word_close_document keeps default save=false', /默认不保存/.test(desc('wps_word_close_document')) && /save=false/.test(desc('wps_word_close_document')) && /save:true/.test(desc('wps_word_close_document')), desc('wps_word_close_document').slice(0, 90));
check('wps_excel_close_workbook keeps default save=false', /默认不保存/.test(desc('wps_excel_close_workbook')) && /save:true/.test(desc('wps_excel_close_workbook')), desc('wps_excel_close_workbook').slice(0, 90));
check('wps_word_replace_range keeps track-changes constraint', /修订模式/.test(desc('wps_word_replace_range')) && /wps_word_enable_track_changes/.test(desc('wps_word_replace_range')), desc('wps_word_replace_range').slice(0, 90));
{
  // confirm 闸门写在 schema 里（完整描述本身不含 confirm）：tools/list 的 inputSchema 仍在，且属性说明保留。
  const schema = (byName.get('wps_word_replace_range') || {}).inputSchema || {};
  const confirm = (schema.properties || {}).confirm || {};
  check('wps_word_replace_range keeps the confirm gate in its schema', typeof confirm.description === 'string' && /确认批量删除/.test(confirm.description) && /跨段删除/.test(confirm.description), String(confirm.description || '').slice(0, 80));
}
check('wps_word_get_document_text keeps 10,000/truncated', /10,000/.test(desc('wps_word_get_document_text')) && /truncated/.test(desc('wps_word_get_document_text')), desc('wps_word_get_document_text').slice(0, 100));
check('wps_word_set_page_setup keeps landscape+paperSize constraint', /横向必须和纸张一起给/.test(desc('wps_word_set_page_setup')) && /paperSize/.test(desc('wps_word_set_page_setup')), desc('wps_word_set_page_setup').slice(0, 100));
check('wps_word_set_page_setup keeps the named-section constraint', /只影响\*\*点名的那一节\*\*/.test(desc('wps_word_set_page_setup')) && /orientation/.test(desc('wps_word_set_page_setup')), desc('wps_word_set_page_setup').slice(0, 100));
check('wps_word_get_paragraphs keeps default 50 paragraphs', /默认返回前50段/.test(desc('wps_word_get_paragraphs')), desc('wps_word_get_paragraphs').slice(0, 100));
check('wps_word_smart_fill_field keeps "prefer this over find_replace"', /优先使用此工具/.test(desc('wps_word_smart_fill_field')) && /find_replace/.test(desc('wps_word_smart_fill_field')), desc('wps_word_smart_fill_field').slice(0, 100));
check('wps_excel_export_chart_as_image keeps absolute outputPath constraint', /outputPath 必须是绝对路径/.test(desc('wps_excel_export_chart_as_image')), desc('wps_excel_export_chart_as_image').slice(0, 100));
check('wps_excel_export_range_as_image keeps absolute outputPath + range constraints', /outputPath 必须是绝对路径/.test(desc('wps_excel_export_range_as_image')) && /range 必须为合法 A1 范围格式/.test(desc('wps_excel_export_range_as_image')), desc('wps_excel_export_range_as_image').slice(0, 100));
check('wps_ppt_export_slide_as_image keeps 1280x720 default', /1280x720/.test(desc('wps_ppt_export_slide_as_image')) && /outputPath 必须是绝对路径/.test(desc('wps_ppt_export_slide_as_image')), desc('wps_ppt_export_slide_as_image').slice(0, 100));
check('wps_word_apply_style keeps the "no English style names" constraint', /中文版 WPS 里没有英文样式名/.test(desc('wps_word_apply_style')), desc('wps_word_apply_style').slice(0, 100));
check('wps_word_mail_merge keeps the placeholder syntax', /⟨字段名⟩/.test(desc('wps_word_mail_merge')), desc('wps_word_mail_merge').slice(0, 100));
check('wps_common_save_as keeps createDirs=true', /createDirs=true/.test(desc('wps_common_save_as')), desc('wps_common_save_as').slice(0, 100));
check('wps_execute_method stays hidden from the advertised surface', !byName.has('wps_execute_method') && !byName.has('wps_ppt_add_animation'), 'hidden escape hatch not advertised');

// ---------- ② wps_help 检索排序 ----------
async function helpNames(args) {
  const payload = parseText(await callTool('wps_help', args)) || {};
  return (payload.tools || []).map((t) => t.name);
}
{
  const save = await helpNames({ query: '保存' });
  check('wps_help "保存" puts wps_common_save in the top 3', save.slice(0, 3).includes('wps_common_save'), save.slice(0, 5).join(', '));
  check('wps_help "保存" lets save_as follow near the top (no hidden-first)', save.slice(0, 3).includes('wps_common_save_as') && !save.slice(0, 2).includes('wps_excel_import_csv'), save.slice(0, 5).join(', '));
  const compare = await helpNames({ query: '文档比较' });
  check('wps_help "文档比较" puts wps_word_compare_documents in the top 3', compare.slice(0, 3).includes('wps_word_compare_documents'), compare.slice(0, 5).join(', '));
  check('wps_help "文档比较" ranks compare_documents first', compare[0] === 'wps_word_compare_documents', compare.slice(0, 3).join(', '));
  const protect = await helpNames({ query: '限制编辑' });
  check('wps_help "限制编辑" puts wps_word_protect in the top 3', protect.slice(0, 3).includes('wps_word_protect'), protect.slice(0, 5).join(', '));
  check('wps_help results have no duplicates', new Set(compare).size === compare.length && new Set(save).size === save.length, '');
  const scenarios = (parseText(await callTool('wps_help', { query: '文档比较' })) || {}).scenarios || [];
  check('wps_help "文档比较" scenario points at the real compare tool', scenarios.length > 0 && JSON.stringify(scenarios).includes('wps_word_compare_documents'), JSON.stringify(scenarios).slice(0, 100));

  // 既有查询不回归（原 word-lifecycle / verify 的断言）。
  check('wps_help "close workbook 关闭" still finds close_workbook', (await helpNames({ query: 'close workbook 关闭' })).includes('wps_excel_close_workbook'), '');
  check('wps_help "新建 文档 create new" still finds create_document', (await helpNames({ query: '新建 文档 create new' })).includes('wps_word_create_document'), '');
  check('wps_help "关闭工作簿" still finds close_workbook', (await helpNames({ query: '关闭工作簿' })).includes('wps_excel_close_workbook'), '');
  const exact = await helpNames({ query: 'wps_word_create_document' });
  check('wps_help exact tool name still ranks first', exact[0] === 'wps_word_create_document' && new Set(exact).size === exact.length, exact.slice(0, 3).join(', '));
  const none = parseText(await callTool('wps_help', { query: 'zzqqxyznope' })) || {};
  check('wps_help unmatched query still explains the next step', none.matched === 0 && typeof none.hint === 'string', JSON.stringify(none).slice(0, 90));
  const chart = parseText(await callTool('wps_help', { query: 'chart' })) || {};
  check('wps_help "chart" still returns matched tools', (chart.matched || 0) > 0 && (chart.tools || []).some((t) => /chart/.test(t.name)), 'matched=' + chart.matched);
  const builtin = parseText(await callTool('wps_help', { app: 'builtin' })) || {};
  check('wps_help app:"builtin" now lists the facade/escape-hatch tools', (builtin.matched || 0) >= 5 && (builtin.tools || []).some((t) => t.name === 'wps_execute_method') && (builtin.tools || []).some((t) => t.name === 'wps_status'), 'matched=' + builtin.matched);
  const convert = parseText(await callTool('wps_help', { app: 'convert' })) || {};
  check('wps_help app:"convert" lists the convert tools', convert.matched === 2 && (convert.tools || []).every((t) => /^wps_convert_/.test(t.name)), 'matched=' + convert.matched);
}

// ---------- ③ wps_execute_method 边界 / appType / 结构化失败 ----------
{
  const before = requestLog().length;
  for (const method of ['__env', '__validateParams', '__shutdown']) {
    const res = await callTool('wps_execute_method', { method, params: {} });
    const text = textOf(res);
    check('wps_execute_method rejects internal action ' + method, isErr(res) && /拒绝内部 action/.test(text) && text.includes(method), text.slice(0, 90));
  }
  const viaCall = await callTool('wps_call', { tool: 'wps_execute_method', args: { method: '__shutdown', params: {} } });
  check('wps_call -> wps_execute_method also rejects __shutdown', isErr(viaCall) && /拒绝内部 action/.test(textOf(viaCall)), textOf(viaCall).slice(0, 80));
  const viaBatch = parseText(await callTool('wps_batch', { calls: [{ tool: 'wps_execute_method', args: { method: '__env', params: {} } }], stopOnError: false })) || {};
  const leakedItem = (viaBatch.results || [])[0] || {};
  check('wps_batch -> wps_execute_method rejects __env and carries a structured error', leakedItem.success === false && typeof leakedItem.error === 'string' && /拒绝内部 action/.test(leakedItem.error), JSON.stringify(leakedItem).slice(0, 110));

  const badName = await callTool('wps_execute_method', { method: 'Documents.Open', params: {} });
  check('wps_execute_method rejects non-action method names (COM style)', isErr(badName) && /不是合法的桥 action 名/.test(textOf(badName)), textOf(badName).slice(0, 90));
  const badChars = await callTool('wps_execute_method', { method: 'save;drop', params: {} });
  check('wps_execute_method rejects illegal characters in method', isErr(badChars) && /不是合法的桥 action 名/.test(textOf(badChars)), textOf(badChars).slice(0, 80));
  const empty = await callTool('wps_execute_method', { method: '   ', params: {} });
  check('wps_execute_method rejects an empty method', isErr(empty) && /缺少 method 参数/.test(textOf(empty)), textOf(empty).slice(0, 80));
  await sleep(80); // 日志由桩进程落盘，等一拍再读（响应本身另有 echo 断言，不依赖它）。
  const after = requestLog().slice(before);
  check('rejected calls never reach the bridge host', after.length === 0, JSON.stringify(after.map((r) => r.action)));

  // appType 映射只在四个读 appType 的 action 上生效。
  const saveWord = await callTool('wps_execute_method', { method: 'save', params: {}, appType: 'wps' });
  check('appType wps + save maps to params.appType=word', !isErr(saveWord) && JSON.stringify(receivedParams(saveWord)) === JSON.stringify({ appType: 'word' }), 'echo=' + JSON.stringify(receivedParams(saveWord)) + ' log=' + JSON.stringify((lastRequest('save') || {}).params));
  const saveExcel = await callTool('wps_execute_method', { method: 'save', params: {}, appType: 'et' });
  check('appType et + save maps to params.appType=excel', !isErr(saveExcel) && receivedParams(saveExcel).appType === 'excel', JSON.stringify(receivedParams(saveExcel)));
  const savePpt = await callTool('wps_execute_method', { method: 'save', params: {}, appType: 'wpp' });
  check('appType wpp + save maps to params.appType=ppt', !isErr(savePpt) && receivedParams(savePpt).appType === 'ppt', JSON.stringify(receivedParams(savePpt)));
  const saveAsExcel = await callTool('wps_execute_method', { method: 'saveAs', params: { outputPath: 'C:\\tmp\\a.xlsx' }, appType: 'et' });
  check('appType et + saveAs maps to params.appType=excel', !isErr(saveAsExcel) && receivedParams(saveAsExcel).appType === 'excel', JSON.stringify(receivedParams(saveAsExcel)));
  const pdfPpt = await callTool('wps_execute_method', { method: 'convertToPDF', params: { outputPath: 'C:\\tmp\\a.pdf' }, appType: 'wpp' });
  check('appType wpp + convertToPDF maps to params.appType=ppt', !isErr(pdfPpt) && receivedParams(pdfPpt).appType === 'ppt', JSON.stringify(receivedParams(pdfPpt)));
  const fmtWord = await callTool('wps_execute_method', { method: 'convertFormat', params: { outputPath: 'C:\\tmp\\a.txt', targetFormat: 'txt' }, appType: 'wps' });
  check('appType wps + convertFormat maps to params.appType=word', !isErr(fmtWord) && receivedParams(fmtWord).appType === 'word', JSON.stringify(receivedParams(fmtWord)));
  const explicit = await callTool('wps_execute_method', { method: 'save', params: { appType: 'excel' }, appType: 'wps' });
  check('explicit params.appType is not overwritten by appType mapping', !isErr(explicit) && receivedParams(explicit).appType === 'excel', JSON.stringify(receivedParams(explicit)));
  const invalidAppType = await callTool('wps_execute_method', { method: 'save', params: {}, appType: 'word' });
  check('invalid appType value (bridge name) gets a clear enum error for save', isErr(invalidAppType) && /参数 appType 的值无效：收到 word，应为 wps \| et \| wpp/.test(textOf(invalidAppType)), textOf(invalidAppType).replace(/\n/g, ' | ').slice(0, 120));

  // 关键回归：close* 的键表不接受 appType —— 传了 appType 也不能注入 params。
  const closeWorkbook = await callTool('wps_execute_method', { method: 'closeWorkbook', params: { save: false }, appType: 'et' });
  check('appType et + closeWorkbook is ignored (no appType in params)', !isErr(closeWorkbook) && JSON.stringify(receivedParams(closeWorkbook)) === JSON.stringify({ save: false }), JSON.stringify(receivedParams(closeWorkbook)));
  const closeDoc = await callTool('wps_execute_method', { method: 'closeDocument', params: { save: false }, appType: 'wps' });
  check('appType wps + closeDocument is ignored (no appType in params)', !isErr(closeDoc) && JSON.stringify(receivedParams(closeDoc)) === JSON.stringify({ save: false }), JSON.stringify(receivedParams(closeDoc)));
  const infoCall = await callTool('wps_execute_method', { method: 'getAppInfo', params: {}, appType: 'et' });
  check('appType et + getAppInfo is ignored (no appType in params)', !isErr(infoCall) && JSON.stringify((lastRequest('getAppInfo') || {}).params) === JSON.stringify({}), JSON.stringify((lastRequest('getAppInfo') || {}).params));

  // wpp 锁定目标后：传原始 appType=wpp 仍向 wpsClient 传第三参 → 注入 presentationName（set_active_target 语义不变）。
  const lock = await callTool('wps_call', { tool: 'wps_ppt_set_active_target', args: { name: 'deck.pptx' } });
  check('wps_ppt_set_active_target locks deck.pptx (stub)', !isErr(lock), textOf(lock).slice(0, 70));
  const lockedPdf = await callTool('wps_execute_method', { method: 'convertToPDF', params: { outputPath: 'C:\\tmp\\deck.pdf' }, appType: 'wpp' });
  const lockedParams = receivedParams(lockedPdf) || {};
  check('wpp target lock injects presentationName into convertToPDF via appType=wpp', !isErr(lockedPdf) && lockedParams.appType === 'ppt' && lockedParams.presentationName === 'deck.pptx', JSON.stringify(lockedParams));
  const lockedCount = await callTool('wps_execute_method', { method: 'getSlideCount', params: {}, appType: 'wpp' });
  const countParams = receivedParams(lockedCount) || {};
  check('wpp target lock still injects presentationName on a non-mapped action (old behaviour)', !isErr(lockedCount) && countParams.presentationName === 'deck.pptx' && countParams.appType === undefined, JSON.stringify(countParams));
  const clearLock = await callTool('wps_call', { tool: 'wps_ppt_set_active_target', args: { clear: true } });
  check('wps_ppt_set_active_target clear succeeds', !isErr(clearLock), textOf(clearLock).slice(0, 60));
  const unlockedPdf = await callTool('wps_execute_method', { method: 'convertToPDF', params: { outputPath: 'C:\\tmp\\deck.pdf' }, appType: 'wpp' });
  const unlockedParams = receivedParams(unlockedPdf) || {};
  check('after clearing the lock no presentationName is injected', !isErr(unlockedPdf) && unlockedParams.presentationName === undefined && unlockedParams.appType === 'ppt', JSON.stringify(unlockedParams));

  // 失败结果：正文保持合法 JSON，结构化 error/partial/shortfalls 带出；wps_batch 失败项能拿到 error。
  const boom = await callTool('wps_execute_method', { method: 'replaceRange', params: { boom: true } });
  const boomText = textOf(boom);
  let boomJson = null;
  try { boomJson = JSON.parse(boomText); } catch { boomJson = null; }
  check('failing execute_method is isError=true and keeps raw JSON body', isErr(boom) && boomJson !== null && boomJson.success === false, boomText.slice(0, 90));
  check('failing execute_method error text contains quotes/newline in raw JSON', boomJson !== null && String(boomJson.error).includes('boom-test "quoted"') && String(boomJson.error).includes('\n'), JSON.stringify(boomJson && boomJson.error).slice(0, 90));
  const boomBatch = parseText(await callTool('wps_batch', { calls: [{ tool: 'wps_execute_method', args: { method: 'replaceRange', params: { boom: true } } }, { tool: 'wps_excel_get_open_workbooks', args: {} }], stopOnError: false })) || {};
  const boomItem = (boomBatch.results || [])[0] || {};
  check('wps_batch failure item carries results[0].error from execute_method', boomItem.success === false && typeof boomItem.error === 'string' && boomItem.error.includes('boom-test "quoted"'), JSON.stringify(boomItem).slice(0, 150));
  check('wps_batch keeps its overall envelope (success true, status partial, requested 2)', boomBatch.status === 'partial' && boomBatch.requested === 2 && boomBatch.succeeded === 1 && boomBatch.failed === 1, JSON.stringify({ status: boomBatch.status, requested: boomBatch.requested, succeeded: boomBatch.succeeded, failed: boomBatch.failed }));
  check('wps_batch results[0].result is still the raw failure JSON', (() => { try { return JSON.parse(boomItem.result || '').success === false; } catch { return false; } })(), String(boomItem.result || '').slice(0, 90));

  // 警告/短欠测试数据都含引号+换行（JSON 里是转义形式），验证不再破坏直通 JSON。
  const sfDirect = await callTool('wps_execute_method', { method: 'setFont', params: { range: 'all', fontName: 'Arial' } });
  const sfText = textOf(sfDirect);
  let sfJson = null;
  try { sfJson = JSON.parse(sfText); } catch { sfJson = null; }
  check('execute_method with quoted/newline shortfall+warning stays valid JSON', isErr(sfDirect) && sfJson !== null, sfText.slice(0, 80));
  check('execute_method shortfall payload is not rewritten or annotated', sfJson !== null && sfText === JSON.stringify(sfJson) && !/注意（/.test(sfText) && !/未生效（/.test(sfText) && sfJson.shortfalls.length === 1 && sfJson.shortfalls[0].includes('"Danger"') && sfJson.shortfalls[0].includes('\n') && sfJson.warnings[0].includes('"quoted"'), sfText.slice(-100));
  const sfViaCall = await callTool('wps_call', { tool: 'wps_execute_method', args: { method: 'setFont', params: { range: 'all', fontName: 'Arial' } } });
  let sfCallJson = null;
  try { sfCallJson = JSON.parse(textOf(sfViaCall)); } catch { sfCallJson = null; }
  check('wps_call -> execute_method shortfall+warning stays valid JSON without duplicate notes', isErr(sfViaCall) && sfCallJson !== null && !/注意（/.test(textOf(sfViaCall)) && !/未生效（/.test(textOf(sfViaCall)) && sfCallJson.shortfalls.length === 1 && sfCallJson.shortfalls[0].includes('"Danger"'), textOf(sfViaCall).slice(-100));
  const sfBatch = parseText(await callTool('wps_batch', { calls: [{ tool: 'wps_execute_method', args: { method: 'setFont', params: { range: 'all', fontName: 'Arial' } } }], stopOnError: false })) || {};
  const sfItem = (sfBatch.results || [])[0] || {};
  let sfItemJson = null;
  try { sfItemJson = JSON.parse(sfItem.result || ''); } catch { sfItemJson = null; }
  check('wps_batch preserves raw JSON for a shortfall item and adds error/partial/shortfalls', sfItem.success === false && typeof sfItem.error === 'string' && sfItem.partial === true && Array.isArray(sfItem.shortfalls) && sfItem.shortfalls.length === 1 && sfItemJson !== null && sfItemJson.shortfalls.length === 1, JSON.stringify({ error: sfItem.error, partial: sfItem.partial, shortfalls: sfItem.shortfalls }).slice(0, 130));

  const warnOnly = await callTool('wps_execute_method', { method: 'getRangeData', params: { range: 'A1' } });
  const warnText = textOf(warnOnly);
  let warnJson = null;
  try { warnJson = JSON.parse(warnText); } catch { warnJson = null; }
  check('warning-only quoted/newline pass-through stays raw JSON (no note appended)', !isErr(warnOnly) && warnJson !== null && warnText === JSON.stringify(warnJson) && !/注意（/.test(warnText) && warnJson.warnings[0].includes('"quoted"') && warnJson.data.warnings[0].includes('\n'), warnText.slice(-90));
}

// ---------- ④ wps_status 语义（桩状态可切换） ----------
{
  const healthy = parseText(await callTool('wps_status', {})) || {};
  check('wps_status is ok when WPS is running', !isErr(await callTool('wps_status', {})), '');
  check('wps_status: connected/hostReachable/wpsRunning/hasActiveDocument when WPS runs with an open document', healthy.connected === true && healthy.hostReachable === true && healthy.wpsRunning === true && healthy.hasActiveDocument === true && healthy.appInfo && healthy.appInfo.appType === 'excel', JSON.stringify({ connected: healthy.connected, hostReachable: healthy.hostReachable, wpsRunning: healthy.wpsRunning, hasActiveDocument: healthy.hasActiveDocument, appInfo: healthy.appInfo && healthy.appInfo.appType }));
  check('wps_status keeps the compatibility/tool-face fields', healthy.toolset === 'standard' && healthy.advertisedTools === 100 && healthy.registeredTools === 310 && healthy.hiddenTools === 210 && typeof healthy.latencyMs === 'number', JSON.stringify({ toolset: healthy.toolset, advertisedTools: healthy.advertisedTools, registeredTools: healthy.registeredTools, hiddenTools: healthy.hiddenTools }));

  writeFileSync(docsFile, '0', 'utf8');
  const noDocs = parseText(await callTool('wps_status', {})) || {};
  check('wps_status: WPS running with zero open documents -> connected true, hasActiveDocument false', noDocs.connected === true && noDocs.hostReachable === true && noDocs.wpsRunning === true && noDocs.hasActiveDocument === false, JSON.stringify({ connected: noDocs.connected, wpsRunning: noDocs.wpsRunning, hasActiveDocument: noDocs.hasActiveDocument }));

  writeFileSync(appFile, 'none', 'utf8');
  const beforeLog = requestLog().length;
  const noWps = await callTool('wps_status', {});
  const noWpsPayload = parseText(noWps) || {};
  await sleep(80);
  const newActions = requestLog().slice(beforeLog).map((r) => r.action);
  check('wps_status still succeeds (isError=false) when no WPS app is running', !isErr(noWps) && noWpsPayload.connected === false, JSON.stringify(noWpsPayload).slice(0, 100));
  check('wps_status: hostReachable true but wpsRunning/connected/hasActiveDocument false when WPS is absent', noWpsPayload.hostReachable === true && noWpsPayload.wpsRunning === false && noWpsPayload.connected === false && noWpsPayload.hasActiveDocument === false && noWpsPayload.appInfo === null, JSON.stringify({ connected: noWpsPayload.connected, hostReachable: noWpsPayload.hostReachable, wpsRunning: noWpsPayload.wpsRunning, hasActiveDocument: noWpsPayload.hasActiveDocument, appInfo: noWpsPayload.appInfo }));
  check('wps_status without WPS never calls getOpen* (no side-effect launch)', !newActions.includes('getOpenWorkbooks') && !newActions.includes('getOpenDocuments') && !newActions.includes('getOpenPresentations') && newActions.includes('ping') && newActions.includes('getAppInfo'), JSON.stringify(newActions));
  writeFileSync(appFile, 'excel', 'utf8');
  writeFileSync(docsFile, '1', 'utf8');
}

child.kill();
await new Promise((resolveWait) => setTimeout(resolveWait, 300));

// ==================== 二、tool-registry JSON 安全附注（in-process 假工具） ====================
// 必须在设置 HOME 之后 require：logger 在 import 时解析日志目录。
const { toolRegistry } = require(resolve('mcp/dist/server/tool-registry.js'));
const { collectToolWarnings, collectToolShortfalls } = require(resolve('mcp/dist/utils/tool-warnings.js'));
// 纯函数 planExecuteMethodCall 的直接断言（不经过宿主；与上面的桥端 echo 互为双保险）。
const { planExecuteMethodCall } = require(resolve('mcp/dist/server/mcp-server.js'));
{
  const saveWord = planExecuteMethodCall({ method: 'save', params: {}, appType: 'wps' });
  check('planExecuteMethodCall: save + wps -> params.appType=word and guard targetAppType=wps', saveWord.ok === true && saveWord.params.appType === 'word' && saveWord.targetAppType === 'wps', JSON.stringify(saveWord));
  const saveExcel = planExecuteMethodCall({ method: 'save', params: {}, appType: 'et' });
  check('planExecuteMethodCall: save + et -> params.appType=excel', saveExcel.ok === true && saveExcel.params.appType === 'excel', JSON.stringify(saveExcel));
  const pdfWpp = planExecuteMethodCall({ method: 'convertToPDF', params: { outputPath: 'x.pdf' }, appType: 'wpp' });
  check('planExecuteMethodCall: convertToPDF + wpp -> params.appType=ppt and targetAppType=wpp', pdfWpp.ok === true && pdfWpp.params.appType === 'ppt' && pdfWpp.targetAppType === 'wpp', JSON.stringify(pdfWpp));
  const fmtWord = planExecuteMethodCall({ method: 'convertFormat', params: {}, appType: 'wps' });
  check('planExecuteMethodCall: convertFormat + wps -> params.appType=word', fmtWord.ok === true && fmtWord.params.appType === 'word', JSON.stringify(fmtWord));
  const explicit = planExecuteMethodCall({ method: 'save', params: { appType: 'excel' }, appType: 'wps' });
  check('planExecuteMethodCall: explicit params.appType wins', explicit.ok === true && explicit.params.appType === 'excel', JSON.stringify(explicit));
  const close = planExecuteMethodCall({ method: 'closeWorkbook', params: { save: false }, appType: 'et' });
  check('planExecuteMethodCall: close* does not inject appType into params but keeps targetAppType for the guard', close.ok === true && JSON.stringify(close.params) === JSON.stringify({ save: false }) && close.targetAppType === 'et', JSON.stringify(close));
  const closeWpp = planExecuteMethodCall({ method: 'closePresentation', params: { save: false }, appType: 'wpp' });
  check('planExecuteMethodCall: closePresentation+wpp keeps the target-injection third arg, no appType param', closeWpp.ok === true && JSON.stringify(closeWpp.params) === JSON.stringify({ save: false }) && closeWpp.targetAppType === 'wpp', JSON.stringify(closeWpp));
  const internal = planExecuteMethodCall({ method: '__shutdown' });
  check('planExecuteMethodCall: __shutdown is rejected', internal.ok === false && /拒绝内部 action/.test(internal.error), internal.ok ? '' : internal.error.slice(0, 70));
  const comName = planExecuteMethodCall({ method: 'Documents.Open' });
  check('planExecuteMethodCall: COM-style method names are rejected', comName.ok === false && /不是合法的桥 action 名/.test(comName.error), comName.ok ? '' : comName.error.slice(0, 70));
  const badApp = planExecuteMethodCall({ method: 'save', params: {}, appType: 'word' });
  check('planExecuteMethodCall: bridge-name appType is rejected for save', badApp.ok === false && /appType 只接受/.test(badApp.error), badApp.ok ? '' : badApp.error.slice(0, 70));
  const badParams = planExecuteMethodCall({ method: 'save', params: ['x'] });
  check('planExecuteMethodCall: non-object params is rejected', badParams.ok === false && /params 必须是键值对对象/.test(badParams.error), badParams.ok ? '' : badParams.error.slice(0, 70));
  const raw = { method: 'save', params: { appType: 'excel' }, appType: 'et' };
  planExecuteMethodCall(raw);
  check('planExecuteMethodCall: caller params object is not mutated', raw.params.appType === 'excel', JSON.stringify(raw.params));
}
const WARN = '字体回读警告 "quoted"\n第二行警告';
const SF = '样式 "Danger" 未生效\n第二行短欠';
let fakeSeq = 0;
const fakeNames = [];
function registerFake(makeResult, notes) {
  const name = 'zz_fixb_json_' + (++fakeSeq);
  fakeNames.push(name);
  toolRegistry.register(
    { name, description: 'test-only fake tool', inputSchema: { type: 'object', properties: {} } },
    async () => {
      for (const w of (notes && notes.warnings) || []) collectToolWarnings(w);
      for (const s of (notes && notes.shortfalls) || []) collectToolShortfalls(s);
      return makeResult();
    }
  );
  return name;
}
async function invokeFake(name) {
  return toolRegistry.callTool({ id: 'test', name, arguments: {} });
}
const textOfResult = (result) => String(((result.content || [])[0] || {}).text || '');
const tryParse = (text) => { try { return JSON.parse(text); } catch { return null; } };

try {
  // 1) 纯文本 + 含引号/换行的 warning：仍按旧文案追加，success 不变。
  {
    const name = registerFake(() => ({ id: '', success: true, content: [{ type: 'text', text: '保存完成' }] }), { warnings: [WARN] });
    const r = await invokeFake(name);
    const t = textOfResult(r);
    check('plain text + quoted/newline warning keeps success=true and appends 注意（1 条', r.success === true && t.startsWith('保存完成') && t.includes('注意（1 条，主操作已完成，但其中某些步骤没有成功）：') && t.includes('- ' + WARN) && !r.error, t.replace(/\n/g, ' | ').slice(0, 110));
  }
  // 2) JSON 对象缺 warning：合并 warnings/notes 字段，JSON 仍可解析。
  {
    const name = registerFake(() => ({ id: '', success: true, content: [{ type: 'text', text: JSON.stringify({ ok: true, data: { value: 1 } }) }] }), { warnings: [WARN] });
    const r = await invokeFake(name);
    const t = textOfResult(r);
    const j = tryParse(t);
    check('JSON object + missing warning is annotated without breaking JSON', r.success === true && j !== null && j.ok === true && j.data.value === 1 && Array.isArray(j.warnings) && j.warnings.includes(WARN), t.slice(0, 120));
    check('JSON annotation keeps the 注意（N 条 wording in notes', j !== null && Array.isArray(j.notes) && j.notes.some((n) => typeof n === 'string' && n.includes('注意（1 条，主操作已完成，但其中某些步骤没有成功）：') && n.includes(WARN)), JSON.stringify(j && j.notes).slice(0, 110));
  }
  // 3) JSON 对象已经带有转义后的 warning：原样返回，不重复、不改写。
  {
    const original = JSON.stringify({ success: true, warnings: [WARN], data: { warnings: [WARN], value: 2 } });
    const name = registerFake(() => ({ id: '', success: true, content: [{ type: 'text', text: original }] }), { warnings: [WARN] });
    const r = await invokeFake(name);
    check('JSON body already carrying a quoted/newline warning is left byte-identical', r.success === true && textOfResult(r) === original && !/注意（/.test(textOfResult(r)), textOfResult(r).slice(0, 100));
  }
  // 4) warning 嵌在 JSON 的普通字符串值里（递归检查所有字符串/数组值）也算已承载。
  {
    const original = JSON.stringify({ result: '日志：' + WARN + '（尾巴）', data: { items: [{ message: 'x' }, WARN] } });
    const name = registerFake(() => ({ id: '', success: true, content: [{ type: 'text', text: original }] }), { warnings: [WARN] });
    const r = await invokeFake(name);
    check('JSON recursive string search recognises a carried warning', r.success === true && textOfResult(r) === original && !/注意（/.test(textOfResult(r)), textOfResult(r).slice(0, 100));
  }
  // 5) JSON 对象缺 shortfall：合并 shortfalls/partial/error/notes 字段，success 改判为 false。
  {
    const name = registerFake(() => ({ id: '', success: true, content: [{ type: 'text', text: JSON.stringify({ ok: true, value: 3 }) }] }), { shortfalls: [SF] });
    const r = await invokeFake(name);
    const t = textOfResult(r);
    const j = tryParse(t);
    check('JSON object + missing shortfall flips success=false/partial and stays valid JSON', r.success === false && r.partial === true && Array.isArray(r.shortfalls) && r.shortfalls[0] === SF && typeof r.error === 'string' && r.error.includes(SF) && j !== null, JSON.stringify({ success: r.success, partial: r.partial, error: String(r.error).slice(0, 50) }));
    check('JSON shortfall annotation adds shortfalls/partial/error/notes fields', j !== null && Array.isArray(j.shortfalls) && j.shortfalls.includes(SF) && j.partial === true && typeof j.error === 'string' && j.error.length > 0 && Array.isArray(j.notes) && j.notes.some((n) => typeof n === 'string' && n.includes('未生效（1 条，其余已生效）：') && n.includes(SF)), t.slice(0, 140));
  }
  // 6) JSON 对象已带 shortfall（含引号/换行的转义形式）：原样透传，只改判结论。
  {
    const original = JSON.stringify({ success: false, partial: true, error: 'orig "err"\nline2', shortfalls: [SF], warnings: [WARN], data: { shortfalls: [SF], warnings: [WARN] } });
    const name = registerFake(() => ({ id: '', success: true, content: [{ type: 'text', text: original }] }), { shortfalls: [SF], warnings: [WARN] });
    const r = await invokeFake(name);
    const j = tryParse(textOfResult(r));
    const restored = j ? { ...j } : null;
    if (restored) { delete restored.errorCode; delete restored.retryable; if (restored.stateUnknown === undefined) delete restored.stateUnknown; }
    check('JSON shortfall+warning body stays valid and only gains model-visible errorCode/retryable fields', r.success === false && r.partial === true && j !== null && j.shortfalls[0] === SF && j.errorCode === 'SHORTFALL' && j.retryable === false && restored && JSON.stringify(restored) === original, textOfResult(r).slice(0, 150));
    check('verbatim shortfall still exposes headline error/shortfalls/partial on the result', typeof r.error === 'string' && /部分未生效/.test(r.error) && r.error.includes(SF) && Array.isArray(r.shortfalls) && r.shortfalls[0] === SF, String(r.error || '').slice(0, 70));
  }
  // 7) JSON 对象自己写着 success:true 但有 shortfall：正文随之翻成 false，避免自相矛盾。
  {
    const name = registerFake(() => ({ id: '', success: true, content: [{ type: 'text', text: JSON.stringify({ success: true, data: { value: 4 } }) }] }), { shortfalls: [SF] });
    const r = await invokeFake(name);
    const j = tryParse(textOfResult(r));
    check('JSON body with success:true is flipped to false when a shortfall is attached', r.success === false && j !== null && j.success === false && j.partial === true && j.data.value === 4, textOfResult(r).slice(0, 100));
  }
  // 8) 纯文本 shortfall：保留旧文案与位置，success 不变量成立。
  {
    const name = registerFake(() => ({ id: '', success: true, content: [{ type: 'text', text: '已写入 3 行' }] }), { shortfalls: [SF] });
    const r = await invokeFake(name);
    const t = textOfResult(r);
    check('plain text shortfall keeps the 未生效（1 条 wording after the model-visible code line and flips success=false', r.success === false && r.partial === true && t === '错误码：SHORTFALL（retryable=false）\n已写入 3 行\n\n未生效（1 条，其余已生效）：\n- ' + SF && typeof r.error === 'string' && r.error.includes(SF), t.replace(/\n/g, ' | ').slice(0, 140));
  }
  // 9) 纯文本已承载 warning：不重复追加。
  {
    const name = registerFake(() => ({ id: '', success: true, content: [{ type: 'text', text: '前缀 ' + WARN + ' 后缀' }] }), { warnings: [WARN] });
    const r = await invokeFake(name);
    check('plain text already carrying the warning is not annotated twice', r.success === true && textOfResult(r) === '前缀 ' + WARN + ' 后缀' && !/注意（/.test(textOfResult(r)), textOfResult(r).replace(/\n/g, ' | ').slice(0, 90));
  }
  // 10) wps_batch 形状的 JSON 信封缺说明：附注合并为 JSON 字段（不追加纯文本）。
  {
    const envelope = JSON.stringify({ count: 1, requested: 1, succeeded: 1, failed: 0, status: 'completed', stopOnError: true, stoppedAt: null, results: [{ index: 0, tool: 'x', success: true, result: 'ok' }] });
    const name = registerFake(() => ({ id: '', success: true, content: [{ type: 'text', text: envelope }] }), { warnings: [WARN] });
    const r = await invokeFake(name);
    const j = tryParse(textOfResult(r));
    check('wps_batch-shaped JSON envelope + missing warning stays parseable and gains warnings/notes', r.success === true && j !== null && j.status === 'completed' && j.results.length === 1 && Array.isArray(j.warnings) && j.warnings.includes(WARN) && Array.isArray(j.notes) && j.notes.some((n) => n.includes('注意（1 条')), textOfResult(r).slice(0, 120));
  }
  {
    const envelope = JSON.stringify({ count: 1, requested: 1, succeeded: 0, failed: 1, status: 'failed', stopOnError: true, stoppedAt: 0, results: [{ index: 0, tool: 'x', success: false, error: 'boom' }] });
    const name = registerFake(() => ({ id: '', success: true, content: [{ type: 'text', text: envelope }] }), { shortfalls: [SF] });
    const r = await invokeFake(name);
    const j = tryParse(textOfResult(r));
    check('wps_batch-shaped JSON envelope + missing shortfall gains shortfalls/partial/error/notes', r.success === false && j !== null && j.status === 'failed' && Array.isArray(j.shortfalls) && j.shortfalls.includes(SF) && j.partial === true && typeof j.error === 'string' && Array.isArray(j.notes) && j.notes.some((n) => n.includes('未生效（1 条')), textOfResult(r).slice(0, 130));
  }
  // 11) JSON 数组/标量：不拼纯文本，包一层保持可解析。
  {
    const name = registerFake(() => ({ id: '', success: true, content: [{ type: 'text', text: JSON.stringify([{ a: 1 }, { a: 2 }]) }] }), { warnings: [WARN] });
    const r = await invokeFake(name);
    const j = tryParse(textOfResult(r));
    check('JSON array + missing warning stays valid JSON (wrapped with data/notes)', r.success === true && j !== null && Array.isArray(j.data) && j.data.length === 2 && Array.isArray(j.warnings) && j.warnings.includes(WARN) && Array.isArray(j.notes), textOfResult(r).slice(0, 110));
  }
} finally {
  for (const name of fakeNames) toolRegistry.unregister(name);
}

// ==================== 收尾 ====================
try { child.kill(); } catch {}
for (const stale of [stubPath, logFile, appFile, docsFile]) { try { rmSync(stale, { force: true }); } catch {} }
if (stderr.trim()) console.log('server stderr tail: ' + stderr.trim().split('\n').slice(-3).join(' | ').slice(0, 240));
const failed = results.filter((r) => !r.ok).length;
console.log(failed === 0 ? 'MCP RUNTIME RULES TESTS OK (' + results.length + ')' : 'MCP RUNTIME RULES TESTS FAILED (' + failed + '/' + results.length + ')');
process.exit(failed === 0 ? 0 : 1);
