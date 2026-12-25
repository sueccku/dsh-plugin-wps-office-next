// 会话级目标绑定 + 写前守卫 + open 生效模式回显的静态单测（不需要 WPS；需要先编译 mcp/dist）。
//
// 覆盖：
//   ① 纯函数 appFromAppType / appFromLifecycleMethod / isTargetGuardBypass；
//   ② targetInjectionFor：哪些动作注入 __target*、哪些豁免（open/switch/create）、显式 __target* 不覆盖、
//      appType 推导优先级（生命周期名 > params.appType > 第三参）、无绑定/无法确定 app 不注入；
//   ③ nextBindingsAfter：open/switch/create/saveAs/convertFormat/close*/隐式切换活动对象、失败不动、不修改入参；
//   ④ executeMethod（in-process 桩 comHost）：open→open→写 的绑定跟随、close 清除、raw 无 appType 的生命周期按
//      method 名推导 app、createPresentation 的补查、PPT 绑定与 pptTargetName 同步、presentationName 只对桥键表
//      接受它的动作注入（对照 host/wps-actions.ps1 的 ActionParamKeys）；
//   ⑤ open_* handler 成功文案回显“生效模式”，且默认 readOnly 仍是 true；
//   ⑥ wps_ppt_set_active_target handler 把锁定/清除同步进绑定（校验失败也照记）；
//   ⑦ 静态一致性：客户端豁免名单 == host `$script:TargetGuardBypass`；host 脚本保留 BOM/CRLF 且先剥键再派发。
//
// Run: node test/target-binding-unit.test.mjs
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createReport } from './lib/harness.mjs';

const require = createRequire(import.meta.url);
const { check, finish } = createReport('TARGET BINDING UNIT TESTS');

const CLIENT = resolve('mcp/dist/client/wps-client.js');
if (!existsSync(CLIENT)) {
  console.error('MISSING_BUILD: mcp/dist 还没编译（lead 统一编译后再跑本文件）。缺 ' + CLIENT);
  process.exit(2);
}

const wc = require(CLIENT);
const { comHost } = require(resolve('mcp/dist/client/com-host.js'));
const {
  appFromAppType,
  appFromLifecycleMethod,
  isTargetGuardBypass,
  targetInjectionFor,
  nextBindingsAfter,
  getTargetBindings,
  setTargetBinding,
  setPptTarget,
  getPptTarget,
  TARGET_GUARD_BYPASS_ACTIONS,
  wpsClient,
} = wc;

