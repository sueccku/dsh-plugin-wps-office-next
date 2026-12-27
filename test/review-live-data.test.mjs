// Real-WPS acceptance for the data/export fixes from the 2026-12-26 design-review round.
// Requires a document-free WPS session (precondition checked before any create/write).
// Covers: real open/close/export, write_range booleans, true read_range pagination,
// setCellFormat through real COM (valid, invalid-atomic, raw string boolean),
// and mailMerge splitDir output-root enforcement.
// Run: node test/review-live-data.test.mjs
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer, createReport } from './lib/harness.mjs';

const { check, finish } = createReport('REVIEW LIVE DATA TESTS');
const root = mkdtempSync(join(tmpdir(), 'wps-review-live-data-'));
const allowed = join(root, 'allowed');
const outside = join(root, 'outside');
// Windows PowerShell 5.1 resolves its module cache under LocalApplicationData. Give the isolated
// profile a real AppData\Local so that cache lands in the temp root, never in the repo cwd.
const home = join(root, 'home');
for (const dir of [allowed, outside, home, join(root, 'logs'), join(root, 'state'), join(home, 'AppData', 'Local'), join(home, 'AppData', 'Roaming')]) mkdirSync(dir, { recursive: true });
const srv = startServer({
  clientName: 'review-live-data',
  env: {
    HOME: home,
    USERPROFILE: home,
    WPS_OFFICE_LOG_DIR: join(root, 'logs'),
    WPS_OFFICE_STATE_DIR: join(root, 'state'),
    WPS_OFFICE_MUTEX_NAME: 'Local\\dsh-review-live-data-' + process.pid + '-' + Date.now(),
    WPS_OFFICE_TOOLSET: 'standard',
    WPS_OFFICE_CAPABILITY: 'standard',
    WPS_OFFICE_OUTPUT_ROOTS: allowed,
  },
});
const text = (r) => srv.text(r);
const ok = (r) => srv.ok(r);
const payload = (r) => srv.payload(r);
const call = (name, args = {}, ms = 60000) => srv.call(name, args, ms);
const via = (name, args = {}, ms = 60000) => call('wps_call', { tool: name, args }, ms);
const em = (method, params = {}, ms = 60000) => call('wps_execute_method', { method, params }, ms);
const openList = async (method, key) => {
  const p = payload(await em(method, {}, 30000));
  return p?.data?.[key] || [];
};
const closeExcel = async (name) => via('wps_excel_close_workbook', { name, save: false });
const closeWord = async (name) => via('wps_word_close_document', { name, save: false });
const closePpt = async (name) => via('wps_ppt_close_presentation', { name, save: false });

