// Shared static analysis: map each tool to the bridge action it drives and the argument keys it sends.
//
// The handler source is the only place that says what a tool really sends: most tools pass their
// schema parameters through, some rename them in code, and some build the bridge object piecewise
// (`const params = { range }; if (x !== undefined) params.x = x;`). Both the parameter-contract
// sweep and the operation-spec generator read this module, so the two can never drift apart.
//
// 2026-12-22（设计评审第 2 项）：从正则 + 300 字符窗口换成 TypeScript 编译器 API 的 AST 抽取。
//   - ToolDefinition（`name: 'wps_...'` 的对象字面量）→ 注册表 `{definition, handler}` → handler 函数体；
//   - 第一参字符串字面量 = 桥 action；第二参按对象字面量 / 标识符初始化 / 条件表达式并集 / 透传识别；
//   - 局部变量（params / execParams / updateParams）后续的 `params.x = ...`、`Object.assign`、
//     `for (... of Object.entries({...})) params[key] = ...` 与 `Object.assign` 都计入发送键；
//   - `args`/`params` 直接作为第二参 = 透传：keys 为 null，passThrough=true（键集由 live schema 决定）；
//   - 不再依赖字符窗口，注释/字符串里的 `executeMethod` 字样不会被误读。
//   仍保持 `analyseToolSource()` 返回 `{ map, unparsed }` 兼容：
//     map: Map<tool, { action, keys: string[] | null, passThrough?: boolean, mentioned(key): boolean }>
//     unparsed: [{ tool, reason, action }]（只列真正读不出的：当前仅纯本地 proofread_basic）
//
// 一旦我被修改，请更新我的头部注释。
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TU_SOURCE_DIR = path.join(ROOT, 'mcp', 'src', 'tools');
const CLIENT_SOURCE = path.join(ROOT, 'mcp', 'src', 'client', 'wps-client.ts');
const BRIDGE_METHODS = new Set(['executeMethod', 'invokeAction']);

let _ts = null;
function typescript() {
  if (!_ts) _ts = require(path.join(ROOT, 'mcp', 'node_modules', 'typescript'));
  return _ts;
}

function walk(dir, out = []) {
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const entry of entries) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) out.push(p);
  }
  return out.sort();
}

/** Text of a property name (Identifier / StringLiteral / NumericLiteral), or null when computed. */
function propName(ts, name) {
  if (!name) return null;
  if (ts.isIdentifier(name) || ts.isStringLiteralLike(name) || ts.isNumericLiteral(name)) return name.text;
  return null;
}

function propOf(ts, obj, key) {
  for (const p of obj.properties) {
    if ((ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p) || ts.isMethodDeclaration(p)) && propName(ts, p.name) === key) return p;
  }
  return null;
}

/** `wpsClient.executeMethod` / `executeMethod` / `invokeAction` → method name; otherwise null. */
function calleeName(ts, expr) {
  if (ts.isPropertyAccessExpression(expr)) return expr.name.text;
  if (ts.isIdentifier(expr)) return expr.text;
  return null;
}

function unwrap(ts, node) {
  let n = node;
  for (;;) {
    if (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isNonNullExpression(n) || ts.isTypeAssertionExpression(n) || (ts.isSatisfiesExpression && ts.isSatisfiesExpression(n))) { n = n.expression; continue; }
    return n;
  }
}

function isFunctionLike(ts, node) {
  return !!node && (ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node));
}

/** Parameter names of a function-like node (only simple identifiers are meaningful here). */
function paramNames(ts, fn) {
  const out = [];
  if (fn && fn.parameters) for (const p of fn.parameters) out.push(ts.isIdentifier(p.name) ? p.name.text : null);
  return out;
}

/**
 * The keys a helper method on wpsClient sends: methods whose body calls `invokeAction('<action>', { ... })`.
 * (getRangeData / setRangeData are the two tools use; they are fixed inside wps-client.ts.)
 */
