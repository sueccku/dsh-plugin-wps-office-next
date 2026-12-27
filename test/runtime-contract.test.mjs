// 2026-12-22 设计评审第 4/6/7 项的运行时契约测试（纯静态 + 桩宿主；**不需要 WPS，不启动真实宿主**）。
//
// 覆盖：
//   A. 纯函数：errorCodeFor/errorMetaFor 映射表、structuredContent 信封（buildResultEnvelope）、
//      capability（resolveCapability / checkCapability / effect 表 / action 最严格映射）、
//      annotationsFor、helpSummary；
//   B. in-process ToolRegistry：能力门在 handler 之前生效、失败 errorCode 兜底、warnings 挂结果、
//      故障注入 timeout→TIMEOUT / shortfall→SHORTFALL；
//   C. 真实 MCP server + 桩宿主：
//      - standard：tools/list annotations（100 个）+ help {tool} annotations、wps_help 默认分页 30/8、
//        摘要 ≤40 且截断带 `…`、{app,query} 可组合、三条目标查询仍达标、wps_status 新字段、
//        wps_batch 每项 code、wps_execute_method/wps_call 各类失败 code、未知工具/参数校验 code；
//      - readonly：read 放行 / write·delete·lifecycle·export 拒绝，wps_call/wps_batch/wps_execute_method 递归裁决；
//      - standard + WPS_OFFICE_DISABLE_EXECUTE_METHOD=1：逃生舱整体禁用（各入口），普通写工具不受影响；
//      - full + 无效 WPS_OFFICE_CAPABILITY：回退 standard 并提示，310 个工具 annotations 全量对齐 effect。
//      （省略号：… 是 U+2026）
//
// 需要 mcp/dist 已编译（lead 统一编译）。Run: node test/runtime-contract.test.mjs
// 本地预验证可用 WPS_TEST_DIST / WPS_TEST_MCP_ENTRY 指向单独的编译输出目录（CI 不设置）。
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { startServer, createReport } from './lib/harness.mjs';

const require = createRequire(import.meta.url);
const DIST = process.env.WPS_TEST_DIST || 'mcp/dist';
const ENTRY = process.env.WPS_TEST_MCP_ENTRY || 'mcp/dist/index.js';
const requireDist = (rel) => require(resolve(DIST, rel));

const ARTIFACTS = resolve('test/.artifacts/runtime-contract');
mkdirSync(ARTIFACTS, { recursive: true });
const home = join(ARTIFACTS, 'home');
const stateDir = join(ARTIFACTS, 'state');
mkdirSync(home, { recursive: true });
mkdirSync(stateDir, { recursive: true });
const stubPath = join(ARTIFACTS, 'stub-host.ps1');

// 桩宿主：只实现本测试需要的协议帧；文案保持 ASCII（PowerShell 5.1 读无 BOM 脚本的编码坑）。
const STUB = `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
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
    $req = $line | ConvertFrom-Json
    $action = [string]$req.action
    $p = $req.params
    if ($action -eq 'ping') { Send $req.id @{ success = $true; data = @{ message = 'pong' } }; continue }
    if ($action -eq 'getAppInfo') { Send $req.id @{ success = $true; data = @{ appType = 'excel'; appName = 'Stub WPS'; version = '12.0'; build = '1'; fileVersion = '12.1.0.28488'; visible = $true; hasSelection = $false } }; continue }
    if ($action -eq 'getOpenWorkbooks') { Send $req.id @{ success = $true; data = @{ workbooks = @(@{ name = 'Book1.xlsx'; sheets = 1; active = $true }); count = 1 } }; continue }
    if ($action -eq 'getOpenPresentations') { Send $req.id @{ success = $true; data = @{ presentations = @(@{ name = 'deck.pptx'; slideCount = 1 }); count = 1 } }; continue }
    if ($action -eq 'getSheetList') { Send $req.id @{ success = $true; data = @{ sheets = @(@{ name = 'Sheet1'; index = 1; active = $true }, @{ name = 'Sheet2'; index = 2; active = $false }); count = 2 } }; continue }
    if ($action -eq 'setRangeData') { Send $req.id @{ success = $true; data = @{ echo = $action; params = $p } }; continue }
    if ($action -eq 'save') { Send $req.id @{ success = $false; error = 'Target is read-only and cannot be written back' }; continue }
    if ($action -eq 'saveAs') { Send $req.id @{ success = $false; error = 'Output target already exists; pass overwrite:true to replace it' }; continue }
    if ($action -eq 'getOpenDocuments') { Send $req.id @{ success = $false; error = 'No WPS application running' }; continue }
    if ($action -eq 'getActiveDocument') { Send $req.id @{ success = $false; error = 'No active document' }; continue }
    if ($action -eq 'getActiveWorkbook') { Send $req.id @{ success = $false; error = 'No active workbook' }; continue }
    if ($action -eq 'getActivePresentation') { Send $req.id @{ success = $false; error = 'No active presentation' }; continue }
    if ($action -eq 'setFont') {
        $sf = 'style "Danger" did not apply'
        Send $req.id @{ success = $false; error = ('partial: ' + $sf); partial = $true; shortfalls = @($sf); warnings = @('font read-back warning "quoted"'); data = @{ fontName = 'Arial' } }
        continue
    }
    if ($action -eq 'replaceRange') {
        if ($null -ne $p -and $p.mismatch) { Send $req.id @{ success = $false; error = 'TARGET_MISMATCH: active target differs from the session binding' }; continue }
        if ($null -ne $p -and $p.slow) { Send $req.id @{ success = $false; error = 'Request timed out after 60000ms; state unknown' }; continue }
        if ($null -ne $p -and $p.boom) { Send $req.id @{ success = $false; error = 'boom-test "quoted"' }; continue }
        Send $req.id @{ success = $true; data = @{ echo = $action; params = $p } }; continue
    }
    Send $req.id @{ success = $false; error = ('Unknown action: ' + $action) }
}
`;
writeFileSync(stubPath, STUB.replace(/\n/g, '\r\n'), 'utf8');

// 子进程与 in-process 模块都把日志/状态指到测试私有目录；故障注入只给 in-process 段的假工具用。
process.env.HOME = home;
process.env.USERPROFILE = home;
process.env.WPS_OFFICE_STATE_DIR = stateDir;
process.env.WPS_OFFICE_FAULT_INJECT = 'zz_runtime_fault:timeout:1;zz_runtime_shortfall:shortfall:1';
// 若外部环境设置了能力开关，in-process 测试前先清掉（各用例显式设置并还原）。
delete process.env.WPS_OFFICE_CAPABILITY;
delete process.env.WPS_OFFICE_DISABLE_EXECUTE_METHOD;

const BASE_ENV = {
  HOME: home,
  USERPROFILE: home,
  WPS_OFFICE_STATE_DIR: stateDir,
  WPS_OFFICE_MUTEX_NAME: 'Local\\dsh-plugin-wps-office-next-runtime-contract-' + process.pid,
  WPS_OFFICE_HOST_SCRIPT: stubPath,
  WPS_OFFICE_TIMEOUT_MS: '15000',
  WPS_OFFICE_STARTUP_TIMEOUT_MS: '20000',
  WPS_OFFICE_TOOLSET: 'standard',
  WPS_OFFICE_CAPABILITY: '',
  WPS_OFFICE_DISABLE_EXECUTE_METHOD: '',
  WPS_OFFICE_FAULT_INJECT: '',
  WPS_OFFICE_OUTPUT_ROOTS: '',
};

const { check, finish, results } = createReport('RUNTIME CONTRACT TESTS');
const j = (v) => JSON.stringify(v);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const flat = (s) => String(s).replace(/\s+/g, ' ').trim();

// ==================== A. 纯函数 ====================
const envelopeMod = requireDist('server/result-envelope.js');
const capabilityMod = requireDist('server/capability.js');
const toolsetMod = requireDist('server/toolset.js');
const annotationsMod = requireDist('spec/annotations.js');
const ops = requireDist('spec/operations.js').operations;
// 完整工具描述的唯一快照（tools/list full 同源）：给摘要/同义词覆盖率断言用（operations 拓扑已不含 summary）。
const specRaw = JSON.parse(readFileSync('spec/tool-definitions.json', 'utf8'));
const specTools = Array.isArray(specRaw) ? specRaw : (specRaw.tools || Object.values(specRaw));
const {
  errorCodeFor,
  errorMetaFor,
  buildResultEnvelope,
  dataFromContent,
  ERROR_CODES,
  ERROR_CODE_RULES,
  ERROR_CODE_META,
  resultErrorCode,
} = envelopeMod;
const {
  resolveCapability,
  currentCapability,
  envFlag,
  checkCapability,
  effectForTool,
  effectForAction,
  stricterEffect,
  TOOL_EFFECTS,
  ACTION_EFFECTS,
  DEFAULT_CAPABILITY,
} = capabilityMod;
const {
  helpSummary,
  compactDescription,
  scoreToolHelpMatchExpanded,
  tokenizeHelpQuery,
  HELP_SCENARIOS,
  HELP_SYNONYMS,
  HELP_SUMMARY_MAX,
  HELP_APP_DEFAULT_LIMIT,
  HELP_QUERY_DEFAULT_LIMIT,
  STANDARD_TOOLS,
  FACADE_TOOLS,
} = toolsetMod;

