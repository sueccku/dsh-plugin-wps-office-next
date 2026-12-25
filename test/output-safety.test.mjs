// FIXES 130 (2026-12-20 code-fix round): destructive-output safety on real WPS.
//
// Covers the audit P0/P1 findings that cannot be proved with stubs:
//   - save_as / convert_to_pdf never replace an existing target unless overwrite:true
//     (including the derived "<source>.pdf" path when outputPath is omitted);
//   - save_as refuses to guess the app for ambiguous .html targets;
//   - wps_ppt_export_notes only writes .md/.txt and refuses to overwrite by default;
//   - close defaults to save=false (unsaved edits are not persisted);
//   - insert_rows / delete_rows reject count=0 / negative counts instead of silently changing them;
//   - a mail merge that cannot save its output is reported as a failure/shortfall, not success.
//
// Run: node test/output-safety.test.mjs   (requires WPS; single-instance lease, run serially)
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const OUT = path.resolve("test/.artifacts/output-safety");
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const BOOK = path.join(OUT, "book.xlsx");
const BOOK_PDF = path.join(OUT, "book.pdf");
const NOTES_MD = path.join(OUT, "notes.md");
const NOTES_BAD = path.join(OUT, "notes.cmd");
const HTML = path.join(OUT, "ambiguous.html");
const CSV = path.join(OUT, "merge.csv");
const MERGE_DIR = path.join(OUT, "merge-out-dir");
mkdirSync(MERGE_DIR, { recursive: true });
writeFileSync(CSV, "姓名\n张三\n", "utf8");

const child = spawn(process.execPath, ["mcp/dist/index.js"], { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
let buf = "";
const pending = new Map();
function send(o) { child.stdin.write(JSON.stringify(o) + "\n"); }
function req(id, method, params) { return new Promise((r) => { pending.set(id, r); send({ jsonrpc: "2.0", id, method, params }); }); }
child.stdout.on("data", (d) => { buf += d.toString(); let i; while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue; let m; try { m = JSON.parse(line); } catch { continue; } if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } } });
child.stderr.on("data", () => {});

const results = [];
function check(name, ok, detail) { results.push({ name, ok }); console.log((ok ? "PASS " : "FAIL ") + name + (detail ? "  " + detail : "")); }
function text(res) { return res && res.result && res.result.content ? String(res.result.content[0].text) : JSON.stringify((res && res.error) || {}); }
function ok(res) { return !!(res && res.result && !res.result.isError); }

await req(1, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "output-safety", version: "1" } });
send({ jsonrpc: "2.0", method: "notifications/initialized" });
let id = 10;
const call = (name, args) => req(id++, "tools/call", { name, arguments: args || {} });

// ==================== 1) save_as: default refusal, explicit overwrite, ambiguous extension ====================
await call("wps_excel_create_workbook", {});
await call("wps_excel_write_range", { range: "A1", data: [["v1"]] });
const s1 = await call("wps_common_save_as", { outputPath: BOOK });
check("save_as writes a new file", ok(s1) && existsSync(BOOK), text(s1).replace(/\s+/g, " ").slice(0, 120));
const beforeRefuse = readFileSync(BOOK);
await call("wps_excel_write_range", { range: "A1", data: [["v2"]] });
const s2 = await call("wps_common_save_as", { outputPath: BOOK });
const s2Text = text(s2);
check("save_as refuses an existing target by default", !ok(s2) && /目标文件已存在/.test(s2Text), s2Text.replace(/\s+/g, " ").slice(0, 140));
check("the refusal tells the caller how to overwrite (overwrite:true)", /overwrite:true/.test(s2Text), s2Text.replace(/\s+/g, " ").slice(0, 140));
check("the refused save leaves the existing file byte-for-byte untouched", readFileSync(BOOK).equals(beforeRefuse), "");
const s3 = await call("wps_common_save_as", { outputPath: BOOK, overwrite: true });
const s3Text = text(s3);
check("save_as overwrites only with overwrite:true", ok(s3) && /覆盖|overwritten/.test(s3Text), s3Text.replace(/\s+/g, " ").slice(0, 140));
check("the overwrite actually reached the file", !readFileSync(BOOK).equals(beforeRefuse), "");