function resetBindings() {
  for (const app of ['word', 'excel', 'ppt']) setTargetBinding(app, undefined);
  setPptTarget(undefined);
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const clone = (v) => JSON.parse(JSON.stringify(v));

// ==================== ① app 推导 / 豁免名单 ====================
{
  check('appFromAppType maps WpsAppType values wps/et/wpp', appFromAppType('wps') === 'word' && appFromAppType('et') === 'excel' && appFromAppType('wpp') === 'ppt');
  check('appFromAppType maps bridge params values word/excel/ppt', appFromAppType('word') === 'word' && appFromAppType('excel') === 'excel' && appFromAppType('ppt') === 'ppt');
  check('appFromAppType is case/space tolerant and rejects unknown values', appFromAppType(' WPP ') === 'ppt' && appFromAppType('pdf') === undefined && appFromAppType(undefined) === undefined && appFromAppType(42) === undefined);

  const life = {
    openWorkbook: 'excel', switchWorkbook: 'excel', createWorkbook: 'excel', closeWorkbook: 'excel',
    openDocument: 'word', switchDocument: 'word', createDocument: 'word', closeDocument: 'word',
    openPresentation: 'ppt', switchPresentation: 'ppt', createPresentation: 'ppt', closePresentation: 'ppt',
  };
  check('appFromLifecycleMethod derives the app from all 12 lifecycle action names', Object.entries(life).every(([m, app]) => appFromLifecycleMethod(m) === app));
  check('appFromLifecycleMethod only knows lifecycle actions (not createChart / openFile / saveAs)', appFromLifecycleMethod('createChart') === undefined && appFromLifecycleMethod('openFile') === undefined && appFromLifecycleMethod('saveAs') === undefined && appFromLifecycleMethod('setCellValue') === undefined);

  const bypass = ['openWorkbook', 'openDocument', 'openPresentation', 'switchWorkbook', 'switchDocument', 'switchPresentation', 'createWorkbook', 'createDocument', 'createPresentation'];
  check('guard bypass is exactly the 9 open/switch/create lifecycle actions', eq([...TARGET_GUARD_BYPASS_ACTIONS].sort(), [...bypass].sort()));
  check('isTargetGuardBypass: open/switch/create exempt, close NOT exempt', bypass.every((m) => isTargetGuardBypass(m) === true) && ['closeWorkbook', 'closeDocument', 'closePresentation'].every((m) => isTargetGuardBypass(m) === false));
  check('isTargetGuardBypass: create* non-lifecycle writes are NOT exempt', ['createChart', 'createPivotTable', 'createListObject', 'createSheet', 'openFile'].every((m) => isTargetGuardBypass(m) === false));
}

// ==================== ② targetInjectionFor ====================
{
  const B = { word: 'D.docx', excel: 'A.xlsx', ppt: 'P.pptx' };
  check('no binding for the app -> no injection', targetInjectionFor('setCellValue', {}, {}, 'et') === null && targetInjectionFor('setCellValue', {}, { word: 'D.docx' }, 'et') === null);
  check('undeterminable app -> no injection (raw save without appType)', targetInjectionFor('save', {}, B) === null && targetInjectionFor('convertToPDF', { outputPath: 'x.pdf' }, B) === null);
  check('third-arg appType (first-party handlers) injects the bound target', eq(targetInjectionFor('setCellValue', { sheet: 'S', row: 1, col: 1 }, B, 'et'), { __targetApp: 'excel', __targetName: 'A.xlsx' }));
  check('params.appType (raw save/saveAs) injects the bound target', eq(targetInjectionFor('save', { appType: 'word' }, B, 'et'), { __targetApp: 'word', __targetName: 'D.docx' }) && eq(targetInjectionFor('saveAs', { appType: 'ppt', outputPath: 'x.pptx' }, B), { __targetApp: 'ppt', __targetName: 'P.pptx' }));
  check('open/switch/create are bypassed for guard injection even with a binding', ['openWorkbook', 'openDocument', 'openPresentation', 'switchWorkbook', 'switchDocument', 'switchPresentation', 'createWorkbook', 'createDocument', 'createPresentation'].every((m) => targetInjectionFor(m, {}, B, 'et') === null));
  check('close* is NOT bypassed: closeWorkbook with an excel binding gets the expected target', eq(targetInjectionFor('closeWorkbook', { save: false }, B, 'et'), { __targetApp: 'excel', __targetName: 'A.xlsx' }));
  check('lifecycle method name beats a conflicting params.appType/appType', eq(targetInjectionFor('openWorkbook', { appType: 'word' }, B, 'wpp'), null) && eq(targetInjectionFor('closeWorkbook', { appType: 'word' }, B, 'wpp'), { __targetApp: 'excel', __targetName: 'A.xlsx' }));
  check('explicit __targetApp / __targetName are never overridden (either or both)', targetInjectionFor('setCellValue', { __targetApp: 'excel', __targetName: 'X.xlsx' }, B, 'et') === null && targetInjectionFor('setCellValue', { __targetName: 'X.xlsx' }, B, 'et') === null && targetInjectionFor('setCellValue', { __targetApp: 'excel' }, B, 'et') === null);
  check('binding names are trimmed; blank binding means no binding', eq(targetInjectionFor('setCellValue', {}, { excel: '  A.xlsx  ' }, 'et'), { __targetApp: 'excel', __targetName: 'A.xlsx' }) && targetInjectionFor('setCellValue', {}, { excel: '   ' }, 'et') === null);
}

// ==================== ③ nextBindingsAfter ====================
{
  const base = { word: 'W0.docx', excel: 'E0.xlsx', ppt: 'P0.pptx' };
  // 失败不动
  check('failed response leaves every binding untouched', eq(nextBindingsAfter('openWorkbook', { path: 'C:\\x\\B.xlsx' }, { success: false, error: 'no' }, base), base) && eq(nextBindingsAfter('closeWorkbook', { save: false }, { success: false }, base), base) && eq(nextBindingsAfter('saveAs', {}, { success: false }, base), base));
  check('null response leaves bindings untouched', eq(nextBindingsAfter('openWorkbook', {}, null, base), base));
  // open/switch/create
  check('openWorkbook sets excel from data.name (other apps untouched)', eq(nextBindingsAfter('openWorkbook', { path: 'C:\\x\\B.xlsx' }, { success: true, data: { name: 'B.xlsx', path: 'C:\\x\\B.xlsx' } }, base), { word: 'W0.docx', excel: 'B.xlsx', ppt: 'P0.pptx' }));
  check('open* with no data.name falls back to the path basename (data.path, then params.path)', eq(nextBindingsAfter('openDocument', { path: 'C:\\x\\doc2.docx' }, { success: true, data: { path: 'C:\\x\\doc2.docx' } }, base).word, 'doc2.docx') && eq(nextBindingsAfter('openPresentation', { path: 'C:/x/deck2.pptx' }, { success: true, data: {} }, base).ppt, 'deck2.pptx'));
  check('switchWorkbook sets excel to the switched-to workbook', eq(nextBindingsAfter('switchWorkbook', { name: 'B.xlsx' }, { success: true, data: { name: 'B.xlsx', path: 'C:\\x\\B.xlsx' } }, base).excel, 'B.xlsx'));
  check('createDocument sets word from data.name', eq(nextBindingsAfter('createDocument', {}, { success: true, data: { name: '文档3' } }, base).word, '文档3'));
  check('raw lifecycle without appType still updates the right app (method-derived)', eq(nextBindingsAfter('createWorkbook', {}, { success: true, data: { name: 'Book9' } }, {}), { excel: 'Book9' }) && eq(nextBindingsAfter('closeDocument', {}, { success: true, data: { closed: 'W0.docx' } }, base), { excel: 'E0.xlsx', ppt: 'P0.pptx' }));
  check('open/switch/create success with no readable name clears the (now stale) binding for that app only', eq(nextBindingsAfter('openWorkbook', {}, { success: true, data: {} }, base), { word: 'W0.docx', ppt: 'P0.pptx' }));
  // close
  check('close* clears the binding only when data.closed equals it', eq(nextBindingsAfter('closeWorkbook', {}, { success: true, data: { closed: 'E0.xlsx' } }, base), { word: 'W0.docx', ppt: 'P0.pptx' }));
  check('close* of a non-bound object keeps the binding', eq(nextBindingsAfter('closeWorkbook', { name: 'Other.xlsx' }, { success: true, data: { closed: 'Other.xlsx' } }, base), base));
  check('close* without data.closed does not clear', eq(nextBindingsAfter('closePresentation', {}, { success: true, data: { echo: 'closePresentation' } }, base), base));
  // saveAs / convertFormat
  const sa = nextBindingsAfter('saveAs', { outputPath: 'C:\\out\\new.xlsx' }, { success: true, data: { path: 'C:\\out\\new.xlsx', outputPath: 'C:\\out\\new.xlsx', appType: 'excel' } }, base);
  check('saveAs updates the saved app from data.path basename (response appType wins when params has none)', eq(sa, { word: 'W0.docx', excel: 'new.xlsx', ppt: 'P0.pptx' }));
  check('saveAs falls back to data.outputPath then data.name', eq(nextBindingsAfter('saveAs', {}, { success: true, data: { outputPath: 'C:/out/o.docx', appType: 'word' } }, base).word, 'o.docx') && eq(nextBindingsAfter('saveAs', {}, { success: true, data: { name: 'n.pptx', appType: 'ppt' } }, base).ppt, 'n.pptx'));
  check('saveAs app from params.appType (even when response omits appType)', eq(nextBindingsAfter('saveAs', { appType: 'word' }, { success: true, data: { path: 'C:\\out\\w.docx' } }, base).word, 'w.docx'));
  check('saveAs app from the third appType argument', eq(nextBindingsAfter('saveAs', {}, { success: true, data: { path: 'C:\\out\\t.pptx' } }, base, 'wpp').ppt, 't.pptx'));
  check('saveAs response with only echo/params (stub) must NOT invent a binding or rename', eq(nextBindingsAfter('saveAs', { outputPath: 'C:\\tmp\\a.xlsx', appType: 'excel' }, { success: true, data: { echo: 'saveAs', params: { outputPath: 'C:\\tmp\\a.xlsx', appType: 'excel' } } }, {}), {}) && eq(nextBindingsAfter('saveAs', { outputPath: 'C:\\tmp\\a.xlsx', appType: 'excel' }, { success: true, data: { echo: 'saveAs' } }, base), base));
  check('convertFormat is treated like saveAs (the bridge SaveAs renames the active file)', eq(nextBindingsAfter('convertFormat', { outputPath: 'C:\\out\\new.csv', appType: 'excel' }, { success: true, data: { sourcePath: 'C:\\out\\E0.xlsx', outputPath: 'C:\\out\\new.csv', appType: 'excel', targetFormat: 'csv' } }, base), { word: 'W0.docx', excel: 'new.csv', ppt: 'P0.pptx' }));
  check('Word convertFormat keeps the original .docx active, so the word binding must not move to the PDF', eq(nextBindingsAfter('convertFormat', { outputPath: 'C:\\out\\w.pdf', appType: 'wps' }, { success: true, data: { sourcePath: 'C:\\out\\W0.docx', outputPath: 'C:\\out\\w.pdf', appType: 'word', targetFormat: 'pdf' } }, base), base));
  // 隐式切换活动对象
  check('compareDocuments binds word to the comparison result (data.name)', eq(nextBindingsAfter('compareDocuments', { original: 'a', revised: 'b' }, { success: true, data: { name: '比较结果.docx', path: 'C:\\x\\比较结果.docx' } }, base).word, '比较结果.docx'));
  check('createLabelSheet / createEnvelope bind word to data.document', eq(nextBindingsAfter('createLabelSheet', {}, { success: true, data: { document: '标签1.docx' } }, base).word, '标签1.docx') && eq(nextBindingsAfter('createEnvelope', {}, { success: true, data: { document: '信封1.docx' } }, base).word, '信封1.docx'));
  check('importCsv binds excel to the newly opened workbook', eq(nextBindingsAfter('importCsv', { path: 'C:\\x\\data.csv' }, { success: true, data: { name: 'data.csv', path: 'C:\\x\\data.csv' } }, base).excel, 'data.csv'));
  check('mailMerge single-document mode binds word to data.mergedDocument', eq(nextBindingsAfter('mailMerge', {}, { success: true, data: { mode: 'singleDocument', mergedDocument: '合订1.docx', sourceDocument: 'W0.docx' } }, base).word, '合订1.docx'));
  check('mailMerge split mode (no mergedDocument) clears word binding rather than keeping the master', eq(nextBindingsAfter('mailMerge', { splitDir: 'C:\\out' }, { success: true, data: { mode: 'splitByRecord', sourceDocument: 'W0.docx', files: ['a.docx'] } }, base), { excel: 'E0.xlsx', ppt: 'P0.pptx' }));
  // 邮件合并可能先建出新活动文档、再因 shortfall（如单文档模式存盘失败）把 success 翻成 false：绑定也要跟上。
  check('mailMerge shortfall after creating the merged doc still moves word to mergedDocument (not left on the master)', eq(nextBindingsAfter('mailMerge', {}, { success: false, data: { mode: 'singleDocument', mergedDocument: '合订1.docx', sourceDocument: 'W0.docx', saveFailure: 'target exists' } }, base).word, '合订1.docx'));
  check('mailMerge split-mode shortfall clears word (active doc unknown) instead of keeping the master', eq(nextBindingsAfter('mailMerge', {}, { success: false, data: { mode: 'splitByRecord', sourceDocument: 'W0.docx', files: ['a.docx'] } }, base), { excel: 'E0.xlsx', ppt: 'P0.pptx' }));
  check('a failed mailMerge with no execution metadata leaves the binding untouched', eq(nextBindingsAfter('mailMerge', {}, { success: false, error: 'dataFile required' }, base), base));
  // 不修改入参 / 无关 action
  const src = clone(base);
  nextBindingsAfter('openWorkbook', {}, { success: true, data: { name: 'B.xlsx' } }, src);
  check('nextBindingsAfter never mutates the bindings object it was given', eq(src, base));
  check('unrelated actions (writes/reads) leave bindings untouched', eq(nextBindingsAfter('setCellValue', {}, { success: true, data: {} }, base), base) && eq(nextBindingsAfter('insertText', {}, { success: true, data: {} }, base), base));
  check('blank/undefined names never become bindings', eq(nextBindingsAfter('openWorkbook', {}, { success: true, data: { name: '   ' } }, base), { word: 'W0.docx', ppt: 'P0.pptx' }));
}

// ==================== ④ executeMethod 注入/绑定（in-process 桩 comHost）====================
const originalInvoke = comHost.invoke;
const originalExecute = wpsClient.executeMethod;
let calls = [];
let responder = async () => ({ success: true, data: {} });
comHost.invoke = async (action, params) => {
  calls.push({ action, params: clone(params || {}) });
  return responder(action, params);
};
try {
  resetBindings();
  // open A -> open B (raw, no appType) -> write gets B guard
  responder = async (action) => (action === 'openWorkbook' ? { success: true, data: { name: 'A.xlsx', path: 'C:\\t\\A.xlsx' } } : { success: true, data: {} });
  await wpsClient.executeMethod('openWorkbook', { path: 'C:\\t\\A.xlsx' }, 'et');
  check('after open_workbook(A) the excel binding is A.xlsx', getTargetBindings().excel === 'A.xlsx' && !getTargetBindings().word);
  calls = [];
  responder = async () => ({ success: true, data: { name: 'B.xlsx', path: 'C:\\t\\B.xlsx' } });
  await wpsClient.executeMethod('openWorkbook', { path: 'C:\\t\\B.xlsx' }); // raw: no appType/params.appType
  check('raw openWorkbook (no appType) is bypassed and moves the binding to B.xlsx', calls.length === 1 && calls[0].params.__targetApp === undefined && calls[0].params.__targetName === undefined && getTargetBindings().excel === 'B.xlsx', JSON.stringify(calls[0] && calls[0].params));
  calls = [];
  responder = async () => ({ success: true, data: {} });
  await wpsClient.executeMethod('setCellValue', { sheet: 'Sheet1', row: 1, col: 1, value: 'x' }, 'et');
  check('a first-party write injects the excel binding into the bridge params (without touching real params)', eq(calls[0].params, { sheet: 'Sheet1', row: 1, col: 1, value: 'x', __targetApp: 'excel', __targetName: 'B.xlsx' }));
  calls = [];
  await wpsClient.executeMethod('setCellValue', { row: 1, col: 1, value: 'x', __targetApp: 'excel', __targetName: 'Explicit.xlsx' }, 'et');
  check('explicit __target* from the caller is not overwritten', calls[0].params.__targetApp === 'excel' && calls[0].params.__targetName === 'Explicit.xlsx');
  calls = [];
  await wpsClient.executeMethod('save', { appType: 'excel' });
  check('raw save with params.appType gets the binding guard', calls[0].params.__targetApp === 'excel' && calls[0].params.__targetName === 'B.xlsx');
  calls = [];
  await wpsClient.executeMethod('save', {});
  check('raw save without any appType cannot be attributed -> no guard injected', calls[0].params.__targetApp === undefined && calls[0].params.__targetName === undefined);
  calls = [];
  responder = async () => ({ success: false, error: 'boom' });
  await wpsClient.executeMethod('openWorkbook', { path: 'C:\\t\\C.xlsx' });
  check('a failed open leaves the binding untouched', getTargetBindings().excel === 'B.xlsx');
  responder = async () => ({ success: true, data: { closed: 'B.xlsx', saved: false, saveRequested: false } });
  calls = [];
  await wpsClient.executeMethod('closeWorkbook', { save: false }); // raw: no appType
  check('raw closeWorkbook (no appType) is guarded with the method-derived app and clears the binding after closing it', calls[0].params.__targetApp === 'excel' && calls[0].params.__targetName === 'B.xlsx' && getTargetBindings().excel === undefined, JSON.stringify(calls[0] && calls[0].params));
  // saveAs via executeMethod updates the binding from the response
  responder = async () => ({ success: true, data: { path: 'C:\\t\\renamed.xlsx', outputPath: 'C:\\t\\renamed.xlsx', appType: 'excel', app: 'excel' } });
  await wpsClient.executeMethod('saveAs', { outputPath: 'C:\\t\\renamed.xlsx', overwrite: true });
  check('saveAs updates the excel binding to the response basename', getTargetBindings().excel === 'renamed.xlsx');
  // write_range / read_range 走的是 wps-client 的旧方法 setRangeData/getRangeData，它们必须同样经过守卫
  // （否则最常用的写入口会绕过写前守卫）。
  calls = [];
  responder = async () => ({ success: true, data: { data: [['ok']] } });
  const grid = await wpsClient.getRangeData(undefined, 'A1');
  check('legacy getRangeData (read_range) now goes through executeMethod and gets the binding guard', eq(grid, [['ok']]) && calls[0].action === 'getRangeData' && calls[0].params.__targetApp === 'excel' && calls[0].params.__targetName === 'renamed.xlsx' && calls[0].params.range === 'A1', JSON.stringify(calls[0] && calls[0].params));
  calls = [];
  responder = async () => ({ success: true, data: {} });
  const wrote = await wpsClient.setRangeData(undefined, 'A1', [['v']]);
  check('legacy setRangeData (write_range) now goes through executeMethod and gets the binding guard', wrote === true && calls[0].action === 'setRangeData' && calls[0].params.__targetApp === 'excel' && calls[0].params.__targetName === 'renamed.xlsx' && eq(calls[0].params.data, [['v']]), JSON.stringify(calls[0] && calls[0].params));
  calls = [];
  responder = async () => ({ success: false, error: 'TARGET_MISMATCH：当前活动工作簿是「Other.xlsx」，会话锁定目标是「renamed.xlsx」，本次动作未执行，文件未被修改。（动作：setRangeData）下一步：用 wps_excel_switch_workbook 切回「renamed.xlsx」后再试。', errorType: 'TARGET_MISMATCH' });
  let mismatchErr = null;
  try { await wpsClient.setRangeData(undefined, 'A1', [['v']]); } catch (e) { mismatchErr = e; }
  check('a guarded write_range raises the TARGET_MISMATCH text instead of a bare boolean false', !!mismatchErr && /^TARGET_MISMATCH：/.test(String(mismatchErr.message)) && String(mismatchErr.message).includes('wps_excel_switch_workbook'), String(mismatchErr && mismatchErr.message).slice(0, 120));
  calls = [];
  responder = async () => ({ success: false, error: 'some other bridge failure' });
  let generic = null;
  try { generic = await wpsClient.setRangeData(undefined, 'A1', [['v']]); } catch (e) { generic = 'THREW:' + e.message; }
  check('a non-guard setRangeData failure keeps the old boolean-false contract', generic === false);
  calls = [];
  let readErr = null;
  try { await wpsClient.getRangeData(undefined, 'A1'); } catch (e) { readErr = e; }
  check('a failed getRangeData still throws (guard refusals are not mistaken for an empty range)', !!readErr && /some other bridge failure/.test(String(readErr.message)));

  // ---- PPT: binding <-> pptTargetName sync, presentationName eligibility ----
  resetBindings();
  calls = [];
  responder = async (action) => (action === 'openPresentation' ? { success: true, data: { name: 'P1.pptx', path: 'C:\\t\\P1.pptx' } } : { success: true, data: {} });
  await wpsClient.executeMethod('openPresentation', { path: 'C:\\t\\P1.pptx', readOnly: true }, 'wpp');
  check('openPresentation does not receive presentationName / __target* (lifecycle bypass)', calls[0].params.presentationName === undefined && calls[0].params.__targetApp === undefined && calls[0].params.__targetName === undefined, JSON.stringify(calls[0].params));
  check('openPresentation auto-syncs both the ppt binding and pptTargetName', getTargetBindings().ppt === 'P1.pptx' && getPptTarget() === 'P1.pptx');
  calls = [];
  await wpsClient.executeMethod('addSlide', { layout: 'blank' }, 'wpp');
  check('a PPT content action gets both presentationName=P1 and the guard __target*', calls[0].params.presentationName === 'P1.pptx' && calls[0].params.__targetApp === 'ppt' && calls[0].params.__targetName === 'P1.pptx', JSON.stringify(calls[0].params));
  calls = [];
  await wpsClient.executeMethod('addSlide', { layout: 'blank', presentationName: 'Explicit.pptx' }, 'wpp');
  check('explicit presentationName is preserved while the guard still uses the binding', calls[0].params.presentationName === 'Explicit.pptx' && calls[0].params.__targetName === 'P1.pptx');
  calls = [];
  responder = async (action) => (action === 'openPresentation' ? { success: true, data: { name: 'P2.pptx', path: 'C:\\t\\P2.pptx' } } : { success: true, data: {} });
  await wpsClient.executeMethod('openPresentation', { path: 'C:\\t\\P2.pptx' }, 'wpp');
  check('opening P2 moves BOTH the ppt binding and pptTargetName (no stale P1 lock)', getTargetBindings().ppt === 'P2.pptx' && getPptTarget() === 'P2.pptx' && calls[0].params.presentationName === undefined && calls[0].params.__targetName === undefined, JSON.stringify({ b: getTargetBindings(), p: getPptTarget(), c: calls[0].params }));
  calls = [];
  await wpsClient.executeMethod('getSlideCount', {}, 'wpp');
  check('after lock P1 -> open P2, the next PPT action injects P2 (not the stale P1)', calls[0].params.presentationName === 'P2.pptx' && calls[0].params.__targetName === 'P2.pptx');
  calls = [];
  await wpsClient.executeMethod('getOpenPresentations', {}, 'wpp');
  check('getOpenPresentations is guarded but never receives presentationName (bridge key table rejects it)', calls[0].params.__targetName === 'P2.pptx' && calls[0].params.presentationName === undefined, JSON.stringify(calls[0].params));
  calls = [];
  await wpsClient.executeMethod('endSlideShow', {}, 'wpp');
  check('endSlideShow never receives presentationName', calls[0].params.presentationName === undefined && calls[0].params.__targetName === 'P2.pptx');
  calls = [];
  await wpsClient.executeMethod('save', { appType: 'ppt' });
  check('raw save with appType=ppt is guarded but does not receive presentationName (unknown parameter for save)', calls[0].params.__targetName === 'P2.pptx' && calls[0].params.presentationName === undefined);
  calls = [];
  await wpsClient.executeMethod('saveAs', { appType: 'ppt', outputPath: 'C:\\t\\deck2.pptx', overwrite: true });
  check('raw saveAs with appType=ppt is guarded but does not receive presentationName', calls[0].params.__targetName === 'P2.pptx' && calls[0].params.presentationName === undefined);
  calls = [];
  await wpsClient.executeMethod('getAppInfo', {}, 'wpp');
  check('raw getAppInfo with appType=wpp is not given presentationName', calls[0].params.presentationName === undefined);
  // raw closePresentation without appType: guard uses method-derived app; clears both binding & pptTargetName
  calls = [];
  responder = async () => ({ success: true, data: { closed: 'P2.pptx', saved: false, saveRequested: false } });
  await wpsClient.executeMethod('closePresentation', { save: false });
  check('raw closePresentation (no appType) is guarded with the method-derived app, no presentationName, and clears binding + pptTargetName', calls[0].params.__targetName === 'P2.pptx' && calls[0].params.presentationName === undefined && getTargetBindings().ppt === undefined && getPptTarget() === undefined, JSON.stringify(calls[0].params));
  // set_active_target's lock (both set) is respected by injection
  setPptTarget('Manual.pptx');
  setTargetBinding('ppt', 'Manual.pptx');
  calls = [];
  responder = async () => ({ success: true, data: {} });
  await wpsClient.executeMethod('addSlide', { layout: 'blank' }, 'wpp');
  check('a manual lock (both set) injects presentationName + guard', calls[0].params.presentationName === 'Manual.pptx' && calls[0].params.__targetName === 'Manual.pptx');
  resetBindings();

  // ---- createPresentation: response has no name -> follow-up getActivePresentation ----
  calls = [];
  responder = async (action) => (action === 'createPresentation' ? { success: true } : action === 'getActivePresentation' ? { success: true, data: { name: '演示文稿7', path: 'C:\\t\\演示文稿7' } } : { success: true, data: {} });
  await wpsClient.executeMethod('createPresentation', {}, 'wpp');
  check('createPresentation without a name in its response binds the new deck via getActivePresentation', eq(calls.map((c) => c.action), ['createPresentation', 'getActivePresentation']) && getTargetBindings().ppt === '演示文稿7' && getPptTarget() === '演示文稿7', JSON.stringify({ calls: calls.map((c) => c.action), b: getTargetBindings() }));
  calls = [];
  resetBindings();
  responder = async (action) => (action === 'createPresentation' ? { success: true } : { success: false, error: 'No active presentation' });
  const created = await wpsClient.executeMethod('createPresentation', {}, 'wpp');
  check('createPresentation still succeeds when the follow-up lookup fails; no binding is invented', created.success === true && getTargetBindings().ppt === undefined && getPptTarget() === undefined);
  // createPresentation when a previous deck was bound: old binding must not survive as the new target
  resetBindings();
  setTargetBinding('ppt', 'Old.pptx');
  calls = [];
  responder = async (action) => (action === 'createPresentation' ? { success: true } : action === 'getActivePresentation' ? { success: true, data: { name: 'New.pptx' } } : { success: true, data: {} });
  await wpsClient.executeMethod('createPresentation', {}, 'wpp');
  check('createPresentation replaces a previous deck binding with the newly active deck', getTargetBindings().ppt === 'New.pptx' && getPptTarget() === 'New.pptx');
  resetBindings();
} finally {
  comHost.invoke = originalInvoke;
  wpsClient.executeMethod = originalExecute;
  resetBindings();
}

// ==================== ⑤ presentationName 注入资格 vs 桥键表 / 第一方调用点 ====================
{
  // 与 host/wps-actions.ps1 的 $script:ActionParamKeys 对照：接受 presentationName 的动作集合。
  const hostLines = readFileSync('host/wps-actions.ps1', 'utf8').split(/\r?\n/);
  const keyStart = hostLines.findIndex((l) => l.startsWith('$script:ActionParamKeys = @{'));
  const acceptsPN = new Set();
  const keyTable = new Map();
  for (let i = keyStart + 1; keyStart >= 0 && i < hostLines.length; i++) {
    if (hostLines[i].startsWith('}')) break;
    const m = /^\s*'([A-Za-z0-9]+)' = @\(([^)]*)\)/.exec(hostLines[i]);
    if (!m) continue;
    const keys = m[2].split(',').map((s) => s.trim().replace(/^'|'$/g, '')).filter(Boolean);
    keyTable.set(m[1], keys);
    if (keys.includes('presentationName')) acceptsPN.add(m[1]);
  }
  check('bridge ActionParamKeys table parsed with presentationName-bearing actions', acceptsPN.size >= 70 && keyTable.size >= 250, `acceptsPN=${acceptsPN.size} table=${keyTable.size}`);

  // 扫描 mcp/src 里以 WpsAppType.PRESENTATION 作为第三参的 executeMethod 调用点。
  function walk(dir) {
    const out = [];
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) out.push(...walk(p));
      else if (p.endsWith('.ts')) out.push(p);
    }
    return out;
  }
  const calledWithPresentation = new Map();
  for (const file of walk('mcp/src/tools')) {
    const src = readFileSync(file, 'utf8');
    let idx = 0;
    while ((idx = src.indexOf('executeMethod', idx)) >= 0) {
      let i = idx + 'executeMethod'.length;
      if (src[i] === '<') {
        let depth = 0;
        for (; i < src.length; i++) {
          if (src[i] === '<') depth++;
          else if (src[i] === '>') { depth--; if (depth === 0) { i++; break; } }
        }
      }
      while (i < src.length && /\s/.test(src[i])) i++;
      if (src[i] !== '(') { idx += 10; continue; }
      let depth = 0;
      let end = -1;
      let quote = null;
      for (let j = i; j < src.length; j++) {
        const ch = src[j];
        if (quote) { if (ch === '\\') j++; else if (ch === quote) quote = null; continue; }
        if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue; }
        if (ch === '(') depth++;
        else if (ch === ')') { depth--; if (depth === 0) { end = j; break; } }
      }
      if (end < 0) { idx += 10; continue; }
      const call = src.slice(i, end);
      const m = /^\(\s*['"]([A-Za-z0-9]+)['"]/.exec(call);
      if (m && /WpsAppType\.PRESENTATION/.test(call)) {
        if (!calledWithPresentation.has(m[1])) calledWithPresentation.set(m[1], file);
      }
      idx = end;
    }
  }
  const lifecycleOrList = new Set(['openPresentation', 'switchPresentation', 'createPresentation', 'closePresentation', 'getOpenPresentations', 'endSlideShow']);
  const missingFromTable = [];
  const notAccepting = [];
  for (const method of calledWithPresentation.keys()) {
    if (lifecycleOrList.has(method)) continue;
    const keys = keyTable.get(method);
    if (!keys) missingFromTable.push(method); // 键表未登记 -> 桥不校验额外键（presentationName 被忽略）
    else if (!keys.includes('presentationName')) notAccepting.push(method);
  }
  check('every first-party PPT action that should get presentationName is accepted by the bridge key table', notAccepting.length === 0, notAccepting.join(', '));
  check('PPT action scan found the expected call sites (>= 60)', calledWithPresentation.size >= 60, 'methods=' + calledWithPresentation.size + ' unregistered=' + missingFromTable.join(','));
  check('unregistered but callable actions are limited to the known ones (setThemeColors)', missingFromTable.every((m) => m === 'setThemeColors'), missingFromTable.join(','));
  resetBindings();
  setTargetBinding('ppt', 'DECK.pptx');
  setPptTarget('DECK.pptx');
  const injectMismatch = [];
  const bypassInjected = [];
  const originalInvoke5 = comHost.invoke;
  const firstPartyMethods = [...calledWithPresentation.keys()].filter((m) => m !== 'setThemeColors');
  comHost.invoke = async (action, params) => {
    calls.push({ action, params: clone(params || {}) });
    return { success: true, data: {} };
  };
  try {
    for (const method of firstPartyMethods) {
      // 每个动作前重置：open/switch/create/close 的桩响应没有名字，成功后会把绑定清掉/换掉，不能带到下一个动作。
      resetBindings();
      setTargetBinding('ppt', 'DECK.pptx');
      setPptTarget('DECK.pptx');
      calls = [];
      responder = async () => ({ success: true, data: {} });
      await wpsClient.executeMethod(method, {}, 'wpp');
      const got = calls[0] && calls[0].params ? calls[0].params.presentationName : undefined;
      if (lifecycleOrList.has(method)) {
        if (got !== undefined) bypassInjected.push(method);
      } else if (got !== 'DECK.pptx') {
        injectMismatch.push(method + '=' + got);
      }
    }
  } finally {
    comHost.invoke = originalInvoke5;
    resetBindings();
  }
  check('presentationName is injected for every non-lifecycle PPT tool action called with PRESENTATION', injectMismatch.length === 0, injectMismatch.join(', '));
  check('lifecycle/list/slideshow PPT actions never receive presentationName', bypassInjected.length === 0, bypassInjected.join(', '));
}