// ---------- A1. error code 映射 ----------
{
  const required = [
    'OVERWRITE_EXISTS', 'READONLY_TARGET', 'TARGET_MISMATCH', 'APP_NOT_RUNNING', 'NO_ACTIVE_DOCUMENT',
    'NO_ACTIVE_WORKBOOK', 'NO_ACTIVE_PRESENTATION', 'INVALID_PARAMS', 'PARAM_UNKNOWN', 'UNKNOWN_TOOL',
    'TIMEOUT', 'STATE_UNKNOWN', 'LEASE_BUSY', 'HOST_EXITED', 'UNSUPPORTED', 'INTERNAL',
    'CAPABILITY_DENIED', 'EXECUTE_METHOD_DISABLED', 'SHORTFALL', 'OUTPUT_PATH_DENIED',
  ];
  const missing = required.filter((code) => !ERROR_CODES.includes(code));
  check('error code table contains every documented code', missing.length === 0, missing.join(', ') || ERROR_CODES.length + ' codes');
  check('every rule code has retry metadata', ERROR_CODE_RULES.every((rule) => rule.code in ERROR_CODE_META), '');
  check('every meta code is reachable by a rule (or is the INTERNAL fallback)', Object.keys(ERROR_CODE_META).every((code) => code === 'INTERNAL' || ERROR_CODE_RULES.some((rule) => rule.code === code)), '');

  // 样例取自真实文案（桥 Format-WpsErrorText / com-host / 参数校验 / 能力边界 / log-agent 输出根文案）。
  const samples = [
    ['CAPABILITY_DENIED', 'CAPABILITY_DENIED：能力模式 readonly 只放行只读（effect=read）工具；工具 wps_excel_write_range（effect=write）不是只读工具，未执行任何操作。下一步：改用只读工具'],
    ['EXECUTE_METHOD_DISABLED', 'EXECUTE_METHOD_DISABLED：工具 wps_execute_method 已被环境变量 WPS_OFFICE_DISABLE_EXECUTE_METHOD=1 禁用（能力模式：standard），未执行任何操作。'],
    ['SHORTFALL', '部分未生效（动作：wps_word_set_font）样式 "Danger" 未生效下一步：按上面的条目修正参数或前置条件后重试；已经生效的部分见正文。'],
    ['OUTPUT_PATH_DENIED', '输出路径不在 WPS_OFFICE_OUTPUT_ROOTS 允许的根目录内：C:\\tmp\\out\\a.xlsx（允许的根：D:\\out；动作：saveAs）下一步：把输出改到允许根目录下的路径'],
    ['OUTPUT_PATH_DENIED', '启用 WPS_OFFICE_OUTPUT_ROOTS 时输出路径必须是绝对路径：out\\a.xlsx（动作：exportNotes）下一步：把输出路径改成允许根目录下的绝对路径后重试。'],
    ['OUTPUT_PATH_DENIED', 'WPS_OFFICE_OUTPUT_ROOTS 已设置但没有有效的根目录（动作：convertToPDF）。下一步：用分号/逗号分隔的绝对目录路径设置它，或取消该环境变量。'],
    ['OVERWRITE_EXISTS', '目标文件已存在：C:\\tmp\\out.docx（动作：saveAs）下一步：换一个输出路径，或在确认要覆盖后显式传 overwrite:true。'],
    ['OVERWRITE_EXISTS', '目标文件已存在，默认不覆盖: C:\\out\\notes.md。下一步：确认要覆盖时传 overwrite:true 重试；不想覆盖就换一个输出路径。'],
    ['OVERWRITE_EXISTS', 'Output target already exists; pass overwrite:true to replace it'],
    ['READONLY_TARGET', '工作簿『a.xlsx』是以只读方式打开的（open_* 默认 readOnly:true），不能写回原文件（动作：save）。下一步：关闭后用对应 open_* 工具显式传 readOnly:false 重新打开再保存，或用 wps_common_save_as 另存到新路径。'],
    ['READONLY_TARGET', 'Target is read-only and cannot be written back'],
    ['TARGET_MISMATCH', 'TARGET_MISMATCH：当前活动文档是 B.docx，会话锁定目标是 A.docx（动作：replaceRange）下一步：用对应 switch_* 切回目标'],
    ['TARGET_MISMATCH', '当前活动对象与会话锁定目标不一致，已拒绝写入'],
    ['LEASE_BUSY', '检测到另一个 DSH 会话或自动化程序正在控制 WPS：本插件同一时间只允许一个宿主，以免两个会话交叉操作同一个 WPS 实例'],
    ['LEASE_BUSY', 'another COM host is already running'],
    ['HOST_EXITED', 'COM host exited (code=1, signal=null) :: stderr tail'],
    ['HOST_EXITED', 'Tool execution failed: wps_x - COM host is not available'],
    ['HOST_EXITED', 'COM host 启动超时（20000ms）: D:\\dsh\\a\\host\\wps-com-host.ps1'],
    ['TIMEOUT', '操作超时：save 超过 60000ms 未返回。状态未知：WPS 可能正被一个对话框阻塞（例如文档密码框），也可能已经无响应；插件不会自动关闭 WPS'],
    ['TIMEOUT', 'Request timed out after 60000ms; state unknown'],
    ['TIMEOUT', 'Tool execution failed: wps_x - COM host timeout calling save'],
    ['STATE_UNKNOWN', '动作执行后状态未知，请先回读确认'],
    ['STATE_UNKNOWN', 'the action state unknown after crash'],
    ['APP_NOT_RUNNING', 'No WPS application running'],
    ['APP_NOT_RUNNING', '当前没有任何 WPS 应用在运行（动作：getAppInfo）下一步：wps_status 只报告已存在的实例'],
    ['APP_NOT_RUNNING', 'WPS 表格没有在运行（动作：saveAs）下一步：先启动 WPS 表格并打开一个工作簿'],
    ['APP_NOT_RUNNING', 'WPS Excel not running'],
    ['NO_ACTIVE_WORKBOOK', 'No active workbook'],
    ['NO_ACTIVE_WORKBOOK', '当前没有打开的工作簿（动作：getSheetList）下一步：先用 wps_excel_open_workbook'],
    ['NO_ACTIVE_DOCUMENT', 'No active document'],
    ['NO_ACTIVE_DOCUMENT', '当前没有打开的文档（动作：getDocumentText）下一步：先用 wps_word_open_document'],
    ['NO_ACTIVE_PRESENTATION', 'No active presentation'],
    ['NO_ACTIVE_PRESENTATION', 'no presentation is open'],
    ['NO_ACTIVE_PRESENTATION', '当前没有打开的演示文稿（动作：getSlideCount）下一步：先用 wps_ppt_open_presentation'],
    ['PARAM_UNKNOWN', '未知参数: range.unit（动作：wps_word_set_font）可选参数: start / end。是不是想传 unit？下一步：改成上面列出的参数名重试'],
    ['PARAM_UNKNOWN', "unknown parameter(s) for 'setFont': bogus（动作：setFont）下一步：去掉未知参数"],
    ['INVALID_PARAMS', 'Missing required parameter: calls[0].tool'],
    ['INVALID_PARAMS', 'Missing required parameter: data'],
    ['INVALID_PARAMS', '参数 data[0] 的形状不对：需要 array，实际收到 string'],
    ['PARAM_UNKNOWN', '未知参数: range.unit（动作：x）'],
    ['INVALID_PARAMS', '缺少 method 参数：wps_execute_method 需要桥 action 名'],
    ['INVALID_PARAMS', '缺少 tool 参数'],
    ['INVALID_PARAMS', 'calls 不能为空'],
    ['INVALID_PARAMS', '单次批量最多 50 项'],
    ['INVALID_PARAMS', 'method 不是合法的桥 action 名："Documents.Open"。只接受字母开头'],
    ['INVALID_PARAMS', 'appType 只接受 wps（文字）/ et（表格）/ wpp（演示）'],
    ['INVALID_PARAMS', 'params 必须是键值对对象（如 {"range":"A1"}），收到 array。'],
    ['UNKNOWN_TOOL', '未知工具 wps_no_such_tool，请先用 wps_help 查询'],
    ['UNKNOWN_TOOL', 'Unknown tool: wps_no_such_tool'],
    ['UNKNOWN_TOOL', '未找到工具 wps_nope，请先用 wps_help 查询目录'],
    ['UNKNOWN_TOOL', 'Tool not found: wps_nope'],
    ['UNKNOWN_TOOL', 'Unknown action: notARealAction'],
    ['UNSUPPORTED', '不支持的操作'],
    ['UNSUPPORTED', 'wps_execute_method 拒绝内部 action "__env"：__* 是宿主控制通道'],
    ['UNSUPPORTED', '门面工具 wps_call 不能通过 wps_call 调用'],
    ['UNSUPPORTED', 'unsupported PowerShell 7.0'],
    ['INTERNAL', 'boom-test "quoted"'],
    ['INTERNAL', 'Tool execution failed: wps_x - something unexpected'],
    ['INTERNAL', 'Please open a workbook first, then release the lock'],
    ['LEASE_BUSY', 'the host lease is held by another process'],
  ];
  let bad = 0;
  for (const [expected, message] of samples) {
    const got = errorCodeFor(message);
    if (got !== expected) {
      bad++;
      console.log('  MISMATCH expected ' + expected + ' got ' + got + ' for ' + JSON.stringify(message).slice(0, 100));
    }
  }
  check('errorCodeFor maps every sample wording to its code', bad === 0, samples.length + ' samples');
  check('explicit errorCode wins over message mapping', errorCodeFor('Output target already exists', 'OVERWRITE_EXISTS') === 'OVERWRITE_EXISTS' && errorCodeFor('anything', '  CAPABILITY_DENIED  ') === 'CAPABILITY_DENIED', '');
  check('blank explicit errorCode falls back to mapping', errorCodeFor('No active document', '   ') === 'NO_ACTIVE_DOCUMENT', '');
  check('empty / missing message falls back to INTERNAL', errorCodeFor('') === 'INTERNAL' && errorCodeFor(undefined) === 'INTERNAL' && errorCodeFor(null) === 'INTERNAL', '');
  check('JSON bridge body is classified from its error fields', errorCodeFor(JSON.stringify({ success: false, errorType: 'TARGET_MISMATCH', error: 'x' })) === 'TARGET_MISMATCH' && errorCodeFor(JSON.stringify({ success: false, error: 'No active workbook' })) === 'NO_ACTIVE_WORKBOOK', '');
  check('partial shortfall headline beats keywords inside the shortfall items', errorCodeFor('部分未生效（动作：wps_x）目标文件已存在：a；下一步：重试') === 'SHORTFALL', '');

  const retryableTrue = ['TIMEOUT', 'STATE_UNKNOWN', 'LEASE_BUSY', 'HOST_EXITED', 'COM_BUSY'];
  const retryBad = ERROR_CODES.filter((code) => errorMetaFor(code).retryable !== retryableTrue.includes(code));
  check('only TIMEOUT/STATE_UNKNOWN/LEASE_BUSY/HOST_EXITED/COM_BUSY are retryable', retryBad.length === 0, retryBad.join(', '));
  const stateUnknownCodes = ERROR_CODES.filter((code) => errorMetaFor(code).stateUnknown === true);
  check('HOST_EXITED/TIMEOUT/STATE_UNKNOWN set stateUnknown', same(stateUnknownCodes, ['HOST_EXITED', 'TIMEOUT', 'STATE_UNKNOWN']), stateUnknownCodes.join(', '));
  check('unknown custom code is non-retryable without stateUnknown', same(errorMetaFor('SOME_FUTURE_CODE'), { retryable: false }), j(errorMetaFor('SOME_FUTURE_CODE')));
}

// ---------- A2. structuredContent envelope ----------
{
  const JSON_OK = { success: true, content: [{ type: 'text', text: JSON.stringify({ connected: true, tools: [1, 2] }) }] };
  const e1 = buildResultEnvelope(JSON_OK);
  check('envelope(ok): ok=true status=ok, data is the parsed JSON object', e1.ok === true && e1.status === 'ok' && same(e1.data, { connected: true, tools: [1, 2] }), j(e1).slice(0, 100));
  check('envelope(ok): no error/partial/warnings/shortfalls keys', !('error' in e1) && !('partial' in e1) && !('warnings' in e1) && !('shortfalls' in e1), Object.keys(e1).join(','));
  check('buildResultEnvelope does not mutate the source result/content', same(JSON_OK, { success: true, content: [{ type: 'text', text: JSON.stringify({ connected: true, tools: [1, 2] }) }] }), '');

  const plain = buildResultEnvelope({ success: true, content: [{ type: 'text', text: '数据写入成功！' }] });
  check('envelope(plain text ok): ok=true, no data', plain.ok === true && plain.status === 'ok' && !('data' in plain), j(plain));
  const arrRes = buildResultEnvelope({ success: true, content: [{ type: 'text', text: '[{"a":1}]' }] });
  const scalarRes = buildResultEnvelope({ success: true, content: [{ type: 'text', text: '"hello"' }] });
  check('only a JSON object becomes data (arrays/scalars do not)', !('data' in arrRes) && !('data' in scalarRes), j(arrRes) + ' ' + j(scalarRes));
  check('dataFromContent only reads content[0] when it is a JSON object text', same(dataFromContent([{ type: 'text', text: '{"a":1}' }]), { a: 1 }) && dataFromContent([{ type: 'image', data: 'x' }, { type: 'text', text: '{"a":1}' }]) === undefined && dataFromContent([{ type: 'text', text: 'not json' }]) === undefined, '');

  const warn = buildResultEnvelope({ success: true, content: [{ type: 'text', text: 'ok' }], warnings: ['w1', 'w2', ''] });
  check('envelope carries result.warnings (empty strings dropped)', same(warn.warnings, ['w1', 'w2']) && !('error' in warn), j(warn));
  const warnFromData = buildResultEnvelope({ success: true, content: [{ type: 'text', text: JSON.stringify({ success: true, warnings: ['from-body'] }) }] });
  check('envelope falls back to data.warnings when result.warnings is absent', same(warnFromData.warnings, ['from-body']) && same(warnFromData.data, { success: true, warnings: ['from-body'] }), j(warnFromData));

  const overwriteMsg = '目标文件已存在：C:\\out.docx（动作：saveAs）下一步：换一个输出路径，或在确认要覆盖后显式传 overwrite:true。';
  const f1 = buildResultEnvelope({ success: false, error: overwriteMsg, content: [{ type: 'text', text: overwriteMsg }] });
  check('envelope(failed): ok=false status=failed, error has code/message/retryable', f1.ok === false && f1.status === 'failed' && f1.error && f1.error.code === 'OVERWRITE_EXISTS' && f1.error.message === overwriteMsg && f1.error.retryable === false, j(f1).slice(0, 130));
  check('envelope(failed): non-timeout errors omit stateUnknown', !('stateUnknown' in (f1.error || {})), '');
  check('envelope(failed): no data when content is plain text', !('data' in f1), '');

  const s1 = buildResultEnvelope({
    success: false,
    partial: true,
    shortfalls: ['style "Danger" did not apply'],
    error: '部分未生效（动作：wps_word_set_font）style "Danger" did not apply',
    content: [{ type: 'text', text: '部分未生效' }],
  });
  check('envelope(shortfall): status=partial, partial=true, shortfalls carried, code SHORTFALL', s1.ok === false && s1.status === 'partial' && s1.partial === true && same(s1.shortfalls, ['style "Danger" did not apply']) && s1.error.code === 'SHORTFALL' && s1.error.retryable === false, j(s1).slice(0, 140));

  const t1 = buildResultEnvelope({ success: false, error: '操作超时：save 超过 60000ms 未返回。状态未知：WPS 可能正被一个对话框阻塞', content: [{ type: 'text', text: '操作超时：save 超过 60000ms 未返回。状态未知：WPS 可能正被一个对话框阻塞' }] });
  check('envelope(timeout): code TIMEOUT, retryable=true, stateUnknown=true', t1.error.code === 'TIMEOUT' && t1.error.retryable === true && t1.error.stateUnknown === true, j(t1.error));
  const t2 = buildResultEnvelope({ success: false, error: '状态未知：请回读', content: [{ type: 'text', text: '状态未知：请回读' }] });
  check('envelope(state unknown only): code STATE_UNKNOWN, retryable=true, stateUnknown=true', t2.error.code === 'STATE_UNKNOWN' && t2.error.retryable === true && t2.error.stateUnknown === true, j(t2.error));

  const explicit = buildResultEnvelope({ success: false, error: '目标文件已存在', errorCode: 'OUTPUT_PATH_DENIED', content: [{ type: 'text', text: '目标文件已存在' }] });
  check('envelope: explicit errorCode overrides message mapping', explicit.error.code === 'OUTPUT_PATH_DENIED', j(explicit.error));
  const jsonFailText = JSON.stringify({ success: false, error: 'No active workbook', data: { x: 1 } });
  const jf = buildResultEnvelope({ success: false, error: 'No active workbook', content: [{ type: 'text', text: jsonFailText }] });
  check('envelope(failed JSON bridge body): data is the raw JSON object, message/code from error', jf.error.code === 'NO_ACTIVE_WORKBOOK' && jf.error.message === 'No active workbook' && same(jf.data, { success: false, error: 'No active workbook', data: { x: 1 } }), j(jf).slice(0, 150));
  const noError = buildResultEnvelope({ success: false, content: [{ type: 'text', text: '未知故障' }] });
  check('envelope(failed without error field): message falls back to content text, code INTERNAL', noError.error.message === '未知故障' && noError.error.code === 'INTERNAL', j(noError.error));

  check('resultErrorCode: explicit wins, partial => SHORTFALL, failure maps error, success => OK', resultErrorCode({ success: false, errorCode: 'LEASE_BUSY', error: 'No active document', content: [] }) === 'LEASE_BUSY' && resultErrorCode({ success: false, partial: true, error: 'x', content: [] }) === 'SHORTFALL' && resultErrorCode({ success: false, error: 'No active document', content: [] }) === 'NO_ACTIVE_DOCUMENT' && resultErrorCode({ success: true, content: [] }) === 'OK', '');
}

