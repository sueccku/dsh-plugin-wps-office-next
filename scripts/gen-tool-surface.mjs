// Generate the model-facing tool surface artifacts from their single sources of truth.
//
// 2026-12-22（设计评审第 2 项后的单一事实源分工）:
//   - schema / description / required / enum：唯一真源 = TS ToolDefinition（`mcp/src/tools/**` + 内置 5 个
//     工具在 `mcp/src/server/mcp-server.ts`）。这里启动编译后的 `mcp/dist/index.js`（full 档）取 live
//     `tools/list`，原样写进 `spec/tool-definitions.json`，不再从 operations 的 summary/params 拼。
//   - advertised（广告集）：唯一真源 = `mcp/src/server/toolset.ts` 的 STANDARD_TOOLS + FACADE_TOOLS，
//     从编译后的 `mcp/dist/server/toolset.js` 推导，不再存 operations.advertised。
//   - action-keys（每个桥 action 实际被发送/接受的键）：由 `scripts/lib/tool-action-map.mjs` 用
//     TypeScript AST 从 handler 源码抽取（`executeMethod/invokeAction` 第一参 action、第二参对象键，
//     含条件表达式并集、局部变量后续赋值、`args`/`params` 直传）；直传（passThrough）用 live schema
//     的参数名（减去 topology.localParams）；topology.sentKeys 是唯一显式覆盖通道。
//   - advertised-descriptions：用 `compactDescription` 生成 standard 档真实模型可见的 name+description
//     快照；`test/spec-reproduction.test.mjs` 拿它与 live standard `tools/list` 逐项对账。
//   - annotations：由 topology.effect 经 `annotationsFor()` 推导，写进 tool-definitions；运行时
//     tools/list 用同一函数，生成器会校验 live 的 annotations 与 effect 一致（漂移即失败）。
//   - topology（operations.ts）：只保留 tool/action/app/effect/engine/localParams/containers/aliases/sentKeys。
//
// 生成顺序（gates）：tsc → gen-tool-surface → build-host-actions → …；本脚本**不读** host/wps-actions.ps1，
// 也不依赖 build-host 的产物。它会写出 `spec/param-extra-keys.json`（来自 aliases.ts 的 extraActionKeys），
// build-host-actions.ps1 读它来生成 setCellFormat / setThemeColors 的闭集键表。
//
// Run: node scripts/gen-tool-surface.mjs
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { analyseToolSource } from './lib/tool-action-map.mjs';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
const EFFECTS = new Set(['read', 'write', 'delete', 'lifecycle', 'export']);

function fail(message) {
  console.error('gen-tool-surface: ' + message);
  process.exit(1);
}

function loadDist(rel) {
  try {
    return require(resolve(ROOT, rel));
  } catch (error) {
    fail('cannot load ' + rel + ' (run `tsc` in mcp/ first): ' + (error && error.message ? error.message : error));
  }
}

const { operations } = loadDist('mcp/dist/spec/operations.js');
const { paramAliases, paramContainers, dynamicParamActions, extraActionKeys } = loadDist('mcp/dist/spec/aliases.js');
const { helperKeys } = loadDist('mcp/dist/spec/bridge-helpers.js');
const { annotationsFor } = loadDist('mcp/dist/spec/annotations.js');
const toolset = loadDist('mcp/dist/server/toolset.js');
const { selectTools, compactDescription } = toolset;

/** Fetch live `tools/list` from a freshly spawned server in the requested toolset mode (byte-safe framing). */
function listLiveTools(mode) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, ['mcp/dist/index.js'], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      env: { ...process.env, WPS_OFFICE_TOOLSET: mode },
    });
    let buf = Buffer.alloc(0);
    let settled = false;
    let nextId = 0;
    const pending = new Map();
    const timer = setTimeout(() => finish(new Error('timeout waiting for live tools/list (' + mode + ')')), 30000);
    const send = (o) => child.stdin.write(JSON.stringify(o) + '\n');
    const req = (method, params) => new Promise((res, rej) => {
      const id = ++nextId;
      pending.set(id, { res, rej });
      send({ jsonrpc: '2.0', id, method, params });
    });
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
        let msg; try { msg = JSON.parse(line); } catch { continue; }
        if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); p.res(msg); }
      }
    });
    child.stderr.on('data', () => {});
    child.on('error', (e) => finish(new Error('failed to spawn MCP server: ' + e.message)));
    child.on('exit', (code, signal) => {
      for (const p of pending.values()) p.rej(new Error('MCP server exited (code=' + code + ', signal=' + signal + ')'));
      finish(new Error('MCP server exited before answering (code=' + code + ', signal=' + signal + ')'));
    });
    (async () => {
      await req('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'gen-tool-surface', version: '1' } });
      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      const res = await req('tools/list', {});
      const tools = res && res.result && Array.isArray(res.result.tools) ? res.result.tools : null;
      if (!tools) return finish(new Error('tools/list returned no tools array (' + mode + ')'));
      finish(null, tools);
    })().catch((e) => finish(e));
  });
}