const html = await call("wps_common_save_as", { outputPath: HTML });
check("save_as refuses to guess the app for an ambiguous .html target", !ok(html) && /无法仅凭扩展名/.test(text(html)), text(html).replace(/\s+/g, " ").slice(0, 140));
check("the ambiguous refuse did not create the target", !existsSync(HTML), "");

// ==================== 2) convert_to_pdf: default derived path must not clobber an existing PDF ====================
writeFileSync(BOOK_PDF, "USER-EXISTING-PDF", "utf8");
const c1 = await call("wps_convert_to_pdf", { appType: "excel" });
check("convert_to_pdf refuses an existing derived <source>.pdf", !ok(c1) && /目标文件已存在/.test(text(c1)) && /overwrite:true/.test(text(c1)), text(c1).replace(/\s+/g, " ").slice(0, 150));
check("the existing PDF is untouched after the refusal", readFileSync(BOOK_PDF, "utf8") === "USER-EXISTING-PDF", "");
const c2 = await call("wps_convert_to_pdf", { appType: "excel", overwrite: true });
check("convert_to_pdf overwrites the derived PDF only with overwrite:true", ok(c2) && readFileSync(BOOK_PDF).subarray(0, 4).toString() === "%PDF", text(c2).replace(/\s+/g, " ").slice(0, 120));

// ==================== 3) close defaults: unsaved edits are NOT persisted unless save:true ====================
await call("wps_excel_write_range", { range: "A1", data: [["v3-unsaved"]] });
const closedDefault = await call("wps_excel_close_workbook", {});
check("close_workbook with no save argument succeeds", ok(closedDefault), text(closedDefault).replace(/\s+/g, " ").slice(0, 100));
const reopened = await call("wps_excel_open_workbook", { path: BOOK, readOnly: false });
const readDefault = text(await call("wps_excel_read_range", { range: "A1" }));
check("close defaulted to save=false (v2 on disk, not v3-unsaved)", ok(reopened) && readDefault.includes("v2") && !readDefault.includes("v3-unsaved"), readDefault.replace(/\s+/g, " ").slice(0, 120));
await call("wps_excel_write_range", { range: "A1", data: [["v4-saved"]] });
const closedSave = await call("wps_excel_close_workbook", { save: true });
check("close_workbook with save:true succeeds", ok(closedSave), text(closedSave).replace(/\s+/g, " ").slice(0, 100));
await call("wps_excel_open_workbook", { path: BOOK, readOnly: false });
const readSaved = text(await call("wps_excel_read_range", { range: "A1" }));
check("explicit save:true persists v4-saved", readSaved.includes("v4-saved"), readSaved.replace(/\s+/g, " ").slice(0, 120));
await call("wps_excel_close_workbook", { save: false });

// ==================== 3b) read-only reopen: save / save:true must refuse, never divert a copy ====================
// Discovered while writing this test: Save() on a workbook opened with open_workbook's default
// readOnly=true silently wrote a copy to the user's Documents folder (C:\Users\...\Documents\book.xlsx)
// instead of the requested path. That is now a loud refusal.
await call("wps_excel_open_workbook", { path: BOOK }); // default readOnly=true
await call("wps_excel_write_range", { range: "A1", data: [["v5-readonly-not-saved"]] });
const roSave = await call("wps_common_save", { appType: "excel" });
check("save refuses a workbook opened read-only instead of diverting a copy", !ok(roSave) && /只读方式打开/.test(text(roSave)) && /readOnly:false/.test(text(roSave)), text(roSave).replace(/\s+/g, " ").slice(0, 170));
const roCloseSave = await call("wps_excel_close_workbook", { save: true });
check("close(save:true) refuses a read-only workbook and keeps it open", !ok(roCloseSave) && /只读方式打开/.test(text(roCloseSave)), text(roCloseSave).replace(/\s+/g, " ").slice(0, 170));
const roClose = await call("wps_excel_close_workbook", { save: false });
check("the read-only workbook can still be closed without saving", ok(roClose), text(roClose).replace(/\s+/g, " ").slice(0, 100));
await call("wps_excel_open_workbook", { path: BOOK, readOnly: false });
const readAfterRo = text(await call("wps_excel_read_range", { range: "A1" }));
check("the read-only attempt did not modify the original (still v4-saved)", readAfterRo.includes("v4-saved") && !readAfterRo.includes("v5-readonly"), readAfterRo.replace(/\s+/g, " ").slice(0, 120));
await call("wps_excel_close_workbook", { save: false });

