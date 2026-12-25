// FIXES 130（审计 2026-12-19）：工具 schema/handler 修复的静态验收 —— 不需要 WPS、不启动 COM 宿主。
//
// 覆盖：
//   1) tools/list 里实际面：overwrite / appType 参数与说明、set_cell_format 的 format 可选、
//      PPT 版式 camelCase 6 值、add_shape/add_textbox 单位（磅）、行数 count 必须 >=1；
//   2) 纯函数 arg-shape：{range:"A1",bold:true} 不再缺 format；overwrite 必须是真布尔；
//   3) 桩 wpsClient：逐个 handler 断言转发给桥的参数、默认值（overwrite 默认 false，不用 ||）、
//      成功文案（实际 app/路径/已覆盖/自动打开结果）以及 mail_merge 不再把失败/零产出报成成功。
//
// Run: node test/tool-schema-fixes.test.mjs   （需要 lead 先编译 mcp/dist；不触 WPS）
// 新测试样板：用共享 test/lib/harness.mjs（startServer + createReport）；不再自己 spawn MCP / 拼 stdio 帧。
import { startServer, createReport } from './lib/harness.mjs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);
const dist = (...p) => resolve(ROOT, 'mcp/dist', ...p);

const report = createReport('TOOL SCHEMA FIXES');
const check = (name, ok, detail) => report.check(name, ok, detail ? String(detail).replace(/\s+/g, ' ').slice(0, 220) : undefined);
function textOf(res) {
  return (res && res.content ? res.content : []).filter((b) => b && b.type === 'text').map((b) => b.text || '').join('\n');
}

// ============================================================
// 1. tools/list 实际面
// ============================================================
// tools/list 走 harness 的通用 request()：等 initialize 完成再发、带 30s 超时、按字节收帧（中文不被 chunk 边界切坏）。
// 用 WPS_OFFICE_TOOLSET=full 拿全量定义；只请求 tools/list，不触发任何调用，因而不启动 COM 宿主 / 不碰 WPS。
const server = startServer({ clientName: 'tool-schema-fixes', env: { WPS_OFFICE_TOOLSET: 'full' } });
let liveTools = [];
try {
  const res = await server.request('tools/list', {}, 30000);
  if (res && res.__timeout) throw new Error('tools/list timed out');
  if (res && res.error) throw new Error('tools/list failed: ' + JSON.stringify(res.error));
  liveTools = res && res.result && Array.isArray(res.result.tools) ? res.result.tools : [];
} finally {
  server.stop();
}
const byName = new Map(liveTools.map((t) => [t.name, t]));
const schemaOf = (name) => (byName.get(name) && byName.get(name).inputSchema) || {};
const propsOf = (name) => schemaOf(name).properties || {};
const propDesc = (name, key) => String((propsOf(name)[key] || {}).description || '');
const descOf = (name) => String((byName.get(name) || {}).description || '');
const requiredOf = (name) => schemaOf(name).required;

check('tools/list is non-empty', liveTools.length > 0, liveTools.length + ' tools');

// ---- overwrite：默认拒绝、显式 true 才覆盖 ----
const OVERWRITE_TOOLS = [
  'wps_common_save_as',
  'wps_convert_to_pdf',
  'wps_convert_format',
  'wps_excel_export_chart_as_image',
  'wps_excel_export_range_as_image',
  'wps_ppt_export_slide_as_image',
  'wps_ppt_embed_fonts',
  'wps_ppt_export_pdf',
  'wps_word_mail_merge',
];
for (const name of OVERWRITE_TOOLS) {
  const p = propsOf(name).overwrite || {};
  const d = String(p.description || '');
  check(name + ': advertises boolean overwrite (default reject; overwrite:true to confirm)',
    p.type === 'boolean' && d.includes('默认拒绝') && /确认(要)?覆盖才传/.test(d) && d.includes('true') && d.includes('默认 false'),
    JSON.stringify(p));
}
check('wps_ppt_compress_images: no overwrite/outputPath (in-place edit, writes no output file)',
  !('overwrite' in propsOf('wps_ppt_compress_images')) && !('outputPath' in propsOf('wps_ppt_compress_images')),
  Object.keys(propsOf('wps_ppt_compress_images')).join(','));

// ---- save_as: appType + createDirs 说明 ----
const saveAsProps = propsOf('wps_common_save_as');
check('save_as: appType is word/excel/ppt enum and optional',
  JSON.stringify((saveAsProps.appType || {}).enum) === JSON.stringify(['word', 'excel', 'ppt']) && (saveAsProps.appType || {}).type === 'string',
  JSON.stringify(saveAsProps.appType));
check('save_as: still only outputPath is required', JSON.stringify(requiredOf('wps_common_save_as')) === JSON.stringify(['outputPath']), JSON.stringify(requiredOf('wps_common_save_as')));
check('save_as: createDirs description says default true and false requires an existing dir',
  propDesc('wps_common_save_as', 'createDirs').includes('默认 true') && propDesc('wps_common_save_as', 'createDirs').includes('目录已存在'),
  propDesc('wps_common_save_as', 'createDirs'));
