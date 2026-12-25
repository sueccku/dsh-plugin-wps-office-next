// 纯本地安全测试：wps_ppt_export_notes 只允许 .md/.txt、默认不覆盖、显式 overwrite:true 才替换。
//
// 不启动宿主、不碰真实 WPS：wpsClient.executeMethod 被替换成桩；被拒绝的调用还必须证明
// 根本没走到 WPS（wpsCalls 不增加）。覆盖 2026-12-19 审计 P0（任意路径写 + 静默覆盖）：
//   ① schema：overwrite 是可选 boolean，outputPath 描述写明 .md/.txt；
//   ② 扩展名：.cmd/.exe/.ps1/无扩展名/.md.exe/尾点/尾空格 一律拒绝（大小写不敏感地只收 .md/.txt）；
//   ③ 已存在：默认拒绝且原文件字节不变、不调 WPS；overwrite:true 才替换；字符串 "false"/数字等不算 true；
//   ④ 自动建目录：仅在写合法文本文件时创建；拒绝/无备注/读取失败/空路径时不建目录、不写文件；
//   ⑤ 竞态：校验通过后目标才被别人创建，wx 原子创建仍不覆盖（错误含目标路径与 overwrite:true 下一步）。
// 2026-12-22（设计评审第 1 项）扩展：
//   ⑥ 原子覆盖：overwrite:true 走同目录唯一临时文件 + rename 原子替换（成功不残留临时文件；
//      新目标同样走该路径；rename 失败时原目标不动且清理临时文件）；
//   ⑦ WPS_OFFICE_OUTPUT_ROOTS：分号/逗号分隔、可选引号/尾斜杠/%VAR%、归一化后按路径段判断
//      （根自身/子路径允许；同前缀兄弟目录/.. 越界/大小写；启用时只接受绝对路径；overwrite:true 不能绕过）；
//      未设置/空白 = 旧行为；已设置但无有效根 = fail-closed；拒绝文案与桥逐字一致；拒绝时不调 WPS、不写文件。
// Run: node test/export-notes-safety.test.mjs（需先构建 mcp/dist）
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';

// The compiled mcp/dist is CommonJS; load it via require so named helpers are not subject to
// cjs-module-lexer heuristics (the dist is rebuilt by tsc on every integration).
const require = createRequire(import.meta.url);
const { wpsClient } = require('../mcp/dist/client/wps-client.js');
const {
  exportNotesDefinition,
  exportNotesHandler,
  checkExportNotesTarget,
  parseOutputRoots,
  isPathUnderOutputRoot,
  writeExportNotesFile,
  outputRootRefusal,
  invalidOutputRootsRefusal,
  absolutePathRequiredRefusal,
  OUTPUT_ROOTS_ENV,
  EXPORT_NOTES_ACTION,
} = require('../mcp/dist/tools/ppt/export-notes.js');

let pass = 0;
let fail = 0;
function check(name, ok, detail) {
  if (ok) { pass += 1; console.log('PASS ' + name); }
  else { fail += 1; console.log('FAIL ' + name + (detail ? '  ' + detail : '')); }
}
const textOf = (res) => (res && res.content && res.content[0] ? String(res.content[0].text || '') : '');

const root = mkdtempSync(join(tmpdir(), 'wps-export-notes-'));
// 默认用例假设没有输出根白名单：测试进程内临时移除，结束恢复（不污染用户/其他测试）。
const originalRootsEnv = process.env[OUTPUT_ROOTS_ENV];
delete process.env[OUTPUT_ROOTS_ENV];
const tempLeftovers = (dir) => readdirSync(dir).filter((n) => /^\.notes\..*\.tmp$/.test(n) || /\.tmp$/.test(n));
let wpsCalls = 0;
let wpsImpl = async () => ({ success: true, data: { slides: [] } });
const originalExecute = wpsClient.executeMethod;
wpsClient.executeMethod = async (...args) => {
  wpsCalls += 1;
  return wpsImpl(...args);
};

const notesResponse = (slides) => ({ success: true, data: { slides } });
const oneNote = notesResponse([
  { slideIndex: 1, notes: '第一页备注', hasNotes: true },
  { slideIndex: 2, notes: '', hasNotes: false },
]);
const expectedMd = '# 演讲备注\n\n## 第 1 页\n\n第一页备注\n';
const expectedTxt = '== 第 1 页 ==\n\n第一页备注\n';

