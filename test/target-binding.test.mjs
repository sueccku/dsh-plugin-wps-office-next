// 会话级目标绑定 + 写前守卫 + open 生效模式回显（WPS 真机、单文件串行）。
//
// 验证（独立 oracle 用裸 COM 交叉核对，不只看插件自述）：
//   ① Excel：open/switch/create/saveAs/close 自动更新绑定（wps_status.targetBindings 可读）；活动 B 而绑定 A 时
//      写入被 TARGET_MISMATCH 拦下且 A/B 都未被改；switch 回 A 后写入成功；关闭非绑定对象保留绑定、关闭绑定对象
//      清除绑定；清除后读写落到当前活动的 B（不残留旧锁）。还验证原始桥结果带 errorType=TARGET_MISMATCH。
//   ② Word：open/switch/create/close 的绑定；create 第二份文档后外部把活动切回第一份 → insert 被拦且两份都没改；
//      switch 回绑定文档后插入成功；关闭绑定文档后绑定清除。
//   ③ PPT：手工锁 P1 后 create 第二份 → 绑定与 presentationName 注入都跟随新文稿（加页确实落在新文稿，不是旧锁）；
//      外部把活动切回 P1 → add_slide 被拦、两份页数不变；switch 回 P1 后加页成功；关闭绑定文稿后绑定清除。
//   ④ open_* 成功文案回显“生效模式”：Excel 默认只读 / readOnly:false 可写；PPT readOnly:false 可写。
//
// 只创建/关闭本测试在系统临时目录里自己建的 A/B 工作簿、W 文档、P 演示文稿；不碰用户文件，
// 不按名字杀 WPS，不跑整轮。Run: node test/target-binding.test.mjs
import { startServer, createReport } from './lib/harness.mjs';
import { com } from './lib/oracle.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const { check, finish } = createReport('TARGET BINDING TESTS');
const srv = startServer({ clientName: 'target-binding' });
const callTool = (name, args, ms = 30000) => srv.call(name, args, ms);
const textOf = (res) => srv.text(res);
const isOk = (res) => srv.ok(res);
const payload = (res) => srv.payload(res);
const short = (s, n = 150) => String(s || '').replace(/\s+/g, ' ').slice(0, n);

const RO_NOTE = '生效模式：只读（默认；要保存需 readOnly:false 重开或 save_as）';
const RW_NOTE = '生效模式：可写（readOnly:false）';

const DIR = mkdtempSync(join(tmpdir(), 'wps-target-binding-'));
const TAG = process.pid + '-' + Date.now();
const NAME_A = 'tb-A-' + TAG + '.xlsx';
const NAME_B = 'tb-B-' + TAG + '.xlsx';
const FILE_A = join(DIR, NAME_A);
const FILE_B = join(DIR, NAME_B);
const WORD_NAME = 'tb-W-' + TAG + '.docx';
const FILE_W = join(DIR, WORD_NAME);
const PPT_NAME = 'tb-P-' + TAG + '.pptx';
const FILE_P = join(DIR, PPT_NAME);

async function bindings() {
  const s = payload(await callTool('wps_status', {}));
  return (s && s.targetBindings) || {};
}

// ---- 裸 COM oracle（只读或激活本测试自己创建的对象；名字都是本进程唯一 tag）----
const raw = (script) => String(com(script) || '').trim();
const excelCell = (name) => raw(`$w=[Runtime.InteropServices.Marshal]::GetActiveObject('Ket.Application'); [string]$w.Workbooks.Item(${JSON.stringify(name)}).Sheets.Item(1).Range('A1').Text`);
const excelActivate = (name) => raw(`$w=[Runtime.InteropServices.Marshal]::GetActiveObject('Ket.Application'); $w.Workbooks.Item(${JSON.stringify(name)}).Activate(); 'ok'`);
const excelCount = () => raw(`$w=[Runtime.InteropServices.Marshal]::GetActiveObject('Ket.Application'); [int]$w.Workbooks.Count`);
const wordText = (name) => raw(`$w=[Runtime.InteropServices.Marshal]::GetActiveObject('Kwps.Application'); [string]$w.Documents.Item(${JSON.stringify(name)}).Content.Text`);
const wordActivate = (name) => raw(`$w=[Runtime.InteropServices.Marshal]::GetActiveObject('Kwps.Application'); $w.Documents.Item(${JSON.stringify(name)}).Activate(); 'ok'`);
const pptSlides = (name) => raw(`$p=[Runtime.InteropServices.Marshal]::GetActiveObject('Kwpp.Application'); [int]$p.Presentations.Item(${JSON.stringify(name)}).Slides.Count`);
const pptActivate = (name) => raw(`$p=[Runtime.InteropServices.Marshal]::GetActiveObject('Kwpp.Application'); $p.Presentations.Item(${JSON.stringify(name)}).Windows.Item(1).Activate(); 'ok'`);
const pptActiveName = () => raw(`$p=[Runtime.InteropServices.Marshal]::GetActiveObject('Kwpp.Application'); [string]$p.ActivePresentation.Name`);

