// Static contract-drift gate (2026-12-22 设计评审第 2 项): no WPS, no real lease, no COM.
//
// Pins the single-source-of-truth chain end to end, independently of spec-reproduction's generated
// snapshots where it matters:
//   1. topology (mcp/dist/spec/operations.js) <-> live tools/list (full, spawned MCP server): one
//      operation per tool, slim shape (no duplicated summary/params/required/advertised);
//      topology.action == AST-extracted action for every bridged tool; a topology-local tool must
//      not secretly drive a bridge action. This is the drift that used to be ~63 tools wide when
//      operations.ts carried its own summary/params copies.
//   2. unparsed ledger: exactly one handler is not statically readable and it is the pure-local
//      proofread_basic. Anything else is a hard failure.
//   3. every live schema parameter is sent by the handler (AST keys / passThrough schema) or
//      declared in localParams / containers; every localParam/container exists in the schema.
//   4. annotations: live tools/list annotations == annotationsFor(topology effect) for every tool.
//   5. advertised single source: spec/advertised.json == toolset STANDARD_TOOLS + FACADE_TOOLS ==
//      live standard tools/list; the compact description snapshot == compactDescription(live full)
//      == live standard name+description.
//   6. the two formerly-dynamic actions are closed key sets: their host accepted sets equal the
//      declared closed sets, unknown keys are reported by __validateParams, and the real host
//      parameter guard rejects an unknown key BEFORE any dispatch (so no WPS is started).
//
// Run: node test/contract-drift.test.mjs   (needs mcp/dist + host/wps-actions.ps1 built)
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { startServer, createReport } from './lib/harness.mjs';
import { analyseToolSource } from '../scripts/lib/tool-action-map.mjs';

const require = createRequire(import.meta.url);
const { check, finish } = createReport('CONTRACT DRIFT TESTS');

const EFFECTS = new Set(['read', 'write', 'delete', 'lifecycle', 'export']);
const canon = (value) => {
  if (Array.isArray(value)) return value.map(canon);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = canon(value[key]);
    return out;
  }
  return value;
};
const eqCanon = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

// ---------------------------------------------------------------- live tools/list (harness, byte-safe)
async function liveList(mode) {
  const srv = startServer({ clientName: 'contract-drift-' + mode, env: { WPS_OFFICE_TOOLSET: mode } });
  try {
    await srv.call('wps_help', {}); // initialize handshake only; never touches WPS
    const res = await srv.req('tools/list', {});
    return (res && res.result && res.result.tools) || [];
  } finally {
    srv.stop();
  }
}
const live = await liveList('full');
const liveStandard = await liveList('standard');
const liveByName = new Map(live.map((t) => [t.name, t]));

const { map: AST, unparsed: UNPARSED } = analyseToolSource();
const spec = require(path.resolve('mcp/dist/spec/operations.js'));
const aliases = require(path.resolve('mcp/dist/spec/aliases.js'));
const { annotationsFor } = require(path.resolve('mcp/dist/spec/annotations.js'));
const toolset = require(path.resolve('mcp/dist/server/toolset.js'));
const ops = spec.operations;
const opByName = new Map(ops.map((op) => [op.tool, op]));

// ---------------------------------------------------------------- 1. topology <-> live (drift)
check('live full catalog is non-empty', live.length > 0, live.length + ' tools');
const liveNames = live.map((t) => t.name).sort();
const opsNames = ops.map((op) => op.tool).sort();
const opsDupes = ops.length - new Set(ops.map((op) => op.tool)).size;
const onlyLive = liveNames.filter((n) => !opByName.has(n));
const onlyOps = opsNames.filter((n) => !liveByName.has(n));
check('topology covers every live tool one-to-one (0 drift)', liveNames.join(',') === opsNames.join(',') && opsDupes === 0,
  'live=' + live.length + ' topology=' + ops.length + ' dupes=' + opsDupes + ' onlyLive=' + onlyLive.length + ' onlyOps=' + onlyOps.length);
