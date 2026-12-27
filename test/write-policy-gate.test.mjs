// Write-policy static gate (no WPS, no host, no network):
//   A) mcp/scripts/wps-com.ps1: enumerate every file-write site (SaveAs/SaveAs2/SaveCopyAs/
//      ExportAsFixedFormat/Export/.Save()/WriteAllText/...); each one must be covered by either
//        - an overwrite guard (`Get-WpsOverwriteGuard`) since the previous output write in the same
//          action block, or
//        - a read-only refusal (`Test-WpsTargetReadOnly` + `Get-WpsReadOnlyRefusal`) before an in-place
//          `.Save()` in the same action block, or
//        - an explicit allowlist entry with a reason and evidence in the same action/function:
//            * mailMerge split-by-record auto-numbering (`while (Test-Path $outFile)` increments `_N`)
//            * compressImages temp image (`$env:TEMP` + GUID, deleted in finally)
//            * Save-WpsOwnedApps internal state file (`owned-apps.json`)
//      It also checks the policy itself: every guard call uses a literal action label equal to its
//      enclosing action; the optional `WPS_OFFICE_OUTPUT_ROOTS` allowlist lives inside
//      `Get-WpsOverwriteGuard` and is evaluated BEFORE the exists/overwrite checks (overwrite:true
//      cannot bypass it); the refusal texts in the bridge and in export-notes.ts stay word-for-word equal.
//   B) mcp/src/**/*.ts: enumerate filesystem-mutation calls (writeFileSync/appendFileSync/mkdirSync/
//      renameSync/rmSync/...); any file not on the allowlist fails the gate. The allowlisted files
//      must keep their required safeguards (export-notes: extension allowlist + optional output roots +
//      default no-overwrite + wx create / same-dir temp + rename; wps-client: appendFileSync only in
//      the opt-in WPS_OFFICE_TRACE trace path and only action/keys/success).
// Run: node test/write-policy-gate.test.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BRIDGE_PATH = join(ROOT, 'mcp', 'scripts', 'wps-com.ps1');
const EXPORT_NOTES_PATH = join(ROOT, 'mcp', 'src', 'tools', 'ppt', 'export-notes.ts');
const WPS_CLIENT_PATH = join(ROOT, 'mcp', 'src', 'client', 'wps-client.ts');
const SRC_DIR = join(ROOT, 'mcp', 'src');

let pass = 0;
let fail = 0;
function check(name, ok, detail) {
  if (ok) { pass += 1; console.log('PASS ' + name); }
  else { fail += 1; console.log('FAIL ' + name + (detail ? '  ' + detail : '')); }
}
const relOf = (abs) => relative(ROOT, abs).split(sep).join('/');

// ---------------------------------------------------------------------------
// PowerShell lexer: produce two same-length views of the source.
//   codeOnly  = comments AND string literals blanked (for call/site detection);
//   noComments= comments blanked, strings preserved (for action names / labels / message text).
// Double-quoted strings may contain $( ... ) sub-expressions with nested quotes; they are skipped
// as a whole so braces inside strings never affect block depth.
// ---------------------------------------------------------------------------
function maskPowerShell(src) {
  const n = src.length;
  const noComments = src.split('');
  const codeOnly = src.split('');
  const blank = (arr, from, to) => {
    for (let k = from; k < to; k++) {
      if (src[k] !== '\n' && src[k] !== '\r') arr[k] = ' ';
    }
  };
  function skipSQuote(i) {
    let j = i + 1;
    while (j < n) {
      if (src[j] === "'") {
        if (src[j + 1] === "'") { j += 2; continue; }
        return j + 1;
      }
      j++;
    }
    return n;
  }
  function skipDQuote(i) {
    let j = i + 1;
    while (j < n) {
      const ch = src[j];
      if (ch === '`') { j += 2; continue; }
      if (ch === '"') {
        if (src[j + 1] === '"') { j += 2; continue; }
        return j + 1;
      }
      if (ch === '$' && src[j + 1] === '(') { j = skipSubexpr(j + 2); continue; }
      j++;
    }
    return n;
  }
  function skipSubexpr(j) {
    let depth = 1;
    while (j < n && depth > 0) {
      const ch = src[j];
      if (ch === '`') { j += 2; continue; }
      if (ch === "'") { j = skipSQuote(j); continue; }
      if (ch === '"') { j = skipDQuote(j); continue; }
      if (ch === '#') { while (j < n && src[j] !== '\n') j++; continue; }
      if (ch === '(') { depth++; j++; continue; }
      if (ch === ')') { depth--; j++; continue; }
      j++;
    }
    return j;
  }
  let i = 0;
  while (i < n) {
    const ch = src[i];
    if (ch === '<' && src[i + 1] === '#') {
      const end = src.indexOf('#>', i + 2);
      const stop = end < 0 ? n : end + 2;
      blank(noComments, i, stop);
      blank(codeOnly, i, stop);
      i = stop;
      continue;
    }
    if (ch === '#') {
      let end = src.indexOf('\n', i);
      if (end < 0) end = n;
      blank(noComments, i, end);
      blank(codeOnly, i, end);
      i = end;
      continue;
    }
    if (ch === "'") {
      const end = skipSQuote(i);
      blank(codeOnly, i, end);
      i = end;
      continue;
    }
    if (ch === '"') {
      const end = skipDQuote(i);
      blank(codeOnly, i, end);
      i = end;
      continue;
    }
    i++;
  }
  return { noComments: noComments.join(''), codeOnly: codeOnly.join('') };
}