// ---------- A3. capability 纯函数 ----------
{
  const opsByTool = new Map(ops.map((op) => [op.tool, op]));
  const toolCount = opsByTool.size;
  check('operations topology classifies all 310 tools with known effects', toolCount === 310 && ops.every((op) => ['read', 'write', 'delete', 'lifecycle', 'export'].includes(op.effect)) && TOOL_EFFECTS.size === toolCount, toolCount + ' tools, ' + TOOL_EFFECTS.size + ' effects');
  check('sample effect lookups', effectForTool('wps_excel_read_range') === 'read' && effectForTool('wps_excel_write_range') === 'write' && effectForTool('wps_excel_delete_rows') === 'delete' && effectForTool('wps_excel_open_workbook') === 'lifecycle' && effectForTool('wps_ppt_export_pdf') === 'export' && effectForTool('wps_no_such_tool') === undefined, '');
  check('action→effect: getOpenPresentations is read (set_active_target is engine=local), deleteRows=delete, getAppInfo=read, unknown=undefined', effectForAction('getOpenPresentations') === 'read' && effectForAction('deleteRows') === 'delete' && effectForAction('getAppInfo') === 'read' && effectForAction('  saveAs  ') === 'lifecycle' && effectForAction('nopeAction') === undefined && effectForAction('') === undefined, j({ gop: effectForAction('getOpenPresentations'), del: effectForAction('deleteRows'), saveAs: effectForAction('saveAs') }));
  check('action→effect ignores local/opaque ops carrying a bridge action name (export_notes getSlideNotes=export must not pollute; getSlideNotes stays read)', effectForAction('getSlideNotes') === 'read' && effectForTool('wps_ppt_export_notes') === 'export' && effectForTool('wps_ppt_get_slide_notes') === 'read' && effectForAction('getSlideNotes') !== effectForTool('wps_ppt_export_notes'), j({ action: effectForAction('getSlideNotes'), exportNotes: effectForTool('wps_ppt_export_notes') }));
  check('stricterEffect ordering: delete > export > write > lifecycle > read', stricterEffect('read', 'lifecycle') === 'lifecycle' && stricterEffect('lifecycle', 'write') === 'write' && stricterEffect('write', 'export') === 'export' && stricterEffect('export', 'delete') === 'delete' && stricterEffect('delete', 'read') === 'delete', '');
  check('ACTION_EFFECTS built from all mapped actions', ACTION_EFFECTS.size > 250 && ACTION_EFFECTS.get('deleteRows') === 'delete' && ACTION_EFFECTS.get('getOpenPresentations') === 'read', String(ACTION_EFFECTS.size));

  const rEmpty = resolveCapability(undefined);
  const rStandard = resolveCapability('standard');
  const rFull = resolveCapability(' FULL ');
  const rRead = resolveCapability('ReadOnly');
  const rBad = resolveCapability('turbo');
  check('resolveCapability: unset => standard, valid values normalize', rEmpty.mode === 'standard' && rEmpty.invalid === false && rStandard.mode === 'standard' && rFull.mode === 'full' && rRead.mode === 'readonly' && DEFAULT_CAPABILITY === 'standard', j([rEmpty.mode, rFull.mode, rRead.mode]));
  check('resolveCapability: invalid value falls back to standard with a note', rBad.mode === 'standard' && rBad.invalid === true && /WPS_OFFICE_CAPABILITY/.test(rBad.note) && /turbo/.test(rBad.note) && /standard/.test(rBad.note) && rEmpty.note === undefined, rBad.note);
  check('envFlag: 1/true/yes/on (case-insensitive) are truthy, others false', envFlag('1') && envFlag('true') && envFlag('YES') && envFlag(' on ') && !envFlag('0') && !envFlag('false') && !envFlag('') && !envFlag(undefined) && !envFlag('2'), '');
  check('currentCapability reads env (invalid note + disable flag)', (() => { const c = currentCapability({ WPS_OFFICE_CAPABILITY: 'bogus', WPS_OFFICE_DISABLE_EXECUTE_METHOD: '1' }); return c.mode === 'standard' && c.invalid === true && c.disableExecuteMethod === true && typeof c.note === 'string'; })(), '');

  // readonly：逐工具对照 operations effect（facade 单独裁决）。
  const FACADE = new Set(['wps_status', 'wps_help', 'wps_call', 'wps_batch', 'wps_execute_method']);
  const wrongReadonly = [];
  for (const op of ops) {
    if (FACADE.has(op.tool)) continue;
    const expected = op.effect === 'read';
    const decision = checkCapability(op.tool, {}, { mode: 'readonly' });
    if (decision.allowed !== expected) wrongReadonly.push(op.tool + ':' + op.effect + ':' + decision.allowed);
  }
  check('readonly allows exactly the effect=read tools (all non-facade tools scanned)', wrongReadonly.length === 0, wrongReadonly.slice(0, 5).join(', ') || ops.length - FACADE.size + ' tools');
  const writeDenied = checkCapability('wps_excel_write_range', {}, { mode: 'readonly' });
  check('readonly write denial: CAPABILITY_DENIED + mode + tool + effect + next step', writeDenied.allowed === false && writeDenied.code === 'CAPABILITY_DENIED' && /CAPABILITY_DENIED/.test(writeDenied.message) && /readonly/.test(writeDenied.message) && /wps_excel_write_range/.test(writeDenied.message) && /effect=write/.test(writeDenied.message) && /下一步/.test(writeDenied.message), writeDenied.allowed ? '' : writeDenied.message.slice(0, 120));
  const deleteDenied = checkCapability('wps_excel_delete_rows', {}, { mode: 'readonly' });
  check('readonly delete/lifecycle/export denials name the effect', deleteDenied.allowed === false && /effect=delete/.test(deleteDenied.message) && (() => { const d = checkCapability('wps_excel_open_workbook', {}, { mode: 'readonly' }); return d.allowed === false && /effect=lifecycle/.test(d.message); })() && (() => { const d = checkCapability('wps_ppt_export_pdf', {}, { mode: 'readonly' }); return d.allowed === false && /effect=export/.test(d.message); })(), '');
  check('readonly allows read tools and wps_status/wps_help/wps_call/wps_batch outer', checkCapability('wps_excel_read_range', {}, { mode: 'readonly' }).allowed === true && checkCapability('wps_common_get_app_info', {}, { mode: 'readonly' }).allowed === true && ['wps_status', 'wps_help', 'wps_call', 'wps_batch'].every((tool) => checkCapability(tool, { tool: 'wps_excel_write_range', calls: [] }, { mode: 'readonly' }).allowed), '');
  const unknownEffect = checkCapability('zz_unclassified_tool', {}, { mode: 'readonly' });
  check('readonly denies unclassified tools (fail closed) with a clear reason', unknownEffect.allowed === false && unknownEffect.code === 'CAPABILITY_DENIED' && /没有 effect 分类/.test(unknownEffect.message), unknownEffect.allowed ? '' : unknownEffect.message.slice(0, 100));

  // readonly：wps_execute_method 按 action effect；逐 action 对照 ACTION_EFFECTS。
  const wrongActions = [];
  for (const [action, effect] of ACTION_EFFECTS) {
    const decision = checkCapability('wps_execute_method', { method: action }, { mode: 'readonly' });
    if (decision.allowed !== (effect === 'read')) wrongActions.push(action + ':' + effect + ':' + decision.allowed);
  }
  check('readonly wps_execute_method allows only action effect=read (all mapped actions scanned)', wrongActions.length === 0 && [...ACTION_EFFECTS.values()].some((e) => e === 'read') && [...ACTION_EFFECTS.values()].some((e) => e !== 'read'), wrongActions.slice(0, 5).join(', ') || ACTION_EFFECTS.size + ' actions');
  const emRead = checkCapability('wps_execute_method', { method: 'getAppInfo' }, { mode: 'readonly' });
  check('readonly wps_execute_method allows read action getAppInfo / getDocumentText', emRead.allowed === true && checkCapability('wps_execute_method', { method: ' getDocumentText ' }, { mode: 'readonly' }).allowed === true, '');
  const emNotes = checkCapability('wps_execute_method', { method: 'getSlideNotes' }, { mode: 'readonly' });
  check('readonly wps_execute_method allows getSlideNotes (bridge read; export_notes local effect does not taint the action)', emNotes.allowed === true, emNotes.allowed ? '' : emNotes.message.slice(0, 90));
  const emWrite = checkCapability('wps_execute_method', { method: 'save' }, { mode: 'readonly' });
  check('readonly wps_execute_method denies write/lifecycle action with CAPABILITY_DENIED + action + effect', emWrite.allowed === false && emWrite.code === 'CAPABILITY_DENIED' && /CAPABILITY_DENIED/.test(emWrite.message) && /readonly/.test(emWrite.message) && /"save"/.test(emWrite.message) && /effect=lifecycle/.test(emWrite.message) && /下一步/.test(emWrite.message), emWrite.allowed ? '' : emWrite.message.slice(0, 120));
  const emGop = checkCapability('wps_execute_method', { method: 'getOpenPresentations' }, { mode: 'readonly' });
  check('getOpenPresentations is read-only for raw execute_method too (set_active_target itself stays a local write tool)', emGop.allowed === true, emGop.allowed ? '' : emGop.message.slice(0, 110));
  const emUnknown = checkCapability('wps_execute_method', { method: 'notARealAction' }, { mode: 'readonly' });
  const emInternal = checkCapability('wps_execute_method', { method: '__shutdown' }, { mode: 'readonly' });
  const emMissing = checkCapability('wps_execute_method', {}, { mode: 'readonly' });
  check('readonly wps_execute_method denies unknown actions and missing method (fail closed)', emUnknown.allowed === false && emUnknown.code === 'CAPABILITY_DENIED' && /未知 action/.test(emUnknown.message) && /notARealAction/.test(emUnknown.message) && emInternal.allowed === false && /未知 action/.test(emInternal.message) && emMissing.allowed === false && /未提供 method/.test(emMissing.message), [emUnknown, emInternal, emMissing].map((d) => (d.allowed ? 'ALLOWED' : d.message.slice(0, 40))).join(' | '));

  // standard / full 放行；disable 覆盖所有模式。
  const writeStandard = checkCapability('wps_excel_write_range', {}, { mode: 'standard' });
  const writeFull = checkCapability('wps_excel_write_range', {}, { mode: 'full' });
  const delFull = checkCapability('wps_excel_delete_rows', {}, { mode: 'full' });
  check('standard and full allow write/delete tools', writeStandard.allowed === true && writeFull.allowed === true && delFull.allowed === true, '');
  const emStd = checkCapability('wps_execute_method', { method: 'save' }, { mode: 'standard' });
  const emFull = checkCapability('wps_execute_method', { method: '__shutdown' }, { mode: 'full' });
  check('standard/full leave wps_execute_method behaviour unchanged (handler decides)', emStd.allowed === true && emFull.allowed === true, '');
  const disabledStd = checkCapability('wps_execute_method', { method: 'getAppInfo' }, { mode: 'standard', disableExecuteMethod: true });
  const disabledReadonly = checkCapability('wps_execute_method', { method: 'getAppInfo' }, { mode: 'readonly', disableExecuteMethod: true });
  const disabledFull = checkCapability('wps_execute_method', { method: 'save' }, { mode: 'full', disableExecuteMethod: true });
  check('WPS_OFFICE_DISABLE_EXECUTE_METHOD=1 disables wps_execute_method in every mode (even read actions)', [disabledStd, disabledReadonly, disabledFull].every((d) => d.allowed === false && d.code === 'EXECUTE_METHOD_DISABLED' && /EXECUTE_METHOD_DISABLED/.test(d.message) && /WPS_OFFICE_DISABLE_EXECUTE_METHOD=1/.test(d.message) && /下一步/.test(d.message) && /wps_help/.test(d.message)), disabledStd.allowed ? '' : disabledStd.message.slice(0, 110));
  check('disable flag named the current mode in the message', /能力模式：readonly/.test(disabledReadonly.message) && /能力模式：standard/.test(disabledStd.message) && /能力模式：full/.test(disabledFull.message), '');
  const disabledOther = checkCapability('wps_excel_write_range', {}, { mode: 'standard', disableExecuteMethod: true });
  check('disabling wps_execute_method does not restrict any other tool', disabledOther.allowed === true, '');
  check('checkCapability honours env when options omit mode/disable', (() => {
    const env = { WPS_OFFICE_CAPABILITY: 'readonly', WPS_OFFICE_DISABLE_EXECUTE_METHOD: '' };
    const denied = checkCapability('wps_excel_write_range', {}, { env });
    const allowed = checkCapability('wps_excel_write_range', {}, { env: { WPS_OFFICE_CAPABILITY: 'full' } });
    const disabled = checkCapability('wps_execute_method', { method: 'getAppInfo' }, { env: { WPS_OFFICE_CAPABILITY: 'standard', WPS_OFFICE_DISABLE_EXECUTE_METHOD: '1' } });
    return denied.allowed === false && denied.code === 'CAPABILITY_DENIED' && allowed.allowed === true && disabled.allowed === false && disabled.code === 'EXECUTE_METHOD_DISABLED';
  })(), '');
}