const duplicatedFields = ['summary', 'params', 'required', 'advertised', 'description', 'inputSchema'];
const notSlim = ops.filter((op) => duplicatedFields.some((k) => Object.prototype.hasOwnProperty.call(op, k))).map((op) => op.tool);
check('topology is slim: no duplicated summary/params/required/advertised/schema copies', notSlim.length === 0, notSlim.length ? notSlim.slice(0, 5).join(', ') : ops.length + ' operations carry topology only');
check('every effect is valid; every bridged op has an action and every opaque op has none',
  ops.every((op) => EFFECTS.has(op.effect))
  && ops.every((op) => (op.engine || 'bridge') !== 'bridge' || typeof op.action === 'string')
  && ops.filter((op) => op.engine === 'opaque').every((op) => op.action === null),
  JSON.stringify(ops.reduce((m, op) => { m[op.effect] = (m[op.effect] || 0) + 1; return m; }, {})));

const astMismatch = [];
const localButBridged = [];
for (const op of ops) {
  const ast = AST.get(op.tool);
  if (op.action !== null) {
    if (!ast || ast.action !== op.action) astMismatch.push(op.tool + ': topology=' + op.action + ' AST=' + (ast ? ast.action : 'missing'));
  } else if (ast && ast.action) {
    localButBridged.push(op.tool + ' -> ' + ast.action);
  }
}
check('topology.action equals the AST-extracted action for every bridged tool', astMismatch.length === 0, astMismatch.length ? astMismatch.slice(0, 6).join('; ') : ops.filter((op) => op.action !== null).length + ' bridged tools');
check('no topology-local tool secretly drives a bridge action', localButBridged.length === 0, localButBridged.join('; ') || 'none');

// ---------------------------------------------------------------- 2. unparsed ledger
const UNPARSED_LEDGER = ['wps_word_proofread_basic'];
check('unparsed ledger is exactly the one pure-local handler', JSON.stringify(UNPARSED.map((u) => u.tool).sort()) === JSON.stringify(UNPARSED_LEDGER)
  && UNPARSED.every((u) => u.action === null && (opByName.get(u.tool) || {}).action === null),
  UNPARSED.length + ' unparsed: ' + UNPARSED.map((u) => u.tool + ' (' + u.reason + ')').join('; '));

// ---------------------------------------------------------------- 3. schema coverage
const missing = [];
const badDecl = [];
let sentKeysTotal = 0;
for (const op of ops) {
  const props = Object.keys(((liveByName.get(op.tool) || {}).inputSchema || {}).properties || {});
  const local = new Set(op.localParams || []);
  const containers = new Set(op.containers || []);
  const aliasesOfOp = op.aliases || {};
  for (const k of local) if (!props.includes(k)) badDecl.push(op.tool + ': localParam ' + k + ' not in schema');
  for (const k of containers) if (!props.includes(k)) badDecl.push(op.tool + ': container ' + k + ' not in schema');
  for (const k of local) if (containers.has(k)) badDecl.push(op.tool + ': ' + k + ' both local and container');
  if (op.action === null) continue;
  const ast = AST.get(op.tool);
  if (!ast) { missing.push(op.tool + ': no AST entry'); continue; }
  let sent;
  if (op.sentKeys) sent = new Set(op.sentKeys.map((k) => aliasesOfOp[k] || k));
  else if (ast.passThrough) sent = new Set(props.filter((p) => !local.has(p)));
  else {
    sent = new Set(ast.keys.map((k) => aliasesOfOp[k] || k));
    for (const p of local) if (ast.keys.includes(p)) badDecl.push(op.tool + ': localParam ' + p + ' is still sent');
  }
  for (const p of props) {
    if (sent.has(p) || local.has(p) || containers.has(p) || Object.prototype.hasOwnProperty.call(aliasesOfOp, p)) continue;
    missing.push(op.tool + '.' + p);
  }
  sentKeysTotal += sent.size;
}
check('every schema parameter is sent by the handler or declared local/container', missing.length === 0, missing.length ? missing.slice(0, 8).join(', ') : sentKeysTotal + ' sent key names across ' + ops.filter((op) => op.action !== null).length + ' bridged tools');
check('localParams / containers are real schema properties and not also sent', badDecl.length === 0, badDecl.slice(0, 6).join('; ') || 'consistent');