const live = await listLiveTools('full');
const liveByName = new Map();
for (const t of live) {
  if (liveByName.has(t.name)) fail('live tools/list returned duplicate tool ' + t.name);
  liveByName.set(t.name, t);
}

// ---------------------------------------------------------------- topology ↔ live ↔ AST
if (live.length !== operations.length) {
  fail('topology/live tool count differs: operations=' + operations.length + ' live=' + live.length);
}
const opByName = new Map();
for (const op of operations) {
  if (!op || typeof op.tool !== 'string') fail('operation without a tool name');
  if (opByName.has(op.tool)) fail('duplicate operation for ' + op.tool);
  opByName.set(op.tool, op);
  if (!liveByName.has(op.tool)) fail('operation ' + op.tool + ' is not in the live tools/list');
  if (!EFFECTS.has(op.effect)) fail('invalid effect for ' + op.tool + ': ' + JSON.stringify(op.effect));
  const engine = op.engine || 'bridge';
  if (engine === 'bridge' && !op.action) fail('bridge operation without action: ' + op.tool);
  if (engine === 'opaque' && op.action) fail('opaque operation with a bridge action: ' + op.tool);
}
const missingFromOps = live.filter((t) => !opByName.has(t.name)).map((t) => t.name);
if (missingFromOps.length) fail('live tools missing from the topology: ' + missingFromOps.join(', '));

const { map: AST, unparsed } = analyseToolSource();
for (const u of unparsed) {
  const op = opByName.get(u.tool);
  if (u.action) fail('bridge handler not statically readable: ' + u.tool + ' -> ' + u.action + ' (' + u.reason + ')');
  if (!op) fail('unparsed tool is not in the topology: ' + u.tool);
  if (op.action !== null) fail('topology.action=' + op.action + ' but AST cannot read the handler of ' + u.tool + ' (' + u.reason + ')');
}

// Also catch the other direction: a tool the topology calls local must not secretly drive a bridge action.
for (const op of operations) {
  const ast = AST.get(op.tool);
  if (op.action === null) {
    if (ast && ast.action) fail('topology.action is null but the handler of ' + op.tool + ' drives bridge action ' + ast.action);
    continue;
  }
  if (!ast) fail('no AST entry for bridge tool ' + op.tool + ' (handler unreadable; add it or the topology is stale)');
  if (ast.action !== op.action) fail('AST action mismatch for ' + op.tool + ': topology=' + op.action + ' AST=' + ast.action);
}

// ---------------------------------------------------------------- definitions (live wins, verbatim)
const schemaPropsOf = (toolName) => Object.keys((liveByName.get(toolName).inputSchema || {}).properties || {});
const definitions = [];
for (const op of operations) {
  const liveTool = liveByName.get(op.tool);
  const expectedAnnotations = annotationsFor(op.effect, op.tool);
  if (!liveTool.annotations) fail('live tools/list has no annotations for ' + op.tool + ' (runtime tools/list must emit annotationsFor(effect))');
  if (JSON.stringify(liveTool.annotations) !== JSON.stringify(expectedAnnotations)) {
    fail('annotations drift for ' + op.tool + ': live=' + JSON.stringify(liveTool.annotations) + ' expected=' + JSON.stringify(expectedAnnotations));
  }
  const extra = Object.keys(liveTool).filter((k) => !['name', 'description', 'inputSchema', 'annotations'].includes(k));
  if (extra.length) fail('live tool ' + op.tool + ' carries fields the generator does not model: ' + extra.join(', '));
  // Key order mirrors the runtime tools/list payload (name, description, inputSchema, annotations): the
  // byte-length acceptance check compares serialized lengths, so the order is part of the contract.
  definitions.push({
    name: liveTool.name,
    description: liveTool.description,
    inputSchema: liveTool.inputSchema,
    annotations: expectedAnnotations,
  });
}