check('save_as: description explains overwrite protection + appType/extensions',
  descOf('wps_common_save_as').includes('overwrite:true') && descOf('wps_common_save_as').includes('appType') && descOf('wps_common_save_as').includes('.html'),
  descOf('wps_common_save_as').slice(0, 140));
check('save_as: format is still optional', (saveAsProps.format || {}).type === 'string' && !JSON.stringify(requiredOf('wps_common_save_as')).includes('format'), JSON.stringify(saveAsProps.format));

// ---- set_cell_format: format optional, range required ----
const cellSchema = schemaOf('wps_excel_set_cell_format');
check('set_cell_format: required is exactly [range]', JSON.stringify(cellSchema.required) === JSON.stringify(['range']), JSON.stringify(cellSchema.required));
check('set_cell_format: format stays an object but is optional', (propsOf('wps_excel_set_cell_format').format || {}).type === 'object' && !(propsOf('wps_excel_set_cell_format').format || {}).required, JSON.stringify(propsOf('wps_excel_set_cell_format').format).slice(0, 100));
check('set_cell_format: flat bold/fontSize/bgColor are advertised', ['bold', 'fontSize', 'bgColor'].every((k) => k in propsOf('wps_excel_set_cell_format')), Object.keys(propsOf('wps_excel_set_cell_format')).join(','));
check('set_cell_format: description says format may be omitted in favour of flat keys', descOf('wps_excel_set_cell_format').includes('可省略 format') && descOf('wps_excel_set_cell_format').includes('range 必填'), descOf('wps_excel_set_cell_format').slice(0, 140));

// ---- PPT layout vocabulary: one camelCase set for add_slide & set_slide_layout ----
const CAMEL_LAYOUTS = ['title', 'titleContent', 'twoColumn', 'comparison', 'titleOnly', 'blank'];
check('add_slide: layout enum is the 6 canonical camelCase values',
  JSON.stringify((propsOf('wps_ppt_add_slide').layout || {}).enum) === JSON.stringify(CAMEL_LAYOUTS),
  JSON.stringify((propsOf('wps_ppt_add_slide').layout || {}).enum));
check('add_slide: description lists all 6 layouts in camelCase and no snake_case/section_header',
  CAMEL_LAYOUTS.every((v) => descOf('wps_ppt_add_slide').includes(v)) && !descOf('wps_ppt_add_slide').includes('title_content') && !descOf('wps_ppt_add_slide').includes('two_column') && !descOf('wps_ppt_add_slide').includes('section_header'),
  descOf('wps_ppt_add_slide').slice(0, 180));
check('set_slide_layout: description lists exactly the 6 camelCase keys and no section_header/snake_case',
  CAMEL_LAYOUTS.every((v) => descOf('wps_ppt_set_slide_layout').includes(v)) && !descOf('wps_ppt_set_slide_layout').includes('section_header') && !descOf('wps_ppt_set_slide_layout').includes('title_content') && !descOf('wps_ppt_set_slide_layout').includes('two_column'),
  descOf('wps_ppt_set_slide_layout').slice(0, 180));
const layoutProp = propsOf('wps_ppt_set_slide_layout').layout || {};
check('set_slide_layout: layout enum (when present) is the same 6 camelCase values',
  layoutProp.enum === undefined || JSON.stringify(layoutProp.enum) === JSON.stringify(CAMEL_LAYOUTS), JSON.stringify(layoutProp.enum));
check('set_slide_layout: layout description names the 6 keys + no section_header',
  CAMEL_LAYOUTS.every((v) => String(layoutProp.description || '').includes(v)) && !String(layoutProp.description || '').includes('section_header'), String(layoutProp.description || ''));

// ---- PPT shape/textbox units: points, not pixels ----
for (const tool of ['wps_ppt_add_shape', 'wps_ppt_add_textbox']) {
  for (const key of ['left', 'top', 'width', 'height']) {
    const d = propDesc(tool, key);
    check(tool + '.' + key + ': unit is points (磅), not pixels', d.includes('磅') && !d.includes('像素'), d);
  }
  check(tool + ': description states the unit is points (not pixels) and points at get_slide_info', descOf(tool).includes('磅') && descOf(tool).includes('不是像素') && descOf(tool).includes('wps_ppt_get_slide_info') && !descOf(tool).includes('（像素）'), descOf(tool).slice(0, 160));
}

// ---- row count: default 1, must be >= 1 ----
for (const tool of ['wps_excel_insert_rows', 'wps_excel_delete_rows']) {
  const d = propDesc(tool, 'count');
  check(tool + ': count description says default 1 and must be >= 1', /默认\s*1/.test(d) && /≥\s*1/.test(d), d);
}