export function clientHelperKeys() {
  const map = new Map();
  const ts = typescript();
  let src = '';
  try { src = readFileSync(CLIENT_SOURCE, 'utf8'); } catch { return map; }
  const sf = ts.createSourceFile(CLIENT_SOURCE, src, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
  const visit = (node) => {
    if ((ts.isMethodDeclaration(node) || ts.isFunctionDeclaration(node) || ts.isPropertyDeclaration(node)) && node.body) {
      const name = node.name && ts.isIdentifier(node.name) ? node.name.text : null;
      if (name) {
        const calls = [];
        const scan = (n) => {
          // Helper methods may go through either invokeAction or executeMethod (the latter carries
          // the app type so target-binding injection applies; 2026-12-22 target agent change).
          const helperCallee = ts.isCallExpression(n) ? calleeName(ts, n.expression) : null;
          if (ts.isCallExpression(n) && (helperCallee === 'invokeAction' || helperCallee === 'executeMethod')) {
            const a = n.arguments[0];
            const p = n.arguments[1];
            if (a && ts.isStringLiteralLike(a)) {
              const keys = [];
              if (p && ts.isObjectLiteralExpression(p)) {
                for (const prop of p.properties) {
                  if (ts.isPropertyAssignment(prop) || ts.isShorthandPropertyAssignment(prop)) {
                    const k = propName(ts, prop.name);
                    if (k !== null) keys.push(k);
                  }
                }
              }
              calls.push({ action: a.text, keys });
            }
          }
          ts.forEachChild(n, scan);
        };
        scan(node.body);
        if (calls.length === 1) map.set(name, { action: calls[0].action, keys: calls[0].keys });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return map;
}
export const HELPER_KEYS = clientHelperKeys();

/** Back-compat shape: action → helper keys (the old export was a Map<action, keys>). */
export function clientHelperKeyMap() {
  const out = new Map();
  for (const value of HELPER_KEYS.values()) out.set(value.action, value.keys);
  return out;
}

/**
 * Static analysis of every ToolDefinition under mcp/src/tools.
 * @returns {{map: Map<string, {action: string, keys: string[] | null, passThrough?: boolean, mentioned: (key: string) => boolean}>, unparsed: Array<{tool: string, reason: string, action: string | null}>}}
 */
export function analyseToolSource() {
  const ts = typescript();
  const map = new Map();
  const unparsed = [];
  const helpers = HELPER_KEYS;

  for (const file of walk(TU_SOURCE_DIR)) {
    let src;
    try { src = readFileSync(file, 'utf8'); } catch { continue; }
    const sf = ts.createSourceFile(file, src, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);

    // ---- pass 1: declarations, tool definitions, {definition, handler} registrations ----
    const varDecls = new Map(); // name -> [{ node, init }]
    const fnDecls = new Map(); // name -> FunctionDeclaration
    const regs = new Map(); // definition identifier -> handler expression
    const defs = []; // { name, node, defVar, inlineHandler }

    const collect = (node) => {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
        if (!varDecls.has(node.name.text)) varDecls.set(node.name.text, []);
        varDecls.get(node.name.text).push({ node, init: node.initializer });
      }
      if (ts.isFunctionDeclaration(node) && node.name && node.body) fnDecls.set(node.name.text, node);
      if (ts.isObjectLiteralExpression(node)) {
        const nameProp = propOf(ts, node, 'name');
        if (nameProp && ts.isPropertyAssignment(nameProp) && ts.isStringLiteralLike(nameProp.initializer) && nameProp.initializer.text.startsWith('wps_')) {
          let defVar = null;
          let p = node.parent;
          while (p) {
            if (ts.isVariableDeclaration(p) && ts.isIdentifier(p.name)) { defVar = p.name.text; break; }
            p = p.parent;
          }
          const inline = propOf(ts, node, 'handler');
          defs.push({ name: nameProp.initializer.text, node, defVar, inlineHandler: inline && ts.isPropertyAssignment(inline) ? inline.initializer : null });
        }
        const defP = propOf(ts, node, 'definition');
        const handlerP = propOf(ts, node, 'handler');
        if (defP && handlerP && ts.isPropertyAssignment(defP) && ts.isPropertyAssignment(handlerP) && ts.isIdentifier(defP.initializer)) {
          regs.set(defP.initializer.text, handlerP.initializer);
        }
      }
      ts.forEachChild(node, collect);
    };
    collect(sf);
    if (defs.length === 0) continue;

    /** Resolve the handler function node for one tool definition. */
    const handlerFor = (def) => {
      if (def.inlineHandler) return isFunctionLike(ts, def.inlineHandler) ? def.inlineHandler : null;
      const h = def.defVar ? regs.get(def.defVar) : null;
      if (!h) return null;
      if (isFunctionLike(ts, h)) return h;
      if (ts.isIdentifier(h)) {
        const d = (varDecls.get(h.text) || []).find((x) => isFunctionLike(ts, x.init));
        if (d) return d.init;
        if (fnDecls.has(h.text)) return fnDecls.get(h.text);
      }
      return null;
    };

    // ---- scope-aware lookup of a local variable declaration before the call site ----
    const findVarDecl = (handlerFn, callNode, name) => {
      const callPos = callNode.getStart(sf);
      let cur = callNode.parent;
      while (cur) {
        if (ts.isBlock(cur) || ts.isCaseClause(cur) || ts.isDefaultClause(cur) || ts.isSourceFile(cur)) {
          const stmts = cur.statements || [];
          let best = null;
          for (const st of stmts) {
            if (st.getStart(sf) >= callPos) break;
            if (!ts.isVariableStatement(st)) continue;
            for (const d of st.declarationList.declarations) {
              if (ts.isIdentifier(d.name) && d.name.text === name && d.getStart(sf) < callPos) best = d;
            }
          }
          if (best) return best;
        }
        if (cur === handlerFn) break;
        cur = cur.parent;
      }
      return null;
    };

    /** True when `name` is a `...rest` binding destructured from the handler's own args object. */
    const restBindingFromArgs = (handlerFn, callNode, name) => {
      const callPos = callNode.getStart(sf);
      let found = false;
      const visit = (n) => {
        if (found || n.getStart(sf) >= callPos) return;
        if (ts.isVariableDeclaration(n) && ts.isObjectBindingPattern(n.name) && n.initializer) {
          const hasRest = n.name.elements.some((el) => el.dotDotDotToken && ts.isIdentifier(el.name) && el.name.text === name);
          if (hasRest) {
            const init = unwrap(ts, n.initializer);
            if (ts.isIdentifier(init) && paramNames(ts, handlerFn).includes(init.text)) found = true;
          }
        }
        ts.forEachChild(n, visit);
      };
      visit(handlerFn.body);
      return found;
    };

    /** Resolve a static list of keys from `Object.entries(<object literal>)` / array literal iterables. */
    const keysFromIterable = (handlerFn, atNode, expr) => {
      const out = [];
      const unwrapIter = (e) => {
        let n = unwrap(ts, e);
        if (ts.isIdentifier(n)) {
          const d = findVarDecl(handlerFn, atNode, n.text);
          if (d && d.initializer) n = unwrap(ts, d.initializer);
        }
        return n;
      };
      let n = unwrapIter(expr);
      // Object.entries(X) / Object.keys(X) / Object.values(X)
      if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && ts.isIdentifier(n.expression.expression) && n.expression.expression.text === 'Object'
        && ['entries', 'keys', 'values'].includes(n.expression.name.text) && n.arguments[0]) {
        n = unwrapIter(n.arguments[0]);
      }
      if (ts.isObjectLiteralExpression(n)) {
        for (const p of n.properties) {
          if (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) {
            const k = propName(ts, p.name);
            if (k !== null) out.push(k);
          }
        }
        return out.length || n.properties.length === 0 ? out : null;
      }
      if (ts.isArrayLiteralExpression(n)) {
        for (const el of n.elements) {
          const u = unwrap(ts, el);
          if (ts.isStringLiteralLike(u)) out.push(u.text);
          else return null;
        }
        return out;
      }
      return null;
    };

    /**
     * Evaluate the second argument of a bridge call into keys.
     * state: { keys:Set, passThrough:boolean, extraKeys:Set, reasons:string[] }
     */
    const evalArg = (expr, handlerFn, callNode, state, seen) => {
      const visitSeen = (key) => {
        if (seen.has(key)) return true;
        seen.add(key);
        return false;
      };
      const node = unwrap(ts, expr);
      if (ts.isObjectLiteralExpression(node)) {
        for (const p of node.properties) {
          if (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p) || ts.isMethodDeclaration(p)) {
            const k = propName(ts, p.name);
            if (k === null) { state.reasons.push('computed property in argument object'); continue; }
            if (state.passThrough) state.extraKeys.add(k); else state.keys.add(k);
          } else if (ts.isSpreadAssignment(p)) {
            const sp = unwrap(ts, p.expression);
            if (ts.isIdentifier(sp) && paramNames(ts, handlerFn).includes(sp.text)) {
              state.passThrough = true;
            } else {
              const before = state.keys.size;
              evalArg(sp, handlerFn, callNode, state, seen);
              if (state.keys.size === before && state.passThrough === false && state.reasons.length) { /* propagated */ }
            }
          } else {
            state.reasons.push('unsupported property kind in argument object');
          }
        }
        return;
      }
      if (ts.isConditionalExpression(node)) {
        evalArg(node.whenTrue, handlerFn, callNode, state, seen);
        evalArg(node.whenFalse, handlerFn, callNode, state, seen);
        return;
      }
      if (ts.isBinaryExpression(node) && [ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.AmpersandAmpersandToken].includes(node.operatorToken.kind)) {
        evalArg(node.left, handlerFn, callNode, state, seen);
        evalArg(node.right, handlerFn, callNode, state, seen);
        return;
      }
      if (ts.isIdentifier(node)) {
        if (paramNames(ts, handlerFn).includes(node.text)) {
          // Forwarding the caller's args object unchanged: its key set is the live schema, not source.
          state.passThrough = true;
          return;
        }
        // `const { styleName, ...rest } = args; executeMethod('updateStyle', { styleName, ...rest })`:
        // a rest binding over the caller's args forwards every remaining schema property.
        if (restBindingFromArgs(handlerFn, callNode, node.text)) {
          state.passThrough = true;
          return;
        }
        const decl = findVarDecl(handlerFn, callNode, node.text);
        if (!decl) {
          state.reasons.push('cannot resolve identifier ' + node.text);
          return;
        }
        if (visitSeen(node.text + '@' + decl.pos)) return;
        const tag = 'assign:' + node.text + '@' + decl.pos;
        const outer = state.keys;
        if (decl.initializer) evalArg(decl.initializer, handlerFn, callNode, state, seen);
        // Subsequent property writes / Object.assign / dynamic-key loops mutate the object in place.
        if (!seen.has(tag)) {
          seen.add(tag);
          collectWrites(decl, handlerFn, callNode, state, seen);
        }
        void outer;
        return;
      }
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && ts.isIdentifier(node.expression.expression) && node.expression.expression.text === 'Object' && node.expression.name.text === 'assign') {
        for (const a of node.arguments) evalArg(a, handlerFn, callNode, state, seen);
        return;
      }
      state.reasons.push('argument expression not statically readable (' + ts.SyntaxKind[node.kind] + ')');
    };

    /** Collect `params.x = ...`, `params["x"] = ...`, `params[key] = ...` (loop over static keys). */
    const collectWrites = (decl, handlerFn, callNode, state, seen) => {
      const callPos = callNode.getStart(sf);
      const varName = decl.name.text;
      const visit = (n) => {
        if (n.getStart(sf) >= callPos) return;
        if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
          const left = n.left;
          if (ts.isPropertyAccessExpression(left) && ts.isIdentifier(left.expression) && left.expression.text === varName) {
            if (state.passThrough) state.extraKeys.add(left.name.text); else state.keys.add(left.name.text);
          } else if (ts.isElementAccessExpression(left) && ts.isIdentifier(left.expression) && left.expression.text === varName) {
            const a = unwrap(ts, left.argumentExpression);
            if (ts.isStringLiteralLike(a)) {
              if (state.passThrough) state.extraKeys.add(a.text); else state.keys.add(a.text);
            } else {
              // Dynamic key: find the loop / iteration that supplies it.
              const keys = dynamicKeySource(n, handlerFn, callNode);
              if (keys) { for (const k of keys) { if (state.passThrough) state.extraKeys.add(k); else state.keys.add(k); } }
              else state.reasons.push('dynamic key assignment to ' + varName + ' cannot be resolved');
            }
          } else if (ts.isIdentifier(left) && left.text === varName) {
            // Whole-object reassignment (`params = { ... }`).
            evalArg(n.right, handlerFn, callNode, state, seen);
          }
        } else if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && ts.isIdentifier(n.expression.expression) && n.expression.expression.text === 'Object' && n.expression.name.text === 'assign' && n.arguments[0] && ts.isIdentifier(n.arguments[0]) && n.arguments[0].text === varName) {
          for (const a of n.arguments.slice(1)) evalArg(a, handlerFn, callNode, state, seen);
        }
        ts.forEachChild(n, visit);
      };
      visit(handlerFn.body);
    };

    /** For `for (const [key, value] of Object.entries({...})) params[key] = value`, return the static key list. */
    const dynamicKeySource = (assignNode, handlerFn, callNode) => {
      let cur = assignNode.parent;
      while (cur) {
        if (ts.isForOfStatement(cur)) {
          const keys = keysFromIterable(handlerFn, callNode, cur.expression);
          if (keys) return keys;
        }
        if (ts.isCallExpression(cur) && ts.isPropertyAccessExpression(cur.expression) && ['forEach', 'map'].includes(cur.expression.name.text)) {
          const keys = keysFromIterable(handlerFn, callNode, cur.expression.expression);
          if (keys) return keys;
        }
        if (cur === handlerFn) break;
        cur = cur.parent;
      }
      return null;
    };

    // ---- pass 2: analyse each handler ----
    for (const def of defs) {
      const handlerFn = handlerFor(def);
      if (!handlerFn) {
        unparsed.push({ tool: def.name, reason: 'handler not found for ' + (def.defVar || 'inline definition'), action: null });
        continue;
      }
      const handlerText = handlerFn.getText(sf);
      const mentioned = (key) => new RegExp('\\b' + key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(handlerText);

      const bridgeCalls = [];
      const helperCalls = [];
      const scan = (n) => {
        if (ts.isCallExpression(n)) {
          const callee = calleeName(ts, n.expression);
          if (callee && BRIDGE_METHODS.has(callee)) bridgeCalls.push(n);
          else if (callee && helpers.has(callee) && ts.isPropertyAccessExpression(n.expression) && ts.isIdentifier(n.expression.expression) && n.expression.expression.text === 'wpsClient') helperCalls.push(n);
        }
        ts.forEachChild(n, scan);
      };
      scan(handlerFn.body);

      if (bridgeCalls.length > 0) {
        const actions = [];
        for (const call of bridgeCalls) {
          const a = call.arguments[0];
          if (a && ts.isStringLiteralLike(a)) { if (!actions.includes(a.text)) actions.push(a.text); }
          else actions.push(null);
        }
        if (actions.includes(null)) {
          unparsed.push({ tool: def.name, reason: 'bridge action is not a string literal', action: actions.find((x) => x) || null });
          continue;
        }
        if (actions.length > 1) {
          unparsed.push({ tool: def.name, reason: 'handler calls ' + actions.length + ' different bridge actions: ' + actions.join(', '), action: actions[0] });
          continue;
        }
        const action = actions[0];
        const state = { keys: new Set(), extraKeys: new Set(), passThrough: false, reasons: [] };
        const seen = new Set();
        for (const call of bridgeCalls) {
          if (call.arguments[1]) evalArg(call.arguments[1], handlerFn, call, state, seen);
        }
        if (state.reasons.length) {
          unparsed.push({ tool: def.name, reason: 'argument object: ' + state.reasons.join('; '), action });
          continue;
        }
        if (state.passThrough) {
          map.set(def.name, { action, keys: null, passThrough: true, extraKeys: [...state.extraKeys].sort(), mentioned });
        } else {
          map.set(def.name, { action, keys: [...state.keys].sort(), passThrough: false, mentioned });
        }
        continue;
      }

      if (helperCalls.length > 0) {
        const helperNames = [...new Set(helperCalls.map((c) => c.expression.name.text))];
        if (helperNames.length !== 1) {
          unparsed.push({ tool: def.name, reason: 'handler calls multiple wpsClient helpers: ' + helperNames.join(', '), action: null });
          continue;
        }
        const helper = helpers.get(helperNames[0]);
        map.set(def.name, { action: helper.action, keys: [...helper.keys].sort(), passThrough: false, mentioned });
        continue;
      }

      unparsed.push({ tool: def.name, reason: 'no bridge call in handler (local tool)', action: null });
    }
  }

  return { map, unparsed };
}