// ---------------------------------------------------------------- 4. annotations <-> effect
const annMismatch = [];
for (const op of ops) {
  const t = liveByName.get(op.tool);
  // annotationsFor(effect, toolName): the three generic dispatchers are marked destructive.
  if (!t || !t.annotations || !eqCanon(t.annotations, annotationsFor(op.effect, op.tool))) annMismatch.push(op.tool);
}
check('live annotations equal annotationsFor(topology effect, tool) for every tool', annMismatch.length === 0, annMismatch.slice(0, 6).join(', ') || ops.length + ' tools');
const facades = ['wps_call', 'wps_batch', 'wps_execute_method'];
check('generic dispatchers advertise destructiveHint:true (not falsely non-destructive)', facades.every((f) => { const t = liveByName.get(f); return t && t.annotations && t.annotations.destructiveHint === true && !t.annotations.readOnlyHint; }), facades.join(', '));

// tool-definitions must still be the live full surface (the old ops copies had drifted ~63 tools).
const definitions = JSON.parse(readFileSync('spec/tool-definitions.json', 'utf8'));
const defByName = new Map(definitions.map((d) => [d.name, d]));
const defDrift = live.filter((t) => !defByName.has(t.name) || !eqCanon(defByName.get(t.name), t)).map((t) => t.name);
check('spec/tool-definitions.json deep-equals live full tools/list (drift=0)', definitions.length === live.length && defDrift.length === 0, defDrift.length ? defDrift.length + ' differ: ' + defDrift.slice(0, 6).join(', ') : live.length + ' tools');

// ---------------------------------------------------------------- 5. advertised single source
const advertised = JSON.parse(readFileSync('spec/advertised.json', 'utf8'));
const toolsetAdvertised = [...new Set([...toolset.STANDARD_TOOLS, ...toolset.FACADE_TOOLS])].sort();
check('advertised set has exactly one source: toolset STANDARD_TOOLS + FACADE_TOOLS', JSON.stringify(advertised) === JSON.stringify(toolsetAdvertised), 'spec=' + advertised.length + ' toolset=' + toolsetAdvertised.length);
const liveStandardNames = liveStandard.map((t) => t.name).sort();
check('live standard tools/list == advertised set', liveStandardNames.join(',') === advertised.join(','), 'live standard=' + liveStandardNames.length);
const snapshot = JSON.parse(readFileSync('spec/advertised-descriptions.json', 'utf8'));
const liveStandardPayload = liveStandard.map((t) => ({ name: t.name, description: t.description }));
check('advertised-descriptions snapshot == live standard name+description', JSON.stringify(snapshot) === JSON.stringify(liveStandardPayload), snapshot.length + ' entries, ' + Buffer.byteLength(JSON.stringify(snapshot), 'utf8') + ' bytes');
const standardSet = new Set(liveStandardNames);
const rederived = live.filter((t) => standardSet.has(t.name)).map((t) => ({ name: t.name, description: toolset.compactDescription(t.description) }));
check('snapshot is produced by compactDescription(live full)', JSON.stringify(rederived) === JSON.stringify(snapshot), 'rederived=' + rederived.length);
const snapNames = snapshot.map((d) => d.name);
check('snapshot covers every advertised tool exactly once', snapNames.length === advertised.length && new Set(snapNames).size === snapNames.length && snapNames.slice().sort().join(',') === advertised.join(','), snapNames.length + ' names');