// ---------- A4. annotations + helpSummary ----------
{
  const aRead = annotationsMod.annotationsFor('read');
  const aWrite = annotationsMod.annotationsFor('write');
  const aDelete = annotationsMod.annotationsFor('delete');
  const aLife = annotationsMod.annotationsFor('lifecycle');
  const aExport = annotationsMod.annotationsFor('export');
  check('annotationsFor(read) = {readOnlyHint:true,destructiveHint:false}', aRead.readOnlyHint === true && aRead.destructiveHint === false && !('idempotentHint' in aRead) && !('openWorldHint' in aRead), j(aRead));
  check('annotationsFor(delete) = {destructiveHint:true}', aDelete.destructiveHint === true && !('readOnlyHint' in aDelete) && !('idempotentHint' in aDelete) && Object.keys(aDelete).length === 1, j(aDelete));
  check('annotationsFor: write is destructive by default; lifecycle/export are additive; close_* lifecycle is destructive', aWrite.destructiveHint === true && aLife.destructiveHint === false && aExport.destructiveHint === false && same(annotationsMod.annotationsFor('lifecycle', 'wps_excel_close_workbook'), { destructiveHint: true }) && same(annotationsMod.annotationsFor('write', 'wps_ppt_add_slide'), { destructiveHint: false }), j([aWrite, aLife, aExport]));
  check('annotationsFor: generic dispatchers and overwriting writes are destructive', ['wps_call', 'wps_batch', 'wps_execute_method'].every((name) => same(annotationsMod.annotationsFor('write', name), { destructiveHint: true })) && same(annotationsMod.annotationsFor('read', 'wps_status'), { readOnlyHint: true, destructiveHint: false }) && same(annotationsMod.annotationsFor('write', 'wps_excel_write_range'), { destructiveHint: true }), j([annotationsMod.annotationsFor('write', 'wps_call'), annotationsMod.annotationsFor('read', 'wps_help'), annotationsMod.annotationsFor('write', 'wps_excel_write_range')]));

  const long = '查询某个东西的详细说明，第一句话用于用途介绍。' + '第二句补充描述，'.repeat(8);
  const shortText = '短描述。';
  const sumLong = helpSummary(long);
  check('helpSummary: long description is <=40 chars and ends with the ellipsis marker', sumLong.length <= HELP_SUMMARY_MAX && HELP_SUMMARY_MAX === 40 && sumLong.endsWith('…'), j(sumLong) + ' len=' + sumLong.length);
  check('helpSummary: short description is returned unchanged', helpSummary(shortText) === shortText && helpSummary('x'.repeat(40)) === 'x'.repeat(40), '');
  check('helpSummary: every registered tool description yields <=40 chars; long ones end with …', specTools.length === 310 && specTools.every((t) => { const d = flat(t.description || ''); if (!d) return false; const s = helpSummary(d); return s.length <= 40 && (d.length <= 40 ? s === d : s.endsWith('…')); }), specTools.length + ' definitions');
  const keyword = '独特关键词只在正文后半段';
  const longDesc = '开头介绍很短。' + '中间凑字数。'.repeat(10) + keyword + '。';
  const sumKeywords = helpSummary(longDesc);
  check('helpSummary: a keyword beyond the 40-char boundary is not in the summary...', sumKeywords.length <= 40 && !sumKeywords.includes(keyword), j(sumKeywords));
  const tokens = tokenizeHelpQuery(keyword);
  check('...but ranking still scores the full description, not the summary', scoreToolHelpMatchExpanded('wps_example_tool', longDesc, keyword, tokens) > 0 && compactDescription(longDesc, 300).includes(keyword), '');
  const desc600 = '用途说明。' + '补充。'.repeat(190);
  check('compactDescription default keeps descriptions up to 800 chars verbatim (FIXES 135)', desc600.length > 300 && desc600.length <= 800 && compactDescription(desc600) === desc600 && compactDescription(desc600, 300).length <= 300 && compactDescription(desc600, 300).length < desc600.length, 'len=' + desc600.length);
  const addSlideDesc = (specTools.find((t) => t.name === 'wps_ppt_add_slide') || {}).description || '';
  const addSlideFlat = flat(addSlideDesc);
  check('wps_ppt_add_slide default advertised description keeps layout list and write rules (FIXES 134/135)', addSlideFlat.length <= 800 && compactDescription(addSlideDesc) === addSlideFlat && compactDescription(addSlideDesc).includes('titleOnly') && compactDescription(addSlideDesc).includes('title 版式'), 'len=' + addSlideFlat.length);
  check('help defaults: app page 30, query page 8', HELP_APP_DEFAULT_LIMIT === 30 && HELP_QUERY_DEFAULT_LIMIT === 8, '');

  // 场景/同义词结构（工具是否注册、recipe 是否存在、是否直达，在 full server 段用真实 310 工具对照）。
  check('HELP_SCENARIOS entries are structurally complete', HELP_SCENARIOS.length >= 8 && HELP_SCENARIOS.every((s) => Array.isArray(s.keywords) && s.keywords.length > 0 && Array.isArray(s.tools) && s.tools.length > 0 && typeof s.recipe === 'string' && s.recipe.length > 0), HELP_SCENARIOS.length + ' scenarios');
  check('HELP_SCENARIOS recipe files exist on disk', HELP_SCENARIOS.every((s) => existsSync(s.recipe.split('#')[0])), '');
  check('HELP_SCENARIOS primary (first) tool is advertised for direct calls', HELP_SCENARIOS.every((s) => new Set([...STANDARD_TOOLS, ...FACADE_TOOLS]).has(s.tools[0])), HELP_SCENARIOS.filter((s) => !new Set([...STANDARD_TOOLS, ...FACADE_TOOLS]).has(s.tools[0])).map((s) => s.tools[0]).join(', ') || 'all direct');
  const synKeys = Object.keys(HELP_SYNONYMS);
  check('HELP_SYNONYMS entries are complete: non-empty, lowercase, include the key itself', synKeys.length >= 20 && synKeys.every((key) => { const arr = HELP_SYNONYMS[key]; const exp = toolsetMod.expandHelpQuery(key); return Array.isArray(arr) && arr.length > 0 && arr.every((t) => typeof t === 'string' && t.length > 0 && t === t.toLowerCase().trim()) && exp[0] === key.toLowerCase() && arr.every((t) => exp.includes(t)); }), synKeys.length + ' keys');
  const uncoveredSynonyms = synKeys.filter((key) => !specTools.some((t) => scoreToolHelpMatchExpanded(t.name, t.description || '', key, tokenizeHelpQuery(key)) > 0));
  check('every HELP_SYNONYMS key still hits at least one tool (full description + name)', uncoveredSynonyms.length === 0, uncoveredSynonyms.join(', ') || synKeys.length + ' keys covered');
}

// ==================== B. in-process ToolRegistry ====================
const registryMod = requireDist('server/tool-registry.js');
const { toolRegistry } = registryMod;
const { collectToolWarnings } = requireDist('utils/tool-warnings.js');
{
  let calls = 0;
  const fakeSeq = [];
  const registerFake = (name, handler, properties) => {
    toolRegistry.register(
      { name, description: 'test-only fake', inputSchema: { type: 'object', properties: properties || {} } },
      handler
    );
    fakeSeq.push(name);
  };
  // 用真实工具名验证能力门按 operations effect 裁决（handler 是假的，不会碰 WPS）。
  registerFake('wps_excel_write_range', async () => { calls++; return { id: '', success: true, content: [{ type: 'text', text: 'fake write ok' }] }; }, { range: { type: 'string' }, data: { type: 'array' } });
  registerFake('wps_execute_method', async (args) => { calls++; return { id: '', success: true, content: [{ type: 'text', text: JSON.stringify({ success: true, method: args.method }) }] }; }, { method: { type: 'string' }, params: { type: 'object' }, appType: { type: 'string' } });
  registerFake('zz_runtime_plain_fail', async () => ({ id: '', success: false, content: [{ type: 'text', text: 'No active document' }], error: 'No active document' }), {});
  registerFake('zz_runtime_boom', async () => ({ id: '', success: false, content: [{ type: 'text', text: 'boom-test' }], error: 'something unexpected happened' }), {});
  registerFake('zz_runtime_warn', async () => { collectToolWarnings('W1'); return { id: '', success: true, content: [{ type: 'text', text: 'ok' }] }; }, {});
  registerFake('zz_runtime_fault', async () => { calls++; return { id: '', success: true, content: [{ type: 'text', text: 'should not matter' }] }; }, {});
  registerFake('zz_runtime_shortfall', async () => { calls++; return { id: '', success: true, content: [{ type: 'text', text: 'should not run' }] }; }, {});
  const call = (name, args) => toolRegistry.callTool({ id: 'test', name, arguments: args || {} });
  const withEnv = async (patch, fn) => {
    const saved = {};
    for (const key of Object.keys(patch)) { saved[key] = process.env[key]; if (patch[key] === undefined) delete process.env[key]; else process.env[key] = patch[key]; }
    try { return await fn(); } finally { for (const key of Object.keys(saved)) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; } }
  };
  try {
    // 默认（无能力 env）= standard：写工具与逃生舱照常进 handler。
    {
      calls = 0;
      const okWrite = await call('wps_excel_write_range', { range: 'A1', data: [['x']] });
      const okEm = await call('wps_execute_method', { method: 'save', params: {} });
      check('in-process registry: default mode lets write + execute_method reach handlers', okWrite.success === true && okEm.success === true && calls === 2, 'calls=' + calls);
    }
    // readonly：写工具/写 action 在 handler 之前被拦（handler 不执行）。
    await withEnv({ WPS_OFFICE_CAPABILITY: 'readonly' }, async () => {
      calls = 0;
      const deniedWrite = await call('wps_excel_write_range', { range: 'A1', data: [['x']] });
      const deniedEm = await call('wps_execute_method', { method: 'save', params: {} });
      const allowedEm = await call('wps_execute_method', { method: 'getAppInfo', params: {} });
      check('in-process readonly: write tool denied before handler (no handler call)', deniedWrite.success === false && deniedWrite.errorCode === 'CAPABILITY_DENIED' && /CAPABILITY_DENIED/.test(String(deniedWrite.error)) && calls === 1, 'handlerCalls=' + calls);
      check('in-process readonly: execute_method write action denied before handler', deniedEm.success === false && deniedEm.errorCode === 'CAPABILITY_DENIED' && /"save"/.test(String(deniedEm.error)) && calls === 1, 'handlerCalls=' + calls);
      check('in-process readonly: execute_method read action still reaches the handler (only invocation)', allowedEm.success === true && calls === 1, 'handlerCalls=' + calls);
    });
    // disable execute method：任何模式都拦；普通写工具不受影响。
    await withEnv({ WPS_OFFICE_CAPABILITY: 'standard', WPS_OFFICE_DISABLE_EXECUTE_METHOD: '1' }, async () => {
      calls = 0;
      const deniedEm = await call('wps_execute_method', { method: 'getAppInfo', params: {} });
      const okWrite = await call('wps_excel_write_range', { range: 'A1', data: [['x']] });
      check('in-process disable_execute_method: denied with EXECUTE_METHOD_DISABLED, other tools unaffected', deniedEm.success === false && deniedEm.errorCode === 'EXECUTE_METHOD_DISABLED' && /WPS_OFFICE_DISABLE_EXECUTE_METHOD/.test(String(deniedEm.error)) && okWrite.success === true && calls === 1, 'handlerCalls=' + calls);
    });
    // 失败 errorCode 兜底。
    {
      const pf = await call('zz_runtime_plain_fail', {});
      const bm = await call('zz_runtime_boom', {});
      check('registry finalizes errorCode: unknown-failure text => INTERNAL; known plain message => mapped code', pf.success === false && pf.errorCode === 'NO_ACTIVE_DOCUMENT' && bm.success === false && bm.errorCode === 'INTERNAL', j({ pf: pf.errorCode, bm: bm.errorCode }));
      const w = await call('zz_runtime_warn', {});
      check('registry attaches collected warnings to result.warnings (content still annotated)', w.success === true && same(w.warnings, ['W1']) && String(w.content[0].text).includes('W1'), j(w.warnings));
      const tm = await call('zz_runtime_fault', {});
      const sf = await call('zz_runtime_shortfall', {});
      check('fault injection: timeout => success=false errorCode TIMEOUT (state unknown wording), shortfall => partial + SHORTFALL', tm.success === false && tm.errorCode === 'TIMEOUT' && /状态未知/.test(String(tm.error)) && sf.success === false && sf.partial === true && sf.errorCode === 'SHORTFALL' && Array.isArray(sf.shortfalls) && sf.shortfalls.length === 1, j({ tm: tm.errorCode, sf: sf.errorCode }));
      const envTm = buildResultEnvelope(tm);
      check('envelope over registry timeout result: TIMEOUT, retryable, stateUnknown', envTm.ok === false && envTm.status === 'failed' && envTm.error.code === 'TIMEOUT' && envTm.error.retryable === true && envTm.error.stateUnknown === true, j(envTm.error));
    }
  } finally {
    for (const name of fakeSeq) toolRegistry.unregister(name);
    delete process.env.WPS_OFFICE_CAPABILITY;
    delete process.env.WPS_OFFICE_DISABLE_EXECUTE_METHOD;
  }
}