// ============================================================
// 2. arg-shape（纯函数）：扁平 format 能过校验；overwrite 必须是真布尔
// ============================================================
const { findArgumentProblem } = require(dist('server', 'arg-shape.js'));
const flatProblem = findArgumentProblem(cellSchema, { range: 'A1', bold: true });
check('arg-shape: {range:"A1",bold:true} passes (no Missing required parameter: format)', flatProblem === null, JSON.stringify(flatProblem));
const nestedProblem = findArgumentProblem(cellSchema, { range: 'A1', format: { bold: true } });
check('arg-shape: nested format still passes', nestedProblem === null, JSON.stringify(nestedProblem));
const noRange = findArgumentProblem(cellSchema, { bold: true });
check('arg-shape: set_cell_format still requires range', !!noRange && noRange.kind === 'missing-required' && noRange.path === 'range', JSON.stringify(noRange));
const stringOverwrite = findArgumentProblem(schemaOf('wps_common_save_as'), { outputPath: 'x.docx', overwrite: 'true' });
check('arg-shape: overwrite:"true" string is rejected (not silently treated as true)', !!stringOverwrite && stringOverwrite.kind === 'shape' && stringOverwrite.path === 'overwrite', JSON.stringify(stringOverwrite));
const noOverwriteProblem = findArgumentProblem(schemaOf('wps_common_save_as'), { outputPath: 'x.docx' });
check('arg-shape: omitting overwrite is valid (defaults to false in the handler)', noOverwriteProblem === null, JSON.stringify(noOverwriteProblem));

// ============================================================
// 3. handlers（桩 wpsClient，不启动宿主）
// ============================================================
const { wpsClient } = require(dist('client', 'wps-client.js'));
const general = require(dist('tools', 'common', 'general.js'));
const convert = require(dist('tools', 'common', 'convert.js'));
const chart = require(dist('tools', 'excel', 'chart.js'));
const formatTools = require(dist('tools', 'excel', 'format.js'));
const rowColumn = require(dist('tools', 'excel', 'row-column.js'));
const pptImage = require(dist('tools', 'ppt', 'image.js'));
const pptStructure = require(dist('tools', 'ppt', 'structure.js'));
const pptSlide = require(dist('tools', 'ppt', 'slide.js'));
const pptSlideOps = require(dist('tools', 'ppt', 'slide-ops.js'));
const wordLongtail = require(dist('tools', 'word', 'longtail.js'));

let calls = [];
let nextResponse = { success: true };
const originalExecute = wpsClient.executeMethod;
wpsClient.executeMethod = async (action, params, appType) => {
  calls.push({ action, params: params || {}, appType });
  return typeof nextResponse === 'function' ? nextResponse(action, params) : JSON.parse(JSON.stringify(nextResponse));
};
function stub(response) {
  calls = [];
  nextResponse = response;
}

// ---------- wps_common_save_as ----------
stub({ success: true, data: { path: 'C:/out/a.docx', outputPath: 'C:/out/a.docx', app: 'word', appType: 'word', overwritten: false } });
let r = await general.saveAsHandler({ outputPath: 'C:/out/a.docx', appType: 'word' });
check('save_as: forwards appType + overwrite:false + createDirs:true (format omitted)',
  calls[0] && calls[0].action === 'saveAs' && calls[0].params.appType === 'word' && calls[0].params.overwrite === false && calls[0].params.createDirs === true && calls[0].params.format === undefined && calls[0].params.outputPath === 'C:/out/a.docx',
  JSON.stringify(calls[0] && calls[0].params));
check('save_as: success text names the actual app and path (no overwrite note for a new file)',
  r.success && textOf(r).includes('word') && textOf(r).includes('文字') && textOf(r).includes('C:/out/a.docx') && !textOf(r).includes('已覆盖'), textOf(r));

stub({ success: true, data: { path: 'C:/out/old.xlsx', app: 'excel', overwritten: true } });
r = await general.saveAsHandler({ outputPath: 'C:/out/old.xlsx', format: '.XLSX', createDirs: false, appType: 'excel', overwrite: true });
check('save_as: forwards overwrite:true / createDirs:false and normalizes format',
  calls[0].params.overwrite === true && calls[0].params.createDirs === false && calls[0].params.format === 'xlsx' && calls[0].params.appType === 'excel',
  JSON.stringify(calls[0].params));
check('save_as: success text flags the overwritten target',
  r.success && textOf(r).includes('已覆盖') && textOf(r).includes('overwrite:true') && textOf(r).includes('excel') && textOf(r).includes('C:/out/old.xlsx'), textOf(r));

stub({ success: false, error: '目标文件已存在：C:/out/a.docx（动作：saveAs）下一步：换一个输出路径，或在确认要覆盖后显式传 overwrite:true。' });
r = await general.saveAsHandler({ outputPath: 'C:/out/a.docx' });
check('save_as: default overwrite is false and a refusal is surfaced as a failure',
  calls[0].params.overwrite === false && !r.success && textOf(r).includes('目标文件已存在') && textOf(r).includes('overwrite:true'), textOf(r));

// ---------- wps_common_save ----------
stub({ success: true, app: 'excel', data: { app: 'excel', name: '预算.xlsx', path: 'C:/docs/预算.xlsx' } });
r = await general.saveHandler({});
check('save: no appType -> reports the actual saved app + file name/path + explicit-appType reminder',
  r.success && textOf(r).includes('excel') && textOf(r).includes('表格') && textOf(r).includes('预算.xlsx') && textOf(r).includes('C:/docs/预算.xlsx') && textOf(r).includes('appType') && textOf(r).includes('提醒'),
  textOf(r));
check('save: no appType -> sends no appType value', calls[0].action === 'save' && calls[0].params.appType === undefined, JSON.stringify(calls[0].params));