// ---------------------------------------------------------------- 6. closed dynamic key sets + unknown-key rejection
const hostFile = 'host/wps-actions.ps1';
const hostText = readFileSync(hostFile, 'utf8');
const keysSeg = hostText.slice(hostText.indexOf('$script:ActionParamKeys'), hostText.indexOf('$script:ActionParamAliases', hostText.indexOf('$script:ActionParamKeys')));
const hostKeys = new Map();
for (const m of keysSeg.matchAll(/^\s*'([A-Za-z][A-Za-z0-9_]*)'\s*=\s*@\(([^)]*)\)/gm)) hostKeys.set(m[1], [...m[2].matchAll(/'([^']+)'/g)].map((x) => x[1]));
// Parse the same segment the way gen-numbers / spec-reproduction do: a hash literal accepted list is
// written for these two actions; no action may be missing a table because it was skipped as dynamic.
const dynamicTable = JSON.parse(readFileSync('spec/param-dynamic.json', 'utf8'));
check('dynamic action ledger is empty (spec/param-dynamic.json == {} and aliases.dynamicParamActions empty)',
  Object.keys(dynamicTable).length === 0 && Object.keys(aliases.dynamicParamActions || {}).length === 0,
  'dynamic=' + Object.keys(aliases.dynamicParamActions || {}).length);
const cellFlat = aliases.extraActionKeys.setCellFormat || [];
const themeSlots = aliases.extraActionKeys.setThemeColors || [];
const expectedCell = [...new Set(['range', 'format', 'sheet', ...cellFlat])].sort();
const expectedTheme = [...new Set([...themeSlots, 'presentationName'])].sort();
const sorted = (a) => [...a].sort();
check('host key table closes setCellFormat to exactly range/sheet/format + 12 flat keys',
  JSON.stringify(sorted(hostKeys.get('setCellFormat') || [])) === JSON.stringify(expectedCell) && cellFlat.length === 12,
  (hostKeys.get('setCellFormat') || []).length + ' accepted keys');
check('host key table closes setThemeColors to exactly the 12 slots + helper presentationName',
  JSON.stringify(sorted(hostKeys.get('setThemeColors') || [])) === JSON.stringify(expectedTheme) && themeSlots.length === 12,
  (hostKeys.get('setThemeColors') || []).length + ' accepted keys');
// No table may be empty/missing because a dynamic action was skipped; both actions exist.
check('both formerly-dynamic actions have generated key tables in the host', hostKeys.has('setCellFormat') && hostKeys.has('setThemeColors'), hostKeys.size + ' key tables');

// Probe the real shipped host with a throw-away state dir + private mutex: __validateParams never
// touches WPS, and an unknown key on the two closed-set actions is rejected by the parameter guard
// BEFORE the dispatch switch (so no COM call and no WPS start happen either).
const PS = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const stateDir = mkdtempSync(path.join(tmpdir(), 'wps-contract-drift-'));
let hostChild = null;
let hostInvoke = null;
async function withHost(fn) {
  hostChild = spawn(PS, ['-NoProfile', '-NoLogo', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', 'host/wps-com-host.ps1'], {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
    env: { ...process.env, WPS_OFFICE_STATE_DIR: stateDir, WPS_OFFICE_MUTEX_NAME: 'Local\\wps-contract-drift-' + process.pid + '-' + Date.now() },
  });
  let buf = Buffer.alloc(0);
  let readyResolve;
  let readyReject;
  const ready = new Promise((res, rej) => { readyResolve = res; readyReject = rej; });
  const pending = new Map();
  let nextId = 0;
  hostChild.stdout.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    let i;
    while ((i = buf.indexOf(0x0a)) >= 0) {
      const line = buf.subarray(0, i).toString('utf8').trim();
      buf = buf.subarray(i + 1);
      if (!line) continue;
      let m; try { m = JSON.parse(line); } catch { continue; }
      if (m.id === undefined || m.id === null) {
        if (m.ready === true) readyResolve(m);
        else if (m.ready === false) readyReject(new Error('host refused to start: ' + String(m.error || 'unknown')));
        continue;
      }
      if (pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); p(m); }
    }
  });
  hostChild.stderr.on('data', () => {});
  hostChild.on('error', (e) => readyReject(new Error('host spawn failed: ' + e.message)));
  hostChild.on('exit', (code) => { for (const p of pending.values()) p({ id: 0, ok: false, result: { success: false, error: 'host exited code=' + code } }); pending.clear(); readyReject(new Error('host exited code=' + code)); });
  const readyTimer = setTimeout(() => readyReject(new Error('host never reported ready (20s)')), 20000);
  hostInvoke = (action, params) => new Promise((resolve) => {
    const id = ++nextId;
    const timer = setTimeout(() => { pending.delete(id); resolve({ ok: false, result: { success: false, error: 'timeout waiting for host action ' + action } }); }, 20000);
    pending.set(id, (m) => { clearTimeout(timer); resolve(m); });
    hostChild.stdin.write(JSON.stringify({ id, action, params }) + '\n');
  });
  try {
    await ready;
    clearTimeout(readyTimer);
    return await fn();
  } finally {
    clearTimeout(readyTimer);
    try { await Promise.race([hostInvoke('__shutdown', {}), new Promise((r) => setTimeout(r, 3000))]); } catch { /* best effort */ }
    try { hostChild.kill(); } catch { /* already gone */ }
    try { rmSync(stateDir, { recursive: true, force: true }); } catch { /* best effort */ }
  }
}