function analyzeBridge(src) {
  const { noComments, codeOnly } = maskPowerShell(src);
  const origLines = src.split(/\r?\n/);
  const codeLines = codeOnly.split(/\r?\n/);
  const ncLines = noComments.split(/\r?\n/);
  // Brace depth per line, computed on codeOnly (strings/comments blanked).
  let depth = 0;
  const startDepth = [];
  const endDepth = [];
  for (let li = 0; li < codeLines.length; li++) {
    startDepth[li] = depth;
    for (const ch of codeLines[li]) {
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
    }
    endDepth[li] = depth;
  }
  // Action blocks: headers are 4-space-indented `"name" {` lines at switch-body depth (1).
  const actions = [];
  let open = null;
  for (let li = 0; li < ncLines.length; li++) {
    if (open === null) {
      const m = /^    "([A-Za-z0-9_]+)"\s*\{\s*$/.exec(ncLines[li]);
      if (m && startDepth[li] === 1) open = { name: m[1], startLine: li + 1, endLine: null };
      else if (/^    default\s*\{\s*$/.test(ncLines[li]) && startDepth[li] === 1) open = { name: 'default', startLine: li + 1, endLine: null };
    }
    if (open && endDepth[li] === 1) {
      open.endLine = li + 1;
      actions.push({ name: open.name, startLine: open.startLine, endLine: open.endLine });
      open = null;
    }
  }
  // Top-level functions.
  const functions = [];
  let openFn = null;
  for (let li = 0; li < codeLines.length; li++) {
    if (startDepth[li] === 0) {
      const m = /^function\s+([A-Za-z0-9_-]+)/.exec(codeLines[li]);
      if (m) openFn = { name: m[1], startLine: li + 1, endLine: null };
    }
    if (openFn && endDepth[li] === 0) {
      openFn.endLine = li + 1;
      functions.push(openFn);
      openFn = null;
    }
  }
  return { origLines, codeLines, ncLines, actions, functions, finalDepth: depth, masked: { noComments, codeOnly } };
}

const lineRange = (lines, fromLine, toLine) => lines.slice(fromLine - 1, toLine);
const blockText = (lines, block) => lineRange(lines, block.startLine, block.endLine).join('\n');
const findAction = (bridge, name) => bridge.actions.find((a) => a.name === name);
const findFunction = (bridge, name) => bridge.functions.find((f) => f.name === name);

// ===========================================================================
// A) Bridge write sites
// ===========================================================================
const bridgeSrc = readFileSync(BRIDGE_PATH, 'utf8');
const bridge = analyzeBridge(bridgeSrc);
check('bridge: source uses CRLF and has no BOM', !bridgeSrc.startsWith('\uFEFF') && /\r\n/.test(bridgeSrc) && !/(?<!\r)\n/.test(bridgeSrc));
check('bridge: lexer reaches final brace depth 0', bridge.finalDepth === 0, 'finalDepth=' + bridge.finalDepth);
const nonDefault = bridge.actions.filter((a) => a.name !== 'default');
const headers = nonDefault.map((a) => a.name);
check('bridge: 304 action blocks parsed with unique names', nonDefault.length === 304 && new Set(headers).size === 304, 'count=' + nonDefault.length + ' unique=' + new Set(headers).size);
check('bridge: default block parsed once', bridge.actions.filter((a) => a.name === 'default').length === 1);

const OUTPUT_RE = /\.(SaveAs2?|SaveCopyAs|ExportAsFixedFormat|Export)\s*\(/g;
const INPLACE_RE = /\.Save\s*\(\s*\)/g;
const OTHER_RE = /\[System\.IO\.File\]::(WriteAllText|WriteAllBytes|WriteAllLines|AppendAllText|AppendAllLines|Create|OpenWrite|Copy|Move|Replace|Delete)\b|\b(Out-File|Set-Content|Add-Content|Export-Csv|Export-Clixml|Copy-Item|Move-Item|Rename-Item)\b/g;
const WRITE_RES = [
  { kind: 'output', re: OUTPUT_RE },
  { kind: 'inPlace', re: INPLACE_RE },
  { kind: 'other', re: OTHER_RE },
];
function matchAll(line, re) {
  const out = [];
  re.lastIndex = 0;
  let m;
  while ((m = re.exec(line)) !== null) out.push({ api: m[0].replace(/\s*\($/, '').trim(), index: m.index });
  return out;
}
const actionAt = (line) => bridge.actions.find((a) => line >= a.startLine && line <= a.endLine) || null;
const writeSites = [];
for (let li = 0; li < bridge.codeLines.length; li++) {
  const lineNo = li + 1;
  const code = bridge.codeLines[li];
  for (const { kind, re } of WRITE_RES) {
    for (const m of matchAll(code, re)) {
      const action = actionAt(lineNo);
      writeSites.push({
        line: lineNo,
        kind,
        api: m.api,
        code: code.trim(),
        action: action ? action.name : null,
        functionName: (() => {
          const fn = bridge.functions.find((f) => lineNo >= f.startLine && lineNo <= f.endLine);
          return fn ? fn.name : null;
        })(),
      });
    }
  }
}
writeSites.sort((a, b) => a.line - b.line || a.kind.localeCompare(b.kind));

// Explicit allowlist: every entry names the exact action/function + code pattern and carries the
// evidence that must still be present in the same block. Each entry must match exactly one site.
const BRIDGE_ALLOWLIST = [
  {
    id: 'owned-apps-atomic-write',
    reason: 'Write-WpsJsonAtomic: writes only internal state ledgers (owned-apps.json and orphan reclamation bookkeeping) to a sibling temp file under WPS_OFFICE_STATE_DIR; never a user-selected output path.',
    action: null,
    functionName: 'Write-WpsJsonAtomic',
    kind: 'other',
    pattern: /\[System\.IO\.File\]::WriteAllText\(\$tmp, \(\$Value \| ConvertTo-Json/,
    evidence: [/function Write-WpsJsonAtomic/, /WriteAllText\(\$tmp/, /Move-Item -LiteralPath \$tmp -Destination \$Path/],
  },
  {
    id: 'owned-apps-atomic-rename',
    reason: 'Write-WpsJsonAtomic: same-directory rename of the temp ledger over its target; makes ownership bookkeeping atomic on force-kill.',
    action: null,
    functionName: 'Write-WpsJsonAtomic',
    kind: 'other',
    pattern: /Move-Item -LiteralPath \$tmp -Destination \$Path -Force/,
    evidence: [/function Write-WpsJsonAtomic/, /Move-Item -LiteralPath \$tmp -Destination \$Path/],
  },
  {
    id: 'orphan-ledger-corrupt-aside',
    reason: 'Invoke-WpsOrphanReclaim: an unreadable owned-apps.json is renamed aside (never deleted) so evidence survives and no orphan is reclaimed.',
    action: null,
    functionName: 'Invoke-WpsOrphanReclaim',
    kind: 'other',
    pattern: /Move-Item -LiteralPath \$path -Destination \$aside -Force/,
    evidence: [/function Invoke-WpsOrphanReclaim/, /\$aside = \$path \+ '\.corrupt-'/],
  },
  {
    id: 'alerts-suppressed-marker',
    reason: 'Set-WpsAlertsSuppressed: writes a one-line marker in WPS_OFFICE_STATE_DIR so a host killed before finally can reset external WPS DisplayAlerts on next startup; internal state, not user output.',
    action: null,
    functionName: 'Set-WpsAlertsSuppressed',
    kind: 'other',
    pattern: /WriteAllText\(\(Join-Path \$stateDir\s+\)/,
    evidence: [/function Set-WpsAlertsSuppressed/, /alerts-suppressed\.flag/, /WriteAllText/],
  },
  {
    id: 'mailmerge-split-autonumber',
    reason: 'mailMerge splitByRecord: while (Test-Path $outFile) increments "_N" until the name is free — auto-numbering never overwrites an existing file.',
    action: 'mailMerge',
    functionName: null,
    kind: 'output',
    pattern: /\.SaveAs2\(\$outFile, 16\)/,
    evidence: [/while \(Test-Path -LiteralPath \$outFile\)/, /Join-Path \$dir \(\$safe \+ "_" \+ \$n \+ "\.docx"\)/],
  },
  {
    id: 'compressimages-temp-export',
    reason: 'compressImages temp file: $env:TEMP + GUID .jpg, used only as the compression intermediate and deleted in finally; not a user output path.',
    action: 'compressImages',
    functionName: null,
    kind: 'output',
    pattern: /\.Export\(\$tmp, 2, \$w, \$h\)/,
    evidence: [/Join-Path \$env:TEMP/, /Guid\]::NewGuid/, /Remove-Item -LiteralPath \$tmp/],
  },
];

function evidenceTextFor(site) {
  if (site.action) {
    const block = findAction(bridge, site.action);
    return block ? blockText(bridge.ncLines, block) : '';
  }
  const fn = bridge.functions.find((f) => f.name === site.functionName);
  return fn ? blockText(bridge.ncLines, fn) : '';
}

const whitelistHits = new Map(BRIDGE_ALLOWLIST.map((w) => [w.id, 0]));
const unmatchedSites = [];
for (const site of writeSites) {
  const wl = BRIDGE_ALLOWLIST.find((w) => w.kind === site.kind && w.action === site.action
    && (w.action !== null || w.functionName === site.functionName)
    && w.pattern.test(site.code));
  site.whitelist = wl ? wl.id : null;
  if (wl) whitelistHits.set(wl.id, whitelistHits.get(wl.id) + 1);
}
for (const w of BRIDGE_ALLOWLIST) {
  check(`bridge allowlist: ${w.id} matches exactly one write site`, whitelistHits.get(w.id) === 1, 'matched=' + whitelistHits.get(w.id) + ' — ' + w.reason);
  const hit = writeSites.find((s) => s.whitelist === w.id);
  if (hit) {
    const text = evidenceTextFor(hit);
    const missing = w.evidence.filter((re) => !re.test(text)).map(String);
    check(`bridge allowlist: ${w.id} evidence present in its action/function`, missing.length === 0, 'missing=' + missing.join(' | '));
  }
}

// --- guard calls: every call must use a literal label equal to the enclosing action ------------
// Each guard is parsed with its first argument (the path expression) so the coverage rule below can
// be path/data-flow aware: one guard covers every later write of the same path variable in the same
// action (saveAs shares $path across its three app branches, mailMerge uses $outFull once), but a
// reassignment of that variable (convertToPDF/convertFormat derive $outputPath per branch) ends the
// coverage — each branch must re-run Get-WpsOverwriteGuard before writing.
const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const varsIn = (text) => [...new Set(text.match(/\$[A-Za-z_][A-Za-z0-9_.]*/g) || [])];
const guardCalls = [];
const guardCallRe = /Get-WpsOverwriteGuard\s+(\S+)\s+(\S+)\s+'([A-Za-z0-9_]+)'/g;
for (let li = 0; li < bridge.ncLines.length; li++) {
  guardCallRe.lastIndex = 0;
  let m;
  while ((m = guardCallRe.exec(bridge.ncLines[li])) !== null) {
    const line = li + 1;
    const action = actionAt(line);
    guardCalls.push({ line, label: m[3], action: action ? action.name : null, vars: varsIn(m[1]) });
  }
}
const guardNameLines = [];
for (let li = 0; li < bridge.codeLines.length; li++) {
  if (bridge.codeLines[li].includes('Get-WpsOverwriteGuard')) guardNameLines.push(li + 1);
}
const guardDefFn = findFunction(bridge, 'Get-WpsOverwriteGuard');
const guardCallNameCount = guardNameLines.filter((ln) => guardDefFn && (ln < guardDefFn.startLine || ln > guardDefFn.endLine)).length;
check('bridge: Get-WpsOverwriteGuard has exactly one top-level definition', !!guardDefFn && guardNameLines.filter((ln) => ln >= guardDefFn.startLine && ln <= guardDefFn.endLine).length === 1);
check('bridge: every Get-WpsOverwriteGuard call uses a literal action label (no arithmetic third arg)', guardCallNameCount === guardCalls.length, 'nameLines=' + guardCallNameCount + ' literalCalls=' + guardCalls.length);
check('bridge: every guard call uses the action label of its enclosing action block', guardCalls.length > 0 && guardCalls.every((c) => c.action && c.action === c.label), guardCalls.filter((c) => c.action !== c.label).map((c) => `L${c.line}:${c.action}≠${c.label}`).join(' '));
check('bridge: no Get-WpsOverwriteGuard call sits outside an action block', guardCalls.every((c) => c.action !== null));

// --- output writes: a guard must cover each write ----------------------------------------------
// A guard covers a write when it is in the same action block, before the write, uses the same
// literal action label, guards a path variable that appears in the write's call line, and that
// variable is not reassigned between the guard and the write.
const outputSites = writeSites.filter((s) => s.kind === 'output');
const outputGuardResults = [];
for (const site of outputSites) {
  if (site.whitelist || !site.action) continue;
  const action = findAction(bridge, site.action);
  const writeVars = varsIn(site.code);
  let covering = null;
  for (const g of guardCalls) {
    if (g.action !== site.action) continue;
    if (g.line >= site.line || g.line <= action.startLine) continue;
    const sharedVars = g.vars.filter((v) => writeVars.includes(v));
    if (sharedVars.length === 0) continue;
    const between = lineRange(bridge.codeLines, g.line + 1, site.line - 1).join('\n');
    const reassigned = sharedVars.some((v) => new RegExp('(^|[^A-Za-z0-9_])' + escapeRegExp(v) + '\\s*=', 'm').test(between));
    if (!reassigned) { covering = g; break; }
  }
  outputGuardResults.push({ site, covering });
}
for (const { site, covering } of outputGuardResults) {
  check(
    `bridge write-policy: ${site.action} output write at L${site.line} (${site.api}) is covered by a path-matching Get-WpsOverwriteGuard (same action, before write, path not reassigned)`,
    covering !== null,
    `writeVars=${varsIn(site.code).join(',')} guardVars=${guardCalls.filter((g) => g.action === site.action).map((g) => 'L' + g.line + ':' + g.vars.join('|')).join(' ')}`
  );
}
// Reassignment ratchet: convertToPDF/convertFormat re-derive $outputPath per branch; each branch
// must have its own guard (a single early guard would be disqualified by the reassignment).
for (const actionName of ['convertToPDF', 'convertFormat']) {
  const action = findAction(bridge, actionName);
  const writes = outputSites.filter((s) => s.action === actionName);
  const writeLines = [...new Set(writes.map((s) => s.line))];
  const guards = guardCalls.filter((g) => g.action === actionName);
  check(
    `bridge write-policy: ${actionName} keeps one guard per derived-output branch (3 branch write lines, 3 guards, all covered)`,
    writeLines.length === 3 && guards.length === 3 && outputGuardResults.filter((r) => r.site.action === actionName && r.covering).length === writes.length,
    `writeLines=${writeLines.length} writes=${writes.length} guards=${guards.length}`
  );
}

// --- in-place .Save(): read-only refusal since the previous .Save() in the same action ---------
const inPlaceSites = writeSites.filter((s) => s.kind === 'inPlace');
const inPlaceActions = [...new Set(inPlaceSites.map((s) => s.action).filter(Boolean))];
for (const actionName of inPlaceActions) {
  const action = findAction(bridge, actionName);
  const sites = inPlaceSites.filter((s) => s.action === actionName);
  check(`bridge allowlist: in-place .Save() sites in ${actionName} stay in action blocks`, sites.every((s) => s.action === actionName));
  const lines = [...new Set(sites.map((s) => s.line))].sort((a, b) => a - b);
  let prevLine = action.startLine - 1;
  for (const line of lines) {
    const text = lineRange(bridge.ncLines, prevLine + 1, line - 1).join('\n');
    check(
      `bridge write-policy: ${actionName} in-place .Save() at L${line} is preceded by a read-only refusal (Test-WpsTargetReadOnly + Get-WpsReadOnlyRefusal)`,
      /Test-WpsTargetReadOnly\b/.test(text) && /Get-WpsReadOnlyRefusal\b/.test(text),
      `range L${prevLine + 1}..L${line - 1}`
    );
    prevLine = line;
  }
}

// --- every write site must be covered by one of the three routes ------------------------------
for (const site of writeSites) {
  if (site.whitelist) continue;
  const route = site.action === null ? null : site.kind === 'inPlace' ? 'read-only' : site.kind === 'output' ? 'overwrite-guard' : null;
  if (!route) unmatchedSites.push(`L${site.line} ${site.kind}/${site.api} action=${site.action} fn=${site.functionName}: ${site.code}`);
}
check('bridge write-policy: every detected write site is covered by guard, read-only refusal, or an explicit allowlist entry', unmatchedSites.length === 0, unmatchedSites.join(' ; '));
check(
  'bridge write-policy: no unexpected file-write API (WriteAllBytes/Out-File/Set-Content/Copy-Item/...) exists outside the allowlist',
  writeSites.filter((s) => s.kind === 'other' && !s.whitelist).length === 0,
  writeSites.filter((s) => s.kind === 'other' && !s.whitelist).map((s) => `L${s.line} ${s.api}`).join(' ')
);

// --- scanner-blindness ratchet: known write actions must still be enumerated -------------------
const EXPECTED_ACTIONS_WITH_WRITES = {
  save: ['inPlace'], closeWorkbook: ['inPlace'], closeDocument: ['inPlace'], closePresentation: ['inPlace'],
  saveAs: ['output'], convertToPDF: ['output'], convertFormat: ['output'], exportChartAsImage: ['output'],
  exportRangeAsImage: ['output'], exportSlideAsImage: ['output'], embedFonts: ['output'], exportPdf: ['output'],
  createWorkbook: ['output'], mailMerge: ['output'], compressImages: ['output'],
};
const missingExpected = [];
for (const [actionName, kinds] of Object.entries(EXPECTED_ACTIONS_WITH_WRITES)) {
  if (!findAction(bridge, actionName)) { missingExpected.push(actionName + '(action missing)'); continue; }
  for (const kind of kinds) {
    if (!writeSites.some((s) => s.action === actionName && s.kind === kind)) missingExpected.push(`${actionName}:${kind}`);
  }
}
check('bridge write-policy: known write actions are still enumerated (scanner-blindness ratchet)', missingExpected.length === 0, missingExpected.join(', '));
const expectedSiteCount = writeSites.filter((s) => s.action !== null).length;
check('bridge write-policy: at least 27 action write sites are enumerated', expectedSiteCount >= 27, 'count=' + expectedSiteCount);
check('bridge write-policy: every non-action write site is an allowlisted internal state/ledger helper', (() => {
  const nonAction = writeSites.filter((s) => s.action === null);
  return nonAction.length >= 4 && nonAction.every((s) => !!s.whitelist);
})(), writeSites.filter((s) => s.action === null).map((s) => `L${s.line} ${s.whitelist}`).join(','));

// --- policy invariants inside Get-WpsOverwriteGuard --------------------------------------------
const guardFn = findFunction(bridge, 'Get-WpsOverwriteGuard');
const guardTextNc = guardFn ? blockText(bridge.ncLines, guardFn) : '';
const guardTextCode = guardFn ? blockText(bridge.codeLines, guardFn) : '';
const guardNcStart = guardFn ? bridge.ncLines.slice(guardFn.startLine - 1, guardFn.endLine).findIndex((l) => l.includes('if ([string]::IsNullOrWhiteSpace($path))')) : -1;
const rootPolicyCallAt = guardTextCode.indexOf('Get-WpsOutputRootPolicy');
const existsCheckAt = guardTextCode.indexOf('Test-Path -LiteralPath $path');
const overwriteAllowedAt = guardTextCode.indexOf('ConvertTo-WpsBool $overwrite');
check(
  'bridge guard: optional output roots are evaluated before the exists/overwrite allow checks (overwrite:true cannot bypass)',
  rootPolicyCallAt >= 0 && existsCheckAt > rootPolicyCallAt && overwriteAllowedAt > rootPolicyCallAt,
  `rootAt=${rootPolicyCallAt} existsAt=${existsCheckAt} overwriteAt=${overwriteAllowedAt}`
);
for (const [name, re] of [
  ['output-roots policy call', /Get-WpsOutputRootPolicy\b/],
  ['normalised path helper', /ConvertTo-WpsNormalizedOutputPath\b/],
  ['path-under-root helper', /Test-WpsPathUnderRoot\b/],
  ['absolute-path requirement (IsPathRooted)', /IsPathRooted/],
  ['legacy overwrite refusal text kept', /目标文件已存在：/],
  ['overwrite:true hint kept', /overwrite:true/],
  ['out-of-root refusal text', /输出路径不在 WPS_OFFICE_OUTPUT_ROOTS 允许的根目录内：/],
  ['invalid-roots refusal text', /WPS_OFFICE_OUTPUT_ROOTS 已设置但没有有效的根目录（动作：/],
  ['absolute-path refusal text', /启用 WPS_OFFICE_OUTPUT_ROOTS 时输出路径必须是绝对路径：/],
]) {
  check(`bridge guard: ${name}`, re.test(guardTextNc) || re.test(guardTextCode), '');
}
const policyFn = findFunction(bridge, 'Get-WpsOutputRootPolicy');
const policyTextNc = policyFn ? blockText(bridge.ncLines, policyFn) : '';
for (const [name, re] of [
  ['reads $env:WPS_OFFICE_OUTPUT_ROOTS', /\$env:WPS_OFFICE_OUTPUT_ROOTS/],
  ['splits on semicolon or comma', /-split '\[;,\]'/],
  ['expands %VAR% in roots', /ExpandEnvironmentVariables/],
  ['empty/whitespace env means disabled', /IsNullOrWhiteSpace\(\$raw\)/],
  ['non-empty env enables the policy and returns the parsed roots array (empty = fail-closed)', /enabled = \$true; roots = @\(\$roots\)/],
]) {
  check(`bridge roots policy: ${name}`, re.test(policyTextNc), '');
}
const ownedPathFn = findFunction(bridge, 'Get-WpsOwnedAppsPath');
const ownedPathText = ownedPathFn ? blockText(bridge.ncLines, ownedPathFn) : '';
check('bridge allowlist: Get-WpsOwnedAppsPath resolves owned-apps.json under WPS_OFFICE_STATE_DIR (or default state dir)', ownedPathText.includes("'owned-apps.json'") && ownedPathText.includes('WPS_OFFICE_STATE_DIR') && ownedPathText.includes('.wps-office-mcp'));
check('bridge guard: invalid non-empty roots fail closed (empty parsed roots → refusal, not allow)', /@\(\$policy\.roots\)\.Count -eq 0/.test(guardTextCode) && /WPS_OFFICE_OUTPUT_ROOTS 已设置但没有有效的根目录（动作：/.test(guardTextNc));
for (const fnName of ['ConvertTo-WpsNormalizedOutputPath', 'Test-WpsPathUnderRoot', 'Get-WpsOutputRootPolicy']) {
  check(`bridge roots policy: ${fnName} is defined exactly once at top level`, bridge.functions.filter((f) => f.name === fnName).length === 1);
}

// ===========================================================================
// B) TypeScript filesystem mutations
// ===========================================================================
function walkTs(dir) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const abs = join(dir, name);
    const st = statSync(abs);
    if (st.isDirectory()) out.push(...walkTs(abs));
    else if (name.endsWith('.ts') && !name.endsWith('.d.ts')) out.push(abs);
  }
  return out;
}
const TS_MUTATION_RE = /\b(writeFileSync|writeFile|appendFileSync|appendFile|createWriteStream|copyFileSync|copyFile|renameSync|rename|rmSync|rmdirSync|unlinkSync|unlink|truncateSync|writeSync|mkdirSync|openSync|cpSync|symlinkSync|linkSync)\s*\(/g;
const tsFiles = walkTs(SRC_DIR);
const tsSites = [];
for (const abs of tsFiles) {
  const rel = relOf(abs);
  const lines = readFileSync(abs, 'utf8').split(/\r?\n/);
  for (let li = 0; li < lines.length; li++) {
    const raw = lines[li];
    const trimmed = raw.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*') || trimmed.startsWith('*/')) continue;
    TS_MUTATION_RE.lastIndex = 0;
    let m;
    while ((m = TS_MUTATION_RE.exec(raw)) !== null) {
      tsSites.push({ rel, line: li + 1, api: m[1], text: trimmed.slice(0, 140) });
    }
  }
}

const EXPORT_NOTES_REL = 'mcp/src/tools/ppt/export-notes.ts';
const WPS_CLIENT_REL = 'mcp/src/client/wps-client.ts';
const TS_ALLOWLIST = {
  [EXPORT_NOTES_REL]: {
    reason: 'wps_ppt_export_notes: the only TS tool that writes user files. .md/.txt extension allowlist; optional WPS_OFFICE_OUTPUT_ROOTS allowlist (absolute path required, overwrite:true cannot bypass); existing target refused by default; non-overwrite uses flag:wx atomic create; overwrite:true writes a same-directory temp file then renameSync replaces the target, cleaning the temp on failure.',
    allowedApis: ['writeFileSync', 'mkdirSync', 'renameSync', 'rmSync'],
  },
  [WPS_CLIENT_REL]: {
    reason: 'WPS_OFFICE_TRACE opt-in parameter-contract trace (JSONL): only ts/action/keys/success; never parameter values; not a user output path.',
    allowedApis: ['appendFileSync'],
  },
};
const tsFilesByRel = new Set(tsSites.map((s) => s.rel));
for (const rel of tsFilesByRel) {
  const entry = TS_ALLOWLIST[rel];
  if (!entry) {
    const apis = tsSites.filter((s) => s.rel === rel).map((s) => `L${s.line}:${s.api}`).join(', ');
    check(`ts write-policy: ${rel} is allowlisted for filesystem writes`, false, `unallowlisted mutation APIs: ${apis}. Route new writes through an explicit policy + extend TS_ALLOWLIST with a reason; do not add a new direct write tool.`);
    continue;
  }
  const badApis = [...new Set(tsSites.filter((s) => s.rel === rel && !entry.allowedApis.includes(s.api)).map((s) => s.api))];
  check(`ts write-policy: ${rel} only uses allowlisted FS-mutation APIs (${entry.allowedApis.join(', ')})`, badApis.length === 0, 'unexpected=' + badApis.join(', '));
}
check('ts write-policy: mcp/src/tools/** has no direct FS mutation outside export-notes.ts', tsSites.filter((s) => s.rel.startsWith('mcp/src/tools/') && s.rel !== EXPORT_NOTES_REL).length === 0, tsSites.filter((s) => s.rel.startsWith('mcp/src/tools/') && s.rel !== EXPORT_NOTES_REL).map((s) => `${s.rel}:L${s.line}:${s.api}`).join(', '));
check('ts write-policy: scan still sees the known write sites (export-notes + trace)', tsSites.some((s) => s.rel === EXPORT_NOTES_REL && s.api === 'writeFileSync') && tsSites.some((s) => s.rel === WPS_CLIENT_REL && s.api === 'appendFileSync'), 'export=' + tsSites.filter((s) => s.rel === EXPORT_NOTES_REL).length + ' trace=' + tsSites.filter((s) => s.rel === WPS_CLIENT_REL).length);

// export-notes.ts required safeguards
const exportSrc = readFileSync(EXPORT_NOTES_PATH, 'utf8');
const exportChecks = [
  ['extension allowlist is exactly .md/.txt', /EXPORT_NOTES_EXTENSIONS\s*=\s*\['\.md',\s*'\.txt'\]/],
  ['default refuses an existing target (overwrite !== true)', /if\s*\(exists\s*&&\s*overwrite\s*!==\s*true\)/],
  ['non-overwrite uses flag wx (atomic create)', /flag:\s*'wx'/],
  ['overwrite path exports writeExportNotesFile helper', /export function writeExportNotesFile\(/],
  ['overwrite path creates a same-directory temp file (.basename.pid.uuid.tmp)', /\.\$\{basename\(target\)\}\.\$\{process\.pid\}\.\$\{uuidv4\(\)\}\.tmp/],
  ['overwrite path atomically renames temp over target', /renameSync\(tempPath,\s*target\)/],
  ['overwrite path cleans the temp file on failure', /rmSync\(tempPath,\s*\{\s*force:\s*true\s*\}\)/],
  ['handler validates before calling WPS (checkExportNotesTarget before executeMethod)', true],
  ['output roots parsed in checkExportNotesTarget', /const roots = parseOutputRoots\(\);/],
  ['roots check precedes exists/overwrite check', true],
  ['output root membership uses path-segment check', /isPathUnderOutputRoot\(target,\s*root\)/],
  ['WPS_OFFICE_OUTPUT_ROOTS env name is shared constant', /OUTPUT_ROOTS_ENV\s*=\s*'WPS_OFFICE_OUTPUT_ROOTS'/],
];
for (const [name, re] of exportChecks) {
  if (name.startsWith('handler validates before')) {
    const callAt = exportSrc.indexOf('checkExportNotesTarget(outputPath, allowOverwrite)');
    const wpsAt = exportSrc.indexOf('executeMethod<');
    check(`export-notes: ${name}`, callAt > 0 && wpsAt > callAt, `callAt=${callAt} wpsAt=${wpsAt}`);
  } else if (name.startsWith('roots check precedes')) {
    const rootsAt = exportSrc.indexOf('const roots = parseOutputRoots();');
    const existsAt = exportSrc.indexOf('const exists = existsSync(target);');
    check(`export-notes: ${name}`, rootsAt > 0 && existsAt > rootsAt, `rootsAt=${rootsAt} existsAt=${existsAt}`);
  } else {
    check(`export-notes: ${name}`, re.test(exportSrc), '');
  }
}
{
  const fnStart = exportSrc.indexOf('export function writeExportNotesFile(');
  const renameAt = exportSrc.indexOf('renameSync(tempPath, target)');
  const cleanupAt = exportSrc.indexOf('rmSync(tempPath, { force: true })');
  const lastCleanupAt = exportSrc.lastIndexOf('rmSync(tempPath, { force: true })');
  check(
    'export-notes: renameSync + temp cleanup + temp write all live inside writeExportNotesFile after its start',
    fnStart > 0 && renameAt > fnStart && cleanupAt > fnStart && lastCleanupAt > fnStart && exportSrc.slice(fnStart, renameAt).includes('writeFileSync(tempPath'),
    `fnStart=${fnStart} renameAt=${renameAt} cleanupAt=${cleanupAt}`
  );
  const openAt = exportSrc.indexOf('export const exportNotesHandler');
  check('export-notes: handler delegates writing to writeExportNotesFile (no direct writeFileSync in the handler)', openAt > 0 && exportSrc.slice(openAt).includes('writeExportNotesFile(target, lines.join(') && !exportSrc.slice(openAt).includes('writeFileSync('));
}

// wps-client.ts trace required safeguards
const clientSrc = readFileSync(WPS_CLIENT_PATH, 'utf8');
{
  const traceAt = clientSrc.indexOf('process.env.WPS_OFFICE_TRACE');
  const appendAt = clientSrc.indexOf('appendFileSync(target,');
  const appendCount = (clientSrc.match(/\bappendFileSync\s*\(/g) || []).length;
  check('wps-client: trace file is opt-in via WPS_OFFICE_TRACE and appends only keys/success (no values)', traceAt > 0 && appendAt > traceAt && appendCount === 1 && /keys:\s*Object\.keys\(params\s*\|\|\s*\{\}\)/.test(clientSrc) && !/appendFileSync\([^;]*JSON\.stringify\(params/.test(clientSrc), `traceAt=${traceAt} appendAt=${appendAt} appendCount=${appendCount}`);
  const fnStart = clientSrc.indexOf('function traceCall(');
  check('wps-client: appendFileSync lives inside traceCall and is wrapped in try/catch (trace never breaks a call)', fnStart > 0 && appendAt > fnStart && /catch\s*\{[^}]*\}/.test(clientSrc.slice(appendAt, appendAt + 220)), '');
}

// ===========================================================================
// C) Bridge <-> TS text parity for the output-root refusal messages
// ===========================================================================
// The TS side interpolates the env-var constant (`${OUTPUT_ROOTS_ENV}`); normalise it to the literal
// name so the shared wording can be compared word for word against the bridge strings.
const exportNormalized = exportSrc.replace(/\$\{OUTPUT_ROOTS_ENV\}/g, 'WPS_OFFICE_OUTPUT_ROOTS');
const PARITY_PHRASES = [
  '输出路径不在 WPS_OFFICE_OUTPUT_ROOTS 允许的根目录内：',
  '（允许的根：',
  '；动作：',
  '下一步：把输出改到允许根目录下的路径，或由用户调整环境变量 WPS_OFFICE_OUTPUT_ROOTS（分号/逗号分隔）。',
  'WPS_OFFICE_OUTPUT_ROOTS 已设置但没有有效的根目录（动作：',
  '下一步：用分号/逗号分隔的绝对目录路径设置它，或取消该环境变量。',
  '启用 WPS_OFFICE_OUTPUT_ROOTS 时输出路径必须是绝对路径：',
  '下一步：把输出路径改成允许根目录下的绝对路径后重试。',
];
for (const phrase of PARITY_PHRASES) {
  check(`parity: bridge + export-notes share refusal text ${JSON.stringify(phrase)}`, bridgeSrc.includes(phrase) && exportNormalized.includes(phrase));
}

console.log(fail === 0 ? 'WRITE POLICY GATE OK (' + pass + ')' : 'WRITE POLICY GATE FAILED (' + fail + '/' + (pass + fail) + ')');
process.exit(fail === 0 ? 0 : 1);
