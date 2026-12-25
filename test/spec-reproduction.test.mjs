// P1 acceptance (2026-12-22 slim topology): the generated model-facing surface must reproduce the
// live one and the operation topology must stay tied to reality on every axis.
//
// Single sources of truth this test pins down:
//   - schema / description / annotations: live tools/list (full) == spec/tool-definitions.json.
//     annotations come from topology.effect via annotationsFor(); the live list must match.
//   - topology: 310 operations <-> 310 live tools (one-to-one); each bridged tool's action equals the
//     action AST-extracted from its handler; every schema parameter is either sent to the bridge or
//     declared in localParams / containers; the unreadable-handler ledger is exactly proofread_basic.
//   - advertised: toolset.ts STANDARD_TOOLS + FACADE_TOOLS == spec/advertised.json == live standard list.
//   - compact descriptions: spec/advertised-descriptions.json == compactDescription(live full) ==
//     live standard tools/list (name + description, order and bytes).
//   - action keys: spec/action-keys.json (AST -> sent keys, passThrough -> live schema, closed-set
//     extras) is a subset of the host's accepted key table; no dynamic actions remain; untooled
//     bridge actions stay at the recorded 2; bridge-side aliases agree with the topology.
//   - coverage tiers (S4 ratchet, unchanged): bespoke may not shrink, matrixOk/matrixAny may not grow.
//
// Run: node test/spec-reproduction.test.mjs   (needs mcp/dist built)
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { analyseToolSource } from '../scripts/lib/tool-action-map.mjs';
import { computeCoverageTiers, TIER_LEDGER } from '../scripts/lib/coverage-tiers.mjs';

const require = createRequire(import.meta.url);
const { map: TOOL_MAP, unparsed: UNPARSED } = analyseToolSource();

const generated = JSON.parse(readFileSync('spec/tool-definitions.json', 'utf8'));
const advertisedGenerated = JSON.parse(readFileSync('spec/advertised.json', 'utf8'));
const actionKeysGenerated = JSON.parse(readFileSync('spec/action-keys.json', 'utf8'));
const descriptionsGenerated = JSON.parse(readFileSync('spec/advertised-descriptions.json', 'utf8'));

const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); }

/** Fetch live tools/list from a fresh server in the given toolset mode. Byte-safe framing. */
function listTools(mode) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, ['mcp/dist/index.js'], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, WPS_OFFICE_TOOLSET: mode } });
    let buf = Buffer.alloc(0);
    let settled = false;
    let nextId = 0;
    const pending = new Map();
    const timer = setTimeout(() => finish(new Error('timeout waiting for tools/list (' + mode + ')')), 30000);
    const send = (o) => child.stdin.write(JSON.stringify(o) + '\n');
    const req = (method, params) => new Promise((res, rej) => { const id = ++nextId; pending.set(id, { res, rej }); send({ jsonrpc: '2.0', id, method, params }); });
    function finish(error, value) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { child.kill(); } catch { /* already gone */ }
      if (error) rejectPromise(error); else resolvePromise(value);
    }
    child.stdout.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      let i;
      while ((i = buf.indexOf(0x0a)) >= 0) {
        const line = buf.subarray(0, i).toString('utf8').trim();
        buf = buf.subarray(i + 1);
        if (!line) continue;
        let m; try { m = JSON.parse(line); } catch { continue; }
        if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); p.res(m); }
      }
    });
    child.stderr.on('data', () => {});
    child.on('error', (e) => finish(new Error('failed to spawn MCP server: ' + e.message)));
    child.on('exit', (code, signal) => finish(new Error('MCP server exited before answering (code=' + code + ', signal=' + signal + ')')));
    (async () => {
      await req('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'spec-repro', version: '1' } });
      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      const res = await req('tools/list', {});
      const tools = res && res.result && Array.isArray(res.result.tools) ? res.result.tools : null;
      if (!tools) return finish(new Error('tools/list returned no tools array (' + mode + ')'));
      finish(null, tools);
    })().catch((e) => finish(e));
  });
}