// ==================== C. 真实 MCP server（桩宿主） ====================
const srv = { current: null };
async function openServer(env, firstCall = ['wps_help', {}]) {
  const server = startServer({ entry: ENTRY, clientName: 'runtime-contract', env: { ...BASE_ENV, ...env } });
  srv.current = server;
  await server.call(firstCall[0], firstCall[1]); // 等 initialize + notifications/initialized 完成
  return server;
}
const resultOf = (res) => (res && res.result) || {};
const textOf = (res) => String((resultOf(res).content && resultOf(res).content[0] && resultOf(res).content[0].text) || '');
const isErr = (res) => resultOf(res).isError === true;
const sc = (res) => resultOf(res).structuredContent;
const payloadOf = (res) => { try { return JSON.parse(textOf(res)); } catch { return null; } };
const isEnvelope = (env) => !!env && typeof env.ok === 'boolean' && ['ok', 'partial', 'failed'].includes(env.status);

// ---------- C1. standard（默认；显式 WPS_OFFICE_CAPABILITY=standard） ----------
{
  const s = await openServer({ WPS_OFFICE_CAPABILITY: 'standard' });
  const { call, req } = s;

  // --- tools/list：annotations 与 effect 全量对照 ---
  const listed = await req('tools/list', {});
  const tools = (listed.result && listed.result.tools) || [];
  const byName = new Map(tools.map((t) => [t.name, t]));
  check('standard tools/list still has 100 advertised tools', tools.length === 100, String(tools.length));
  const opEffect = new Map(ops.map((op) => [op.tool, op.effect]));
  // 与 gen-tool-surface 同源：annotationsFor(effect, toolName)；通用派发器即使 effect=write 也是 destructiveHint:true。
  const expectedAnn = (name) => annotationsMod.annotationsFor(opEffect.get(name), name);
  const missingAnn = tools.filter((t) => !t.annotations).map((t) => t.name);
  const wrongAnn = tools.filter((t) => t.annotations && !same(t.annotations, expectedAnn(t.name))).map((t) => t.name + ':' + j(t.annotations));
  check('every advertised tool carries annotations', missingAnn.length === 0, missingAnn.slice(0, 5).join(', ') || tools.length + ' tools');
  check('advertised annotations match the effect ledger (read/delete/others)', wrongAnn.length === 0, wrongAnn.slice(0, 5).join(', ') || '');
  check('annotations use only the compact helper keys (no idempotentHint/openWorldHint)', tools.every((t) => t.annotations && Object.keys(t.annotations).every((k) => k === 'readOnlyHint' || k === 'destructiveHint')), '');
  check('specific annotations: read_range readOnly, write_range destructive, delete_rows destructive, add_slide additive', same((byName.get('wps_excel_read_range') || {}).annotations, { readOnlyHint: true, destructiveHint: false }) && same((byName.get('wps_excel_write_range') || {}).annotations, { destructiveHint: true }) && same((byName.get('wps_excel_delete_rows') || {}).annotations, { destructiveHint: true }) && same((byName.get('wps_ppt_add_slide') || {}).annotations, { destructiveHint: false }), j([(byName.get('wps_excel_read_range') || {}).annotations, (byName.get('wps_excel_write_range') || {}).annotations, (byName.get('wps_excel_delete_rows') || {}).annotations]));
  check('advertised generic dispatchers are marked destructive (wps_call/wps_batch; wps_help is readOnly)', same((byName.get('wps_call') || {}).annotations, { destructiveHint: true }) && same((byName.get('wps_batch') || {}).annotations, { destructiveHint: true }) && same((byName.get('wps_help') || {}).annotations, { readOnlyHint: true, destructiveHint: false }) && same((byName.get('wps_status') || {}).annotations, { readOnlyHint: true, destructiveHint: false }), j([(byName.get('wps_call') || {}).annotations, (byName.get('wps_batch') || {}).annotations, (byName.get('wps_help') || {}).annotations]));
  const bytes = Buffer.byteLength(JSON.stringify(tools), 'utf8');
  check('standard tools/list stays within the 120,000-byte budget with annotations', bytes <= 120000, bytes + ' B');

  // --- help overview ---
  const overviewRes = await call('wps_help', {});
  const overview = payloadOf(overviewRes);
  check('help overview: toolset/capability/groups/total/advertised/hidden', overview && overview.toolset === 'standard' && overview.capability === 'standard' && overview.total === 310 && overview.advertised === 100 && overview.hidden === 210 && overview.groups && overview.groups.excel === 132 && overview.groups.word === 75 && overview.groups.ppt === 89, j(overview && { toolset: overview.toolset, capability: overview.capability, total: overview.total, groups: overview.groups }));
  check('help overview usage explains defaults, combination, direct vs wps_call', typeof overview.usage === 'string' && /默认每页 30 条/.test(overview.usage) && /默认前 8 条/.test(overview.usage) && /可组合/.test(overview.usage) && /已广告工具直接调用/.test(overview.usage) && /wps_call/.test(overview.usage), String(overview.usage).slice(0, 80));
  check('help overview envelope: ok + data is the JSON payload', (() => { const env = sc(overviewRes); return isEnvelope(env) && env.ok === true && env.status === 'ok' && same(env.data, overview) && !('error' in env); })(), '');

  // --- help {app}: default page 30 ---
  const excel = payloadOf(await call('wps_help', { app: 'excel' }));
  check('help app:excel defaults to 30 per page with total/returned/nextOffset', excel && excel.limit === 30 && excel.returned === 30 && excel.shown === 30 && excel.tools.length === 30 && excel.matched === excel.total && excel.total > 30 && excel.truncated === true && excel.nextOffset === 30 && excel.apps && excel.apps.excel === 30, j(excel && { limit: excel.limit, returned: excel.returned, total: excel.total, truncated: excel.truncated, nextOffset: excel.nextOffset }));
  check('help app:excel page is a pure directory: every row has name/app/advertised/description', excel.tools.every((t) => typeof t.name === 'string' && t.app === 'excel' && typeof t.advertised === 'boolean' && typeof t.description === 'string'), '');
  check('help app listing puts advertised tools before hidden ones', (() => { const firstHidden = excel.tools.findIndex((t) => !t.advertised); return excel.tools[0].advertised === true && (firstHidden < 0 || excel.tools.slice(firstHidden).every((t) => !t.advertised)); })(), excel.tools.map((t) => (t.advertised ? 'A' : 'h')).join(''));
  check('help page hint explains how to get the remaining rows', typeof excel.hint === 'string' && /还有 \d+ 条未显示/.test(excel.hint) && /offset=30/.test(excel.hint) && /limit/.test(excel.hint), String(excel.hint || '').slice(0, 80));
  // 摘要 ≤40 字；截断必带 …；未截断必须等于完整描述（按摘要规则）；匹配/排序用完整描述。
  {
    const bad = [];
    for (const row of excel.tools) {
      const full = payloadOf(await call('wps_help', { tool: row.name }));
      const fullFlat = flat(full && full.description || '');
      const okLen = row.description.length <= 40;
      const okMark = fullFlat.length > 40 ? row.description.endsWith('…') : row.description === fullFlat;
      if (!okLen || !okMark) bad.push(row.name + ':' + row.description.length + ':' + j(row.description));
    }
    check('help summaries are <=40 chars; long descriptions end with …, short ones equal the full text', bad.length === 0, bad.slice(0, 3).join(' | ') || excel.tools.length + ' summaries checked against full definitions');
  }
  const page2 = payloadOf(await call('wps_help', { app: 'excel', offset: 30 }));
  check('help app offset continues without overlap', page2 && page2.offset === 30 && page2.returned === 30 && page2.nextOffset === 60 && page2.tools[0].name !== excel.tools[0].name && page2.tools.every((t) => !excel.tools.some((x) => x.name === t.name)), page2 && page2.tools[0] && page2.tools[0].name);
  const tiny = payloadOf(await call('wps_help', { app: 'excel', limit: 5 }));
  check('help app explicit limit overrides the default', tiny && tiny.limit === 5 && tiny.returned === 5 && tiny.nextOffset === 5 && tiny.truncated === true, j(tiny && { limit: tiny.limit, returned: tiny.returned, nextOffset: tiny.nextOffset }));
  const builtin = payloadOf(await call('wps_help', { app: 'builtin' }));
  check('help app:builtin lists all 5 facade/escape-hatch tools, execute_method hidden & last', builtin && builtin.matched === 5 && builtin.returned === 5 && builtin.limit === 30 && builtin.truncated === false && builtin.nextOffset === null && builtin.tools.length === 5 && builtin.tools[4].name === 'wps_execute_method' && builtin.tools[4].advertised === false && builtin.tools.slice(0, 4).every((t) => t.advertised === true), j(builtin && builtin.tools.map((t) => t.name)));
  const convert = payloadOf(await call('wps_help', { app: 'convert' }));
  check('help app:convert lists the 2 convert tools with page metadata', convert && convert.matched === 2 && convert.returned === 2 && convert.limit === 30 && convert.truncated === false && convert.nextOffset === null && convert.tools.every((t) => /^wps_convert_/.test(t.name)), '');
  const badApp = payloadOf(await call('wps_help', { app: 'no_such_app' }));
  check('help unknown app returns empty + hint (not 200 items)', badApp && badApp.matched === 0 && badApp.returned === 0 && Array.isArray(badApp.tools) && badApp.tools.length === 0 && typeof badApp.hint === 'string' && /excel \/ word \/ ppt/.test(badApp.hint), j(badApp && { matched: badApp.matched, hint: String(badApp.hint).slice(0, 40) }));

  // --- help {query}: default 8 ---
  const save = payloadOf(await call('wps_help', { query: '保存' }));
  const saveNames = (save.tools || []).map((t) => t.name);
  check('help query defaults to 8 results with matched/total/truncated/nextOffset', save && save.limit === 8 && save.returned === save.tools.length && save.returned <= 8 && save.matched === save.total && save.matched >= save.returned && save.truncated === (save.matched > save.returned) && save.nextOffset === (save.truncated ? save.returned : null), j(save && { matched: save.matched, returned: save.returned, truncated: save.truncated, nextOffset: save.nextOffset }));
  check('help query rows carry advertised flag and <=40-char summaries', save.tools.every((t) => typeof t.advertised === 'boolean' && t.description.length <= 40), '');
  check('help query "保存" still puts wps_common_save in the top 3 and save_as near the top', saveNames.slice(0, 3).includes('wps_common_save') && saveNames.slice(0, 3).includes('wps_common_save_as') && !saveNames.slice(0, 2).includes('wps_excel_import_csv'), saveNames.slice(0, 5).join(', '));
  const save20 = payloadOf(await call('wps_help', { query: '保存', limit: 20 }));
  check('help query explicit limit can enlarge the page (limit 20; still consistent metadata)', save20 && save20.limit === 20 && save20.returned === Math.min(20, save.matched) && save20.returned > save.returned === (save.matched > 8) && save20.truncated === (save.matched > 20) && save20.nextOffset === (save20.truncated ? 20 : null), j(save20 && { limit: save20.limit, returned: save20.returned, truncated: save20.truncated, nextOffset: save20.nextOffset }));
  const savePage2 = payloadOf(await call('wps_help', { query: '保存', offset: 8 }));
  check('help query offset pages through the ranking without duplicates', savePage2 && savePage2.offset === 8 && savePage2.returned === Math.min(8, Math.max(0, save.matched - 8)) && savePage2.tools.every((t) => !saveNames.includes(t.name)), j(savePage2 && savePage2.tools.map((t) => t.name)));
  const compare = payloadOf(await call('wps_help', { query: '文档比较' }));
  const compareNames = (compare.tools || []).map((t) => t.name);
  check('help query "文档比较" still ranks wps_word_compare_documents first (and top 3)', compareNames[0] === 'wps_word_compare_documents' && compareNames.slice(0, 3).includes('wps_word_compare_documents') && new Set(compareNames).size === compareNames.length, compareNames.slice(0, 5).join(', '));
  check('help query "文档比较" still includes the scenario hint', Array.isArray(compare.scenarios) && j(compare.scenarios).includes('wps_word_compare_documents'), j(compare.scenarios).slice(0, 80));
  const protect = payloadOf(await call('wps_help', { query: '限制编辑' }));
  const protectNames = (protect.tools || []).map((t) => t.name);
  check('help query "限制编辑" still puts wps_word_protect in the top 3', protectNames.slice(0, 3).includes('wps_word_protect'), protectNames.slice(0, 5).join(', '));
  const closeQ = ((payloadOf(await call('wps_help', { query: 'close workbook 关闭' })) || {}).tools || []).map((t) => t.name);
  const newQ = ((payloadOf(await call('wps_help', { query: '新建 文档 create new' })) || {}).tools || []).map((t) => t.name);
  const closeZh = ((payloadOf(await call('wps_help', { query: '关闭工作簿' })) || {}).tools || []).map((t) => t.name);
  const exactQ = ((payloadOf(await call('wps_help', { query: 'wps_word_create_document' })) || {}).tools || []).map((t) => t.name);
  const chartQ = payloadOf(await call('wps_help', { query: 'chart' }));
  check('help existing queries still hit (close workbook / 新建文档 / 关闭工作簿 / exact name / chart)', closeQ.includes('wps_excel_close_workbook') && newQ.includes('wps_word_create_document') && closeZh.includes('wps_excel_close_workbook') && exactQ[0] === 'wps_word_create_document' && chartQ.matched > 0 && chartQ.tools.some((t) => /chart/.test(t.name)), [closeQ.slice(0, 2), newQ.slice(0, 2), exactQ[0]].join(' | '));
  const none = payloadOf(await call('wps_help', { query: 'zzqqxyznope' }));
  check('help unmatched query: matched/total/returned 0, limit 8, truncated false, nextOffset null, hint + scenarios array', none && none.matched === 0 && none.total === 0 && none.returned === 0 && none.limit === 8 && none.offset === 0 && none.truncated === false && none.nextOffset === null && Array.isArray(none.tools) && none.tools.length === 0 && typeof none.hint === 'string' && Array.isArray(none.scenarios), j(none && { matched: none.matched, limit: none.limit, hint: String(none.hint).slice(0, 30) }));

  // --- help {app, query} combination ---
  const wordTable = payloadOf(await call('wps_help', { app: 'word', query: '表格' }));
  const allTable = payloadOf(await call('wps_help', { query: '表格', limit: 500 }));
  const wordOnlyInAll = (allTable.tools || []).filter((t) => t.app === 'word').map((t) => t.name);
  check('help {app,query} combines: only that app, same count as the app-filtered slice of the global search', wordTable && wordTable.limit === 8 && wordTable.tools.every((t) => t.app === 'word') && wordTable.matched === wordOnlyInAll.length && same(wordTable.tools.map((t) => t.name), wordOnlyInAll.slice(0, 8)), j({ wordMatched: wordTable && wordTable.matched, expected: wordOnlyInAll.length, limit: wordTable && wordTable.limit }));
  check('help {app,query} row order equals the global ranking filtered to the app', same(wordTable.tools.map((t) => t.name), wordOnlyInAll.slice(0, wordTable.returned)), (wordTable.tools || []).map((t) => t.name).slice(0, 3).join(', '));

  // --- help {tool}: full definition + annotations ---
  const helpTool = async (name) => payloadOf(await call('wps_help', { tool: name }));
  const hs = await helpTool('wps_status');
  check('help {tool:"wps_status"} returns full description + schema + annotations (effect=read => readOnlyHint)', hs && hs.name === 'wps_status' && typeof hs.description === 'string' && hs.description.length > 200 && /targetBindings/.test(hs.description) && /已打开应用的体检/.test(hs.description) && hs.inputSchema && hs.inputSchema.type === 'object' && same(hs.annotations, { readOnlyHint: true, destructiveHint: false }), j(hs && { len: hs.description && hs.description.length, annotations: hs.annotations, schema: hs.inputSchema && hs.inputSchema.type }));
  {
    const a = await helpTool('wps_excel_read_range');
    const b = await helpTool('wps_excel_delete_rows');
    const c = await helpTool('wps_execute_method');
    check('help {tool} annotations match tools/list & effect (read/delete; execute_method dispatcher is destructive)', !!a && same(a.annotations, { readOnlyHint: true, destructiveHint: false }) && !!b && same(b.annotations, { destructiveHint: true }) && !!c && same(c.annotations, { destructiveHint: true }) && same(a.annotations, byName.get('wps_excel_read_range').annotations), j({ read: a && a.annotations, del: b && b.annotations, em: c && c.annotations }));
  }
  {
    const hsFull = await helpTool('wps_status');
    const listDesc = (byName.get('wps_status') || {}).description || '';
    check('help {tool} returns the full description and tools/list keeps it verbatim up to the 800-char default (wps_status)', hsFull && flat(hsFull.description) === listDesc && hsFull.description.includes('targetBindings') && hsFull.description.length > 200 && listDesc.length > 200, 'help=' + (hsFull && hsFull.description.length) + ' list=' + listDesc.length);
    // 找第一页里被截断的一行：目录摘要 ≤40 且带 …，而 help {tool} 给的是完整描述（>40）。
    const truncatedRow = (excel.tools || []).find((t) => t.description.endsWith('…'));
    const fullTruncated = truncatedRow ? await helpTool(truncatedRow.name) : null;
    check('directory row summary is <=40 chars with … while help {tool} keeps the full >40-char text', !!truncatedRow && !!fullTruncated && truncatedRow.description.length <= 40 && flat(fullTruncated.description).length > 40 && flat(fullTruncated.description).startsWith(truncatedRow.description.slice(0, 4)), j({ row: truncatedRow && truncatedRow.name, summary: truncatedRow && truncatedRow.description, fullLen: fullTruncated && flat(fullTruncated.description).length }));
  }
  const missingTool = await call('wps_help', { tool: 'wps_no_such_tool' });
  check('help {tool:unknown} fails with UNKNOWN_TOOL + old text', isErr(missingTool) && /未找到工具 wps_no_such_tool/.test(textOf(missingTool)) && sc(missingTool).error.code === 'UNKNOWN_TOOL' && sc(missingTool).ok === false, textOf(missingTool).slice(0, 60));

  // --- wps_status standard ---
  const statusRes = await call('wps_status', {});
  const status = payloadOf(statusRes);
  const statusEnv = sc(statusRes);
  check('wps_status keeps existing compatibility fields', status && status.connected === true && status.hostReachable === true && status.wpsRunning === true && status.hasActiveDocument === true && status.appInfo && status.appInfo.appType === 'excel' && status.toolset === 'standard' && status.advertisedTools === 100 && status.registeredTools === 310 && status.hiddenTools === 210 && typeof status.latencyMs === 'number', j(status && { connected: status.connected, advertisedTools: status.advertisedTools }));
  check('wps_status adds targetBindings={} (default), capability, executeMethodDisabled; no capabilityNote when valid', status && same(status.targetBindings, {}) && status.capability === 'standard' && status.executeMethodDisabled === false && !('capabilityNote' in status), j(status && { targetBindings: status.targetBindings, capability: status.capability, executeMethodDisabled: status.executeMethodDisabled }));
  check('wps_status envelope: ok + data mirrors the JSON body', isEnvelope(statusEnv) && statusEnv.ok === true && statusEnv.status === 'ok' && same(statusEnv.data, status) && !('error' in statusEnv) && !('warnings' in statusEnv) && !('shortfalls' in statusEnv), '');

  // 目标绑定显示（target agent 的 getTargetBindings 就绪后才断言；未就绪明确打印 SKIP，交 lead 确认）。
  const wpsClientMod = requireDist('client/wps-client.js');
  if (typeof wpsClientMod.getTargetBindings === 'function') {
    const lockRes = await call('wps_call', { tool: 'wps_ppt_set_active_target', args: { name: 'deck.pptx' } });
    const locked = payloadOf(await call('wps_status', {}));
    check('wps_ppt_set_active_target locks deck.pptx; wps_status.targetBindings shows the ppt binding', !isErr(lockRes) && locked && locked.targetBindings && locked.targetBindings.ppt === 'deck.pptx', j(locked && locked.targetBindings) + ' lock=' + textOf(lockRes).slice(0, 50));
    const clearRes = await call('wps_call', { tool: 'wps_ppt_set_active_target', args: { clear: true } });
    const cleared = payloadOf(await call('wps_status', {}));
    check('clearing the target lock empties targetBindings again', !isErr(clearRes) && cleared && cleared.targetBindings && Object.keys(cleared.targetBindings).length === 0, j(cleared && cleared.targetBindings));
  } else {
    console.log('SKIP wps_status.targetBindings binding display: client/wps-client has no getTargetBindings export yet (target agent pending)');
  }

  // --- 成功调用：content 仍是文本，envelope.data 只给 JSON 对象 ---
  const writeOk = await call('wps_call', { tool: 'wps_excel_write_range', args: { range: 'A1', data: [['x', 'y']] } });
  check('standard allows a normal write tool through wps_call', !isErr(writeOk) && /数据写入成功/.test(textOf(writeOk)), textOf(writeOk).slice(0, 40));
  check('plain-text success keeps content unchanged and has no envelope data', (() => { const env = sc(writeOk); return isEnvelope(env) && env.ok === true && env.status === 'ok' && !('data' in env) && !('error' in env) && textOf(writeOk).startsWith('数据写入成功'); })(), '');
  const readOk = await call('wps_excel_get_sheet_list', {});
  check('standard allows a read tool directly; result text still lists sheets', !isErr(readOk) && /Sheet1/.test(textOf(readOk)) && sc(readOk).ok === true, textOf(readOk).slice(0, 50).replace(/\n/g, ' '));

  // --- wps_call 失败/错误码 ---
  const callUnknown = await call('wps_call', { tool: 'wps_no_such_tool', args: {} });
  check('wps_call unknown tool: isError + model-visible code line + text 未知工具 + envelope UNKNOWN_TOOL', isErr(callUnknown) && /^错误码：UNKNOWN_TOOL（retryable=false）\n/.test(textOf(callUnknown)) && /未知工具 wps_no_such_tool/.test(textOf(callUnknown)) && sc(callUnknown).ok === false && sc(callUnknown).status === 'failed' && sc(callUnknown).error.code === 'UNKNOWN_TOOL' && /未知工具 wps_no_such_tool/.test(sc(callUnknown).error.message) && sc(callUnknown).error.retryable === false && !('stateUnknown' in sc(callUnknown).error), j(sc(callUnknown)).slice(0, 130));
  const callFacade = await call('wps_call', { tool: 'wps_call', args: { tool: 'wps_excel_read_range', args: {} } });
  check('wps_call facade recursion still rejected with UNSUPPORTED code (text unchanged)', isErr(callFacade) && /门面工具 wps_call 不能通过 wps_call 调用/.test(textOf(callFacade)) && sc(callFacade).error.code === 'UNSUPPORTED', textOf(callFacade).slice(0, 50));
  const callMissing = await call('wps_call', { tool: '   ' });
  check('wps_call blank tool => INVALID_PARAMS envelope with 缺少 tool 参数', isErr(callMissing) && /缺少 tool 参数/.test(textOf(callMissing)) && sc(callMissing).error.code === 'INVALID_PARAMS', textOf(callMissing).slice(0, 40));
  const missingParam = await call('wps_call', { tool: 'wps_excel_write_range', args: { range: 'A1' } });
  check('missing required parameter => INVALID_PARAMS envelope (code visible in text, original message kept)', isErr(missingParam) && /^错误码：INVALID_PARAMS（retryable=false）\n/.test(textOf(missingParam)) && /Missing required parameter: data/.test(textOf(missingParam)) && sc(missingParam).ok === false && sc(missingParam).status === 'failed' && sc(missingParam).error.code === 'INVALID_PARAMS' && /Missing required parameter: data/.test(sc(missingParam).error.message) && !('data' in sc(missingParam)), j(sc(missingParam)).slice(0, 120));
  const unknownParam = await call('wps_call', { tool: 'wps_excel_read_range', args: { range: 'A1', bogus: true } });
  check('unknown parameter => PARAM_UNKNOWN envelope (text keeps 未知参数)', isErr(unknownParam) && /未知参数: bogus/.test(textOf(unknownParam)) && sc(unknownParam).error.code === 'PARAM_UNKNOWN' && /是不是想传|可选参数/.test(textOf(unknownParam)), textOf(unknownParam).slice(0, 70));
  const badShape = await call('wps_call', { tool: 'wps_common_save_as', args: { outputPath: 'x.docx', createDirs: 'false' } });
  check('shape error (boolean string) => INVALID_PARAMS envelope', isErr(badShape) && /形状不对/.test(textOf(badShape)) && /boolean/.test(textOf(badShape)) && sc(badShape).error.code === 'INVALID_PARAMS', textOf(badShape).slice(0, 70));

  // --- 未知工具直调：仍是 JSON-RPC -32601 协议错误（原文本不变），error.data 带 UNKNOWN_TOOL + envelope ---
  const directUnknown = await call('wps_no_such_tool', {});
  check('direct unknown tool stays a JSON-RPC protocol error with the original "Unknown tool" text', !directUnknown.result && directUnknown.error && directUnknown.error.code === -32601 && /Unknown tool: wps_no_such_tool/.test(directUnknown.error.message), j(directUnknown.error || {}).slice(0, 100));
  check('direct unknown tool: error.data.code=UNKNOWN_TOOL and data.structuredContent envelope', directUnknown.error && directUnknown.error.data && directUnknown.error.data.code === 'UNKNOWN_TOOL' && isEnvelope(directUnknown.error.data.structuredContent) && directUnknown.error.data.structuredContent.ok === false && directUnknown.error.data.structuredContent.error.code === 'UNKNOWN_TOOL' && directUnknown.error.data.structuredContent.error.retryable === false, j(directUnknown.error && directUnknown.error.data).slice(0, 140));

  // --- wps_execute_method：失败/超时/短欠/成功 的 code 与 envelope ---
  const em = (method, params) => call('wps_execute_method', { method, params: params || {} });
  const overwriteRes = await em('saveAs', { outputPath: 'C:/out/result.docx' });
  {
    const env = sc(overwriteRes);
    const raw = payloadOf(overwriteRes);
    check('execute_method overwrite refusal => code OVERWRITE_EXISTS (raw JSON body kept, data = raw JSON)', isErr(overwriteRes) && env.ok === false && env.status === 'failed' && env.error.code === 'OVERWRITE_EXISTS' && env.error.retryable === false && raw && raw.success === false && /already exists/.test(raw.error) && same(env.data, raw) && env.error.message === raw.error, j(env).slice(0, 150));
  }
  const readonlyRes = await em('save', {});
  check('execute_method read-only target => READONLY_TARGET', isErr(readonlyRes) && sc(readonlyRes).error.code === 'READONLY_TARGET' && /read-only/.test(payloadOf(readonlyRes).error), j(sc(readonlyRes).error).slice(0, 110));
  const mismatchRes = await em('replaceRange', { mismatch: true });
  check('execute_method TARGET_MISMATCH => TARGET_MISMATCH code', isErr(mismatchRes) && sc(mismatchRes).error.code === 'TARGET_MISMATCH' && sc(mismatchRes).error.retryable === false, j(sc(mismatchRes).error).slice(0, 110));
  {
    const cases = [['getOpenDocuments', 'APP_NOT_RUNNING'], ['getActiveDocument', 'NO_ACTIVE_DOCUMENT'], ['getActiveWorkbook', 'NO_ACTIVE_WORKBOOK'], ['getActivePresentation', 'NO_ACTIVE_PRESENTATION']];
    const bad = [];
    for (const [method, code] of cases) {
      const res = await em(method, {});
      const env = sc(res);
      if (!isErr(res) || !env || !env.error || env.error.code !== code || env.ok !== false || env.status !== 'failed') bad.push(method + '=>' + j(env && env.error).slice(0, 60));
    }
    check('execute_method maps bridge failures: APP_NOT_RUNNING / NO_ACTIVE_DOCUMENT / NO_ACTIVE_WORKBOOK / NO_ACTIVE_PRESENTATION', bad.length === 0, bad.join(' | ') || '4 cases');
  }
  const unknownActionRes = await em('notARealAction', {});
  check('execute_method unknown bridge action => UNKNOWN_TOOL (message preserved)', isErr(unknownActionRes) && sc(unknownActionRes).error.code === 'UNKNOWN_TOOL' && /Unknown action: notARealAction/.test(sc(unknownActionRes).error.message) && payloadOf(unknownActionRes).success === false, j(sc(unknownActionRes).error).slice(0, 100));
  const timeoutRes = await em('replaceRange', { slow: true });
  {
    const env = sc(timeoutRes);
    check('execute_method timeout => TIMEOUT, retryable=true, stateUnknown=true, status failed', isErr(timeoutRes) && env.ok === false && env.status === 'failed' && env.error.code === 'TIMEOUT' && env.error.retryable === true && env.error.stateUnknown === true && /timed out/i.test(env.error.message), j(env.error));
    const viaCallTimeout = await call('wps_call', { tool: 'wps_execute_method', args: { method: 'replaceRange', params: { slow: true } } });
    check('wps_call -> execute_method timeout envelope keeps TIMEOUT/retryable/stateUnknown (pass-through)', isErr(viaCallTimeout) && sc(viaCallTimeout).error.code === 'TIMEOUT' && sc(viaCallTimeout).error.retryable === true && sc(viaCallTimeout).error.stateUnknown === true && sc(viaCallTimeout).data && sc(viaCallTimeout).data.success === false, j(sc(viaCallTimeout).error));
  }
  const boomRes = await em('replaceRange', { boom: true });
  check('execute_method generic bridge error => INTERNAL (not retryable), message preserved', isErr(boomRes) && sc(boomRes).error.code === 'INTERNAL' && sc(boomRes).error.retryable === false && !('stateUnknown' in sc(boomRes).error) && sc(boomRes).error.message === 'boom-test "quoted"', j(sc(boomRes).error));
  const comName = await em('Documents.Open', {});
  check('execute_method COM-style / invalid method => INVALID_PARAMS envelope', isErr(comName) && sc(comName).error.code === 'INVALID_PARAMS' && /不是合法的桥 action 名/.test(textOf(comName)), textOf(comName).slice(0, 60));
  const internalAction = await em('__shutdown', {});
  check('execute_method __* rejection => UNSUPPORTED envelope (text still says 拒绝内部 action)', isErr(internalAction) && sc(internalAction).error.code === 'UNSUPPORTED' && /拒绝内部 action/.test(textOf(internalAction)) && !('data' in sc(internalAction)), textOf(internalAction).slice(0, 60));
  const sfRes = await em('setFont', { range: 'all', fontName: 'Arial' });
  {
    const env = sc(sfRes);
    const raw = payloadOf(sfRes);
    check('execute_method shortfall => ok=false status=partial, partial/shortfalls/warnings + code SHORTFALL', isErr(sfRes) && env.ok === false && env.status === 'partial' && env.partial === true && Array.isArray(env.shortfalls) && env.shortfalls.includes('style "Danger" did not apply') && Array.isArray(env.warnings) && env.warnings.includes('font read-back warning "quoted"') && env.error.code === 'SHORTFALL' && env.error.retryable === false && !('stateUnknown' in env.error), j(env).slice(0, 180));
    check('execute_method shortfall: content stays the byte-identical raw bridge JSON, data mirrors it', raw && raw.success === false && raw.partial === true && raw.shortfalls.length === 1 && raw.warnings.length === 1 && same(env.data, raw) && !/未生效（/.test(textOf(sfRes)) && !/注意（/.test(textOf(sfRes)), '');
  }
  const sfViaCall = await call('wps_call', { tool: 'wps_execute_method', args: { method: 'setFont', params: { range: 'all', fontName: 'Arial' } } });
  check('wps_call -> execute_method shortfall envelope: partial + SHORTFALL + warnings/shortfalls (content untouched)', isErr(sfViaCall) && sc(sfViaCall).status === 'partial' && sc(sfViaCall).error.code === 'SHORTFALL' && same(sc(sfViaCall).warnings, ['font read-back warning "quoted"']) && same(sc(sfViaCall).shortfalls, ['style "Danger" did not apply']) && sc(sfViaCall).data && sc(sfViaCall).data.partial === true, j(sc(sfViaCall)).slice(0, 170));
  const emOk = await em('getAppInfo', {});
  check('execute_method success still returns raw JSON; envelope ok with data', !isErr(emOk) && sc(emOk).ok === true && sc(emOk).status === 'ok' && sc(emOk).data && sc(emOk).data.success === true && same(sc(emOk).data, payloadOf(emOk)) && !('error' in sc(emOk)), '');

  // --- wps_batch：每项 code + 整体 envelope ---
  const batchRes = await call('wps_batch', {
    stopOnError: false,
    calls: [
      { tool: 'wps_execute_method', args: { method: 'getAppInfo', params: {} } },
      { tool: 'wps_execute_method', args: { method: 'setFont', params: { range: 'all', fontName: 'Arial' } } },
      { tool: 'wps_definitely_not_a_tool', args: {} },
      { tool: 'wps_excel_write_range', args: { range: 'A1' } },
      { tool: 'wps_execute_method', args: { method: 'saveAs', params: { outputPath: 'C:/out/x.docx' } } },
      { tool: 'wps_excel_write_range', args: { range: 'A1', data: [['z']] } },
      { tool: 'wps_status', args: {} },
    ],
  });
  const batch = payloadOf(batchRes);
  {
    const batchEnv = sc(batchRes);
    const expectedCodes = ['OK', 'SHORTFALL', 'UNKNOWN_TOOL', 'INVALID_PARAMS', 'OVERWRITE_EXISTS', 'OK', 'UNKNOWN_TOOL'];
    check('wps_batch: every item carries code (success OK; failures mapped)', batch && j((batch.results || []).map((r) => r.code)) === j(expectedCodes), j(batch && (batch.results || []).map((r) => r.code)));
    check('wps_batch: items keep old success/error/result fields alongside code', batch && batch.results[0].success === true && batch.results[0].code === 'OK' && batch.results[1].success === false && typeof batch.results[1].error === 'string' && batch.results[1].partial === true && Array.isArray(batch.results[1].shortfalls) && batch.results[2].success === false && batch.results[2].error === '无效或不可调用的工具名' && batch.results[3].success === false && /Missing required parameter: data/.test(batch.results[3].error) && batch.results[4].success === false && /already exists/.test(batch.results[4].error) && batch.results[5].success === true && /数据写入成功/.test(batch.results[5].result) && batch.results[6].success === false, j(batch && batch.results.map((r) => ({ s: r.success, c: r.code, e: r.error && String(r.error).slice(0, 30) }))).slice(0, 220));
    check('wps_batch overall envelope: ok=true (batch completed), data.status=partial, succeeded 2 failed 5', batch && batch.count === 7 && batch.requested === 7 && batch.succeeded === 2 && batch.failed === 5 && batch.status === 'partial' && batch.stopOnError === false && batch.stoppedAt === null, j(batch && { count: batch.count, succeeded: batch.succeeded, failed: batch.failed, status: batch.status }));
    check('wps_batch envelope mirrors the JSON body (ok true/status ok; data is the batch payload)', isEnvelope(batchEnv) && batchEnv.ok === true && batchEnv.status === 'ok' && same(batchEnv.data, batch) && !('error' in batchEnv) && !('shortfalls' in batchEnv), j({ ok: batchEnv && batchEnv.ok, status: batchEnv && batchEnv.status }).slice(0, 80));
    const facadeItem = payloadOf(await call('wps_batch', { calls: [{ tool: 'wps_status', args: {} }] }));
    check('wps_batch refuses facade tools as items (UNKNOWN_TOOL, old error text)', facadeItem && facadeItem.status === 'failed' && facadeItem.results[0].success === false && facadeItem.results[0].code === 'UNKNOWN_TOOL' && facadeItem.results[0].error === '无效或不可调用的工具名' && facadeItem.stopOnError === true && facadeItem.stoppedAt === 0, j(facadeItem && facadeItem.results[0]));
    const emptyBatch = await call('wps_batch', { calls: [] });
    check('wps_batch empty calls => INVALID_PARAMS envelope (old text kept)', isErr(emptyBatch) && /calls 不能为空/.test(textOf(emptyBatch)) && sc(emptyBatch).error.code === 'INVALID_PARAMS', '');
    const tooManyBatch = await call('wps_batch', { calls: Array.from({ length: 51 }, () => ({ tool: 'wps_common_get_app_info', args: {} })) });
    check('wps_batch over 50 => INVALID_PARAMS envelope (old text kept)', isErr(tooManyBatch) && /单次批量最多 50 项/.test(textOf(tooManyBatch)) && sc(tooManyBatch).error.code === 'INVALID_PARAMS', '');
  }

  s.stop();
}