stub({ success: true, data: { app: 'ppt', name: 'deck.pptx', path: 'C:/docs/deck.pptx' } });
r = await general.saveHandler({ appType: 'ppt' });
check('save: explicit appType -> forwards it and reports the actual app/file without the reminder',
  calls[0].params.appType === 'ppt' && textOf(r).includes('ppt') && textOf(r).includes('演示') && textOf(r).includes('deck.pptx') && textOf(r).includes('C:/docs/deck.pptx') && !textOf(r).includes('提醒'),
  textOf(r));

// ---------- wps_convert_to_pdf ----------
stub({ success: true, data: { sourcePath: 'C:/docs/a.docx', outputPath: 'C:/out/a.pdf', appType: 'word', overwritten: false, openAfterExport: null } });
r = await convert.convertToPdfHandler({ outputPath: 'C:/out/a.pdf', appType: 'word' });
check('convert_to_pdf: forwards overwrite:false + openAfterExport:false by default',
  calls[0].action === 'convertToPDF' && calls[0].params.overwrite === false && calls[0].params.openAfterExport === false && calls[0].params.appType === 'word' && calls[0].params.outputPath === 'C:/out/a.pdf',
  JSON.stringify(calls[0].params));
check('convert_to_pdf: normal export text has no overwrite/open claim', r.success && textOf(r).includes('PDF导出成功') && textOf(r).includes('C:/out/a.pdf') && !textOf(r).includes('已覆盖') && !textOf(r).includes('自动打开'), textOf(r));

stub({ success: true, data: { sourcePath: 'C:/docs/a.pptx', outputPath: 'C:/out/a.pdf', appType: 'ppt', overwritten: true, openAfterExport: 'opened' } });
r = await convert.convertToPdfHandler({ outputPath: 'C:/out/a.pdf', appType: 'ppt', overwrite: true, openAfterExport: true });
check('convert_to_pdf: forwards overwrite:true + openAfterExport:true',
  calls[0].params.overwrite === true && calls[0].params.openAfterExport === true && calls[0].params.appType === 'ppt', JSON.stringify(calls[0].params));
check('convert_to_pdf: reports both overwrite and that the PDF was opened',
  r.success && textOf(r).includes('已覆盖') && textOf(r).includes('已打开导出的 PDF'), textOf(r));

stub({ success: true, data: { sourcePath: 'C:/docs/a.pptx', outputPath: 'C:/out/a.pdf', appType: 'ppt', overwritten: false, openAfterExport: 'failed: no such file' } });
r = await convert.convertToPdfHandler({ outputPath: 'C:/out/a.pdf', appType: 'ppt', openAfterExport: true });
check('convert_to_pdf: an open failure is reported instead of claiming the PDF opened',
  r.success && textOf(r).includes('自动打开失败') && textOf(r).includes('no such file') && !textOf(r).includes('已打开导出的 PDF'), textOf(r));

// ---------- wps_convert_format ----------
stub({ success: true, data: { sourcePath: 'C:/docs/a.docx', targetFormat: 'rtf', outputPath: 'C:/out/a.rtf', appType: 'word', overwritten: true } });
r = await convert.convertFormatHandler({ targetFormat: '.RTF', outputPath: 'C:/out/a.rtf', appType: 'word', overwrite: true });
check('convert_format: forwards overwrite:true and normalizes targetFormat',
  calls[0].action === 'convertFormat' && calls[0].params.overwrite === true && calls[0].params.targetFormat === 'rtf' && calls[0].params.appType === 'word', JSON.stringify(calls[0].params));
check('convert_format: reports overwrite, names the app, and never prints "undefined"',
  r.success && textOf(r).includes('已覆盖') && textOf(r).includes('C:/out/a.rtf') && textOf(r).includes('word') && !textOf(r).includes('undefined'), textOf(r));

stub({ success: false, error: '目标文件已存在：C:/out/a.rtf（动作：convertFormat）下一步：换一个输出路径，或在确认要覆盖后显式传 overwrite:true。' });
r = await convert.convertFormatHandler({ targetFormat: 'rtf', outputPath: 'C:/out/a.rtf' });
check('convert_format: defaults overwrite:false and surfaces a refusal as failure',
  calls[0].params.overwrite === false && !r.success && textOf(r).includes('目标文件已存在'), textOf(r));

// ---------- Excel chart/range image exports ----------
stub({ success: true, data: { chartName: 'Chart 1', outputPath: 'C:/out/chart.png', format: 'PNG', overwritten: true } });
r = await chart.exportChartAsImageHandler({ outputPath: 'C:/out/chart.png', format: 'png', overwrite: true });
check('export_chart_as_image: forwards overwrite:true', calls[0].action === 'exportChartAsImage' && calls[0].params.overwrite === true && calls[0].params.outputPath === 'C:/out/chart.png', JSON.stringify(calls[0].params));
check('export_chart_as_image: reports overwrite', r.success && textOf(r).includes('已覆盖') && textOf(r).includes('C:/out/chart.png'), textOf(r));