const canon = (value) => {
  if (Array.isArray(value)) return value.map(canon);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = canon(value[key]);
    return out;
  }
  return value;
};
const bytesOf = (list) => list.reduce((n, t) => n + Buffer.byteLength(JSON.stringify(t), 'utf8'), 0);

const live = await listTools('full');
check('live surface is non-empty', live.length > 0, live.length + ' tools');
const liveStandard = await listTools('standard');
const liveByName = new Map(live.map((t) => [t.name, t]));

// ============================================================ 1. live full <-> tool-definitions
const generatedSorted = [...generated].sort((a, b) => a.name.localeCompare(b.name));
const liveSorted = [...live].sort((a, b) => a.name.localeCompare(b.name));

check('same tool count', generatedSorted.length === liveSorted.length, 'generated=' + generatedSorted.length + ' live=' + liveSorted.length);

const namesGenerated = generatedSorted.map((t) => t.name).join(',');
const namesLive = liveSorted.map((t) => t.name).join(',');
check('same tool names', namesGenerated === namesLive, namesGenerated === namesLive ? 'identical' : 'first difference at index ' + [...generatedSorted.keys()].find((i) => namesGenerated.split(',')[i] !== namesLive.split(',')[i]));

// 备注（2026-10-11）：这里曾经有一版"传输层坏点白名单"的归一化补丁。根因查清后已撤掉 ——
// 坏点来自**本文件 listFull() 旧的字符串式缓冲**（见那里的注释），服务器侧数据一直是干净的，
// 所以冻结判据保持**逐字节严格比对**，不做任何折叠。
const diff = [];
for (let i = 0; i < Math.min(generatedSorted.length, liveSorted.length); i++) {
  if (JSON.stringify(canon(generatedSorted[i])) !== JSON.stringify(canon(liveSorted[i]))) diff.push(generatedSorted[i].name);
}
check('every definition (name+description+schema+annotations) deep-equals the live one', diff.length === 0, diff.length ? diff.length + ' differ: ' + diff.slice(0, 6).join(', ') : 'all ' + generatedSorted.length + ' match');

const bytesGenerated = bytesOf(generatedSorted);
const bytesLive = bytesOf(liveSorted);
check('identical serialized byte length', bytesGenerated === bytesLive, 'generated=' + bytesGenerated + ' live=' + bytesLive);

// ============================================================ 2. topology <-> live <-> AST
const spec = require(resolve('mcp/dist/spec/operations.js'));
const aliases = require(resolve('mcp/dist/spec/aliases.js'));
const { annotationsFor } = require(resolve('mcp/dist/spec/annotations.js'));
const toolset = require(resolve('mcp/dist/server/toolset.js'));
const EFFECTS = new Set(['read', 'write', 'delete', 'lifecycle', 'export']);

const ops = spec.operations;
const opByName = new Map(ops.map((op) => [op.tool, op]));
const topologyTools = ops.map((op) => op.tool);
check('topology has one operation per live tool', ops.length === live.length && new Set(topologyTools).size === ops.length
  && live.every((t) => opByName.has(t.name)),
  'topology=' + ops.length + ' unique=' + new Set(topologyTools).size + ' live=' + live.length);
check('every effect is one of read/write/delete/lifecycle/export', ops.every((op) => EFFECTS.has(op.effect)),
  JSON.stringify(ops.reduce((m, op) => { m[op.effect] = (m[op.effect] || 0) + 1; return m; }, {})));
check('every bridge operation has an action; opaque builtins have none',
  ops.every((op) => (op.engine || 'bridge') !== 'bridge' || typeof op.action === 'string')
  && ops.filter((op) => op.engine === 'opaque').every((op) => op.action === null),
  ops.filter((op) => op.action === null).map((op) => op.tool.replace(/^wps_/, '') + ':' + (op.engine || 'bridge')).join(', '));

