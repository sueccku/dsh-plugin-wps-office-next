// Bootstrap / re-draft the slim operation topology (operations.ts). **Not part of any gate.**
//
// 2026-12-22（设计评审第 2 项）：operations.ts 已瘦身为拓扑（tool/action/app/effect/engine/localParams/
// containers/aliases/sentKeys）。schema/description 的唯一真源是 TS ToolDefinition，不再从旧 spec 或
// tools/list 复制进 operations。本脚本只用于「从零起草」或「新增一批工具后补条目」：
//   - 输入：live tools/list（full）、`mcp/src/tools/**` 的 AST（action / 发送键 / passThrough）、
//           `mcp/dist/spec/aliases.js` 的 paramAliases/paramContainers/extraActionKeys；
//           `mcp/dist/spec/operations.js`（若已编译）里**已有的策展字段**（effect/engine/localParams/
//           containers/aliases/sentKeys）会被保留，避免重跑把人工审计结果冲掉；
//   - 输出：`mcp/src/spec/operations.ts`（瘦身拓扑；绝不写旧格式 summary/params/required/advertised）。
// 新工具的 effect 用下面的启发式给出草稿值，**必须人工复核**后再提交；门禁（spec-reproduction /
// contract-drift）会校验拓扑与 live、AST 的一致性。
//
// Run: node scripts/extract-spec.mjs        (需要先 tsc 过 mcp/；会覆盖 mcp/src/spec/operations.ts，先看 diff)
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { analyseToolSource } from './lib/tool-action-map.mjs';

const require = createRequire(import.meta.url);
const LIMIT = process.argv.includes('--limit') ? Number(process.argv[process.argv.indexOf('--limit') + 1]) : 0;

function listFull() {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, ['mcp/dist/index.js'], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, WPS_OFFICE_TOOLSET: 'full' } });
    let buf = Buffer.alloc(0);
    let settled = false;
    let nextId = 0;
    const pending = new Map();
    const timer = setTimeout(() => finish(new Error('timeout waiting for live tools/list')), 30000);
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
      await req('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'extract-spec', version: '1' } });
      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      const res = await req('tools/list', {});
      finish(null, (res && res.result && res.result.tools) || []);
    })().catch((e) => finish(e));
  });
}

// Fallbacks only; an existing topology entry's curated effect always wins.
const EFFECT_FIXES = {
  wps_word_proofread_basic: 'read',
  wps_ppt_export_notes: 'export',
  wps_ppt_embed_fonts: 'export',
  wps_ppt_export_pdf: 'export',
  wps_excel_reset_page_breaks: 'delete',
  wps_excel_unlist_list_object: 'delete',
  wps_excel_add_list_row: 'write',
  wps_excel_resize_list_object: 'write',
  wps_excel_set_list_object_totals: 'write',
  wps_excel_update_list_object: 'write',
  wps_excel_find_replace: 'write',
  wps_word_find_replace: 'write',
  wps_excel_generate_formula: 'read',
  wps_common_ping: 'read',
  wps_common_wire_check: 'read',
  wps_help: 'read',
  wps_excel_get_open_workbooks: 'read',
  wps_ppt_get_open_presentations: 'read',
  wps_word_get_open_documents: 'read',
};
const BUILTIN_OPAQUE = new Set(['wps_batch', 'wps_call', 'wps_execute_method', 'wps_help', 'wps_status']);

function appOf(name) {
  const m = /^wps_(excel|word|ppt|common|convert)_/.exec(name);
  if (m) return m[1] === 'convert' ? 'common' : m[1];
  return 'common';
}
/** Bootstrap heuristic only (draft quality); curated entries keep their audited effect. */
function effectHeuristic(name) {
  if (EFFECT_FIXES[name]) return EFFECT_FIXES[name];
  if (/_(delete|remove|clear|unmerge|unlist|reset_page_breaks)/.test(name)) return 'delete';
  if (/_(export|embed_fonts|save_as)/.test(name)) return 'export';
  if (/_(close|open|create|save|switch|convert)/.test(name)) return 'lifecycle';
  if (/_(get|read|list|find_in|find_ppt|info|status|count|diagnose|evaluate)/.test(name)) return 'read';
  return 'write';
}