// ---------------------------------------------------------------- action keys (AST -> sent keys)
const extra = {};
for (const [action, keys] of Object.entries(extraActionKeys || {})) {
  if (!Array.isArray(keys) || keys.length === 0) fail('extraActionKeys.' + action + ' must be a non-empty string array');
  if (Object.prototype.hasOwnProperty.call(dynamicParamActions || {}, action)) fail('action ' + action + ' is declared both as extra keys (closed set) and dynamic');
  extra[action] = [...new Set(keys)].sort();
}
for (const [action, keys] of Object.entries(extra)) {
  const users = operations.filter((op) => op.action === action);
  if (!users.length) fail('extraActionKeys declares ' + action + ' but no tool drives that action');
  const known = new Set(users.flatMap((op) => schemaPropsOf(op.tool)));
  const unknown = keys.filter((k) => !known.has(k));
  if (unknown.length) fail('extraActionKeys.' + action + ' has keys not declared by any tool schema: ' + unknown.join(', '));
}

const actionKeys = {};
const declaredAliases = new Map(); // action -> { publicName: bridgeKey }
for (const op of operations) {
  if (!op.action) continue;
  const ast = AST.get(op.tool);
  const props = schemaPropsOf(op.tool);
  const local = new Set(op.localParams || []);
  const containers = new Set(op.containers || []);
  const aliases = op.aliases || {};
  for (const k of local) if (!props.includes(k)) fail(op.tool + ': localParams entry ' + k + ' is not a schema property');
  for (const k of containers) if (!props.includes(k)) fail(op.tool + ': containers entry ' + k + ' is not a schema property');
  for (const k of local) if (containers.has(k)) fail(op.tool + ': ' + k + ' is both a localParam and a container');

  let sent;
  if (op.sentKeys) {
    if (!Array.isArray(op.sentKeys)) fail(op.tool + ': sentKeys must be an array');
    sent = op.sentKeys.map((k) => aliases[k] || k);
  } else if (ast.passThrough) {
    // The handler forwards the caller's args object unchanged: the live schema is the key list.
    sent = props.filter((p) => !local.has(p));
  } else {
    sent = ast.keys.map((k) => aliases[k] || k);
  }
  // A declared alias maps a public name onto the bridge key it lands on; the bridge-side table must agree.
  for (const [publicName, bridgeKey] of Object.entries(aliases)) {
    if (!declaredAliases.has(op.action)) declaredAliases.set(op.action, {});
    const prev = declaredAliases.get(op.action)[publicName];
    if (prev && prev !== bridgeKey) fail(op.action + ': conflicting alias for ' + publicName + ' (' + prev + ' vs ' + bridgeKey + ')');
    declaredAliases.get(op.action)[publicName] = bridgeKey;
    const declared = (paramAliases[op.action] || {})[publicName];
    if (declared !== bridgeKey) fail(op.tool + ': alias ' + publicName + '->' + bridgeKey + ' is not declared on the bridge side (paramAliases.' + op.action + '.' + publicName + '=' + JSON.stringify(declared) + ')');
  }
  if (!op.sentKeys) {
    // Every schema parameter must reach the bridge, be consumed locally, or be a flattened container.
    const accounted = new Set([...sent, ...local, ...containers, ...Object.keys(aliases)]);
    const unaccounted = props.filter((p) => !accounted.has(p));
    if (unaccounted.length) fail(op.tool + ': schema parameters neither sent to the bridge nor declared local/container: ' + unaccounted.join(', '));
    if (!ast.passThrough) {
      // A declared local parameter must really be dropped by the handler (otherwise it is a silent rename).
      const conflicting = [...local].filter((p) => ast.keys.includes(p));
      if (conflicting.length) fail(op.tool + ': localParams still sent to the bridge as-is: ' + conflicting.join(', '));
    }
  }

  const keys = new Set(actionKeys[op.action] || []);
  for (const k of sent) keys.add(k);
  for (const c of containers) keys.add(c);
  for (const k of extra[op.action] || []) keys.add(k);
  actionKeys[op.action] = [...keys].sort();
}
for (const [action, aliasMap] of declaredAliases) {
  const bridge = paramAliases[action] || {};
  for (const [publicName, bridgeKey] of Object.entries(aliasMap)) {
    if (bridge[publicName] !== bridgeKey) fail('bridge alias mismatch for ' + action + '.' + publicName);
  }
}
for (const action of Object.keys(actionKeys)) actionKeys[action] = [...new Set(actionKeys[action])].sort();