// ==================== ⑥ open_* 成功文案回显生效模式（stub wpsClient.executeMethod）====================
{
  const workbookMod = require(resolve('mcp/dist/tools/excel/workbook.js'));
  const documentMod = require(resolve('mcp/dist/tools/word/document.js'));
  const presentationMod = require(resolve('mcp/dist/tools/ppt/presentation.js'));
  const RO = '生效模式：只读（默认；要保存需 readOnly:false 重开或 save_as）';
  const RW = '生效模式：可写（readOnly:false）';
  let seen = null;
  wpsClient.executeMethod = async (method, params, appType) => {
    seen = { method, params: clone(params || {}), appType };
    return { success: true, data: { name: 'X', path: 'C:\\tmp\\X', message: 'ok', documentName: 'X' } };
  };
  try {
    let res = await workbookMod.openWorkbookHandler({ path: 'C:\\tmp\\A.xlsx' });
    check('open_workbook default: text echoes 只读 and params.readOnly is still true', res.success && String(res.content[0].text).includes(RO) && seen.method === 'openWorkbook' && seen.params.readOnly === true, String(res.content[0].text).replace(/\n/g, ' | '));
    res = await workbookMod.openWorkbookHandler({ path: 'C:\\tmp\\A.xlsx', readOnly: false });
    check('open_workbook readOnly:false: text echoes 可写 and params.readOnly is false', res.success && String(res.content[0].text).includes(RW) && !String(res.content[0].text).includes(RO) && seen.params.readOnly === false, String(res.content[0].text).replace(/\n/g, ' | '));
    res = await documentMod.openDocumentHandler({ path: 'C:\\tmp\\A.docx' });
    check('open_document default: text echoes 只读 and params.readOnly is still true', res.success && String(res.content[0].text).includes(RO) && seen.method === 'openDocument' && seen.params.readOnly === true, String(res.content[0].text).replace(/\n/g, ' | '));
    res = await documentMod.openDocumentHandler({ path: 'C:\\tmp\\A.docx', readOnly: false });
    check('open_document readOnly:false: text echoes 可写', res.success && String(res.content[0].text).includes(RW) && seen.params.readOnly === false, String(res.content[0].text).replace(/\n/g, ' | '));
    res = await presentationMod.openPresentationHandler({ path: 'C:\\tmp\\A.pptx' });
    check('open_presentation default: text echoes 只读 and params.readOnly is still true', res.success && String(res.content[0].text).includes(RO) && seen.method === 'openPresentation' && seen.params.readOnly === true, String(res.content[0].text).replace(/\n/g, ' | '));
    res = await presentationMod.openPresentationHandler({ path: 'C:\\tmp\\A.pptx', readOnly: false });
    check('open_presentation readOnly:false: text echoes 可写', res.success && String(res.content[0].text).includes(RW) && seen.params.readOnly === false, String(res.content[0].text).replace(/\n/g, ' | '));
    // 描述仍保留默认只读/readOnly:false 的关键约束（不影响已广告的 byte 预算）
    check('open descriptions still say default readOnly=true and readOnly:false', /默认以只读打开/.test(workbookMod.openWorkbookDefinition.description) && /readOnly:false/.test(workbookMod.openWorkbookDefinition.description) && /默认以只读打开/.test(documentMod.openDocumentDefinition.description) && /默认以只读打开/.test(presentationMod.openPresentationDefinition.description));
    // 失败时不追加“生效模式”
    wpsClient.executeMethod = async () => ({ success: false, error: 'nope' });
    const failedOpen = await workbookMod.openWorkbookHandler({ path: 'C:\\tmp\\nope.xlsx' });
    check('a failed open does not claim any effective mode', failedOpen.success === false && !String(failedOpen.content[0].text).includes('生效模式'));
  } finally {
    wpsClient.executeMethod = originalExecute;
  }
}