// Existing curated topology (optional): preserved so a re-draft never silently loses audit results.
let existing = new Map();
try {
  const mod = require(resolve('mcp/dist/spec/operations.js'));
  for (const op of mod.operations || []) existing.set(op.tool, op);
} catch { /* first bootstrap: no compiled topology yet */ }
let aliasesMod = {};
try { aliasesMod = require(resolve('mcp/dist/spec/aliases.js')); } catch { /* defaults below */ }
const paramContainers = aliasesMod.paramContainers || {};
const paramAliases = aliasesMod.paramAliases || {};

const { map: AST, unparsed } = analyseToolSource();
const tools = await listFull();
tools.sort((a, b) => (appOf(a.name) + a.name).localeCompare(appOf(b.name) + b.name));
const used = LIMIT ? tools.slice(0, LIMIT) : tools;
const stats = { tools: tools.length, emitted: used.length, carried: 0, drafted: 0, unmapped: [], unparsed: unparsed.map((u) => u.tool) };

const q = (s) => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
const arr = (list) => '[' + list.map(q).join(', ') + ']';
const lines = [];
for (const tool of used) {
  const name = tool.name;
  const ast = AST.get(name);
  const prev = existing.get(name);
  if (prev) stats.carried++; else stats.drafted++;
  const action = ast ? ast.action : null;
  if (!action) stats.unmapped.push(name);
  const schemaProps = Object.keys((tool.inputSchema || {}).properties || {});
  let engine;
  let localParams = [];
  let containers = [];
  let aliases;
  let sentKeys;
  if (prev && prev.action === action) {
    engine = prev.engine;
    localParams = prev.localParams || [];
    containers = prev.containers || [];
    aliases = prev.aliases;
    sentKeys = prev.sentKeys;
  } else if (action === null) {
    engine = BUILTIN_OPAQUE.has(name) ? 'opaque' : 'local';
  } else {
    if (name === 'wps_ppt_export_notes') engine = 'local';
    containers = (paramContainers[action] || []).filter((c) => schemaProps.includes(c));
    if (ast && !ast.passThrough) {
      const sent = new Set(ast.keys || []);
      localParams = schemaProps.filter((p) => !sent.has(p) && !containers.includes(p));
    }
    if (ast && ast.passThrough && Object.keys(paramAliases[action] || {}).length) aliases = paramAliases[action];
  }
  const effect = prev && prev.effect ? prev.effect : effectHeuristic(name);
  const parts = ['tool: ' + q(name), 'action: ' + (action === null ? 'null' : q(action)), 'app: ' + q(appOf(name)), 'effect: ' + q(effect)];
  if (engine && engine !== 'bridge') parts.push('engine: ' + q(engine));
  if (localParams.length) parts.push('localParams: ' + arr(localParams));
  if (containers.length) parts.push('containers: ' + arr(containers));
  if (aliases && Object.keys(aliases).length) parts.push('aliases: { ' + Object.entries(aliases).map(([k, v]) => q(k) + ': ' + q(v)).join(', ') + ' }');
  if (sentKeys && sentKeys.length) parts.push('sentKeys: ' + arr(sentKeys));
  lines.push('  op({ ' + parts.join(', ') + ' }),');
}

const header = `import { op, OperationSpec } from './types';

// GENERATED DRAFT — bootstrap only (scripts/extract-spec.mjs); NOT a gate and not imported by any
// generator. It writes the slim topology format only: schema/description live in TS ToolDefinitions
// and are read from live tools/list by scripts/gen-tool-surface.mjs, never copied here.
// Existing curated entries (effect/engine/localParams/containers/aliases/sentKeys) are carried over
// from the compiled topology when present; new tools get heuristic effect/app values to review.
// 一旦我被修改，请更新 docs/FIXES.md 记账。

export const operations: OperationSpec[] = [
`;
const out = header + lines.join('\n') + '\n];\n';
writeFileSync('mcp/src/spec/operations.ts', out, 'utf8');
console.log(JSON.stringify(stats, null, 1));
console.log('wrote mcp/src/spec/operations.ts: ' + lines.length + ' operations, ' + out.split('\n').length + ' lines, ' + Buffer.byteLength(out) + ' bytes');