// ---------------------------------------------------------------- advertised surface + compact snapshot
const advertised = [...new Set([...toolset.STANDARD_TOOLS, ...toolset.FACADE_TOOLS])].sort();
const advertisedNotLive = advertised.filter((n) => !liveByName.has(n));
if (advertisedNotLive.length) fail('advertised set names tools that are not live: ' + advertisedNotLive.join(', '));
const fullForSelect = live.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema }));
const standardSelected = selectTools('standard', fullForSelect);
const advertisedDescriptions = standardSelected.map((t) => ({ name: t.name, description: compactDescription(t.description) }));
const snapshotNames = advertisedDescriptions.map((t) => t.name).sort();
if (snapshotNames.join(',') !== advertised.join(',')) {
  fail('toolset-derived advertised set differs from selectTools(standard): advertised=' + advertised.length + ' selected=' + snapshotNames.length);
}

// ---------------------------------------------------------------- signatures (live schema + topology effect)
const signatures = operations.map((op) => {
  const schema = liveByName.get(op.tool).inputSchema || {};
  const required = new Set(Array.isArray(schema.required) ? schema.required : []);
  const parts = Object.keys(schema.properties || {}).map((name) => name + (required.has(name) ? '*' : '?'));
  return { tool: op.tool, signature: op.tool.replace(/^wps_/, '') + '(' + parts.join(', ') + ')', effect: op.effect };
});

// Bridge actions whose bridge tools are ALL read-only. The resident host uses this list to make
// read actions use Get-WpsAppRegistered (never start a new WPS process, never write ownership).
const actionEffects = new Map();
for (const op of operations) {
  if (!op.action || op.engine === 'local' || op.engine === 'opaque') continue;
  if (!actionEffects.has(op.action)) actionEffects.set(op.action, new Set());
  actionEffects.get(op.action).add(op.effect);
}
const readOnlyActions = [...actionEffects]
  .filter(([, effects]) => effects.size > 0 && [...effects].every((effect) => effect === 'read'))
  .map(([action]) => action)
  .sort((a, b) => a.localeCompare(b));

// ---------------------------------------------------------------- write artifacts
mkdirSync('spec', { recursive: true });
const write = (name, value) => {
  const text = JSON.stringify(value, null, 1) + '\n';
  writeFileSync('spec/' + name, text, 'utf8');
  console.log('  spec/' + name + '  (' + Buffer.byteLength(text, 'utf8') + ' bytes)');
};
console.log('generated from ' + operations.length + ' operations / ' + live.length + ' live tools:');
write('tool-definitions.json', definitions);
write('action-keys.json', actionKeys);
write('advertised.json', advertised);
write('advertised-descriptions.json', advertisedDescriptions);
write('signatures.json', signatures);
write('read-actions.json', readOnlyActions);
// consumed by scripts/build-host-actions.ps1 (Windows PowerShell 5.1 has ConvertFrom-Json)
write('param-aliases.json', paramAliases);
write('param-containers.json', paramContainers);
write('param-helpers.json', helperKeys);
write('param-dynamic.json', dynamicParamActions);
write('param-extra-keys.json', extra);

const totalKeys = Object.values(actionKeys).reduce((n, keys) => n + keys.length, 0);
const passThrough = [...AST.values()].filter((i) => i.passThrough).length;
const aliased = operations.filter((op) => op.aliases && Object.keys(op.aliases).length).length;
const contained = operations.filter((op) => op.containers && op.containers.length).length;
const locals = operations.filter((op) => op.localParams && op.localParams.length).length;
console.log('');
console.log('tools=' + live.length + ' definitions=' + definitions.length + ' signatures=' + signatures.length);
console.log('action-keys: actions=' + Object.keys(actionKeys).length + ' keys=' + totalKeys + ' passThrough handlers=' + passThrough);
console.log('topology: aliases=' + aliased + ' containers=' + contained + ' toolsWithLocalParams=' + locals + ' sentKeysOverrides=' + operations.filter((op) => op.sentKeys).length);
console.log('dynamic actions=' + Object.keys(dynamicParamActions).length + ' ; closed-set extra-key actions=' + Object.keys(extra).length + ' (' + Object.entries(extra).map(([a, k]) => a + ':' + k.length).join(', ') + ')');
console.log('advertised=' + advertised.length + ' compact descriptions=' + advertisedDescriptions.length + ' (' + Buffer.byteLength(JSON.stringify(advertisedDescriptions), 'utf8') + ' bytes)');
console.log('unparsed=' + unparsed.length + (unparsed.length ? ' (' + unparsed.map((u) => u.tool).join(', ') + ')' : ''));