// The topology's action must be exactly what the handler drives (AST), in both directions:
//  - a bridged op whose AST action differs (or is missing) is drift;
//  - a topology-local op whose handler secretly calls a bridge action is drift too.
const astMismatch = [];
const localButBridged = [];
for (const op of ops) {
  const ast = TOOL_MAP.get(op.tool);
  if (op.action !== null) {
    if (!ast || ast.action !== op.action) astMismatch.push(op.tool + ': topology=' + op.action + ' AST=' + (ast ? ast.action : 'missing'));
  } else if (ast && ast.action) {
    localButBridged.push(op.tool + ' -> ' + ast.action);
  }
}
check('topology action equals the AST-extracted action for every bridged tool', astMismatch.length === 0, astMismatch.length ? astMismatch.slice(0, 6).join('; ') : ops.filter((op) => op.action !== null).length + ' bridged tools');
check('no topology-local tool secretly drives a bridge action', localButBridged.length === 0, localButBridged.join('; ') || 'none');

// Unreadable-handler ledger: only a pure local tool may be unreadable. This is a ratchet: it fails if
// the set changes (a new unreadable handler, or proofread_basic becoming bridged), forcing an update.
const UNPARSED_LEDGER = ['wps_word_proofread_basic'];
const unparsedTools = UNPARSED.map((u) => u.tool).sort();
const unparsedOk = JSON.stringify(unparsedTools) === JSON.stringify(UNPARSED_LEDGER)
  && UNPARSED.every((u) => u.action === null)
  && UNPARSED.every((u) => { const op = opByName.get(u.tool); return op && op.action === null; });
check('unreadable-handler ledger is exactly the one pure-local tool', unparsedOk, UNPARSED.length + ' unparsed: ' + UNPARSED.map((u) => u.tool).join(', '));

// annotations are derived from the effect, once, for both the spec and the runtime.
const annotationMismatch = [];
for (const op of ops) {
  // annotationsFor takes the tool name so generic dispatchers (wps_call / wps_batch /
  // wps_execute_method) can be marked destructive even though their topology effect is "write".
  const expectedAnnotations = annotationsFor(op.effect, op.tool);
  const def = generated.find((d) => d.name === op.tool);
  if (!def || JSON.stringify(def.annotations) !== JSON.stringify(expectedAnnotations)) annotationMismatch.push(op.tool);
  const liveTool = liveByName.get(op.tool);
  if (!liveTool || JSON.stringify(liveTool.annotations) !== JSON.stringify(expectedAnnotations)) annotationMismatch.push(op.tool + '(live)');
}
check('annotations equal annotationsFor(topology effect) in spec and live', annotationMismatch.length === 0, annotationMismatch.slice(0, 6).join(', ') || ops.length + ' tools');

// Every schema parameter must be accounted for: sent to the bridge, declared local to the handler,
// or a container whose properties the bridge flattens. Pass-through handlers forward all non-local
// schema keys by definition. (AST keys that are not schema names are legitimate handler renames such
// as find->findText; they still have to be accepted by the host, checked via action-keys below.)
const coverageMissing = [];
const localMismatch = [];
let sentCount = 0;
let localCount = 0;
let containerCount = 0;
for (const op of ops) {
  const props = Object.keys(((liveByName.get(op.tool) || {}).inputSchema || {}).properties || {});
  const local = new Set(op.localParams || []);
  const containers = new Set(op.containers || []);
  const aliasesOfOp = op.aliases || {};
  for (const k of local) { if (!props.includes(k)) localMismatch.push(op.tool + ': localParam ' + k + ' is not a schema property'); }
  for (const k of containers) { if (!props.includes(k)) localMismatch.push(op.tool + ': container ' + k + ' is not a schema property'); }
  for (const k of local) { if (containers.has(k)) localMismatch.push(op.tool + ': ' + k + ' is both local and container'); }
  if (op.action === null) continue;
  const ast = TOOL_MAP.get(op.tool);
  if (!ast) { coverageMissing.push(op.tool + ': no AST entry'); continue; }
  if (op.sentKeys && !Array.isArray(op.sentKeys)) localMismatch.push(op.tool + ': sentKeys is not an array');
  let sent;
  if (op.sentKeys) sent = new Set(op.sentKeys.map((k) => aliasesOfOp[k] || k));
  else if (ast.passThrough) sent = new Set(props.filter((p) => !local.has(p)));
  else {
    sent = new Set(ast.keys.map((k) => aliasesOfOp[k] || k));
    if (!op.sentKeys) {
      for (const p of local) if (ast.keys.includes(p)) localMismatch.push(op.tool + ': localParam ' + p + ' is still sent by the handler');
    }
  }
  for (const p of props) {
    const accounted = sent.has(p) || local.has(p) || containers.has(p) || Object.prototype.hasOwnProperty.call(aliasesOfOp, p);
    if (accounted) continue;
    coverageMissing.push(op.tool + '.' + p);
  }
  sentCount += sent.size;
  localCount += local.size;
  containerCount += containers.size;
}
check('every schema parameter is sent to the bridge or declared local/container', coverageMissing.length === 0, coverageMissing.length ? coverageMissing.slice(0, 8).join(', ') : sentCount + ' sent keys, ' + localCount + ' local params, ' + containerCount + ' containers across ' + ops.filter((op) => op.action !== null).length + ' bridged tools');
check('localParams/containers/sentKeys are consistent with the schema and the AST', localMismatch.length === 0, localMismatch.slice(0, 6).join('; ') || 'none');