try {
  // ---- ① schema ----------------------------------------------------------
  const props = exportNotesDefinition.inputSchema.properties;
  check(
    'schema: overwrite is an optional boolean',
    !!props.overwrite && props.overwrite.type === 'boolean' && !exportNotesDefinition.inputSchema.required.includes('overwrite'),
    JSON.stringify(props.overwrite)
  );
  check(
    'schema: outputPath description names .md and .txt',
    /\.md/.test(props.outputPath.description || '') && /\.txt/.test(props.outputPath.description || ''),
    props.outputPath.description
  );
  check(
    'schema: overwrite description says default false and only true overwrites',
    /默认 false/.test(props.overwrite.description || '') && /overwrite|true/.test(props.overwrite.description || ''),
    props.overwrite.description
  );
  check(
    'schema: tool description advertises the safety constraints',
    /\.md\/\.txt/.test(exportNotesDefinition.description) && /overwrite:true/.test(exportNotesDefinition.description),
    exportNotesDefinition.description
  );

  // ---- ② 纯校验 helper：扩展名 --------------------------------------------
  const helperDir = join(root, 'helper');
  mkdirSync(helperDir, { recursive: true });
  for (const name of ['evil.cmd', 'evil.exe', 'evil.ps1', 'noext', 'notes.md.exe', 'notes.md.', 'notes.md ']) {
    const r = checkExportNotesTarget(join(helperDir, name), true);
    check(
      `helper rejects ${JSON.stringify(name)} even with overwrite:true`,
      r.ok === false && /只允许 \.md \/ \.txt/.test(r.error) && r.error.includes('下一步'),
      JSON.stringify(r)
    );
  }
  for (const name of ['notes.md', 'notes.MD', 'notes.txt', 'notes.TXT', 'NOTES.Md']) {
    const r = checkExportNotesTarget(join(helperDir, name), false);
    check(`helper accepts ${name}`, r.ok === true && r.target.endsWith(name) && r.overwritten === false, JSON.stringify(r));
  }
  const nestedHelper = checkExportNotesTarget(join(helperDir, 'sub', 'notes.Md'), false);
  check(
    'helper accepts a nested .Md path',
    nestedHelper.ok === true && nestedHelper.target.endsWith(join('sub', 'notes.Md')) && nestedHelper.overwritten === false,
    JSON.stringify(nestedHelper)
  );
  const existingHelper = join(helperDir, 'existing.md');
  writeFileSync(existingHelper, 'keep');
  const existingRejected = checkExportNotesTarget(existingHelper, false);
  check(
    'helper rejects an existing target unless overwrite === true (names path + overwrite:true)',
    existingRejected.ok === false && existingRejected.error.includes(existingHelper) && existingRejected.error.includes('overwrite:true'),
    JSON.stringify(existingRejected)
  );
  const existingAllowed = checkExportNotesTarget(existingHelper, true);
  check(
    'helper allows an existing target with overwrite:true and reports overwritten=true',
    existingAllowed.ok === true && existingAllowed.overwritten === true,
    JSON.stringify(existingAllowed)
  );
  check(
    'helper treats a non-true overwrite value (string "false") as no overwrite',
    checkExportNotesTarget(existingHelper, 'false').ok === false
  );

  // ---- ③ handler：扩展名拒绝，且不调用 WPS ---------------------------------
  for (const name of ['evil.cmd', 'evil.exe', 'evil.ps1', 'noext']) {
    const target = join(root, 'rejected', name);
    const before = wpsCalls;
    const res = await exportNotesHandler({ outputPath: target });
    check(
      `handler rejects ${name} with a clear next step`,
      res.success === false && /只允许 \.md \/ \.txt/.test(res.error || '') && textOf(res).includes('下一步') && textOf(res).includes(target),
      JSON.stringify({ error: res.error })
    );
    check(
      `handler rejection for ${name} never calls WPS and creates nothing`,
      wpsCalls === before && !existsSync(target) && !existsSync(join(root, 'rejected')),
      `wpsCalls=${wpsCalls - before}`
    );
  }

  // overwrite:true 不能绕过扩展名白名单：已有可执行脚本必须原样保留。
  const victimDir = join(root, 'victim');
  mkdirSync(victimDir, { recursive: true });
  const victimCmd = join(victimDir, 'victim.cmd');
  const victimBytes = Buffer.from('@echo off\r\ncalc.exe\r\n', 'utf8');
  writeFileSync(victimCmd, victimBytes);
  const beforeVictim = wpsCalls;
  const victimRes = await exportNotesHandler({ outputPath: victimCmd, overwrite: true });
  check(
    'overwrite:true cannot bypass the extension allowlist (existing .cmd untouched, WPS not called)',
    victimRes.success === false && wpsCalls === beforeVictim && readFileSync(victimCmd).equals(victimBytes),
    JSON.stringify({ error: victimRes.error })
  );

  // ---- ④ 已存在目标：默认拒绝、原字节不变、不调 WPS -------------------------
  const existingDir = join(root, 'existing');
  mkdirSync(existingDir, { recursive: true });
  const existingMd = join(existingDir, 'victim.md');
  // 故意放非 UTF-8 字节：拒绝时绝不能按文本读写一遍而改变内容。
  const originalBytes = Buffer.from([0x23, 0x20, 0x6f, 0x6c, 0x64, 0x0d, 0x0a, 0x00, 0xff, 0xfe, 0x41]);
  writeFileSync(existingMd, originalBytes);
  wpsImpl = async () => oneNote;
  const beforeExisting = wpsCalls;
  const refused = await exportNotesHandler({ outputPath: existingMd });
  check(
    'an existing .md is refused by default with path and overwrite:true next step',
    refused.success === false && (refused.error || '').includes(existingMd) && (refused.error || '').includes('overwrite:true') && textOf(refused).includes('overwrite:true'),
    JSON.stringify({ error: refused.error })
  );
  check('refusing an existing target happens before WPS is called', wpsCalls === beforeExisting, `wpsCalls=${wpsCalls - beforeExisting}`);
  check('the existing file keeps its exact bytes after refusal', readFileSync(existingMd).equals(originalBytes));

  // 绕过注册层直接传非布尔 overwrite，也不能被当成 true 去覆盖已有文件。
  for (const bogus of ['false', 'true', 1, 0, {}]) {
    const r = await exportNotesHandler({ outputPath: existingMd, overwrite: bogus });
    check(
      `non-boolean overwrite ${JSON.stringify(bogus)} does not overwrite an existing file`,
      r.success === false && (r.error || '').includes('overwrite:true') && readFileSync(existingMd).equals(originalBytes),
      JSON.stringify({ error: r.error })
    );
  }
  check('non-boolean overwrite attempts never reach WPS', wpsCalls === beforeExisting, `wpsCalls=${wpsCalls - beforeExisting}`);

  // ---- ⑤ overwrite:true 才替换 --------------------------------------------
  const replaced = await exportNotesHandler({ outputPath: existingMd, overwrite: true });
  check(
    'overwrite:true replaces the existing file and reports overwritten=true',
    replaced.success === true && textOf(replaced).includes('overwritten=true'),
    JSON.stringify({ error: replaced.error, text: textOf(replaced) })
  );
  check('the overwritten file has the exported markdown content', readFileSync(existingMd, 'utf8') === expectedMd, JSON.stringify(readFileSync(existingMd, 'utf8')));
  check('overwrite:true calls WPS exactly once', wpsCalls === beforeExisting + 1, `wpsCalls=${wpsCalls - beforeExisting}`);
  check('atomic overwrite leaves no temp file behind in the target directory', tempLeftovers(existingDir).length === 0 && readdirSync(existingDir).join(',') === 'victim.md', JSON.stringify(readdirSync(existingDir)));

  // ---- ⑥ 自动建目录 + 新文件成功文案 ---------------------------------------
  const newPath = join(root, 'nested', 'deep', 'notes.md');
  check('nested output parent does not exist yet', !existsSync(join(root, 'nested')));
  const created = await exportNotesHandler({ outputPath: newPath });
  check(
    'a valid new .md is written',
    created.success === true && existsSync(newPath) && readFileSync(newPath, 'utf8') === expectedMd,
    JSON.stringify({ error: created.error, text: textOf(created) })
  );
  check('a new file reports overwritten=false', textOf(created).includes('overwritten=false') && !textOf(created).includes('overwritten=true'), textOf(created));
  check('missing parent directories are created automatically', existsSync(join(root, 'nested', 'deep')));

  // 大写扩展名同样接受；text 格式保持既有输出。
  const txtPath = join(root, 'upper', 'NOTES.TXT');
  const txtRes = await exportNotesHandler({ outputPath: txtPath, format: 'text' });
  check(
    'uppercase .TXT is accepted and text format is honored',
    txtRes.success === true && readFileSync(txtPath, 'utf8') === expectedTxt,
    JSON.stringify({ error: txtRes.error, text: textOf(txtRes) })
  );

  // ---- ⑦ 空备注 / WPS 失败：不写文件、不建目录 ------------------------------
  wpsImpl = async () => notesResponse([{ slideIndex: 1, notes: '', hasNotes: false }]);
  const emptyPath = join(root, 'empty-notes', 'notes.md');
  const emptyRes = await exportNotesHandler({ outputPath: emptyPath });
  check(
    'no notes: succeeds without writing a file',
    emptyRes.success === true && /没有可导出的备注/.test(textOf(emptyRes)) && !existsSync(emptyPath),
    JSON.stringify({ error: emptyRes.error, text: textOf(emptyRes) })
  );
  check('no notes: does not create the output directory either', !existsSync(join(root, 'empty-notes')));

  const keepPath = join(root, 'keep', 'existing.md');
  mkdirSync(join(root, 'keep'), { recursive: true });
  writeFileSync(keepPath, 'KEEP-ME');
  const keepRes = await exportNotesHandler({ outputPath: keepPath, overwrite: true });
  check(
    'no notes with overwrite:true leaves an existing file untouched',
    keepRes.success === true && readFileSync(keepPath, 'utf8') === 'KEEP-ME' && /未写入任何文件/.test(textOf(keepRes)),
    JSON.stringify({ error: keepRes.error, text: textOf(keepRes) })
  );

  wpsImpl = async () => ({ success: false, error: 'stub failure' });
  const failedPath = join(root, 'wps-failed', 'notes.md');
  const failedRes = await exportNotesHandler({ outputPath: failedPath });
  check(
    'a WPS read failure writes nothing and creates no directory',
    failedRes.success === false && /读取备注失败/.test(textOf(failedRes)) && !existsSync(failedPath) && !existsSync(join(root, 'wps-failed')),
    JSON.stringify({ error: failedRes.error })
  );

  // ---- ⑧ 竞态：校验通过后目标才被创建，wx 仍然不覆盖 ------------------------
  const raceDir = join(root, 'race');
  mkdirSync(raceDir, { recursive: true });
  const racePath = join(raceDir, 'notes.md');
  wpsImpl = async () => {
    writeFileSync(racePath, 'RACE-WINNER');
    return oneNote;
  };
  const raceRes = await exportNotesHandler({ outputPath: racePath });
  check(
    'a target created after validation is still not overwritten (wx) and the error is actionable',
    raceRes.success === false && (raceRes.error || '').includes(racePath) && (raceRes.error || '').includes('overwrite:true'),
    JSON.stringify({ error: raceRes.error })
  );
  check('the raced-in file keeps its bytes', readFileSync(racePath, 'utf8') === 'RACE-WINNER', readFileSync(racePath, 'utf8'));

  // ---- ⑨ 空 outputPath 仍在调用 WPS 之前拒绝 --------------------------------
  const beforeBlank = wpsCalls;
  const blank = await exportNotesHandler({ outputPath: '   ' });
  check('blank outputPath is rejected before WPS', blank.success === false && wpsCalls === beforeBlank, JSON.stringify({ error: blank.error }));

  // ---- ⑩ 原子覆盖（overwrite:true）：同目录临时文件 + rename ---------------------------
  // 10a) 新目标 + overwrite:true 也走原子替换路径（先 temp 后 rename），成功不残留 temp。
  const atomicDir = join(root, 'atomic');
  const atomicNew = join(atomicDir, 'fresh.md');
  wpsImpl = async () => oneNote;
  const beforeAtomicNew = wpsCalls;
  const atomicNewRes = await exportNotesHandler({ outputPath: atomicNew, overwrite: true });
  check(
    'overwrite:true on a new target succeeds with overwritten=false and complete content',
    atomicNewRes.success === true && textOf(atomicNewRes).includes('overwritten=false') && readFileSync(atomicNew, 'utf8') === expectedMd,
    JSON.stringify({ error: atomicNewRes.error, text: textOf(atomicNewRes) })
  );
  check('new target + overwrite:true leaves no temp file behind', tempLeftovers(atomicDir).length === 0 && readdirSync(atomicDir).join(',') === 'fresh.md', JSON.stringify(readdirSync(atomicDir)));
  check('new target + overwrite:true calls WPS exactly once', wpsCalls === beforeAtomicNew + 1, `wpsCalls=${wpsCalls - beforeAtomicNew}`);

  // 10b) 直接测 writeExportNotesFile：覆盖成功（atomicReplace=true）、内容完整替换、无 temp 残留。
  const directDir = join(root, 'direct-atomic');
  mkdirSync(directDir, { recursive: true });
  const directTarget = join(directDir, 'notes.md');
  writeFileSync(directTarget, 'OLD-CONTENT', 'utf8');
  const directRes = writeExportNotesFile(directTarget, 'NEW-CONTENT-1\n', true);
  check(
    'writeExportNotesFile(overwrite=true) reports atomicReplace and replaces content completely',
    directRes.atomicReplace === true && !!directRes.tempPath && readFileSync(directTarget, 'utf8') === 'NEW-CONTENT-1\n',
    JSON.stringify(directRes)
  );
  check(
    'writeExportNotesFile(overwrite=true) temp path lives in the target directory and is gone after rename',
    dirname(directRes.tempPath) === directDir && directRes.tempPath !== directTarget && !existsSync(directRes.tempPath) && tempLeftovers(directDir).length === 0 && readdirSync(directDir).join(',') === 'notes.md',
    JSON.stringify({ tempPath: directRes.tempPath, entries: readdirSync(directDir) })
  );
  // 10c) 覆盖失败时（目标变成目录 → rename 不能替换目录）：抛错、临时文件清理、原目录/内容保持不动。
  const failDir = join(root, 'atomic-fail');
  mkdirSync(failDir, { recursive: true });
  const blockedTarget = join(failDir, 'blocked.md');
  mkdirSync(blockedTarget, { recursive: true });
  writeFileSync(join(blockedTarget, 'marker.txt'), 'KEEP-MARKER', 'utf8');
  let atomicFailure = null;
  try { writeExportNotesFile(blockedTarget, 'SHOULD-NOT-LAND\n', true); } catch (error) { atomicFailure = error; }
  check(
    'a failed atomic replace throws, keeps the existing target intact and cleans up its temp file',
    atomicFailure instanceof Error && existsSync(blockedTarget) && readFileSync(join(blockedTarget, 'marker.txt'), 'utf8') === 'KEEP-MARKER' && tempLeftovers(failDir).length === 0,
    JSON.stringify({ error: atomicFailure && atomicFailure.message, entries: readdirSync(failDir) })
  );
  const beforeBlockedWps = wpsCalls;
  const blockedRes = await exportNotesHandler({ outputPath: blockedTarget, overwrite: true });
  check(
    'handler reports a failed overwrite (target is a directory) as failure without leaking a temp file',
    blockedRes.success === false && /导出备注出错/.test(textOf(blockedRes)) && existsSync(blockedTarget) && readFileSync(join(blockedTarget, 'marker.txt'), 'utf8') === 'KEEP-MARKER' && tempLeftovers(failDir).length === 0,
    JSON.stringify({ error: blockedRes.error, text: textOf(blockedRes), entries: readdirSync(failDir) })
  );
  check('the failed overwrite still called WPS once (write attempted, then failed atomically)', wpsCalls === beforeBlockedWps + 1, `wpsCalls=${wpsCalls - beforeBlockedWps}`);

  // ---- ⑪ WPS_OFFICE_OUTPUT_ROOTS 输出根白名单（与桥 Get-WpsOverwriteGuard 同语义/文案） --------
  const rootsDir = join(root, 'roots');
  const allowedA = join(rootsDir, 'allowed-a');
  const allowedB = join(rootsDir, 'allowed-b');
  const outsideDir = join(rootsDir, 'outside');
  const evilDir = join(rootsDir, 'allowed-a-evil');
  for (const d of [allowedA, allowedB, outsideDir]) mkdirSync(d, { recursive: true });
  // 11a) 纯解析 helper
  check('parseOutputRoots: undefined/empty/whitespace mean disabled (null)', parseOutputRoots(undefined) === null && parseOutputRoots('') === null && parseOutputRoots('   ') === null);
  const parsed = parseOutputRoots(`${allowedA};${allowedB}`);
  check('parseOutputRoots: semicolon-separated roots are resolved and kept in order', Array.isArray(parsed) && parsed.length === 2 && parsed[0] === resolve(allowedA) && parsed[1] === resolve(allowedB), JSON.stringify(parsed));
  const parsedComma = parseOutputRoots(`"${allowedA}", ${allowedB}\\`);
  check('parseOutputRoots: comma separator, surrounding quotes and trailing slash are accepted', Array.isArray(parsedComma) && parsedComma.length === 2 && parsedComma[0] === resolve(allowedA) && parsedComma[1] === resolve(allowedB), JSON.stringify(parsedComma));
  check('parseOutputRoots: duplicates are de-duplicated', JSON.stringify(parseOutputRoots(`${allowedA};${allowedA}\\`)) === JSON.stringify([resolve(allowedA)]));
  check('parseOutputRoots: non-empty value with only separators is invalid (empty array, fail-closed)', Array.isArray(parseOutputRoots(';,;')) && parseOutputRoots(';,;').length === 0);
  process.env.WPS_TEST_OUTPUT_ROOT = allowedA;
  const parsedVar = parseOutputRoots('%WPS_TEST_OUTPUT_ROOT%\\nested');
  delete process.env.WPS_TEST_OUTPUT_ROOT;
  check('parseOutputRoots: %VAR% is expanded in roots', Array.isArray(parsedVar) && parsedVar.length === 1 && parsedVar[0] === resolve(join(allowedA, 'nested')), JSON.stringify(parsedVar));
  // 11b) 路径段判定
  check('isPathUnderOutputRoot: root itself and descendants are under the root', isPathUnderOutputRoot(allowedA, allowedA) && isPathUnderOutputRoot(join(allowedA, 'sub', 'x.md'), allowedA));
  check('isPathUnderOutputRoot: sibling with the same string prefix is NOT under the root', !isPathUnderOutputRoot(join(evilDir, 'x.md'), allowedA) && !isPathUnderOutputRoot(join(allowedA + '-evil', 'x.md'), allowedA));
  check('isPathUnderOutputRoot: .. traversal is resolved before the check', isPathUnderOutputRoot(join(allowedA, 'sub', '..', 'x.md'), allowedA) && !isPathUnderOutputRoot(join(allowedA, '..', 'outside', 'x.md'), allowedA));
  check('isPathUnderOutputRoot: dot/space-only segments (..., ".. ") are refused conservatively; ordinary "foo." stays under the root', !isPathUnderOutputRoot(join(allowedA, '...', 'x.md'), allowedA) && !isPathUnderOutputRoot(join(allowedA, '.. ', 'x.md'), allowedA) && isPathUnderOutputRoot(join(allowedA, 'foo.', 'x.md'), allowedA));
  if (process.platform === 'win32') {
    check('isPathUnderOutputRoot: Windows comparison is case-insensitive', isPathUnderOutputRoot(allowedA.toUpperCase(), allowedA) && isPathUnderOutputRoot(join(allowedA, 'X.MD').toUpperCase(), allowedA));
  } else {
    check('isPathUnderOutputRoot: POSIX comparison is case-sensitive', !isPathUnderOutputRoot(allowedA.toUpperCase(), allowedA));
  }
  // 11c) 拒绝文案（与桥逐字一致；动作标签 exportNotes）
  check(
    'refusal helper texts are the exact bridge-compatible templates',
    outputRootRefusal(resolve(join(outsideDir, 'x.md')), [resolve(allowedA), resolve(allowedB)], EXPORT_NOTES_ACTION) ===
      `输出路径不在 WPS_OFFICE_OUTPUT_ROOTS 允许的根目录内：${resolve(join(outsideDir, 'x.md'))}（允许的根：${resolve(allowedA)}、${resolve(allowedB)}；动作：exportNotes）下一步：把输出改到允许根目录下的路径，或由用户调整环境变量 WPS_OFFICE_OUTPUT_ROOTS（分号/逗号分隔）。` &&
    invalidOutputRootsRefusal(EXPORT_NOTES_ACTION) ===
      'WPS_OFFICE_OUTPUT_ROOTS 已设置但没有有效的根目录（动作：exportNotes）。下一步：用分号/逗号分隔的绝对目录路径设置它，或取消该环境变量。' &&
    absolutePathRequiredRefusal('relative\\x.md', EXPORT_NOTES_ACTION) ===
      '启用 WPS_OFFICE_OUTPUT_ROOTS 时输出路径必须是绝对路径：relative\\x.md（动作：exportNotes）下一步：把输出路径改成允许根目录下的绝对路径后重试。'
  );
  // 11d) 旧行为：未设置（已 delete）或空白时任意目录的合法 .md 仍可写（仅 .md/.txt 白名单 + 覆盖默认拒绝）。
  const outsideNew = join(outsideDir, 'plain.md');
  wpsImpl = async () => oneNote;
  const beforeNoRoots = wpsCalls;
  const noRootsRes = await exportNotesHandler({ outputPath: outsideNew });
  check('env unset: a valid new .md outside any root is still written (legacy behaviour unchanged)', noRootsRes.success === true && readFileSync(outsideNew, 'utf8') === expectedMd && wpsCalls === beforeNoRoots + 1, JSON.stringify({ error: noRootsRes.error }));
  process.env[OUTPUT_ROOTS_ENV] = '   ';
  const wsRes = await exportNotesHandler({ outputPath: join(outsideDir, 'ws.md') });
  check('blank env is treated as unset (legacy behaviour unchanged)', wsRes.success === true && existsSync(join(outsideDir, 'ws.md')), JSON.stringify({ error: wsRes.error }));
  // 11e) 启用白名单：根下允许；根外（即使 overwrite:true）拒绝，且不调 WPS、不写文件。
  process.env[OUTPUT_ROOTS_ENV] = `${allowedA};${allowedB}`;
  const underA = join(allowedA, 'nested', 'ok.md');
  const beforeRootA = wpsCalls;
  const underARes = await exportNotesHandler({ outputPath: underA });
  check('roots enabled: a new .md under an allowed root is written (WPS called once)', underARes.success === true && readFileSync(underA, 'utf8') === expectedMd && wpsCalls === beforeRootA + 1, JSON.stringify({ error: underARes.error, text: textOf(underARes) }));
  const underB = join(allowedB, 'b.md');
  const underBRes = await exportNotesHandler({ outputPath: underB });
  check('roots enabled: second root (after semicolon) is allowed too', underBRes.success === true && readFileSync(underB, 'utf8') === expectedMd, JSON.stringify({ error: underBRes.error }));
  const beforeReject = wpsCalls;
  const outsideRejectedPath = join(outsideDir, 'rejected.md');
  const outsideRes = await exportNotesHandler({ outputPath: outsideRejectedPath });
  const expectedOutsideMsg = outputRootRefusal(resolve(outsideRejectedPath), parseOutputRoots(), EXPORT_NOTES_ACTION);
  check('roots enabled: new .md outside the allowed roots is refused with the exact shared message', outsideRes.success === false && outsideRes.error === expectedOutsideMsg && textOf(outsideRes) === expectedOutsideMsg && outsideRes.error.includes('允许的根：'), JSON.stringify({ error: outsideRes.error }));
  check('roots refusal happens before WPS and creates no file', outsideRes.success === false && wpsCalls === beforeReject && !existsSync(outsideRejectedPath), 'wpsCallsDelta=' + (wpsCalls - beforeReject));
  const neverDirPath = join(outsideDir, 'never-created', 'x.md');
  const neverRes = await exportNotesHandler({ outputPath: neverDirPath });
  check('roots refusal creates no parent directory either', neverRes.success === false && neverRes.error === outputRootRefusal(resolve(neverDirPath), parseOutputRoots(), EXPORT_NOTES_ACTION) && !existsSync(dirname(neverDirPath)) && wpsCalls === beforeReject, JSON.stringify({ error: neverRes.error }));
  const existingRootPath = join(allowedA, 'existing-root.md');
  writeFileSync(existingRootPath, 'ROOT-ORIGINAL', 'utf8');
  const beforeExistingRoot = wpsCalls;
  const existingRootRes = await exportNotesHandler({ outputPath: existingRootPath });
  check('roots enabled: existing file under an allowed root still refuses default overwrite (overwrite message, not root message)', existingRootRes.success === false && /目标文件已存在/.test(existingRootRes.error || '') && !/WPS_OFFICE_OUTPUT_ROOTS/.test(existingRootRes.error || '') && readFileSync(existingRootPath, 'utf8') === 'ROOT-ORIGINAL' && wpsCalls === beforeExistingRoot, JSON.stringify({ error: existingRootRes.error }));
  const existingRootOverwrite = await exportNotesHandler({ outputPath: existingRootPath, overwrite: true });
  check('roots enabled: existing file under an allowed root is replaced with overwrite:true (no temp left)', existingRootOverwrite.success === true && readFileSync(existingRootPath, 'utf8') === expectedMd && tempLeftovers(allowedA).length === 0 && wpsCalls === beforeExistingRoot + 1, JSON.stringify({ error: existingRootOverwrite.error }));
  const outsideExisting = join(outsideDir, 'outside-existing.md');
  writeFileSync(outsideExisting, 'OUTSIDE-ORIGINAL', 'utf8');
  const beforeOutsideOverwrite = wpsCalls;
  const outsideOverwriteRes = await exportNotesHandler({ outputPath: outsideExisting, overwrite: true });
  check('roots enabled: overwrite:true cannot bypass the allowlist (outside existing file untouched, WPS not called)', outsideOverwriteRes.success === false && outsideOverwriteRes.error === outputRootRefusal(resolve(outsideExisting), parseOutputRoots(), EXPORT_NOTES_ACTION) && readFileSync(outsideExisting, 'utf8') === 'OUTSIDE-ORIGINAL' && wpsCalls === beforeOutsideOverwrite, JSON.stringify({ error: outsideOverwriteRes.error }));
  const evilPath = join(evilDir, 'evil.md');
  const evilRes = await exportNotesHandler({ outputPath: evilPath, overwrite: true });
  check('roots enabled: sibling directory sharing the root name prefix is refused', evilRes.success === false && evilRes.error === outputRootRefusal(resolve(evilPath), parseOutputRoots(), EXPORT_NOTES_ACTION) && !existsSync(evilPath) && wpsCalls === beforeOutsideOverwrite, JSON.stringify({ error: evilRes.error }));
  const traversalPath = join(allowedA, '..', 'outside', 'traversal.md');
  const traversalRes = await exportNotesHandler({ outputPath: traversalPath, overwrite: true });
  check('roots enabled: .. traversal out of the root is normalised then refused', traversalRes.success === false && traversalRes.error === outputRootRefusal(resolve(traversalPath), parseOutputRoots(), EXPORT_NOTES_ACTION) && !existsSync(join(outsideDir, 'traversal.md')) && wpsCalls === beforeOutsideOverwrite, JSON.stringify({ error: traversalRes.error }));
  const dotSegmentPath = join(allowedA, '...', 'dot-segment.md');
  const dotSegmentRes = await exportNotesHandler({ outputPath: dotSegmentPath, overwrite: true });
  check('roots enabled: a dot-only path segment (...) is refused instead of being interpreted by Win32 (no dir/file created, WPS not called)', dotSegmentRes.success === false && dotSegmentRes.error === outputRootRefusal(resolve(dotSegmentPath), parseOutputRoots(), EXPORT_NOTES_ACTION) && !existsSync(join(allowedA, '...')) && !existsSync(join(allowedA, 'dot-segment.md')) && wpsCalls === beforeOutsideOverwrite, JSON.stringify({ error: dotSegmentRes.error }));
  const beforeRelative = wpsCalls;
  const relativeRes = await exportNotesHandler({ outputPath: 'relative-notes.md', overwrite: true });
  check('roots enabled: a relative outputPath is refused with the shared absolute-path message (before WPS/any write)', relativeRes.success === false && !isAbsolute('relative-notes.md') && relativeRes.error === absolutePathRequiredRefusal('relative-notes.md', EXPORT_NOTES_ACTION) && !existsSync(resolve('relative-notes.md')) && wpsCalls === beforeRelative, JSON.stringify({ error: relativeRes.error }));
  const badExtOutside = join(outsideDir, 'evil.cmd');
  const badExtRes = await exportNotesHandler({ outputPath: badExtOutside, overwrite: true });
  check('roots enabled: extension allowlist still runs before the root check', badExtRes.success === false && /只允许 \.md \/ \.txt/.test(badExtRes.error || '') && !(badExtRes.error || '').includes('WPS_OFFICE_OUTPUT_ROOTS') && !existsSync(badExtOutside) && wpsCalls === beforeRelative, JSON.stringify({ error: badExtRes.error }));
  process.env[OUTPUT_ROOTS_ENV] = ';,;';
  const beforeInvalid = wpsCalls;
  const invalidRes = await exportNotesHandler({ outputPath: join(allowedA, 'invalid-config.md'), overwrite: true });
  check('non-empty env with no valid roots fails closed (invalid-config message; no WPS, no write)', invalidRes.success === false && invalidRes.error === invalidOutputRootsRefusal(EXPORT_NOTES_ACTION) && invalidRes.error.includes('WPS_OFFICE_OUTPUT_ROOTS 已设置但没有有效的根目录（动作：exportNotes）') && !existsSync(join(allowedA, 'invalid-config.md')) && wpsCalls === beforeInvalid, JSON.stringify({ error: invalidRes.error }));
  process.env.WPS_TEST_OUTPUT_ROOT = allowedA;
  process.env[OUTPUT_ROOTS_ENV] = '%WPS_TEST_OUTPUT_ROOT%\\nested';
  const varPath = join(allowedA, 'nested', 'var-ok.md');
  const varRes = await exportNotesHandler({ outputPath: varPath });
  delete process.env.WPS_TEST_OUTPUT_ROOT;
  check('roots enabled: %VAR% root expands so a path under <root>\\nested is allowed', varRes.success === true && readFileSync(varPath, 'utf8') === expectedMd, JSON.stringify({ error: varRes.error }));
  delete process.env[OUTPUT_ROOTS_ENV];
  const afterClearPath = join(outsideDir, 'after-clear.md');
  const afterClearRes = await exportNotesHandler({ outputPath: afterClearPath });
  check('clearing the env restores legacy behaviour (outside .md written again)', afterClearRes.success === true && readFileSync(afterClearPath, 'utf8') === expectedMd, JSON.stringify({ error: afterClearRes.error }));
} finally {
  wpsClient.executeMethod = originalExecute;
  if (originalRootsEnv === undefined) delete process.env[OUTPUT_ROOTS_ENV]; else process.env[OUTPUT_ROOTS_ENV] = originalRootsEnv;
  delete process.env.WPS_TEST_OUTPUT_ROOT;
  try { rmSync(root, { recursive: true, force: true }); } catch { /* best effort */ }
}

console.log(fail === 0 ? 'EXPORT NOTES SAFETY TESTS OK (' + pass + ')' : 'EXPORT NOTES SAFETY TESTS FAILED (' + fail + '/' + (pass + fail) + ')');
process.exit(fail === 0 ? 0 : 1);