stub({ success: true, data: { chartName: 'Chart 1', outputPath: 'C:/out/chart.png', format: 'PNG', overwritten: false } });
r = await chart.exportChartAsImageHandler({ outputPath: 'C:/out/chart.png' });
check('export_chart_as_image: defaults overwrite:false and does not claim an overwrite',
  calls[0].params.overwrite === false && r.success && !textOf(r).includes('已覆盖'), textOf(r));

stub({ success: true, data: { range: 'A1:B2', outputPath: 'C:/out/range.png', format: 'PNG', overwritten: true } });
r = await chart.exportRangeAsImageHandler({ range: 'A1:B2', outputPath: 'C:/out/range.png', overwrite: true });
check('export_range_as_image: forwards overwrite:true and reports overwrite',
  calls[0].action === 'exportRangeAsImage' && calls[0].params.overwrite === true && calls[0].params.range === 'A1:B2' && r.success && textOf(r).includes('已覆盖'), textOf(r));

stub({ success: true, data: { range: 'A1:B2', outputPath: 'C:/out/range.png', format: 'PNG', overwritten: false } });
r = await chart.exportRangeAsImageHandler({ range: 'A1:B2', outputPath: 'C:/out/range.png' });
check('export_range_as_image: defaults overwrite:false', calls[0].params.overwrite === false && r.success && !textOf(r).includes('已覆盖'), textOf(r));

// ---------- PPT slide image export ----------
stub({ success: true, data: { slideIndex: 1, outputPath: 'C:/out/slide.png', format: 'PNG', width: 1280, height: 720, bytes: 10, overwritten: true } });
r = await pptImage.exportSlideAsImageHandler({ slideIndex: 1, outputPath: 'C:/out/slide.png', overwrite: true });
check('export_slide_as_image: forwards overwrite:true and reports overwrite',
  calls[0].action === 'exportSlideAsImage' && calls[0].params.overwrite === true && calls[0].params.width === 1280 && calls[0].params.height === 720 && r.success && textOf(r).includes('已覆盖'), textOf(r));

stub({ success: true, data: { slideIndex: 1, outputPath: 'C:/out/slide.png', format: 'PNG', width: 1280, height: 720, bytes: 10, overwritten: false } });
r = await pptImage.exportSlideAsImageHandler({ slideIndex: 1, outputPath: 'C:/out/slide.png' });
check('export_slide_as_image: defaults overwrite:false', calls[0].params.overwrite === false && r.success && !textOf(r).includes('已覆盖'), textOf(r));

// ---------- PPT embed_fonts / export_pdf / compress_images ----------
stub({ success: true, data: { outputPath: 'C:/out/fonts.pptx', exists: true, overwritten: true } });
r = await pptStructure.embedFontsHandler({ outputPath: 'C:/out/fonts.pptx', overwrite: true });
check('embed_fonts: forwards only outputPath + overwrite:true, and reports overwrite',
  calls[0].action === 'embedFonts' && calls[0].params.outputPath === 'C:/out/fonts.pptx' && calls[0].params.overwrite === true && Object.keys(calls[0].params).sort().join(',') === 'outputPath,overwrite' && r.success && textOf(r).includes('已覆盖'), JSON.stringify(calls[0].params) + ' | ' + textOf(r));

stub({ success: false, error: '目标文件已存在：C:/out/fonts.pptx（动作：embedFonts）' });
r = await pptStructure.embedFontsHandler({ outputPath: 'C:/out/fonts.pptx' });
check('embed_fonts: defaults overwrite:false and surfaces refusal', calls[0].params.overwrite === false && !r.success && textOf(r).includes('目标文件已存在'), textOf(r));

stub({ success: true, data: { outputPath: 'C:/out/deck.pdf', width: 1280, height: 720, exists: true, overwritten: true } });
r = await pptStructure.exportPdfHandler({ outputPath: 'C:/out/deck.pdf', overwrite: true });
check('export_pdf: forwards outputPath/width/height/overwrite and reports overwrite',
  calls[0].action === 'exportPdf' && calls[0].params.outputPath === 'C:/out/deck.pdf' && calls[0].params.width === undefined && calls[0].params.height === undefined && calls[0].params.overwrite === true && Object.keys(calls[0].params).sort().join(',') === 'height,outputPath,overwrite,width' && r.success && textOf(r).includes('已覆盖'), JSON.stringify(calls[0].params) + ' | ' + textOf(r));

stub({ success: true, data: { outputPath: 'C:/out/deck.pdf', width: 1920, height: 1080, exists: true, overwritten: false } });
r = await pptStructure.exportPdfHandler({ outputPath: 'C:/out/deck.pdf', width: 1920, height: 1080 });
check('export_pdf: defaults overwrite:false and forwards explicit width/height',
  calls[0].params.overwrite === false && calls[0].params.width === 1920 && calls[0].params.height === 1080 && r.success && !textOf(r).includes('已覆盖'), JSON.stringify(calls[0].params));

stub({ success: true, data: { images: 2, quality: 0.6 } });
r = await pptStructure.compressImagesHandler({ quality: 0.6 });
check('compress_images: sends no overwrite/outputPath (handled in place)', calls[0].action === 'compressImages' && !('overwrite' in calls[0].params) && !('outputPath' in calls[0].params) && r.success, JSON.stringify(calls[0].params));