// ==================== ⑦ wps_ppt_set_active_target handler -> 绑定同步 ====================
{
  const { setActiveTargetHandler } = require(resolve('mcp/dist/tools/ppt/presentation.js'));
  resetBindings();
  const seenMethods = [];
  try {
    wpsClient.executeMethod = async (method) => {
      seenMethods.push(method);
      return { success: true, data: { presentations: [{ name: 'deck.pptx' }, { name: 'other.pptx' }] } };
    };
    let res = await setActiveTargetHandler({ name: 'deck.pptx' });
    check('set_active_target(matched) records both the legacy lock and the ppt binding', res.success === true && getPptTarget() === 'deck.pptx' && getTargetBindings().ppt === 'deck.pptx');
    res = await setActiveTargetHandler({ name: 'not-open.pptx' });
    check('set_active_target(unmatched) still reports failure but records both (FIXES 88 behaviour kept)', res.success === false && getPptTarget() === 'not-open.pptx' && getTargetBindings().ppt === 'not-open.pptx');
    res = await setActiveTargetHandler({ clear: true });
    check('set_active_target(clear) clears both the legacy lock and the ppt binding', res.success === true && getPptTarget() === undefined && getTargetBindings().ppt === undefined);
    wpsClient.executeMethod = async () => { throw new Error('list failed'); };
    res = await setActiveTargetHandler({ name: 'later.pptx' });
    check('set_active_target(list throws) still reports failure and records both', res.success === false && getPptTarget() === 'later.pptx' && getTargetBindings().ppt === 'later.pptx');
    // 只读列表调用没有第三参：在已有绑定/锁时不会被守卫拦（app 无法推导）
    check('set_active_target looks up the open list without appType (so an existing binding cannot block the lookup)', seenMethods.length === 2 && seenMethods.every((m) => m === 'getOpenPresentations'));
  } finally {
    wpsClient.executeMethod = originalExecute;
    resetBindings();
  }
}