// ============================================================ 3. advertised + compact descriptions
const advertisedLive = [...toolset.STANDARD_TOOLS, ...toolset.FACADE_TOOLS].sort();
check('advertised set is reproduced', advertisedGenerated.join(',') === advertisedLive.join(','), 'generated=' + advertisedGenerated.length + ' live=' + advertisedLive.length);
const standardNames = liveStandard.map((t) => t.name).sort();
check('live standard tools/list carries exactly the advertised set', standardNames.join(',') === advertisedLive.join(','), 'live standard=' + standardNames.length);

const liveStandardPayload = liveStandard.map((t) => ({ name: t.name, description: t.description }));
check('compact description snapshot matches live standard tools/list (names, order, descriptions)',
  JSON.stringify(descriptionsGenerated) === JSON.stringify(liveStandardPayload),
  'snapshot=' + descriptionsGenerated.length + ' live=' + liveStandardPayload.length + ' bytes=' + Buffer.byteLength(JSON.stringify(liveStandardPayload), 'utf8'));
check('compact snapshot has one entry per advertised tool', descriptionsGenerated.length === advertisedGenerated.length
  && descriptionsGenerated.map((d) => d.name).sort().join(',') === advertisedLive.join(','),
  descriptionsGenerated.length + ' entries');
// And it really is compactDescription(live full): re-deriving it from the full catalog must match.
const compact = toolset.compactDescription;
const standardSet = new Set(standardNames);
const rederived = live.filter((t) => standardSet.has(t.name)).map((t) => ({ name: t.name, description: compact(t.description) }));
check('snapshot equals compactDescription(live full catalog)', JSON.stringify(rederived) === JSON.stringify(descriptionsGenerated), 'rederived=' + rederived.length);