// ---------- wps_excel_set_cell_format ----------
stub({ success: true, data: { applied: ['bold', 'fontSize'], sheet: 'Sheet1' } });
r = await formatTools.setCellFormatHandler({ range: 'A1', bold: true, fontSize: 14 });
let sent = calls[0].params;
check('set_cell_format: flat args are merged into format (no top-level flat keys reach the bridge)',
  calls[0].action === 'setCellFormat' && sent.range === 'A1' && sent.format && sent.format.bold === true && sent.format.fontSize === 14 && !('bold' in sent) && !('fontSize' in sent),
  JSON.stringify(sent));
check('set_cell_format: success text lists applied properties and the range', r.success && textOf(r).includes('bold') && textOf(r).includes('A1'), textOf(r));

stub({ success: true, data: { applied: ['italic'] } });
r = await formatTools.setCellFormatHandler({ range: 'B2', format: { italic: true, bold: false }, bold: true });
sent = calls[0].params;
check('set_cell_format: nested format wins for the same key; flat fills the rest',
  sent.format.italic === true && sent.format.bold === false, JSON.stringify(sent.format));

stub({ success: true, data: { applied: ['italic'] } });
r = await formatTools.setCellFormatHandler({ range: 'B3', format: { italic: true }, bold: true });
check('set_cell_format: nested + flat are merged (flat adds keys missing from format)', calls[0].params.format.italic === true && calls[0].params.format.bold === true, JSON.stringify(calls[0].params.format));

stub({ success: true, data: { applied: ['bold'] } });
r = await formatTools.setCellFormatHandler({ range: 'A1', format: { bold: true } });
check('set_cell_format: nested-only call still works unchanged', calls[0].params.format.bold === true && r.success, JSON.stringify(calls[0].params));

// ---------- PPT add_slide / set_slide_layout ----------
stub({ success: true, data: { slideIndex: 2, layout: 'titleContent' } });
r = await pptSlide.addSlideHandler({});
check('add_slide: default layout is canonical camelCase titleContent (not snake_case)',
  calls[0].action === 'addSlide' && calls[0].params.layout === 'titleContent' && r.success, JSON.stringify(calls[0].params));
check('add_slide: reports the titleContent label', textOf(r).includes('标题+内容'), textOf(r));

stub({ success: true, data: { slideIndex: 3, layout: 'titleOnly' } });
r = await pptSlide.addSlideHandler({ layout: 'titleOnly' });
check('add_slide: forwards titleOnly and labels it 仅标题', calls[0].params.layout === 'titleOnly' && r.success && textOf(r).includes('仅标题'), textOf(r));

stub({ success: true, data: { slideIndex: 4, layout: 'title_content' } });
r = await pptSlide.addSlideHandler({ layout: 'title_content' });
check('add_slide: a legacy snake_case echo is still labelled (host accepts old spelling)', calls[0].params.layout === 'title_content' && textOf(r).includes('标题+内容'), textOf(r));

stub({ success: true, data: {} });
r = await pptSlideOps.setSlideLayoutHandler({ slideIndex: 2, layout: 'twoColumn' });
check('set_slide_layout: forwards camelCase twoColumn and labels it 两栏内容',
  calls[0].action === 'setSlideLayout' && calls[0].params.slideIndex === 2 && calls[0].params.layout === 'twoColumn' && r.success && textOf(r).includes('两栏内容'), textOf(r));

stub({ success: true, data: {} });
r = await pptSlideOps.setSlideLayoutHandler({ slideIndex: 2, layout: 'titleOnly' });
check('set_slide_layout: labels titleOnly 仅标题', textOf(r).includes('仅标题'), textOf(r));

stub({ success: true, data: { name: 'Rectangle 1', slideIndex: 1 } });
r = await pptSlideOps.addShapeHandler({ type: 'rectangle' });
check('add_shape: defaults (in points) 100/100/100/100 forwarded as before',
  calls[0].action === 'addShape' && calls[0].params.left === 100 && calls[0].params.top === 100 && calls[0].params.width === 100 && calls[0].params.height === 100 && calls[0].params.type === 'rectangle' && r.success, JSON.stringify(calls[0].params));

stub({ success: true, data: { slideIndex: 1, name: 'TextBox 1' } });
r = await pptSlideOps.addTextboxHandler({ text: 'hello' });
check('add_textbox: geometry defaults 100/100/200/50 forwarded and text reaches the bridge',
  calls[0].action === 'addTextBox' && calls[0].params.left === 100 && calls[0].params.top === 100 && calls[0].params.width === 200 && calls[0].params.height === 50 && calls[0].params.text === 'hello' && r.success, JSON.stringify(calls[0].params));

// ---------- Excel insert_rows / delete_rows: only undefined defaults to 1 ----------
stub({ success: true, data: { insertedAt: 3, count: 1 } });
r = await rowColumn.insertRowsHandler({ row: 3 });
check('insert_rows: omitted count -> 1', calls[0].action === 'insertRows' && calls[0].params.count === 1 && calls[0].params.row === 3 && r.success, JSON.stringify(calls[0].params));

stub({ success: true, data: {} });
r = await rowColumn.insertRowsHandler({ row: 3, count: 0 });
check('insert_rows: count:0 is forwarded as 0 (not silently turned into 1)', calls[0].params.count === 0, JSON.stringify(calls[0].params));