// ==================== 4) row counts: 0 / negative must be rejected, not coerced ====================
await call("wps_excel_create_workbook", {});
await call("wps_excel_write_range", { range: "A1", data: [["only-row"]] });
const ins0 = await call("wps_excel_insert_rows", { row: 1, count: 0 });
check("insert_rows count:0 is rejected, not silently treated as 1", !ok(ins0) && /count 必须 >= 1/.test(text(ins0)), text(ins0).replace(/\s+/g, " ").slice(0, 140));
const delNeg = await call("wps_excel_delete_rows", { startRow: 1, count: -2 });
check("delete_rows count:-2 is rejected", !ok(delNeg) && /count 必须 >= 1/.test(text(delNeg)), text(delNeg).replace(/\s+/g, " ").slice(0, 140));
const rowBad = await call("wps_excel_insert_rows", { row: 0, count: 1 });
check("insert_rows row:0 is rejected", !ok(rowBad) && /startRow 必须 >= 1/.test(text(rowBad)), text(rowBad).replace(/\s+/g, " ").slice(0, 140));
const readAfterRows = text(await call("wps_excel_read_range", { range: "A1:A3" }));
check("the rejected row operations left the sheet intact", readAfterRows.includes("only-row"), readAfterRows.replace(/\s+/g, " ").slice(0, 120));
await call("wps_excel_close_workbook", { save: false });

// ==================== 5) wps_ppt_export_notes: text-only extension + no silent overwrite ====================
await call("wps_ppt_create_presentation", {});
await call("wps_ppt_add_slide", { layout: "titleContent", title: "T", content: "C" });
await call("wps_ppt_set_slide_notes", { slideIndex: 1, notes: "NOTE-ONE-SAFETY" });
const badExt = await call("wps_ppt_export_notes", { outputPath: NOTES_BAD });
check("export_notes refuses non-.md/.txt targets (even before WPS)", !ok(badExt) && /只允许 \.md \/ \.txt/.test(text(badExt)) && !existsSync(NOTES_BAD), text(badExt).replace(/\s+/g, " ").slice(0, 150));
writeFileSync(NOTES_MD, "ORIGINAL-NOTES", "utf8");
const notesRefused = await call("wps_ppt_export_notes", { outputPath: NOTES_MD });
check("export_notes refuses an existing .md by default", !ok(notesRefused) && /目标文件已存在/.test(text(notesRefused)) && readFileSync(NOTES_MD, "utf8") === "ORIGINAL-NOTES", text(notesRefused).replace(/\s+/g, " ").slice(0, 150));
const notesOk = await call("wps_ppt_export_notes", { outputPath: NOTES_MD, overwrite: true });
check("export_notes overwrites an existing .md only with overwrite:true", ok(notesOk) && readFileSync(NOTES_MD, "utf8").includes("NOTE-ONE-SAFETY") && /覆盖|overwritten/.test(text(notesOk)), text(notesOk).replace(/\s+/g, " ").slice(0, 150));
await call("wps_ppt_close_presentation", { save: false });

// ==================== 6) mail merge: save failure is a shortfall, not success ====================
await call("wps_word_create_document", {});
await call("wps_word_insert_text", { text: "姓名：⟨姓名⟩", position: "end" });
const merge = await call("wps_word_mail_merge", { dataFile: CSV, fields: ["姓名"], outputPath: MERGE_DIR });
const mergeText = text(merge);
check("mail_merge with an existing directory target reports failure", !ok(merge) && /未生效|失败|未保存/.test(mergeText), mergeText.replace(/\s+/g, " ").slice(0, 200));
check("the mail_merge failure explains the existing-target reason", /目标文件已存在|未保存/.test(mergeText), mergeText.replace(/\s+/g, " ").slice(0, 200));
// Close whatever this test left open (merged doc if it was created, then the master).
for (let i = 0; i < 3; i++) await call("wps_word_close_document", { save: false });

child.kill();
const failed = results.filter((r) => !r.ok).length;
console.log(failed === 0 ? "OUTPUT SAFETY TESTS OK (" + results.length + ")" : "OUTPUT SAFETY TESTS FAILED (" + failed + "/" + results.length + ")");
process.exit(failed === 0 ? 0 : 1);