if (!existsSync(hostFile)) {
  check('host probe: host/wps-actions.ps1 exists', false, 'run scripts/build-host-actions.ps1 first');
} else {
  await withHost(async () => {
    const validate = async (action, keys) => {
      const res = await hostInvoke('__validateParams', { action, keys });
      const r = (res && res.result) || {};
      const d = r.data || {};
      return { validated: d.validated === true, accepted: d.accepted || [], unknown: d.unknown || [], containers: d.containers || [] };
    };
    const cell = await validate('setCellFormat', ['range', 'bold', 'bogusCellKey']);
    check('host __validateParams: setCellFormat is validated with the closed accepted set',
      cell.validated && JSON.stringify(sorted(cell.accepted)) === JSON.stringify(expectedCell),
      'validated=' + cell.validated + ' accepted=' + cell.accepted.length);
    check('host __validateParams: setCellFormat reports an unknown key (and only it)',
      JSON.stringify(cell.unknown) === JSON.stringify(['bogusCellKey']),
      'unknown=' + JSON.stringify(cell.unknown));
    check('host __validateParams: setCellFormat declares the format container', JSON.stringify(cell.containers) === JSON.stringify(['format']), 'containers=' + JSON.stringify(cell.containers));

    const theme = await validate('setThemeColors', ['dark1', 'accent6', 'bogusThemeSlot']);
    check('host __validateParams: setThemeColors is validated with the closed accepted set',
      theme.validated && JSON.stringify(sorted(theme.accepted)) === JSON.stringify(expectedTheme),
      'validated=' + theme.validated + ' accepted=' + theme.accepted.length);
    check('host __validateParams: setThemeColors reports an unknown key (and only it)',
      JSON.stringify(theme.unknown) === JSON.stringify(['bogusThemeSlot']),
      'unknown=' + JSON.stringify(theme.unknown));

    // Real guard path: Invoke-WpsAction rejects before the dispatch switch. Unknown keys only, so the
    // action never reaches COM/WPS.
    const guarded = async (action, params, bogus) => {
      const res = await hostInvoke(action, params);
      const r = (res && res.result) || {};
      return { ok: r.success === true, error: String(r.error || ''), bogus };
    };
    const badCell = await guarded('setCellFormat', { range: 'A1', bogusCellKey: 1 }, 'bogusCellKey');
    check('host guard rejects an unknown setCellFormat key before dispatch (no WPS started)',
      badCell.ok === false && /unknown parameter/.test(badCell.error) && badCell.error.includes('bogusCellKey') && badCell.error.includes('accepted:'),
      badCell.error.replace(/\s+/g, ' ').slice(0, 140));
    const badTheme = await guarded('setThemeColors', { dark1: '#000000', bogusThemeSlot: '#ffffff' }, 'bogusThemeSlot');
    check('host guard rejects an unknown setThemeColors key before dispatch (no WPS started)',
      badTheme.ok === false && /unknown parameter/.test(badTheme.error) && badTheme.error.includes('bogusThemeSlot') && badTheme.error.includes('accepted:'),
      badTheme.error.replace(/\s+/g, ' ').slice(0, 140));
    // The guard must accept the closed-set keys themselves (otherwise the fix would be unusable);
    // this is checked on the key table, not by running a COM action: every declared closed key is
    // in the accepted list reported above.
    check('guard table accepts every declared closed-set key for both actions',
      [...cellFlat, 'range', 'format', 'sheet'].every((k) => cell.accepted.includes(k)) && [...themeSlots, 'presentationName'].every((k) => theme.accepted.includes(k)),
      'setCellFormat=' + expectedCell.length + ' setThemeColors=' + expectedTheme.length);
    return true;
  });
}

finish();