// ---------- C2. readonly ----------
{
  const s = await openServer({ WPS_OFFICE_CAPABILITY: 'readonly' });
  const { call } = s;
  const statusRes = await call('wps_status', {});
  const status = payloadOf(statusRes);
  check('readonly: wps_status still allowed and reports capability=readonly', !isErr(statusRes) && status && status.connected === true && status.capability === 'readonly' && status.executeMethodDisabled === false && !('capabilityNote' in status) && sc(statusRes).ok === true, j(status && { capability: status.capability, connected: status.connected }));
  const overview = payloadOf(await call('wps_help', {}));
  check('readonly: wps_help overview still allowed and reports capability=readonly', overview && overview.capability === 'readonly' && overview.total === 310, j(overview && { capability: overview.capability, total: overview.total }));

  const directWrite = await call('wps_excel_write_range', { range: 'A1', data: [['x']] });
  {
    const env = sc(directWrite);
    check('readonly: direct write tool denied with isError + CAPABILITY_DENIED envelope and code visible in text', isErr(directWrite) && env.ok === false && env.status === 'failed' && env.error.code === 'CAPABILITY_DENIED' && env.error.retryable === false && !('stateUnknown' in env.error) && /^错误码：CAPABILITY_DENIED（retryable=false）\n/.test(textOf(directWrite)) && /CAPABILITY_DENIED/.test(env.error.message) && !('data' in env) && !('warnings' in env), j(env).slice(0, 150));
    check('readonly denial text names mode, tool, effect and next step', /CAPABILITY_DENIED/.test(textOf(directWrite)) && /readonly/.test(textOf(directWrite)) && /wps_excel_write_range/.test(textOf(directWrite)) && /effect=write/.test(textOf(directWrite)) && /下一步/.test(textOf(directWrite)), textOf(directWrite).slice(0, 100));
  }
  const denyDelete = await call('wps_excel_delete_rows', {}); // 参数缺失也在能力门之后：先报 CAPABILITY_DENIED
  const denyOpen = await call('wps_excel_open_workbook', {});
  const denyExport = await call('wps_ppt_export_pdf', {});
  check('readonly: delete/lifecycle/export tools denied before argument validation (effect named)', sc(denyDelete).error.code === 'CAPABILITY_DENIED' && /（effect=delete）/.test(textOf(denyDelete)) && sc(denyOpen).error.code === 'CAPABILITY_DENIED' && /（effect=lifecycle）/.test(textOf(denyOpen)) && sc(denyExport).error.code === 'CAPABILITY_DENIED' && /（effect=export）/.test(textOf(denyExport)), [denyDelete, denyOpen, denyExport].map((r) => (textOf(r).match(/（effect=(\w+)）不是只读工具/) || [])[1] || '?').join(', '));

  const directRead = await call('wps_excel_get_sheet_list', {});
  check('readonly: effect=read tool still allowed (get_sheet_list succeeds via stub, envelope ok)', !isErr(directRead) && /Sheet1/.test(textOf(directRead)) && sc(directRead).ok === true && sc(directRead).status === 'ok', textOf(directRead).slice(0, 50).replace(/\n/g, ' '));
  const readViaCall = await call('wps_call', { tool: 'wps_common_get_app_info', args: {} });
  check('readonly: wps_call outer allowed; inner read tool allowed', !isErr(readViaCall) && /WPS应用信息/.test(textOf(readViaCall)) && sc(readViaCall).ok === true, textOf(readViaCall).slice(0, 40).replace(/\n/g, ' '));
  const writeViaCall = await call('wps_call', { tool: 'wps_excel_write_range', args: { range: 'A1', data: [['x']] } });
  check('readonly: wps_call inner write tool denied (recursive gate) with CAPABILITY_DENIED', isErr(writeViaCall) && sc(writeViaCall).error.code === 'CAPABILITY_DENIED' && /wps_excel_write_range/.test(textOf(writeViaCall)) && /readonly/.test(textOf(writeViaCall)), textOf(writeViaCall).slice(0, 70));
  const emViaCall = await call('wps_call', { tool: 'wps_execute_method', args: { method: 'save', params: {} } });
  check('readonly: wps_call -> execute_method write action denied (action effect lifecycle)', isErr(emViaCall) && sc(emViaCall).error.code === 'CAPABILITY_DENIED' && /"save"/.test(textOf(emViaCall)) && /effect=lifecycle/.test(textOf(emViaCall)), textOf(emViaCall).slice(0, 80));

  const emRead = await call('wps_execute_method', { method: 'getAppInfo', params: {} });
  check('readonly: execute_method read action (getAppInfo) allowed and succeeds via stub', !isErr(emRead) && payloadOf(emRead) && payloadOf(emRead).success === true && sc(emRead).ok === true && sc(emRead).data && sc(emRead).data.success === true, textOf(emRead).slice(0, 60));
  const emWrite = await call('wps_execute_method', { method: 'setRangeData', params: { range: 'A1' } });
  check('readonly: execute_method write action (setRangeData) denied before reaching bridge', isErr(emWrite) && sc(emWrite).error.code === 'CAPABILITY_DENIED' && /"setRangeData"/.test(textOf(emWrite)) && /effect=write/.test(textOf(emWrite)) && !('data' in sc(emWrite)), textOf(emWrite).slice(0, 70));
  const emDelete = await call('wps_execute_method', { method: 'deleteRows', params: {} });
  check('readonly: execute_method delete action denied (effect=delete)', isErr(emDelete) && sc(emDelete).error.code === 'CAPABILITY_DENIED' && /effect=delete/.test(textOf(emDelete)), textOf(emDelete).slice(0, 70));
  const emStrict = await call('wps_execute_method', { method: 'getOpenPresentations', params: {} });
  check('readonly: getOpenPresentations is a read action for execute_method too (no longer misclassified as write)', !isErr(emStrict) && payloadOf(emStrict).success === true, textOf(emStrict).slice(0, 70));
  const emUnknown = await call('wps_execute_method', { method: 'notARealAction', params: {} });
  const emInternal = await call('wps_execute_method', { method: '__shutdown', params: {} });
  check('readonly: execute_method unknown action and __shutdown are rejected (CAPABILITY_DENIED; never reach the bridge)', isErr(emUnknown) && sc(emUnknown).error.code === 'CAPABILITY_DENIED' && /未知 action/.test(textOf(emUnknown)) && isErr(emInternal) && sc(emInternal).error.code === 'CAPABILITY_DENIED' && /未知 action/.test(textOf(emInternal)) && !/leaked/.test(textOf(emInternal)), textOf(emUnknown).slice(0, 80));
  const emNoMethod = await call('wps_execute_method', {});
  check('readonly: execute_method without method is denied (cannot prove read-only)', isErr(emNoMethod) && sc(emNoMethod).error.code === 'CAPABILITY_DENIED' && /未提供 method/.test(textOf(emNoMethod)), textOf(emNoMethod).slice(0, 60));

  const batchRes = await call('wps_batch', { stopOnError: false, calls: [
    { tool: 'wps_common_get_app_info', args: {} },
    { tool: 'wps_excel_write_range', args: { range: 'A1', data: [['x']] } },
    { tool: 'wps_execute_method', args: { method: 'save', params: {} } },
    { tool: 'wps_excel_get_sheet_list', args: {} },
  ] });
  const batch = payloadOf(batchRes);
  const batchEnv = sc(batchRes);
  check('readonly: wps_batch items are adjudicated recursively (read OK; write + execute_method denied)', batch && j(batch.results.map((r) => r.code)) === j(['OK', 'CAPABILITY_DENIED', 'CAPABILITY_DENIED', 'OK']) && batch.succeeded === 2 && batch.failed === 2 && batch.status === 'partial' && /CAPABILITY_DENIED/.test(batch.results[1].error) && /"save"/.test(batch.results[2].error), j(batch && batch.results.map((r) => ({ s: r.success, c: r.code }))));
  check('readonly: batch envelope ok=true/data.status=partial (overall batch still completed)', isEnvelope(batchEnv) && batchEnv.ok === true && batchEnv.status === 'ok' && batchEnv.data && batchEnv.data.status === 'partial' && !('error' in batchEnv), j(batchEnv && { ok: batchEnv.ok, status: batchEnv.status, dataStatus: batchEnv.data && batchEnv.data.status }));
  s.stop();
}