stub({ success: true, data: {} });
r = await rowColumn.insertRowsHandler({ row: 3, count: -2 });
check('insert_rows: negative count is forwarded as-is for the bridge to reject', calls[0].params.count === -2, JSON.stringify(calls[0].params));

stub({ success: true, data: { impact: { kind: 'rows', detail: '1 行有内容' } } });
r = await rowColumn.deleteRowsHandler({ startRow: 5 });
check('delete_rows: omitted count -> 1', calls[0].action === 'deleteRows' && calls[0].params.count === 1 && calls[0].params.startRow === 5 && r.success, JSON.stringify(calls[0].params));

stub({ success: true, data: {} });
r = await rowColumn.deleteRowsHandler({ row: 5, count: 0 });
check('delete_rows: count:0 is forwarded as 0 (not silently turned into 1)', calls[0].params.count === 0, JSON.stringify(calls[0].params));

stub({ success: false, error: 'count 必须 >= 1，收到 0（动作：deleteRows）下一步：传正整数行数（默认 1）；不要再传 0 或负数。' });
r = await rowColumn.deleteRowsHandler({ startRow: 5, count: 0 });
check('delete_rows: a bridge rejection for count:0 is surfaced as a failure', !r.success && textOf(r).includes('count 必须 >= 1') && textOf(r).includes('收到 0'), textOf(r));

// ---------- wps_word_mail_merge ----------
function splitResponse(over = {}) {
  return {
    success: true,
    data: {
      mode: 'splitByRecord', sourceDocument: 'tpl.docx', records: 3, outputDir: 'C:/out',
      files: ['C:/out/A.docx', 'C:/out/B.docx', 'C:/out/C.docx'], written: 3, failed: [],
      fields: ['姓名', '城市'], fileNameField: '姓名',
      message: '已按数据源生成 3 份文档（母版未改动）',
      ...over,
    },
  };
}

stub(splitResponse());
r = await wordLongtail.mailMergeHandler({ dataFile: 'C:/data/list.csv', fields: ['姓名', '城市'], splitDir: 'C:/out', fileNameField: '姓名' });
check('mail_merge: forwards default overwrite:false plus all original keys',
  calls[0].action === 'mailMerge' && calls[0].params.overwrite === false && calls[0].params.dataFile === 'C:/data/list.csv' && calls[0].params.splitDir === 'C:/out' && calls[0].params.fileNameField === '姓名' && calls[0].params.fields.length === 2,
  JSON.stringify(calls[0].params));
check('mail_merge: split success reports written files and stays success',
  r.success === true && textOf(r).includes('已写出 3 份') && textOf(r).includes('C:/out/A.docx') && textOf(r).includes('已按数据源生成 3 份文档') && !textOf(r).includes('失败'), textOf(r));

const singleOk = {
  success: true,
  data: {
    mode: 'singleDocument', mergedDocument: '文档1.docx', sourceDocument: 'tpl.docx', records: 2, notices: 2,
    fields: ['姓名'], fieldsInserted: 1, outputPath: 'C:/out/one.docx', preview: '张三 / 李四',
    failed: [], saveFailure: '',
    message: '已把 2 行数据合并到一份新文档（2 份通知书，母版未改动）',
  },
};
stub(singleOk);
r = await wordLongtail.mailMergeHandler({ dataFile: 'C:/data/list.csv', outputPath: 'C:/out/one.docx', overwrite: true });
check('mail_merge: forwards overwrite:true for single-document mode', calls[0].params.overwrite === true && calls[0].params.outputPath === 'C:/out/one.docx', JSON.stringify(calls[0].params));
check('mail_merge: single success reports the saved path and merged-row counts',
  r.success === true && textOf(r).includes('已存到 C:/out/one.docx') && textOf(r).includes('已拼入: 2 行') && textOf(r).includes('已把 2 行数据合并'), textOf(r));

// split mode: one row failed -> bridge flags a shortfall (success=false, partial, shortfalls)
const splitShortfall = '按记录拆分时有 1 行没生成文档（已生成 2 份）：row 3: E_FAIL boom';
stub({
  success: false, error: 'partial: ' + splitShortfall, partial: true, shortfalls: [splitShortfall],
  data: splitResponse({ files: ['C:/out/A.docx', 'C:/out/B.docx'], written: 2, failed: ['row 3: E_FAIL boom'], message: '已按数据源生成 2 份文档（母版未改动）' }).data,
});
r = await wordLongtail.mailMergeHandler({ dataFile: 'C:/data/list.csv', fields: ['姓名', '城市'], splitDir: 'C:/out', fileNameField: '姓名' });
check('mail_merge: split shortfall is never called a success (no 成功 / no data.message success line)',
  r.success === false && !textOf(r).includes('成功') && !textOf(r).includes('已按数据源生成'), textOf(r));
check('mail_merge: split shortfall prints written count and the failed rows',
  textOf(r).includes('已写出 2 份') && textOf(r).includes('失败行') && textOf(r).includes('row 3: E_FAIL boom'), textOf(r));