// ==================== ⑧ 静态一致性：客户端豁免名单 == host 名单；host 编码与剥键顺序 ====================
{
  const hostPath = 'host/wps-com-host.ps1';
  const hostBuf = readFileSync(hostPath);
  const host = hostBuf.toString('utf8');
  check('host/wps-com-host.ps1 keeps its UTF-8 BOM and CRLF line endings', hostBuf[0] === 0xEF && hostBuf[1] === 0xBB && hostBuf[2] === 0xBF && (host.match(/\r\n/g) || []).length === (host.match(/\n/g) || []).length);
  const m = /\$script:TargetGuardBypass = @\(([\s\S]*?)\)/.exec(host);
  const hostBypass = m ? [...m[1].matchAll(/'([A-Za-z0-9]+)'/g)].map((x) => x[1]) : [];
  check('host $script:TargetGuardBypass matches the client TARGET_GUARD_BYPASS_ACTIONS exactly', eq([...hostBypass].sort(), [...TARGET_GUARD_BYPASS_ACTIONS].sort()), JSON.stringify(hostBypass));
  check('host guard reads __targetApp/__targetName and removes both internal keys before dispatch', host.includes("Properties['__targetApp']") && host.includes("Properties['__targetName']") && host.includes("Properties.Remove('__targetApp')") && host.includes("Properties.Remove('__targetName')"));
  const guardPos = host.indexOf('Get-WpsAppRegistered $guardKind');
  const dispatchPos = host.indexOf('Invoke-WpsAction -Action $action -Params $paramsJson');
  const stripPos = host.indexOf("Properties.Remove('__targetApp')");
  check('host order: strip internal keys -> read-only guard -> Invoke-WpsAction', stripPos > 0 && guardPos > stripPos && dispatchPos > guardPos, `strip=${stripPos} guard=${guardPos} dispatch=${dispatchPos}`);
  check('host guard uses read-only Get-WpsAppRegistered (never starts WPS) and returns TARGET_MISMATCH without calling the action', host.includes("Get-WpsAppRegistered $guardKind") && !/Get-WpsExcel\s+\$guardKind/.test(host) && host.includes("errorType = 'TARGET_MISMATCH'") && host.includes('TARGET_MISMATCH：') && /continue\s*\r?\n[\s\S]{0,200}?\$paramsJson = '{}'/.test(host));
  const guardText = (host.match(/function Get-TargetGuardMessage[\s\S]*?\r?\n\}/) || [''])[0];
  check('TARGET_MISMATCH text names the active object, the locked target, the action and a switch_* next step', /当前活动/.test(guardText) && /会话锁定目标/.test(guardText) && /（动作：/.test(guardText) && /下一步：/.test(guardText) && /switchTool/.test(guardText) && /TARGET_MISMATCH：/.test(guardText));
  const clientTs = readFileSync('mcp/src/client/wps-client.ts', 'utf8');
  check('wps-client.ts exports the agreed API (getTargetBindings/setTargetBinding/appFromAppType/appFromLifecycleMethod/isTargetGuardBypass/targetInjectionFor/nextBindingsAfter)', ['getTargetBindings', 'setTargetBinding', 'appFromAppType', 'appFromLifecycleMethod', 'isTargetGuardBypass', 'targetInjectionFor', 'nextBindingsAfter'].every((name) => new RegExp('export (function|const) ' + name + '\\b').test(clientTs)));
  const presentationTs = readFileSync('mcp/src/tools/ppt/presentation.ts', 'utf8');
  check('wps_ppt_set_active_target handler syncs setTargetBinding on lock, failure and clear', (presentationTs.match(/setTargetBinding\('ppt', name\)/g) || []).length >= 2 && /setTargetBinding\('ppt', undefined\)/.test(presentationTs));
}