// ---------- C3. standard + WPS_OFFICE_DISABLE_EXECUTE_METHOD=1 ----------
{
  const s = await openServer({ WPS_OFFICE_CAPABILITY: 'standard', WPS_OFFICE_DISABLE_EXECUTE_METHOD: '1' });
  const { call } = s;
  const statusRes = await call('wps_status', {});
  const status = payloadOf(statusRes);
  check('disable flag: wps_status reports executeMethodDisabled=true, capability=standard', !isErr(statusRes) && status && status.executeMethodDisabled === true && status.capability === 'standard' && sc(statusRes).ok === true, j(status && { capability: status.capability, executeMethodDisabled: status.executeMethodDisabled }));
  const direct = await call('wps_execute_method', { method: 'getAppInfo', params: {} });
  check('disable flag: direct execute_method denied even for a read action, code EXECUTE_METHOD_DISABLED', isErr(direct) && sc(direct).ok === false && sc(direct).status === 'failed' && sc(direct).error.code === 'EXECUTE_METHOD_DISABLED' && sc(direct).error.retryable === false && /EXECUTE_METHOD_DISABLED/.test(textOf(direct)) && /WPS_OFFICE_DISABLE_EXECUTE_METHOD/.test(textOf(direct)) && /下一步/.test(textOf(direct)) && !('data' in sc(direct)), textOf(direct).slice(0, 80));
  const viaCall = await call('wps_call', { tool: 'wps_execute_method', args: { method: 'getAppInfo', params: {} } });
  check('disable flag: wps_call -> execute_method denied recursively with EXECUTE_METHOD_DISABLED', isErr(viaCall) && sc(viaCall).error.code === 'EXECUTE_METHOD_DISABLED' && /WPS_OFFICE_DISABLE_EXECUTE_METHOD/.test(textOf(viaCall)), textOf(viaCall).slice(0, 70));
  const batch = payloadOf(await call('wps_batch', { stopOnError: false, calls: [
    { tool: 'wps_execute_method', args: { method: 'getAppInfo', params: {} } },
    { tool: 'wps_execute_method', args: { method: '__shutdown', params: {} } },
    { tool: 'wps_excel_write_range', args: { range: 'A1', data: [['x']] } },
  ] }));
  check('disable flag: wps_batch items get EXECUTE_METHOD_DISABLED; normal write tools still work', batch && j(batch.results.map((r) => r.code)) === j(['EXECUTE_METHOD_DISABLED', 'EXECUTE_METHOD_DISABLED', 'OK']) && batch.results[2].success === true && /数据写入成功/.test(batch.results[2].result) && batch.succeeded === 1 && batch.failed === 2 && batch.status === 'partial', j(batch && batch.results.map((r) => ({ s: r.success, c: r.code }))));
  const emViaCallDisabled = await call('wps_execute_method', { method: '__env', params: {} });
  check('disable flag: __* is blocked by the disable gate first (no bridge leak)', isErr(emViaCallDisabled) && sc(emViaCallDisabled).error.code === 'EXECUTE_METHOD_DISABLED' && /EXECUTE_METHOD_DISABLED/.test(textOf(emViaCallDisabled)), textOf(emViaCallDisabled).slice(0, 60));
  s.stop();
}