check('mail_merge: split shortfall keeps the shortfall structurally (partial/shortfalls/error)',
  r.partial === true && Array.isArray(r.shortfalls) && r.shortfalls.includes(splitShortfall) && String(r.error || '').length > 0,
  JSON.stringify({ error: r.error, partial: r.partial, shortfalls: r.shortfalls }));

// split mode: bridge (old or defensive) returns success:true with zero output -> handler must not call it success
stub(splitResponse({ records: 2, files: [], written: 0, failed: [], message: '已按数据源生成 0 份文档（母版未改动）' }));
r = await wordLongtail.mailMergeHandler({ dataFile: 'C:/data/list.csv', splitDir: 'C:/out' });
check('mail_merge: zero output is reported as not completed even if the bridge says success:true',
  r.success === false && !textOf(r).includes('成功') && !textOf(r).includes('已按数据源生成') && textOf(r).includes('已写出 0 份'), textOf(r));

// single mode: outputPath exists and overwrite was not passed -> saveFailure + shortfall
const guardShortfall = '目标文件已存在：C:/out/one.docx（动作：mailMerge）下一步：换一个输出路径，或在确认要覆盖后显式传 overwrite:true。';
stub({
  success: false, error: 'partial: ' + guardShortfall, partial: true, shortfalls: [guardShortfall],
  data: {
    mode: 'singleDocument', mergedDocument: '文档1.docx', sourceDocument: 'tpl.docx', records: 2, notices: 2,
    fields: ['姓名'], fieldsInserted: 1, outputPath: '', preview: '张三 / 李四', failed: [], saveFailure: guardShortfall,
    message: '已把 2 行数据合并到一份新文档（2 份通知书，母版未改动）',
  },
});
r = await wordLongtail.mailMergeHandler({ dataFile: 'C:/data/list.csv', outputPath: 'C:/out/one.docx' });
check('mail_merge: overwrite-guard saveFailure is shown as not saved (no 成功, no 已存到, no data.message)',
  r.success === false && !textOf(r).includes('成功') && !textOf(r).includes('已存到') && !textOf(r).includes('已把 2 行数据合并') && textOf(r).includes('文档未保存') && textOf(r).includes('未保存'),
  textOf(r));
check('mail_merge: guard shortfall keeps the actionable overwrite:true next step and saveFailure text',
  textOf(r).includes('overwrite:true') && textOf(r).includes(guardShortfall) && r.partial === true && Array.isArray(r.shortfalls) && r.shortfalls.includes(guardShortfall),
  textOf(r).slice(0, 220));

// single mode: rows failed to paste -> failed[] + shortfall; handler shows them without success wording
const rowShortfall = '有 1 行数据没能拼进合订文档（已拼 2 行）：row 2: paste failed';
stub({
  success: false, error: 'partial: ' + rowShortfall, partial: true, shortfalls: [rowShortfall],
  data: {
    mode: 'singleDocument', mergedDocument: '文档1.docx', sourceDocument: 'tpl.docx', records: 3, notices: 2,
    fields: ['姓名'], fieldsInserted: 1, outputPath: '', preview: '张三 / 李四', failed: ['row 2: paste failed'], saveFailure: '',
    message: '已把 3 行数据合并到一份新文档（2 份通知书，母版未改动）',
  },
});
r = await wordLongtail.mailMergeHandler({ dataFile: 'C:/data/list.csv' });
check('mail_merge: single-mode row failures are printed with the merged-row count (not a fake success)',
  r.success === false && !textOf(r).includes('成功') && !textOf(r).includes('已把 3 行数据合并') && textOf(r).includes('失败行') && textOf(r).includes('row 2: paste failed') && textOf(r).includes('已拼入: 2 行'),
  textOf(r));

// single mode: bridge success:true yet saveFailure present (defensive path) -> still not success
stub({
  success: true,
  data: {
    mode: 'singleDocument', mergedDocument: '文档1.docx', sourceDocument: 'tpl.docx', records: 1, notices: 1,
    fields: ['姓名'], outputPath: '', failed: [], saveFailure: '合并文档没能存到 C:/out/x.docx：E_FAIL',
    message: '已把 1 行数据合并到一份新文档（1 份通知书，母版未改动）',
  },
});
r = await wordLongtail.mailMergeHandler({ dataFile: 'C:/data/list.csv', outputPath: 'C:/out/x.docx' });
check('mail_merge: saveFailure alone (even with success:true) is not reported as success',
  r.success === false && !textOf(r).includes('成功') && textOf(r).includes('合并文档没能存到 C:/out/x.docx') && textOf(r).includes('保存失败'), textOf(r));

// early rejection (no data.mode): clean failure text, no empty 新文档 detail shell
stub({ success: false, error: 'no placeholder found in the active document; write them as ⟨字段名⟩ or {{字段名}}' });
r = await wordLongtail.mailMergeHandler({ dataFile: 'C:/data/list.csv' });
check('mail_merge: early rejection is a clean failure without a hollow detail block',
  r.success === false && textOf(r).includes('邮件合并失败') && textOf(r).includes('no placeholder found') && !textOf(r).includes('新文档: ?') && !textOf(r).includes('已合并'), textOf(r));

wpsClient.executeMethod = originalExecute;

report.finish();