// ==================== ⑨ 桩 host：直接驱动真实 host/wps-com-host.ps1 的守卫协议（不需要 WPS / COM）====================
// 把 host 脚本复制到临时目录，旁边放一个只实现 Get-WpsAppRegistered / Invoke-WpsAction 等几个函数的桩
// wps-actions.ps1（UTF-8 BOM；活动对象名从文件读，动作只 echo 不碰 WPS），用 Windows PowerShell 5.1 起真实宿主主循环。
// 验证：命中放行且内部键在派发前被剥掉；不一致/无活动对象 → TARGET_MISMATCH 且动作未被调用、状态空闲、后续请求正常；
// open/switch/create 豁免；close* 不豁免；excel/word/ppt 三应用与别名（et/wps/wpp）。
if (process.platform !== 'win32') {
  check('桩 host 守卫协议测试（Windows PowerShell 5.1）跳过：非 Windows', true, process.platform);
} else {
  const ROOT = mkdtempSync(join(tmpdir(), 'wps-target-host-unit-'));
  const activeFile = join(ROOT, 'active.txt');
  const logFile = join(ROOT, 'actions.log');
  const stateDir = join(ROOT, 'state');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let host = null;
  let stderr = '';
  try {
    writeFileSync(activeFile, 'A.xlsx', 'utf8');
    mkdirSync(stateDir, { recursive: true });
    copyFileSync('host/wps-com-host.ps1', join(ROOT, 'wps-com-host.ps1'));
    const STUB = `$script:ActionParamKeys = @{}
$script:ActionNestedParams = @{}
function Format-WpsErrorText([string]$text, [string]$action) {
    if ([string]::IsNullOrWhiteSpace($text)) { return $text }
    $t = $text.Trim()
    if ($t.Contains('（动作：')) { return $t }
    return ($t + '（动作：' + $action + '）下一步：stub。')
}
function Get-WpsAppRegistered([string]$kind) {
    $active = ''
    try { $active = [string](Get-Content -LiteralPath $env:WPS_OFFICE_STUB_ACTIVE -Raw -ErrorAction Stop).Trim() } catch { }
    if ($active -eq '__none__') { return $null }
    $item = if ($active) { [pscustomobject]@{ Name = $active } } else { $null }
    return [pscustomobject]@{ ActiveWorkbook = $item; ActiveDocument = $item; ActivePresentation = $item }
}
function Invoke-WpsAction {
    param([string]$Action, [string]$Params = '{}')
    if ($Action -eq '__warmup') { return }
    if ($env:WPS_OFFICE_STUB_LOG) { Add-Content -LiteralPath $env:WPS_OFFICE_STUB_LOG -Value ($Action + '|' + $Params) -Encoding UTF8 }
    $p = $null
    try { $p = $Params | ConvertFrom-Json } catch { $p = $null }
    $script:WpsResult = @{ success = $true; data = @{ echo = $Action; params = $p } }
}
function Invoke-WpsOrphanReclaim { return @() }
function Save-WpsOwnedApps { }
function Close-WpsAppsStartedByUs { return @() }
`;
    // PS 5.1 按 ANSI 读无 BOM 脚本会把中文字符串读坏 —— 桩脚本必须带 BOM（真实 wps-actions.ps1 也带）。
    writeFileSync(join(ROOT, 'wps-actions.ps1'), '\uFEFF' + STUB.replace(/\n/g, '\r\n'), 'utf8');
    const psExe = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    host = spawn(psExe, ['-NoProfile', '-NoLogo', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', join(ROOT, 'wps-com-host.ps1')], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      env: {
        ...process.env,
        WPS_OFFICE_STATE_DIR: stateDir,
        WPS_OFFICE_MUTEX_NAME: 'Local\\dsh-target-host-unit-' + process.pid + '-' + Date.now(),
        WPS_OFFICE_STUB_ACTIVE: activeFile,
        WPS_OFFICE_STUB_LOG: logFile,
      },
    });
    const frames = [];
    let buf = '';
    host.stdout.on('data', (d) => {
      buf += d.toString('utf8');
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (line) { try { frames.push(JSON.parse(line)); } catch { frames.push({ raw: line }); } }
      }
    });
    host.stderr.on('data', (d) => { stderr += d.toString(); });
    let nextId = 1;
    const request = async (action, params) => {
      const id = nextId++;
      host.stdin.write(JSON.stringify({ id, action, params }) + '\n');
      for (let n = 0; n < 400; n++) {
        const hit = frames.find((f) => f.id === id);
        if (hit) return hit;
        await sleep(25);
      }
      throw new Error('stub host timeout waiting for ' + action);
    };
    const logLines = () => {
      try { return readFileSync(logFile, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean); } catch { return []; }
    };
    const hostState = () => { try { return JSON.parse(readFileSync(join(stateDir, 'com-host.json'), 'utf8')); } catch { return {}; } };
    const setActive = (name) => writeFileSync(activeFile, name, 'utf8');

    for (let n = 0; n < 400 && !frames.some((f) => f.ready === true); n++) await sleep(25);
    check('host stub: real host main loop starts and emits ready', frames.some((f) => f.ready === true), JSON.stringify(frames[0] || {}).slice(0, 100));

    // 命中：放行，__target* 在进 action 前被剥掉
    let r = await request('setCellValue', { sheet: 'S', row: 1, col: 1, value: 'x', __targetApp: 'excel', __targetName: 'A.xlsx' });
    let log = logLines();
    check('host stub: matching active target executes and strips __target* before dispatch', r.ok === true && r.result && r.result.success === true && log.length === 1 && log[0] === 'setCellValue|{"sheet":"S","row":1,"col":1,"value":"x"}', log[0] || JSON.stringify(r).slice(0, 140));

    // 不一致：拒绝、不执行、结构化错误、状态 idle
    setActive('B.xlsx');
    let before = logLines().length;
    r = await request('setCellValue', { sheet: 'S', __targetApp: 'excel', __targetName: 'A.xlsx' });
    const e = r.result || {};
    check('host stub: mismatch returns ok=false/success=false/errorType=TARGET_MISMATCH and executes nothing', r.ok === false && e.success === false && e.errorType === 'TARGET_MISMATCH' && logLines().length === before, JSON.stringify({ ok: r.ok, et: e.errorType }).slice(0, 120));
    check('host stub: mismatch text names active B, locked A, the action and wps_excel_switch_workbook', String(e.error || '').startsWith('TARGET_MISMATCH：') && e.error.includes('当前活动工作簿是「B.xlsx」') && e.error.includes('会话锁定目标是「A.xlsx」') && e.error.includes('（动作：setCellValue）') && e.error.includes('wps_excel_switch_workbook'), String(e.error || '').slice(0, 150));
    check('host stub: structured data carries targetApp/activeName/expectedName/action', e.data && e.data.targetApp === 'excel' && e.data.activeName === 'B.xlsx' && e.data.expectedName === 'A.xlsx' && e.data.action === 'setCellValue', JSON.stringify(e.data));
    await sleep(80);
    check('host stub: rejected call leaves host state idle (no busy flag, not stuck)', hostState().phase === 'idle' && !hostState().busySinceUtc, JSON.stringify({ phase: hostState().phase, busy: hostState().busySinceUtc }));
    r = await request('getRangeData', { range: 'A1' });
    check('host stub: the next unguarded call after a rejection is answered', r.ok === true && r.result && r.result.data && r.result.data.echo === 'getRangeData');

    // 豁免动作：open/switch/create 在期望 != 活动时也执行，内部键仍被剥掉
    before = logLines().length;
    let bypassOk = true;
    for (const [action, params] of [
      ['openWorkbook', { path: 'C:\\x\\A.xlsx', __targetApp: 'excel', __targetName: 'A.xlsx' }],
      ['switchWorkbook', { name: 'A.xlsx', __targetApp: 'excel', __targetName: 'A.xlsx' }],
      ['createWorkbook', { __targetApp: 'excel', __targetName: 'A.xlsx' }],
      ['openDocument', { path: 'C:\\x\\W.docx', __targetApp: 'word', __targetName: 'W.docx' }],
      ['switchDocument', { name: 'W.docx', __targetApp: 'word', __targetName: 'W.docx' }],
      ['createDocument', { __targetApp: 'word', __targetName: 'W.docx' }],
      ['openPresentation', { path: 'C:\\x\\P.pptx', __targetApp: 'ppt', __targetName: 'P.pptx' }],
      ['switchPresentation', { name: 'P.pptx', __targetApp: 'ppt', __targetName: 'P.pptx' }],
      ['createPresentation', { __targetApp: 'ppt', __targetName: 'P.pptx' }],
    ]) {
      const n0 = logLines().length;
      const rr = await request(action, params);
      const l = logLines();
      if (!(rr.ok === true && l.length === n0 + 1 && !l[l.length - 1].includes('__target'))) bypassOk = false;
    }
    check('host stub: all 9 open/switch/create bypass actions execute despite active(B) != expected and strip internal keys', bypassOk && logLines().length === before + 9, 'logged=' + (logLines().length - before));

    // close* 不豁免：不一致拒绝，一致才执行
    before = logLines().length;
    r = await request('closeWorkbook', { save: false, __targetApp: 'excel', __targetName: 'A.xlsx' });
    check('host stub: closeWorkbook on mismatch is refused and not executed', r.ok === false && r.result.errorType === 'TARGET_MISMATCH' && logLines().length === before, String(r.result && r.result.error || '').slice(0, 90));
    setActive('A.xlsx');
    r = await request('closeWorkbook', { save: false, __targetApp: 'excel', __targetName: 'A.xlsx' });
    check('host stub: closeWorkbook on the matching target executes with stripped params', r.ok === true && logLines().length === before + 1 && logLines()[before] === 'closeWorkbook|{"save":false}', logLines()[before] || '');

    // 无活动对象（应用未注册 / 应用在但没有活动对象）→ 明确的“当前没有打开的…”
    before = logLines().length;
    setActive('__none__');
    r = await request('setCellValue', { __targetApp: 'excel', __targetName: 'A.xlsx' });
    check('host stub: no registered app -> 当前没有打开的工作簿（WPS表格未运行…）, nothing executed', r.ok === false && r.result.errorType === 'TARGET_MISMATCH' && r.result.error.includes('当前没有打开的工作簿') && r.result.error.includes('WPS表格') && logLines().length === before, String(r.result && r.result.error || '').slice(0, 110));
    setActive('');
    r = await request('setCellValue', { __targetApp: 'excel', __targetName: 'A.xlsx' });
    check('host stub: app running but ActiveWorkbook=$null -> still refused as no active object', r.ok === false && r.result.errorType === 'TARGET_MISMATCH' && r.result.data.activeName === '' && logLines().length === before, String(r.result && r.result.error || '').slice(0, 110));

    // word / ppt 文案与 switch 工具；别名 wpp 命中
    before = logLines().length;
    setActive('W.docx');
    r = await request('insertText', { text: 'x', __targetApp: 'word', __targetName: 'Other.docx' });
    check('host stub: word mismatch names 当前活动文档 + wps_word_switch_document and executes nothing', r.ok === false && r.result.error.includes('当前活动文档是「W.docx」') && r.result.error.includes('wps_word_switch_document') && logLines().length === before, String(r.result && r.result.error || '').slice(0, 100));
    setActive('P.pptx');
    r = await request('addSlide', { layout: 'blank', __targetApp: 'ppt', __targetName: 'Other.pptx' });
    check('host stub: ppt mismatch names 当前活动演示文稿 + wps_ppt_switch_presentation and executes nothing', r.ok === false && r.result.error.includes('当前活动演示文稿是「P.pptx」') && r.result.error.includes('wps_ppt_switch_presentation') && logLines().length === before, String(r.result && r.result.error || '').slice(0, 100));
    r = await request('addSlide', { layout: 'blank', __targetApp: 'wpp', __targetName: 'P.pptx' });
    check('host stub: alias __targetApp=wpp maps to ppt and executes on match', r.ok === true && r.result.data.echo === 'addSlide', JSON.stringify(r).slice(0, 100));
    setActive('A.xlsx');
    r = await request('setCellValue', { __targetApp: 'et', __targetName: 'A.xlsx' });
    check('host stub: alias __targetApp=et maps to excel and executes on match', r.ok === true && r.result.data.echo === 'setCellValue', JSON.stringify(r).slice(0, 100));
    r = await request('setCellValue', { __targetName: 'A.xlsx' });
    check('host stub: __targetName without __targetApp is stripped and not enforced (cannot resolve app)', r.ok === true && !logLines().slice(-1)[0].includes('__target'), logLines().slice(-1)[0] || '');

    host.stdin.write(JSON.stringify({ id: 999, action: '__shutdown', params: {} }) + '\n');
    await sleep(400);
    check('host stub: host shuts down cleanly after the protocol checks', host.exitCode !== null, 'exit=' + host.exitCode);
  } catch (error) {
    check('host stub verification crashed', false, String((error && error.message) || error).slice(0, 300) + (stderr ? ' | ' + stderr.slice(0, 200) : ''));
  } finally {
    try { if (host) host.kill(); } catch { }
    await sleep(150);
    try { rmSync(ROOT, { recursive: true, force: true }); } catch { }
  }
}

finish();