// ---------- C4. full + invalid WPS_OFFICE_CAPABILITY（回退 standard 并提示） ----------
{
  const s = await openServer({ WPS_OFFICE_TOOLSET: 'full', WPS_OFFICE_CAPABILITY: 'turbo' });
  const { call, req } = s;
  const statusRes = await call('wps_status', {});
  const status = payloadOf(statusRes);
  check('invalid capability value falls back to standard; wps_status explains via capabilityNote', !isErr(statusRes) && status && status.capability === 'standard' && status.executeMethodDisabled === false && typeof status.capabilityNote === 'string' && /WPS_OFFICE_CAPABILITY/.test(status.capabilityNote) && /turbo/.test(status.capabilityNote) && /standard/.test(status.capabilityNote), j(status && { capability: status.capability, note: status.capabilityNote }).slice(0, 160));
  const writeOk = await call('wps_call', { tool: 'wps_excel_write_range', args: { range: 'A1', data: [['x']] } });
  check('invalid capability value behaves as standard (write tool still allowed)', !isErr(writeOk) && /数据写入成功/.test(textOf(writeOk)), textOf(writeOk).slice(0, 40));

  const listed = await req('tools/list', {});
  const allTools = (listed.result && listed.result.tools) || [];
  const names = new Set(allTools.map((t) => t.name));
  const effects = new Map(ops.map((op) => [op.tool, op.effect]));
  check('full tools/list advertises all 310 tools (includes wps_execute_method)', allTools.length === 310 && names.has('wps_execute_method') && ops.every((op) => names.has(op.tool)), String(allTools.length));
  const expectedAnn = (name, effect) => annotationsMod.annotationsFor(effect, name);
  const missing = allTools.filter((t) => !t.annotations).map((t) => t.name);
  const wrong = allTools.filter((t) => t.annotations && !same(t.annotations, expectedAnn(t.name, effects.get(t.name)))).map((t) => t.name + ':' + j(t.annotations) + '!=' + j(expectedAnn(t.name, effects.get(t.name))));
  check('full tools/list: all 310 annotations match their effect (no drift)', missing.length === 0 && wrong.length === 0, missing.concat(wrong).slice(0, 4).join(' | ') || '310/310');
  const counts = { read: 0, delete: 0, other: 0 };
  for (const t of allTools) { if (t.annotations && t.annotations.readOnlyHint === true) counts.read++; else if (t.annotations && t.annotations.destructiveHint === true) counts.delete++; else counts.other++; }
  const readEffects = [...effects.values()].filter((e) => e === 'read').length;
  const expectedDestructive = allTools.filter((t) => annotationsMod.annotationsFor(effects.get(t.name), t.name).destructiveHint === true).length;
  check('full annotations: every read tool is readOnly; destructive count matches annotationsFor per tool', counts.read === readEffects && counts.delete === expectedDestructive && counts.read + counts.delete + counts.other === 310, j({ counts, readEffects, expectedDestructive }));
  const scenarioTools = [...new Set(HELP_SCENARIOS.flatMap((scenario) => scenario.tools))];
  const unregisteredScenarioTools = scenarioTools.filter((name) => !names.has(name));
  check('HELP_SCENARIOS: every listed tool is registered (checked against live full tools/list)', unregisteredScenarioTools.length === 0 && scenarioTools.length >= 15, unregisteredScenarioTools.join(', ') || scenarioTools.length + ' distinct tools registered');
  const advertisedStandard = new Set([...STANDARD_TOOLS, ...FACADE_TOOLS]);
  const nonDirectScenarios = HELP_SCENARIOS.filter((scenario) => !advertisedStandard.has(scenario.tools[0])).map((scenario) => scenario.tools[0]);
  check('HELP_SCENARIOS: each scenario leads with an advertised direct-call tool', nonDirectScenarios.length === 0, nonDirectScenarios.join(', ') || 'all ' + HELP_SCENARIOS.length + ' scenarios lead with a direct tool');
  s.stop();
}

// ==================== 收尾 ====================
try { rmSync(stubPath, { force: true }); } catch { /* best effort */ }
const failed = results.filter((r) => !r.ok).length;
if (failed > 0) console.log('failed checks: ' + results.filter((r) => !r.ok).map((r) => r.name).join(' | '));
finish();