let wordScratch; // 第二份 Word 空白文档的名字（用于收尾与外部切换）
let deck2Name; // 第二份 PPT 空白文稿的名字

async function cleanup() {
  // 只关本测试创建/打开的对象：先 switch（豁免守卫、把绑定设到该对象）再按名字 close。
  if (wordScratch) {
    try { await callTool('wps_word_close_document', { name: wordScratch, save: false }, 15000); } catch { }
  }
  for (const name of [WORD_NAME]) {
    try { await callTool('wps_word_switch_document', { name }, 15000); } catch { }
    try { await callTool('wps_word_close_document', { name, save: false }, 15000); } catch { }
  }
  for (const name of [PPT_NAME, deck2Name].filter(Boolean)) {
    try { await callTool('wps_ppt_switch_presentation', { name }, 15000); } catch { }
    try { await callTool('wps_ppt_close_presentation', { name, save: false }, 15000); } catch { }
  }
  for (const name of [NAME_A, NAME_B]) {
    try { await callTool('wps_excel_switch_workbook', { name }, 15000); } catch { }
    try { await callTool('wps_excel_close_workbook', { name, save: false }, 15000); } catch { }
  }
}

try {
  // ==================== ① Excel ====================
  // 预备两个临时工作簿（用 save_as 落盘），各自写入初始标记后关闭。
  let r = await callTool('wps_excel_create_workbook', {});
  check('excel fixture A: workbook created', isOk(r), short(textOf(r)));
  r = await callTool('wps_excel_write_range', { range: 'A1', data: [['A-orig']] });
  check('excel fixture A: marker written', isOk(r), short(textOf(r)));
  r = await callTool('wps_common_save_as', { outputPath: FILE_A, overwrite: true });
  check('excel fixture A: saved as the temp workbook', isOk(r), short(textOf(r)));
  r = await callTool('wps_excel_close_workbook', { save: false });
  check('excel fixture A: closed; close of the bound target clears the excel binding', isOk(r) && (await bindings()).excel === undefined, short(textOf(r)));

  r = await callTool('wps_excel_create_workbook', {});
  await callTool('wps_excel_write_range', { range: 'A1', data: [['B-orig']] });
  r = await callTool('wps_common_save_as', { outputPath: FILE_B, overwrite: true });
  check('excel fixture B: saved as the temp workbook', isOk(r), short(textOf(r)));
  r = await callTool('wps_excel_close_workbook', { save: false });
  check('excel fixture B: closed; binding cleared', isOk(r) && (await bindings()).excel === undefined, short(textOf(r)));

  // 默认只读打开：回显“只读”，绑定 = A。
  r = await callTool('wps_excel_open_workbook', { path: FILE_A });
  check('open_workbook default echoes 生效模式：只读', isOk(r) && textOf(r).includes(RO_NOTE), short(textOf(r), 200));
  check('open_workbook default sets the excel binding to A.xlsx', (await bindings()).excel === NAME_A, JSON.stringify(await bindings()));
  r = await callTool('wps_excel_read_range', { range: 'A1' });
  check('read_range on the bound (active) workbook still works', isOk(r) && textOf(r).includes('A-orig'), short(textOf(r)));
  r = await callTool('wps_excel_close_workbook', { save: false });
  check('closing the read-only bound workbook clears the binding', isOk(r) && (await bindings()).excel === undefined, short(textOf(r)));

  // 可写重开 A，再打开 B：open 是豁免动作，成功后绑定跟随到 B。
  r = await callTool('wps_excel_open_workbook', { path: FILE_A, readOnly: false });
  check('open_workbook readOnly:false echoes 生效模式：可写 and binds A', isOk(r) && textOf(r).includes(RW_NOTE) && (await bindings()).excel === NAME_A, short(textOf(r), 220));
  r = await callTool('wps_excel_open_workbook', { path: FILE_B, readOnly: false });
  check('opening B (bypasses the guard) moves the excel binding A -> B', isOk(r) && (await bindings()).excel === NAME_B, JSON.stringify(await bindings()));
  check('wps_status.targetBindings.excel now reports B.xlsx', (await bindings()).excel === NAME_B);
  r = await callTool('wps_excel_read_range', { range: 'A1' });
  check('with binding=active=B a read reads B (B-orig)', isOk(r) && textOf(r).includes('B-orig'), short(textOf(r)));

  // switch 回 A：绑定随 switch（无 appType 也按 method 名推导）变回 A。
  r = await callTool('wps_excel_switch_workbook', { name: NAME_A });
  check('switch_workbook(name=A) succeeds and moves the binding to A', isOk(r) && (await bindings()).excel === NAME_A, short(textOf(r)));
  check('raw COM confirms A is the active workbook', raw(`$w=[Runtime.InteropServices.Marshal]::GetActiveObject('Ket.Application'); [string]$w.ActiveWorkbook.Name`) === NAME_A);

  // 关闭“非绑定目标” B（按名字关，活动仍是 A）：守卫按真实显式目标核对，B≠绑定 A → 拒绝。
  r = await callTool('wps_excel_close_workbook', { name: NAME_B, save: false });
  check('closing a non-bound workbook (B) by name is refused with TARGET_MISMATCH', !isOk(r) && textOf(r).includes('TARGET_MISMATCH：') && textOf(r).includes('本次指定工作簿是「' + NAME_B + '」'), short(textOf(r), 240));
  check('the refused non-bound close leaves both workbooks open and A bound', excelCount() === '2' && (await bindings()).excel === NAME_A, JSON.stringify({ count: excelCount(), binding: (await bindings()).excel }));
  r = await callTool('wps_excel_read_range', { range: 'A1' });
  check('binding is still A after the refused close: read still lands on A (A-orig)', isOk(r) && textOf(r).includes('A-orig'), short(textOf(r)));

  // 合法清理：先 switch 到 B（绑定 B），再关闭绑定目标（清除绑定），然后重新打开 B。
  r = await callTool('wps_excel_switch_workbook', { name: NAME_B });
  check('switch_workbook to B for legitimate cleanup sets binding=B', isOk(r) && (await bindings()).excel === NAME_B, short(textOf(r)));
  r = await callTool('wps_excel_close_workbook', { save: false });
  check('closing the bound B succeeds and clears the excel binding', isOk(r) && (await bindings()).excel === undefined, short(textOf(r)));
  // 重新打开 B（只读默认即可，本段只写 A）：绑定 -> B。
  r = await callTool('wps_excel_open_workbook', { path: FILE_B, readOnly: false });
  check('re-opening B moves the binding to B again', isOk(r) && (await bindings()).excel === NAME_B, short(textOf(r)));
  r = await callTool('wps_excel_switch_workbook', { name: NAME_A });
  check('switch_workbook back to A sets binding=A', isOk(r) && (await bindings()).excel === NAME_A, short(textOf(r)));

  // ---- 核心守卫场景：绑定 A，但外部（裸 COM，模拟用户点了另一个窗口）把活动切到 B ----
  check('raw COM externally activates B (binding is still A)', excelActivate(NAME_B) === 'ok' && raw(`$w=[Runtime.InteropServices.Marshal]::GetActiveObject('Ket.Application'); [string]$w.ActiveWorkbook.Name`) === NAME_B);
  check('after external focus drift the session binding is still A (no plugin call moved it)', (await bindings()).excel === NAME_A, JSON.stringify(await bindings()));

  r = await callTool('wps_excel_write_range', { range: 'A1', data: [['SHOULD-NOT-LAND']] });
  const blockedText = textOf(r);
  check('write while active=B but bound=A is refused (isError)', !isOk(r) && blockedText.includes('TARGET_MISMATCH：'), short(blockedText, 240));
  check('TARGET_MISMATCH names the active workbook (B), the locked target (A) and the action', blockedText.includes('当前活动工作簿是「' + NAME_B + '」') && blockedText.includes('会话锁定目标是「' + NAME_A + '」') && blockedText.includes('（动作：setRangeData）'), short(blockedText, 260));
  check('TARGET_MISMATCH next step points at the excel switch tool', blockedText.includes('wps_excel_switch_workbook'), short(blockedText, 260));
  check('the refused write really did not touch A or B (raw COM)', excelCell(NAME_A) === 'A-orig' && excelCell(NAME_B) === 'B-orig', JSON.stringify([excelCell(NAME_A), excelCell(NAME_B)]));
  check('the refused write left the binding at A (not cleared/moved)', (await bindings()).excel === NAME_A, JSON.stringify(await bindings()));

  // 原始桥结果（wps_execute_method 直通）：errorType=TARGET_MISMATCH，结构化带上 activeName/expectedName。
  // closeWorkbook 未经 appType 也能由 method 名推导出 excel；它同样不豁免守卫，且被拦时不会真去关 B。
  const rawBlocked = await callTool('wps_call', { tool: 'wps_execute_method', args: { method: 'closeWorkbook', params: { save: false } } });
  const rp = payload(rawBlocked);
  check('raw bridge refusal carries errorType=TARGET_MISMATCH + activeName/expectedName and starts with TARGET_MISMATCH：', rp.success === false && rp.errorType === 'TARGET_MISMATCH' && String(rp.error || '').startsWith('TARGET_MISMATCH：') && rp.data && rp.data.activeName === NAME_B && rp.data.expectedName === NAME_A, short(textOf(rawBlocked), 260));
  check('the refused raw closeWorkbook did not close the active B', excelCount() === '2' && excelCell(NAME_B) === 'B-orig', 'count=' + excelCount());
  check('after the refused calls the binding is unchanged and the host still answers', (await bindings()).excel === NAME_A && excelCell(NAME_A) === 'A-orig', JSON.stringify(await bindings()));

  // 按错误提示 switch 回 A 后，写入成功且只落在 A。
  r = await callTool('wps_excel_switch_workbook', { name: NAME_A });
  check('switch_workbook back to A succeeds (bypass)', isOk(r) && (await bindings()).excel === NAME_A, short(textOf(r)));
  r = await callTool('wps_excel_write_range', { range: 'A1', data: [['A-updated']] });
  check('after switching to the bound target the write succeeds', isOk(r), short(textOf(r)));
  check('raw COM: A got the new value and B was never modified', excelCell(NAME_A) === 'A-updated' && excelCell(NAME_B) === 'B-orig', JSON.stringify([excelCell(NAME_A), excelCell(NAME_B)]));

  // 关闭绑定目标 A：data.closed === 绑定 -> 清除；之后活动 B 不再被旧绑定拦。
  r = await callTool('wps_excel_close_workbook', { save: false });
  check('closing the bound target A succeeds and clears the excel binding', isOk(r) && (await bindings()).excel === undefined, short(textOf(r)));
  r = await callTool('wps_excel_read_range', { range: 'A1' });
  check('after the bound target closed, no stale lock: reading now lands on active B (B-orig)', isOk(r) && textOf(r).includes('B-orig'), short(textOf(r)));
  r = await callTool('wps_excel_write_range', { range: 'A1', data: [['B-after-clear']] });
  check('writes are no longer blocked once the bound target is closed (B updated)', isOk(r) && excelCell(NAME_B) === 'B-after-clear', short(textOf(r)));
  r = await callTool('wps_excel_close_workbook', { name: NAME_B, save: false });
  check('cleanup: B closed without saving', isOk(r), short(textOf(r)));

  // ==================== ② Word ====================
  r = await callTool('wps_word_create_document', {});
  check('word fixture: document created', isOk(r), short(textOf(r)));
  r = await callTool('wps_word_insert_text', { text: 'W-orig', position: 'end' });
  r = await callTool('wps_common_save_as', { outputPath: FILE_W, overwrite: true });
  check('word fixture saved as the temp docx', isOk(r), short(textOf(r)));
  r = await callTool('wps_word_close_document', { save: false });
  check('word fixture closed; close of the bound target clears the word binding', isOk(r) && (await bindings()).word === undefined, short(textOf(r)));

  r = await callTool('wps_word_open_document', { path: FILE_W, readOnly: false });
  check('open_document readOnly:false echoes 生效模式：可写 and binds the doc', isOk(r) && textOf(r).includes(RW_NOTE) && (await bindings()).word === WORD_NAME, short(textOf(r), 220));
  r = await callTool('wps_word_insert_text', { text: ' W-opened', position: 'end' });
  check('insert_text on the bound/active doc succeeds', isOk(r), short(textOf(r)));

  // 新建第二份文档（create 是豁免动作，成功后绑定跟随新文档）。
  r = await callTool('wps_word_create_document', {});
  wordScratch = (await bindings()).word;
  check('create_document moves the word binding to the new scratch document', isOk(r) && !!wordScratch && wordScratch !== WORD_NAME, JSON.stringify({ wordScratch, binding: (await bindings()).word }));

  // 外部把活动切回第一份文档（绑定仍是新文档）→ 写入被拦。
  check('raw COM externally activates the first doc (binding is still the scratch doc)', wordActivate(WORD_NAME) === 'ok');
  r = await callTool('wps_word_insert_text', { text: 'SHOULD-NOT-LAND', position: 'end' });
  const wBlocked = textOf(r);
  check('word insert while active=first doc but bound=scratch doc is refused with TARGET_MISMATCH', !isOk(r) && wBlocked.includes('TARGET_MISMATCH：'), short(wBlocked, 240));
  check('word TARGET_MISMATCH names the active doc, the locked scratch doc and wps_word_switch_document', wBlocked.includes('当前活动文档是「' + WORD_NAME + '」') && wBlocked.includes('会话锁定目标是「' + wordScratch + '」') && wBlocked.includes('wps_word_switch_document'), short(wBlocked, 280));
  check('the refused word insert did not touch either document (raw COM)', !wordText(WORD_NAME).includes('SHOULD-NOT-LAND') && !wordText(wordScratch).includes('SHOULD-NOT-LAND'), JSON.stringify([wordText(WORD_NAME).slice(0, 80), wordText(wordScratch).slice(0, 40)]));

  // 按提示 switch 回第一份文档 → 绑定跟随 → 写入成功。
  r = await callTool('wps_word_switch_document', { name: WORD_NAME });
  check('switch_document back to the first doc sets binding=first doc', isOk(r) && (await bindings()).word === WORD_NAME, short(textOf(r)));
  r = await callTool('wps_word_insert_text', { text: ' W-final', position: 'end' });
  check('after switching to the bound target the word insert succeeds', isOk(r), short(textOf(r)));
  r = await callTool('wps_word_get_document_text', {});
  check('the text now contains W-final (and not the blocked marker)', isOk(r) && textOf(r).includes('W-final') && !textOf(r).includes('SHOULD-NOT-LAND'), short(textOf(r), 160));

  // 关闭绑定目标 → 清除；再按名字关掉自己的第二份文档。
  r = await callTool('wps_word_close_document', { save: false });
  check('closing the bound word doc clears the word binding', isOk(r) && (await bindings()).word === undefined, short(textOf(r)));
  r = await callTool('wps_word_close_document', { name: wordScratch, save: false });
  check('scratch word doc closed by name; binding stays empty', isOk(r) && (await bindings()).word === undefined, short(textOf(r)));
  wordScratch = undefined;

  // ==================== ③ PowerPoint ====================
  r = await callTool('wps_ppt_create_presentation', {});
  check('ppt fixture: presentation created and bound', isOk(r) && !!(await bindings()).ppt, short(textOf(r)));
  r = await callTool('wps_ppt_add_slide', { layout: 'blank' });
  check('ppt fixture: first slide added', isOk(r), short(textOf(r)));
  r = await callTool('wps_common_save_as', { outputPath: FILE_P, overwrite: true });
  check('ppt fixture saved as the temp pptx', isOk(r), short(textOf(r)));
  r = await callTool('wps_ppt_close_presentation', { save: false });
  check('ppt fixture closed; close of the bound target clears the ppt binding', isOk(r) && (await bindings()).ppt === undefined, short(textOf(r)));

  r = await callTool('wps_ppt_open_presentation', { path: FILE_P, readOnly: false });
  check('open_presentation readOnly:false echoes 生效模式：可写 and binds the deck', isOk(r) && textOf(r).includes(RW_NOTE) && (await bindings()).ppt === PPT_NAME, short(textOf(r), 220));
  check('raw COM: the reopened deck has 1 slide', pptSlides(PPT_NAME) === '1', 'slides=' + pptSlides(PPT_NAME));

  // 手工锁定 P1（同时写入旧 lock 与绑定），再 create 第二份文稿：
  // 绑定与 presentationName 注入都必须跟随新文稿，add_slide 要落在新文稿上而不是旧锁 P1。
  r = await callTool('wps_call', { tool: 'wps_ppt_set_active_target', args: { name: PPT_NAME } });
  check('set_active_target(P1) succeeds while P1 is open and active', isOk(r) && (await bindings()).ppt === PPT_NAME, short(textOf(r), 160));
  r = await callTool('wps_ppt_create_presentation', {});
  deck2Name = (await bindings()).ppt;
  check('create_presentation moves the ppt binding (and the presentationName lock) to the new deck', isOk(r) && !!deck2Name && deck2Name !== PPT_NAME, JSON.stringify({ deck2Name, binding: (await bindings()).ppt }));
  r = await callTool('wps_ppt_add_slide', { layout: 'blank' });
  check('add_slide after lock P1 -> create P2 succeeds', isOk(r), short(textOf(r)));
  check('...and the slide really landed on P2, not on the stale P1 lock (raw COM slide counts)', deck2Name && pptSlides(deck2Name) === '1' && pptSlides(PPT_NAME) === '1', JSON.stringify({ P1: pptSlides(PPT_NAME), P2: deck2Name ? pptSlides(deck2Name) : '?' }));
  check('wps_status.targetBindings.ppt reports P2', (await bindings()).ppt === deck2Name, JSON.stringify(await bindings()));

  // 外部把活动切回 P1（绑定仍是 P2）→ 正常 add_slide 会显式注入 presentationName=P2，
  // 因此它应精确落到锁定的 P2，而不是被活动窗口抢走；P1 必须保持不变。
  check('raw COM externally activates P1 (binding is still P2)', pptActivate(PPT_NAME) === 'ok' && pptActiveName() === PPT_NAME, 'active=' + pptActiveName());
  r = await callTool('wps_ppt_add_slide', { layout: 'blank' });
  check('ppt add_slide while active=P1 but bound=P2 targets the bound P2 via explicit presentationName', isOk(r), short(textOf(r), 220));
  check('...the slide landed on P2 and the active P1 was not touched (raw COM)', pptSlides(PPT_NAME) === '1' && pptSlides(deck2Name) === '2', JSON.stringify({ P1: pptSlides(PPT_NAME), P2: pptSlides(deck2Name) }));

  // 原始调用显式给出与绑定不一致的 presentationName → 宿主按真实显式目标核对并拒绝。
  const rawMismatch = payload(await callTool('wps_call', { tool: 'wps_execute_method', args: { method: 'addSlide', params: { layout: 'blank', presentationName: PPT_NAME } } }));
  check('raw addSlide with an explicit target different from the binding is refused',
    rawMismatch && rawMismatch.success === false && rawMismatch.errorType === 'TARGET_MISMATCH' && String(rawMismatch.error || '').includes('会话锁定目标是「' + deck2Name + '」') && String(rawMismatch.error || '').includes('本次指定演示文稿是「' + PPT_NAME + '」'),
    JSON.stringify(rawMismatch).slice(0, 240));
  check('the refused explicit-target call changed neither deck', pptSlides(PPT_NAME) === '1' && pptSlides(deck2Name) === '2', JSON.stringify({ P1: pptSlides(PPT_NAME), P2: pptSlides(deck2Name) }));

  // switch 回 P1 → 绑定 P1 → 加页成功（落在 P1）。
  r = await callTool('wps_ppt_switch_presentation', { name: PPT_NAME });
  check('switch_presentation back to P1 sets binding=P1', isOk(r) && (await bindings()).ppt === PPT_NAME, short(textOf(r)));
  r = await callTool('wps_ppt_add_slide', { layout: 'blank' });
  check('after switching to the bound deck the add_slide succeeds', isOk(r), short(textOf(r)));
  check('raw COM: P1 now has 2 slides and P2 has 2', pptSlides(PPT_NAME) === '2' && pptSlides(deck2Name) === '2', JSON.stringify({ P1: pptSlides(PPT_NAME), P2: pptSlides(deck2Name) }));

  // 关闭绑定目标 P1（save:false）→ 清除绑定；再按名字关掉 P2。
  r = await callTool('wps_ppt_close_presentation', { save: false });
  check('closing the bound ppt deck clears the ppt binding', isOk(r) && (await bindings()).ppt === undefined, short(textOf(r)));
  r = await callTool('wps_ppt_close_presentation', { name: deck2Name, save: false });
  check('the scratch P2 deck closed by name without a stale lock', isOk(r) && (await bindings()).ppt === undefined, short(textOf(r)));
  deck2Name = undefined;
} catch (error) {
  check('unexpected exception in target-binding test body', false, short(String((error && error.stack) || error), 400));
} finally {
  try { await cleanup(); } catch { }
  try { srv.stop(); } catch { }
  try { rmSync(DIR, { recursive: true, force: true }); } catch { }
  finish();
}