try {
  // ---------- precondition: never touch an existing user document ----------
  const preDocs = await openList('getOpenDocuments', 'documents');
  const preWbs = await openList('getOpenWorkbooks', 'workbooks');
  const prePpts = await openList('getOpenPresentations', 'presentations');
  const free = preDocs.length === 0 && preWbs.length === 0 && prePpts.length === 0;
  check('precondition: no user Word/Excel/PPT document is open', free, JSON.stringify({ docs: preDocs.length, workbooks: preWbs.length, presentations: prePpts.length }));
  if (!free) {
    console.log('Aborting before any write because a pre-existing document is open.');
  } else {
    // ---------- 1) Excel write booleans + readback, save, close, reopen, export ----------
    check('excel scratch workbook created', ok(await via('wps_excel_create_workbook', {})), '');
    let wbs = await openList('getOpenWorkbooks', 'workbooks');
    let xlsxName = (wbs.find((w) => w.active) || wbs[wbs.length - 1])?.name || '';
    check('workbook name read back from real Excel COM', !!xlsxName, xlsxName);
    const writeBool = await via('wps_excel_write_range', { range: 'A1:C2', data: [['flag', true, 7], ['x', false, 'a|b']] });
    check('write_range accepts boolean cells through the real bridge', ok(writeBool), text(writeBool).slice(0, 110));
    const boolRead = text(await via('wps_excel_read_range', { range: 'A1:C2' }));
    check('boolean/number/string cells read back from Excel', /flag \| true \| 7/.test(boolRead) && /x \| false \| a\\\|b/.test(boolRead), boolRead.replace(/\n/g, ' | ').slice(0, 180));
    const xlsxPath = join(allowed, 'review-live.xlsx');
    const xlsxPdf = join(allowed, 'review-live-excel.pdf');
    const savedX = await via('wps_common_save_as', { outputPath: xlsxPath, overwrite: true, appType: 'excel' });
    check('Excel save_as writes a real file under the allowed root', ok(savedX) && existsSync(xlsxPath) && statSync(xlsxPath).size > 1000, text(savedX).slice(0, 100));
    wbs = await openList('getOpenWorkbooks', 'workbooks');
    xlsxName = wbs.find((w) => String(w.path || '').toLowerCase() === xlsxPath.toLowerCase())?.name || xlsxName;
    check('workbook closes by explicit name', ok(await closeExcel(xlsxName)), '');
    check('no workbook remains after close', (await openList('getOpenWorkbooks', 'workbooks')).length === 0);
    const openedX = await via('wps_excel_open_workbook', { path: xlsxPath, readOnly: true });
    check('Excel file reopens through real COM', ok(openedX), text(openedX).replace(/\s+/g, ' ').slice(0, 100));
    const readOpened = text(await via('wps_excel_read_range', { range: 'A1:C2' }));
    check('reopened workbook shows persisted values', /true/.test(readOpened) && /a\\\|b/.test(readOpened), readOpened.replace(/\n/g, ' | ').slice(0, 150));
    const expX = await via('wps_convert_to_pdf', { appType: 'excel', outputPath: xlsxPdf, overwrite: false }, 120000);
    check('Excel converts to a real PDF', ok(expX) && existsSync(xlsxPdf) && readFileSync(xlsxPdf).subarray(0, 4).toString() === '%PDF', text(expX).replace(/\s+/g, ' ').slice(0, 110));
    if (existsSync(xlsxPdf)) {
      const before = readFileSync(xlsxPdf);
      const refusal = await via('wps_convert_to_pdf', { appType: 'excel', outputPath: xlsxPdf, overwrite: false }, 120000);
      check('existing PDF is not overwritten without overwrite:true', !ok(refusal) && /OVERWRITE_EXISTS/.test(text(refusal)) && readFileSync(xlsxPdf).equals(before), text(refusal).replace(/\s+/g, ' ').slice(0, 140));
      const replaced = await via('wps_convert_to_pdf', { appType: 'excel', outputPath: xlsxPdf, overwrite: true }, 120000);
      check('existing PDF is overwritten with explicit overwrite:true', ok(replaced) && readFileSync(xlsxPdf).subarray(0, 4).toString() === '%PDF', text(replaced).replace(/\s+/g, ' ').slice(0, 110));
    } else {
      check('existing PDF is not overwritten without overwrite:true', false, 'PDF was not created');
      check('existing PDF is overwritten with explicit overwrite:true', false, 'PDF was not created');
    }
    check('reopened Excel workbook closes by name', ok(await closeExcel(xlsxName)), '');

    // ---------- 2) Word open/close/export + unsaved-output guard ----------
    const wordPath = join(allowed, 'review-live.docx');
    const wordPdf = join(allowed, 'review-live-word.pdf');
    check('Word scratch document created', ok(await via('wps_word_create_document', {})), '');
    check('Word text inserted', ok(await via('wps_word_insert_text', { text: 'Live acceptance export', position: 'end' })), '');
    let wordName = payload(await em('getActiveDocument', {}))?.data?.name || '';
    check('Word document name read back from real COM', !!wordName, wordName);
    const savedW = await via('wps_common_save_as', { outputPath: wordPath, overwrite: true, appType: 'word' });
    check('Word save_as writes a real file', ok(savedW) && existsSync(wordPath) && statSync(wordPath).size > 1000, text(savedW).slice(0, 100));
    wordName = payload(await em('getActiveDocument', {}))?.data?.name || wordName;
    const expW = await via('wps_convert_to_pdf', { appType: 'word', outputPath: wordPdf, overwrite: false }, 120000);
    check('Word converts to a real PDF', ok(expW) && existsSync(wordPdf) && readFileSync(wordPdf).subarray(0, 4).toString() === '%PDF', text(expW).replace(/\s+/g, ' ').slice(0, 110));
    check('Word document closes by name', ok(await closeWord(wordName)), '');
    check('no Word document remains after close', (await openList('getOpenDocuments', 'documents')).length === 0);
    const unsavedWord = await via('wps_word_create_document', {});
    const unsavedName = payload(await em('getActiveDocument', {}))?.data?.name || '';
    check('unsaved Word scratch document created', ok(unsavedWord) && !!unsavedName, unsavedName);
    const noOut = await via('wps_convert_to_pdf', { appType: 'word' }, 60000);
    check('unsaved Word document is refused when outputPath cannot be derived', !ok(noOut) && /还没有保存到磁盘|尚未保存到磁盘/.test(text(noOut)) && /outputPath/.test(text(noOut)), text(noOut).replace(/\s+/g, ' ').slice(0, 150));
    check('unsaved Word scratch closes by name', ok(await closeWord(unsavedName)), '');
    const reopenedW = await via('wps_word_open_document', { path: wordPath, readOnly: true });
    check('Word file reopens through real COM', ok(reopenedW), text(reopenedW).replace(/\s+/g, ' ').slice(0, 100));
    const wordP = payload(await em('getActiveDocument', {}));
    check('reopened Word reports the saved path', String(wordP?.data?.path || '').toLowerCase() === wordPath.toLowerCase(), String(wordP?.data?.path || ''));
    const reopenedWName = wordP?.data?.name || wordName;
    check('reopened Word document closes by name', ok(await closeWord(reopenedWName)), '');

    // ---------- 3) PPT create/open/export/close ----------
    const pptPath = join(allowed, 'review-live.pptx');
    const pptPdf = join(allowed, 'review-live-ppt.pdf');
    check('PPT scratch presentation created', ok(await via('wps_ppt_create_presentation', {})), '');
    check('PPT slide added', ok(await via('wps_ppt_add_slide', { layout: 'blank' })), '');
    let ppts = await openList('getOpenPresentations', 'presentations');
    let pptName = ppts[0]?.name || '';
    check('PPT name read back from real COM', !!pptName, pptName);
    const savedP = await via('wps_common_save_as', { outputPath: pptPath, overwrite: true, appType: 'ppt' });
    check('PPT save_as writes a real file', ok(savedP) && existsSync(pptPath) && statSync(pptPath).size > 1000, text(savedP).slice(0, 100));
    ppts = await openList('getOpenPresentations', 'presentations');
    pptName = ppts.find((p) => String(p.path || '').toLowerCase() === pptPath.toLowerCase())?.name || pptName;
    const expP = await via('wps_convert_to_pdf', { appType: 'ppt', outputPath: pptPdf, overwrite: false }, 120000);
    check('PPT converts to a real PDF', ok(expP) && existsSync(pptPdf) && readFileSync(pptPdf).subarray(0, 4).toString() === '%PDF', text(expP).replace(/\s+/g, ' ').slice(0, 110));
    check('PPT presentation closes by name', ok(await closePpt(pptName)), '');
    check('no PPT remains after close', (await openList('getOpenPresentations', 'presentations')).length === 0);
    const reopenedP = await via('wps_ppt_open_presentation', { path: pptPath, readOnly: true });
    check('PPT file reopens through real COM', ok(reopenedP), text(reopenedP).replace(/\s+/g, ' ').slice(0, 100));
    ppts = await openList('getOpenPresentations', 'presentations');
    const reopenedPName = ppts[0]?.name || pptName;
    check('reopened PPT closes by name', ok(await closePpt(reopenedPName)), '');

    // ---------- 4) read_range true pagination on real Excel ----------
    check('pagination workbook created', ok(await via('wps_excel_create_workbook', {})), '');
    const pageWbs = await openList('getOpenWorkbooks', 'workbooks');
    const pageWbName = (pageWbs.find((w) => w.active) || pageWbs[pageWbs.length - 1])?.name || '';
    await via('wps_excel_write_range', { range: 'A1:B2', data: [['name', 'city'], ['row2', 'city2']] });
    await via('wps_excel_write_range', { range: 'A1001:B1002', data: [['p1001', 'c1'], ['p1002', 'c2']] });
    const farPage = text(await via('wps_excel_read_range', { range: 'A1:B1048576', startRow: 1001, maxRows: 2, include_header: true }, 120000));
    check('read_range queries and returns a far page of a whole-sheet range', /共 1048576 行/.test(farPage) && /本次返回第 1001-1002 行/.test(farPage) && /第1001行: p1001 \| c1/.test(farPage) && /第1002行: p1002 \| c2/.test(farPage), farPage.replace(/\n/g, ' | ').slice(0, 220));
    check('later page does not treat its first data row as a header', !/表头:/.test(farPage) && !/第1001行: c1/.test(farPage), farPage.replace(/\n/g, ' | ').slice(0, 180));
    const firstPage = text(await via('wps_excel_read_range', { range: 'A1:B3', maxRows: 2, include_header: true }));
    check('first page still renders a header row', /表头: name \| city/.test(firstPage) && /第2行: row2 \| city2/.test(firstPage) && /nextStartRow=3/.test(firstPage), firstPage.replace(/\n/g, ' | ').slice(0, 180));
    const columnPage = text(await via('wps_excel_read_range', { range: 'A:A', maxRows: 3 }));
    check('whole-column range paginates instead of being rejected wholesale', /共 1048576 行/.test(columnPage) && /nextStartRow=4/.test(columnPage), columnPage.replace(/\n/g, ' | ').slice(0, 180));
    check('pagination workbook closes by name', ok(await closeExcel(pageWbName)), pageWbName);

    // ---------- 5) setCellFormat against real Excel COM ----------
    check('format workbook created', ok(await via('wps_excel_create_workbook', {})), '');
    const fmtWbs = await openList('getOpenWorkbooks', 'workbooks');
    const fmtWbName = (fmtWbs.find((w) => w.active) || fmtWbs[fmtWbs.length - 1])?.name || '';
    await via('wps_excel_write_range', { range: 'A1:D2', data: [['a', 'b', 'c', 'd'], ['e', 'f', 'g', 'h']] });
    const fmtRes = await via('wps_excel_set_cell_format', {
      range: 'A1',
      format: { bold: true, wrapText: true, fontColor: '#112233', bgColor: '#445566', horizontalAlignment: 'justify', verticalAlignment: 'center', fontSize: 12 },
    });
    const infoA1 = payload(await em('getCellInfo', { cell: 'A1' }))?.data || {};
    check('set_cell_format applies valid formatting through real COM', ok(fmtRes) && infoA1.font?.bold === true && infoA1.wrapText === true && Number(infoA1.horizontalAlignment) === -4130 && Number(infoA1.font?.size) === 12, JSON.stringify({ ok: ok(fmtRes), font: infoA1.font, wrap: infoA1.wrapText, h: infoA1.horizontalAlignment }));
    const badFmt = await via('wps_excel_set_cell_format', { range: 'C1', format: { bold: true, fontColor: '#12' } });
    const infoC1 = payload(await em('getCellInfo', { cell: 'C1' }))?.data || {};
    check('invalid color rejects the whole format request', !ok(badFmt) && /格式参数无效/.test(text(badFmt)) && /未修改任何单元格/.test(text(badFmt)), text(badFmt).replace(/\n/g, ' | ').slice(0, 160));
    check('invalid format leaves no partial bold applied', infoC1.font?.bold !== true, JSON.stringify(infoC1.font));
    const rawStringBool = await em('setCellFormat', { range: 'B1', format: { wrapText: 'false', bold: true } });
    const infoB1 = payload(await em('getCellInfo', { cell: 'B1' }))?.data || {};
    check('raw string "false" is treated as false, not PowerShell [bool] true', payload(rawStringBool)?.success === true && infoB1.wrapText === false && infoB1.font?.bold === true, JSON.stringify({ raw: payload(rawStringBool), wrap: infoB1.wrapText, font: infoB1.font }));
    check('format workbook closes by name', ok(await closeExcel(fmtWbName)), fmtWbName);

    // ---------- 6) mailMerge splitDir output-root enforcement ----------
    const csv = join(allowed, 'merge.csv');
    writeFileSync(csv, '\ufeff姓名,城市\r\n张三,北京\r\n李四,上海\r\n', 'utf8');
    const tplPath = join(allowed, 'merge-template.docx');
    check('merge template created', ok(await via('wps_word_create_document', {})), '');
    await via('wps_word_insert_text', { text: '姓名：⟨姓名⟩', position: 'end' });
    await via('wps_word_insert_text', { text: '城市：⟨城市⟩', position: 'end' });
    const savedTpl = await via('wps_common_save_as', { outputPath: tplPath, overwrite: true, appType: 'word' });
    const tplName = payload(await em('getActiveDocument', {}))?.data?.name || '';
    check('merge template saved and identified', ok(savedTpl) && !!tplName, tplName);
    const deniedDir = join(outside, 'merge-out');
    const denied = await via('wps_word_mail_merge', { dataFile: csv, fields: ['姓名', '城市'], splitDir: deniedDir, fileNameField: '姓名' }, 120000);
    check('mailMerge splitDir outside WPS_OFFICE_OUTPUT_ROOTS is refused', !ok(denied) && /WPS_OFFICE_OUTPUT_ROOTS|输出路径不在/.test(text(denied)), text(denied).replace(/\s+/g, ' ').slice(0, 170));
    check('refused splitDir directory is never created', !existsSync(deniedDir), deniedDir);
    const insideDir = join(allowed, 'merge-out');
    const merged = await via('wps_word_mail_merge', { dataFile: csv, fields: ['姓名', '城市'], splitDir: insideDir, fileNameField: '姓名' }, 120000);
    const files = existsSync(insideDir) ? readdirSync(insideDir).filter((f) => f.endsWith('.docx')) : [];
    check('mailMerge splitDir inside the allowed root succeeds', ok(merged) && files.length === 2, text(merged).replace(/\s+/g, ' ').slice(0, 150) + ' files=' + files.join(','));
    check('split files are named per fileNameField', files.includes('张三.docx') && files.includes('李四.docx'), files.join(', '));
    check('merge template closes by name', ok(await closeWord(tplName)), tplName);
    const finalDocs = await openList('getOpenDocuments', 'documents');
    check('no Word documents remain after merge cleanup', finalDocs.length === 0, finalDocs.map((x) => x.name).join(', '));
  }
} catch (error) {
  check('live data test did not throw', false, String((error && error.stack) || error).slice(0, 400));
} finally {
  try { await srv.stop(); } catch { /* already gone */ }
  try { rmSync(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 }); } catch { /* best effort */ }
}
finish();