// ============================================================ 4. action keys <-> host key table
const host = readFileSync('host/wps-actions.ps1', 'utf8');
const keysStart = host.indexOf('$script:ActionParamKeys');
const keysSeg = host.slice(keysStart, host.indexOf('$script:ActionParamAliases', keysStart));
const hostKeys = new Map();
for (const m of keysSeg.matchAll(/^\s*'([A-Za-z][A-Za-z0-9_]*)'\s*=\s*@\(([^)]*)\)/gm)) {
  hostKeys.set(m[1], [...m[2].matchAll(/'([^']+)'/g)].map((x) => x[1]));
}

// The two formerly-dynamic actions are now closed key tables declared in aliases.ts. Nothing may be
// left dynamic: an undeclared dynamic action makes build-host-actions.ps1 fail, and this ledger is
// empty on purpose.
const dynamicActions = Object.keys(aliases.dynamicParamActions || {});
const closedActions = Object.keys(aliases.extraActionKeys || {}).sort();
check('no dynamic-key actions remain', dynamicActions.length === 0, dynamicActions.length ? dynamicActions.join(', ') : 'dynamic=0');
check('closed-set key tables cover setCellFormat + setThemeColors', closedActions.join(',') === 'setCellFormat,setThemeColors', closedActions.join(', '));
// Closed sets are exactly the accepted sets (minus helper-provided keys for setThemeColors):
// setCellFormat must accept its 15 keys and nothing else; setThemeColors its 12 slots + presentationName.
const setEq = (a, b) => [...a].sort().join(',') === [...b].sort().join(',');
const cellExpected = [...new Set([...actionKeysGenerated.setCellFormat, ...aliases.extraActionKeys.setCellFormat])].sort();
check('setCellFormat accepted keys are a closed set (AST keys + 12 flat format keys)', setEq(hostKeys.get('setCellFormat') || [], cellExpected), (hostKeys.get('setCellFormat') || []).length + ' host keys: ' + (hostKeys.get('setCellFormat') || []).join(','));
const themeExtra = new Set(aliases.extraActionKeys.setThemeColors);
const themeAccepted = hostKeys.get('setThemeColors') || [];
check('setThemeColors accepted keys = 12 closed slots + helper-provided presentationName',
  [...themeExtra].every((k) => themeAccepted.includes(k)) && themeAccepted.every((k) => themeExtra.has(k) || k === 'presentationName') && themeAccepted.includes('presentationName'),
  themeAccepted.length + ' host keys');

const keyMismatch = [];
const noTable = [];
const readButNotSent = [];
for (const [action, keys] of Object.entries(actionKeysGenerated)) {
  const accepted = hostKeys.get(action);
  if (!accepted) { noTable.push(action); continue; }
  for (const key of keys) if (!accepted.includes(key)) keyMismatch.push(action + '.' + key);
}
for (const [action, keys] of hostKeys) {
  const sent = actionKeysGenerated[action] || [];
  for (const key of keys) if (!sent.includes(key)) readButNotSent.push(action + '.' + key);
}
check('action-keys covers exactly the actions the topology drives',
  Object.keys(actionKeysGenerated).sort().join(',') === [...new Set(ops.filter((op) => op.action).map((op) => op.action))].sort().join(','),
  Object.keys(actionKeysGenerated).length + ' actions');
check('every generated action exists in the host key table', noTable.length === 0, noTable.length ? noTable.join(', ') : Object.keys(actionKeysGenerated).length + ' actions, 0 exceptions');
check('every key in action-keys is accepted by the host (no sent-but-ignored key)', keyMismatch.length === 0, keyMismatch.length ? keyMismatch.slice(0, 8).join(', ') : Object.values(actionKeysGenerated).reduce((n, k) => n + k.length, 0) + ' keys');
check('every action-keys key is produced by an AST/passThrough/extra source', (() => {
  // Spot-check the derivation for the two closed-set actions and the passThrough handlers:
  // for each action, at least one tool's AST sent keys (or passThrough schema) is represented.
  const bad = [];
  for (const op of ops) {
    if (!op.action) continue;
    const ast = TOOL_MAP.get(op.tool);
    const keys = actionKeysGenerated[op.action] || [];
    const props = Object.keys(((liveByName.get(op.tool) || {}).inputSchema || {}).properties || {});
    const local = new Set(op.localParams || []);
    const srcKeys = op.sentKeys ? op.sentKeys : ast.passThrough ? props.filter((p) => !local.has(p)) : ast.keys;
    for (const k of srcKeys) {
      const bridgeKey = (op.aliases && op.aliases[k]) || k;
      if (!keys.includes(bridgeKey)) bad.push(op.tool + '.' + k + ' -> ' + op.action + '.' + bridgeKey);
    }
  }
  return bad.length === 0 ? true : bad.slice(0, 4).join('; ');
})());

const specActions = new Set(Object.keys(actionKeysGenerated));
const untooled = [...hostKeys.keys()].filter((a) => !specActions.has(a));
// P2 backlog of bridge actions with no tool: getActivePresentation / getActiveWorkbook are already
// covered behaviourally by the open* list tools' active flag (FIXES 80). Ratchet, not a target of 0.
const UNTOOLED_ACTIONS = 2;
check('untooled-action backlog did not grow (P2 target: down to 0)', untooled.length <= UNTOOLED_ACTIONS, untooled.length + ' of ' + UNTOOLED_ACTIONS + ' recorded: ' + untooled.join(', '));

// ============================================================ 5. bridge-side aliases <-> topology
// Declared bridge-side aliases must agree with the topology, and as a ledger of compatibility
// spellings they may only rename public names the handlers actually send (legacy-only spellings are
// reported, not failed: they are kept on purpose for callers of the raw bridge).
const { paramAliases } = aliases;
const missingDeclared = [];
let passedThrough = 0;
let legacyOnly = 0;
const sentToAction = new Set();
for (const op of ops) {
  if (!op.action) continue;
  const ast = TOOL_MAP.get(op.tool);
  if (!ast) continue;
  const publicKeys = ast.passThrough
    ? Object.keys(((liveByName.get(op.tool) || {}).inputSchema || {}).properties || {})
    : ast.keys;
  for (const key of publicKeys) {
    sentToAction.add(op.action + '.' + key);
    const declared = paramAliases[op.action] || {};
    if (declared[key]) passedThrough++;
  }
}
for (const op of ops) {
  if (!op.action || !op.aliases) continue;
  const declared = paramAliases[op.action] || {};
  for (const [name, bridgeKey] of Object.entries(op.aliases)) {
    if (declared[name] !== bridgeKey) missingDeclared.push(op.action + '.' + name + ' (bridge declares ' + JSON.stringify(declared[name]) + ', needs ' + bridgeKey + ')');
  }
}
for (const [action, map] of Object.entries(paramAliases)) {
  for (const name of Object.keys(map)) if (!sentToAction.has(action + '.' + name)) legacyOnly++;
}
check('every topology alias is declared on the bridge side', missingDeclared.length === 0, missingDeclared.length ? missingDeclared.slice(0, 5).join(', ') : passedThrough + ' pass-through rename(s) in use, ' + legacyOnly + ' legacy compatibility spelling(s) declared');

// ============================================================ 6. coverage tiers (S4 ratchet)
const tiers = computeCoverageTiers();
check('every registered tool is driven by a test or the e2e run', tiers.notDriven.length === 0, tiers.notDriven.length ? tiers.notDriven.slice(0, 6).join(', ') : tiers.registered.length + ' driven');
check('bespoke coverage did not shrink (S4 ratchet)', tiers.bespoke.length >= TIER_LEDGER.bespoke, tiers.bespoke.length + ' tools have a non-matrix test (ratchet ' + TIER_LEDGER.bespoke + ')');
check('the "ok-only" middle tier only shrinks (S4 ratchet)', tiers.matrixOk.length <= TIER_LEDGER.matrixOk, tiers.matrixOk.length + ' tools are only exercised by a matrix "ok" row (ratchet ' + TIER_LEDGER.matrixOk + ')');
check('the weakest tier only shrinks (S4 ratchet)', tiers.matrixAny.length <= TIER_LEDGER.matrixAny, tiers.matrixAny.length + ' tools are only exercised by a matrix "any" row (ratchet ' + TIER_LEDGER.matrixAny + ')');

console.log('');
console.log('--- informational: keys the bridge accepts that no tool sends: ' + readButNotSent.length + ' (' + readButNotSent.slice(0, 12).join(', ') + (readButNotSent.length > 12 ? ', …' : '') + ')');
const failed = results.filter((r) => !r.ok).length;
console.log(failed === 0 ? 'SPEC REPRODUCTION OK (' + results.length + ')' : 'SPEC REPRODUCTION FAILED (' + failed + '/' + results.length + ')');
process.exit(failed === 0 ? 0 : 1);
