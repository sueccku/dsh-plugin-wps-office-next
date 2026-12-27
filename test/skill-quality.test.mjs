// Skill 质量门禁（不需要 WPS）。
//
// 为什么要有它：Skill 以前靠"禁止若干词 / 限定行数"来判定，而且工具清单被生成器重新注入 SKILL.md，
// 于是"读一次技能"等于读一份工具目录。这条门禁改看**可验证的事实**：
//   1. 四个注册名与元数据齐全；
//   2. 生成块里不再有工具名（防止下一次生成把长清单塞回来）；
//   3. 共享安全卡只有一份源（skills/_shared/safety-card.md），四个 SKILL.md 的 GENERATED:safety 块与源一致、
//      自包含、足够紧凑，且不列应用工具名（只允许门面工具名）；
//   4. 正文里引用的每个相对文件真实存在；
//   5. 正文里出现的每个 wps_* 工具名都在真实注册目录里；
//   6. 单行调用示例的参数名都在该工具的 runtime schema 里；
//   7. fenced 示例（含 wps_call）做 schema 驱动校验：顶层参数在 schema、required 齐、enum 合法；
//      直接调用的工具必须已广告（wps_call-only 只能经 wps_call；已知例外清单只减不增，当前为空）；
//   8. 已被实现推翻的误导说法不再出现；
//   9. 过期 playbook 已下架归档：旧路径是短 stub、原文在 docs/archive 完整保留、SKILL 不再把 80 条配方当现行入口；
//  10. 生成器 --check 是只读的，且跑两次没有额外变化。
//
// 不触 WPS：本测试只读文件 + 跑 gen-skill-tools --check（initialize/tools/list，无任何 COM 业务操作）。
//
// Run: node test/skill-quality.test.mjs
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); }
const read = (p) => readFileSync(p, 'utf8');

const definitions = JSON.parse(read('spec/tool-definitions.json'));
const schemaByTool = new Map(definitions.map((t) => [t.name, t.inputSchema || {}]));
const known = new Set(schemaByTool.keys());
const advertisedRaw = JSON.parse(read('spec/advertised.json'));
const advertisedList = Array.isArray(advertisedRaw)
  ? advertisedRaw
  : (advertisedRaw && (advertisedRaw.tools || advertisedRaw.advertised)) ||
    (advertisedRaw && typeof advertisedRaw === 'object' ? Object.keys(advertisedRaw).filter((k) => advertisedRaw[k] === true) : []);
const advertised = new Set(advertisedList.map((n) => (typeof n === 'string' ? n : n && n.name)).filter(Boolean));
check('runtime catalog parsed', known.size >= 200 && advertised.size >= 50 && advertised.size < known.size, known.size + ' registered, ' + advertised.size + ' advertised');

const SKILLS = [
  {
    name: 'wps-office-next',
    dir: 'skills/wps-office-next',
    // 共享协议必须落在这个文件里：应用技能被单独加载时它是唯一的全文来源。
    mustMention: ['documentId', 'wps_call', 'shortfalls', 'wps_help', 'reference.md', 'TARGET_MISMATCH'],
  },
  {
    name: 'wps-excel',
    dir: 'skills/wps-excel',
    mustMention: ['reference.md', 'wps-office-next', '公式', '保存'],
  },
  {
    name: 'wps-word',
    dir: 'skills/wps-word',
    mustMention: ['reference.md', 'wps-office-next', 'apply_style', '保存'],
  },
  {
    name: 'wps-ppt',
    dir: 'skills/wps-ppt',
    mustMention: ['reference.md', 'wps-office-next', 'imagePath', '磅'],
  },
];

// ---- 1) 元数据 + 应用技能里的共享协议摘要 ------------------------------------------------
for (const skill of SKILLS) {
  const file = join(skill.dir, 'SKILL.md');
  const raw = existsSync(file) ? read(file) : '';
  check(skill.name + ': SKILL.md exists', raw.length > 0, file);
  const fm = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(raw);
  check(skill.name + ': frontmatter parses', !!fm, fm ? 'ok' : 'missing frontmatter');
  const meta = {};
  if (fm) for (const line of fm[1].split(/\r?\n/)) {
    const pair = /^([A-Za-z][A-Za-z0-9_-]*):\s*(.*)$/.exec(line);
    if (pair) meta[pair[1]] = pair[2].trim();
  }
  check(skill.name + ': registered name unchanged', meta.name === skill.name, String(meta.name));
  check(skill.name + ': description present', (meta.description || '').length > 20, (meta.description || '').slice(0, 60));
  check(skill.name + ': whenToUse present', (meta.whenToUse || '').length > 10, (meta.whenToUse || '').slice(0, 60));
  for (const token of skill.mustMention) {
    check(skill.name + ': mentions ' + token, raw.includes(token), '');
  }
}

// ---- 2) 生成块：advertised 只放计数；safety 与共享源逐字一致 --------------------------------
const MARK_START = '<!-- GENERATED:advertised:start -->';
const MARK_END = '<!-- GENERATED:advertised:end -->';
const SAFETY_START = '<!-- GENERATED:safety:start -->';
const SAFETY_END = '<!-- GENERATED:safety:end -->';
const SHARED_CARD = 'skills/_shared/safety-card.md';
const FACADE = new Set(['wps_status', 'wps_help', 'wps_call', 'wps_batch']);

/** 取标记块；返回 null 表示缺失/顺序错。count* 用于检查重复标记。 */
function blockSpan(raw, startMark, endMark) {
  const start = raw.indexOf(startMark);
  const end = raw.indexOf(endMark);
  if (start < 0 || end < start) return null;
  const countStart = raw.split(startMark).length - 1;
  const countEnd = raw.split(endMark).length - 1;
  return {
    start,
    end: end + endMark.length,
    content: raw.slice(start + startMark.length, end),
    full: raw.slice(start, end + endMark.length),
    countStart,
    countEnd,
  };
}

for (const skill of SKILLS) {
  const raw = read(join(skill.dir, 'SKILL.md'));
  const span = blockSpan(raw, MARK_START, MARK_END);
  check(skill.name + ': has exactly one generated block', !!span && span.countStart === 1 && span.countEnd === 1, '');
  const block = span ? span.content : '';
  const safety = blockSpan(raw, SAFETY_START, SAFETY_END);
  // 四个门面工具名是稳定且单独出现的（不构成"目录"），其余 wps_* 一律不许出现在生成块里。
  const names = (block.match(/wps_[a-z0-9_]+/g) || []).filter((n) => !FACADE.has(n));
  check(skill.name + ': generated block carries no tool list', names.length === 0, names.slice(0, 5).join(', ') || 'clean');
  check(skill.name + ': generated block is short', block.trim().split(/\r?\n/).length <= 6, block.trim().split(/\r?\n/).length + ' lines');
  // 手写正文（去掉两个生成块）里也不该再出现整段工具清单（一行 6 个以上工具名 = 又抄了一份目录）。
  const handwriting = (span ? raw.replace(span.full, '') : raw).replace(safety ? safety.full : '', '');
  const longListLine = handwriting.split(/\r?\n/).find((line) => (line.match(/wps_[a-z0-9_]+/g) || []).length >= 6);
  check(skill.name + ': no hand-written tool catalogue line', !longListLine, longListLine ? longListLine.slice(0, 80) : '');
  check(skill.name + ': body is a task guide, not a dump', handwriting.split(/\r?\n/).length <= 200, handwriting.split(/\r?\n/).length + ' lines');
}

// ---- 2b) 共享安全卡：一份源、四份一致副本、内容完整且不列应用工具名 ---------------------------
const safetySource = existsSync(SHARED_CARD) ? read(SHARED_CARD).replace(/\r\n/g, '\n').trim() : '';
check('shared safety card source exists', safetySource.length >= 200, SHARED_CARD + ' (' + safetySource.length + ' B)');
check('shared safety card has heading', /^##\s+安全卡/.test(safetySource), '');
const SAFETY_REQUIRED = [
  'wps_status', 'get_active_document', 'get_sheet_info', 'get_slide_info',
  'TARGET_MISMATCH', 'readOnly:true', 'readOnly:false', 'save_as', 'overwrite:true',
  'close_*', 'save=false', 'confirm:true', 'shortfalls', 'warnings', 'results[].success',
  'stopOnError:true', 'WPS_OFFICE_CAPABILITY=readonly',
];
for (const token of SAFETY_REQUIRED) {
  check('shared safety card covers ' + token, safetySource.includes(token), '');
}
for (const skill of SKILLS) {
  const raw = read(join(skill.dir, 'SKILL.md'));
  const safety = blockSpan(raw, SAFETY_START, SAFETY_END);
  check(skill.name + ': has exactly one shared safety block', !!safety && safety.countStart === 1 && safety.countEnd === 1, '');
  const content = safety ? safety.content.trim() : '';
  check(skill.name + ': shared safety block matches source', content.length > 0 && content === safetySource, content.length + ' B vs source ' + safetySource.length + ' B');
  const lines = content ? content.split(/\r?\n/).length : 0;
  check(skill.name + ': shared safety block is compact', lines > 0 && lines <= 24, lines + ' lines');
  const nonFacade = [...new Set((content.match(/wps_[a-z0-9_]+/g) || []).filter((n) => !FACADE.has(n)))];
  check(skill.name + ': shared safety block lists no app tool names', nonFacade.length === 0, nonFacade.join(', ') || 'facades only');
  const firstSection = raw.search(/^##\s+1\./m);
  check(skill.name + ': shared safety block is at the top', !!safety && firstSection > 0 && safety.start < firstSection, '');
}

// ---- 3) 相对引用必须真实存在 -------------------------------------------------------------
const allSkillFiles = [];
for (const skill of SKILLS) {
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
  allSkillFiles.push(...walk(skill.dir));
}
// 共享安全卡源也在 skills/ 下：纳入工具名/禁用说法检查与 --check 快照。
const SHARED_DIR = 'skills/_shared';
if (existsSync(SHARED_DIR)) {
  allSkillFiles.push(...readdirSync(SHARED_DIR).filter((f) => f.endsWith('.md')).map((f) => join(SHARED_DIR, f)));
}
const mdFiles = allSkillFiles.filter((f) => f.endsWith('.md'));
check('skill markdown files discovered', mdFiles.length >= 12, mdFiles.length + ' files');

for (const skill of SKILLS) {
  const raw = read(join(skill.dir, 'SKILL.md'));
  const referenced = [...new Set([...raw.matchAll(/(?:[\w-]+\/)*[\w-]+\.md/g)].map((m) => m[0]))];
  for (const rel of referenced) {
    // 只校验指向本 Skill 目录的相对路径（reference.md / references/*.md / recipes/*.md）。
    if (rel !== 'reference.md' && !rel.startsWith('references/') && !rel.startsWith('recipes/')) continue;
    const target = join(skill.dir, rel);
    check(skill.name + ': reference exists -> ' + rel, existsSync(target) && statSync(target).size > 200, target);
  }
  for (const sub of ['references', 'recipes']) {
    const dir = join(skill.dir, sub);
    const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.md')) : [];
    check(skill.name + ': ' + sub + '/ has content', files.length > 0 && files.every((f) => statSync(join(dir, f)).size > 300), files.join(', ') || 'empty');
  }
}

// ---- 4) 正文提到的每个工具名都必须在注册目录里 -------------------------------------------
for (const file of mdFiles) {
  if (file.includes('reference.md')) continue;             // 自动生成，另有门禁
  const raw = read(file);
  const refs = [...new Set([...raw.matchAll(/wps_[a-z0-9_]+/g)].map((m) => m[0]))];
  const missing = refs.filter((r) => !known.has(r));
  check('every wps_* name in ' + file + ' is registered', missing.length === 0, missing.join(', ') || refs.length + ' names');
}
// 自动生成的 reference.md 同样只允许出现真实名字。
for (const file of mdFiles) {
  if (!file.includes('reference.md')) continue;
  const refs = [...new Set([...read(file).matchAll(/wps_[a-z0-9_]+/g)].map((m) => m[0]))];
  const missing = refs.filter((r) => !known.has(r));
  check('generated ' + file + ' lists only registered tools', missing.length === 0, missing.join(', ') || refs.length + ' names');
}

// ---- 5) 单行调用示例的参数名必须在 runtime schema 里 --------------------------------------
/** 从一段 "tool { ... }" 文本里取出顶层键；跳过字符串内的括号与冒号。 */
function topLevelKeys(text) {
  const keys = [];
  let depth = 0;
  let inString = null;
  let i = 0;
  let seenBrace = false;
  while (i < text.length) {
    const c = text[i];
    if (inString) {
      if (c === '\\') { i += 2; continue; }
      if (c === inString) inString = null;
      i++;
      continue;
    }
    if (c === '"' || c === "'") { inString = c; i++; continue; }
    if (c === '{' || c === '[') { depth++; seenBrace = true; i++; continue; }
    if (c === '}' || c === ']') { depth--; i++; continue; }
    if (seenBrace && depth === 1) {
      const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*:/.exec(text.slice(i));
      if (m) { keys.push(m[1]); i += m[0].length; continue; }
    }
    i++;
  }
  return keys;
}

/** 花括号净深度；跳过字符串里的括号，避免 "通知书_{部门}" 这类文本干扰。 */
function braceBalance(text) {
  let depth = 0;
  let inString = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === '\\') { i++; continue; }
      if (c === inString) inString = null;
      continue;
    }
    if (c === '"' || c === "'") { inString = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') depth--;
  }
  return depth;
}

/** 收集形如 "wps_tool { ... }" 的示例（允许跨行，直到括号闭合）。 */
function examples(raw) {
  const out = [];
  const lines = raw.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*(?:>\s*)?(wps_[a-z0-9_]+)\s*\{/.exec(lines[i]);
    if (!m) continue;
    let text = lines[i].slice(m[0].length - 1);
    let j = i;
    for (let guard = 0; guard < 40 && braceBalance(text) > 0; guard++) {
      j++;
      if (j >= lines.length) break;
      text += '\n' + lines[j];
    }
    out.push({ tool: m[1], text, line: i + 1 });
    i = j;
  }
  return out;
}

let exampleCount = 0;
let badExample = 0;
for (const file of mdFiles) {
  if (file.includes('reference.md')) continue;
  for (const ex of examples(read(file))) {
    exampleCount++;
    if (!known.has(ex.tool)) { badExample++; check('example tool registered (' + file + ':' + ex.line + ')', false, ex.tool); continue; }
    const props = (schemaByTool.get(ex.tool) || {}).properties || {};
    const declared = new Set(Object.keys(props));
    const used = [...new Set(topLevelKeys(ex.text))];
    const unknownKeys = used.filter((k) => !declared.has(k));
    if (unknownKeys.length) {
      badExample++;
      check('example params match schema (' + file + ':' + ex.line + ' ' + ex.tool + ')', false, unknownKeys.join(', ') + ' | accepted: ' + [...declared].join(', '));
    }
  }
}
check('recipe/example parameter check ran', exampleCount >= 10 && badExample === 0, exampleCount + ' examples, ' + badExample + ' with unknown params');

// ---- 5b) fenced 示例的 schema 驱动校验（顶层参数/required/enum + wps_call 嵌套 args） ----------------
// 只校验 fenced 代码块里的调用示例；行内反引号里的简写（如 `{range, formula, sheet}`）仍走上面的轻量检查。
// wps_call-only 直调的已知例外清单：只减不增。当前为空（历史遗留的 10 处直调已改为 wps_call 或换用直达工具）。
const WPS_CALL_ONLY_DIRECT_ALLOWLIST = [
  // 例：{ file: 'skills/wps-xxx/recipes/yyy.md', tool: 'wps_hidden_tool', reason: '为什么暂时保留' }
];

/** 花括号净深度（跳过字符串与 # 行注释）。 */
function braceBalanceFenced(text) {
  let depth = 0;
  let inString = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === '\\') { i++; continue; }
      if (c === inString) inString = null;
      continue;
    }
    if (c === '"' || c === "'") { inString = c; continue; }
    if (c === '#') { while (i < text.length && text[i] !== '\n') i++; continue; }
    if (c === '{') depth++;
    else if (c === '}') depth--;
  }
  return depth;
}

/** 从 fenced 代码块收集形如 `wps_tool { ... }` 的示例（可跨行；# 注释与字符串不参与括号计数）。 */
function fencedExamples(raw) {
  const out = [];
  const lines = raw.split(/\r?\n/);
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const fm = /^\s*(`{3,}|~{3,})/.exec(lines[i]);
    if (fm) {
      if (!fence) fence = fm[1][0];
      else if (fm[1][0] === fence) fence = null;
      continue;
    }
    if (!fence) continue;
    const m = /^\s*(?:>\s*)?(wps_[a-z0-9_]+)\s*\{/.exec(lines[i]);
    if (!m) {
      // No-brace calls (e.g. `wps_ppt_create_presentation   # comment`) used to be invisible to
      // this gate, so hidden tools slipped through as direct commands. Collect them too.
      const bare = /^\s*(?:>\s*)?(wps_[a-z0-9_]+)\s*(?:#.*)?$/.exec(lines[i]);
      if (bare) out.push({ tool: bare[1], text: '{}', line: i + 1 });
      continue;
    }
    let text = lines[i].slice(m[0].length - 1);
    let j = i;
    for (let guard = 0; guard < 60 && braceBalanceFenced(text) > 0; guard++) {
      j++;
      if (j >= lines.length || /^\s*(`{3,}|~{3,})/.test(lines[j])) break;
      text += '\n' + lines[j];
    }
    out.push({ tool: m[1], text, line: i + 1 });
    i = j;
  }
  return out;
}

/**
 * 把 `{ ... }` 文本拆成顶层条目 `{key, raw}`：`key: <raw>` 的 raw 是原始值文本；简写 `{name}` 的 raw=null。
 * 跳过 # 行注释、字符串内容与嵌套括号里的键；`...` 省略号忽略。
 */
function topEntries(text) {
  const out = [];
  const start = text.indexOf('{');
  if (start < 0) return out;
  let i = start + 1;
  let depth = 0;
  let inString = null;
  while (i < text.length) {
    const c = text[i];
    if (inString) {
      if (c === '\\') { i += 2; continue; }
      if (c === inString) inString = null;
      i++;
      continue;
    }
    if (c === '"' || c === "'") { inString = c; i++; continue; }
    if (c === '#') { while (i < text.length && text[i] !== '\n') i++; continue; }
    if (c === '{' || c === '[') { depth++; i++; continue; }
    if (c === '}' || c === ']') { if (depth === 0) break; depth--; i++; continue; }
    if (depth > 0) { i++; continue; }
    if (/[\s,]/.test(c)) { i++; continue; }
    if (c === '.') { while (i < text.length && text[i] !== ',' && text[i] !== '}') i++; continue; }
    const m = /^([A-Za-z_][A-Za-z0-9_]*)/.exec(text.slice(i));
    if (!m) { i++; continue; }
    const key = m[1];
    let j = i + key.length;
    while (j < text.length && /\s/.test(text[j])) j++;
    if (text[j] === ':') {
      j++;
      while (j < text.length && /\s/.test(text[j])) j++;
      let valueDepth = 0;
      let valueString = null;
      let k = j;
      for (; k < text.length; k++) {
        const ch = text[k];
        if (valueString) {
          if (ch === '\\') { k++; continue; }
          if (ch === valueString) valueString = null;
          continue;
        }
        if (ch === '"' || ch === "'") { valueString = ch; continue; }
        if (ch === '{' || ch === '[') valueDepth++;
        else if (ch === '}' || ch === ']') { if (valueDepth === 0) break; valueDepth--; }
        else if (ch === ',' && valueDepth === 0) break;
      }
      out.push({ key, raw: text.slice(j, k).trim() });
      i = k;
    } else {
      out.push({ key, raw: null });
      i = j;
    }
  }
  return out;
}

/** 字面量解析：只认字符串/布尔/数字；占位符、对象、数组、表达式返回 null（跳过 enum 检查）。 */
function literalOf(raw) {
  if (raw == null) return null;
  const t = raw.trim();
  if (/^"(?:[^"\\]|\\.)*"$/.test(t)) {
    try { return { kind: 'string', value: JSON.parse(t) }; } catch { return { kind: 'string', value: t.slice(1, -1) }; }
  }
  if (/^'(?:[^'\\]|\\.)*'$/.test(t)) return { kind: 'string', value: t.slice(1, -1) };
  if (t === 'true') return { kind: 'boolean', value: true };
  if (t === 'false') return { kind: 'boolean', value: false };
  if (/^-?\d+(?:\.\d+)?$/.test(t)) return { kind: 'number', value: Number(t) };
  return null;
}

/** 校验一组顶层参数：未知键 / 缺失必填 / enum 非法。 */
function paramProblems(entries, schema) {
  const props = schema.properties || {};
  const declared = new Set(Object.keys(props));
  const required = Array.isArray(schema.required) ? schema.required : [];
  const used = [...new Set(entries.map((e) => e.key))];
  const unknown = used.filter((k) => !declared.has(k));
  const missing = required.filter((k) => !used.includes(k));
  const badEnum = [];
  for (const e of entries) {
    const prop = props[e.key];
    if (!prop || !Array.isArray(prop.enum)) continue;
    const lit = literalOf(e.raw);
    if (lit) {
      if (!prop.enum.includes(lit.value)) badEnum.push(e.key + '=' + JSON.stringify(lit.value) + ' (allowed: ' + prop.enum.join('/') + ')');
      continue;
    }
    if (e.raw == null) continue;                                // 简写占位（{name}）
    if (/^[{[]/.test(e.raw)) continue;                          // 对象/数组占位
    if (/^[A-Za-z_$][\w$.-]*$/.test(e.raw)) continue;           // 裸标识符占位
    if (/^[.…]+$/.test(e.raw) || /^<.*>$/.test(e.raw)) continue; // ... / <占位>
    badEnum.push(e.key + '=' + e.raw.slice(0, 40) + ' (not a literal enum value)');
  }
  return { unknown, missing, badEnum };
}

const fencedViolations = [];
const allowlistHits = [];
let fencedCount = 0;
for (const file of mdFiles) {
  if (file.includes('reference.md')) continue;
  const rel = file.replace(/\\/g, '/');
  for (const ex of fencedExamples(read(file))) {
    fencedCount++;
    const where = rel + ':' + ex.line + ' ' + ex.tool;
    if (!known.has(ex.tool)) { fencedViolations.push(where + ' -> unknown tool'); continue; }
    const entries = topEntries(ex.text);
    const top = paramProblems(entries, schemaByTool.get(ex.tool) || {});
    for (const k of top.unknown) fencedViolations.push(where + ' -> unknown top-level param ' + k);
    for (const k of top.missing) fencedViolations.push(where + ' -> missing required param ' + k);
    for (const e of top.badEnum) fencedViolations.push(where + ' -> invalid enum ' + e);
    if (ex.tool === 'wps_call') {
      const toolEntry = entries.find((e) => e.key === 'tool');
      const lit = toolEntry ? literalOf(toolEntry.raw) : null;
      if (!lit || lit.kind !== 'string') continue;
      const target = lit.value;
      // "..." / "<工具名>" 是通用模板占位，不算具体调用目标。
      if (/^[.…]+$/.test(target) || /^<.*>$/.test(target)) continue;
      if (!known.has(target)) { fencedViolations.push(where + ' -> wps_call target is not registered: ' + target); continue; }
      if (target === 'wps_call' || target === 'wps_batch') { fencedViolations.push(where + ' -> wps_call must target a real tool, got ' + target); continue; }
      const targetSchema = schemaByTool.get(target) || {};
      const required = Array.isArray(targetSchema.required) ? targetSchema.required : [];
      const argsEntry = entries.find((e) => e.key === 'args');
      if (!argsEntry || argsEntry.raw == null) {
        if (required.length) fencedViolations.push(where + ' -> wps_call ' + target + ' has no args (required: ' + required.join(', ') + ')');
        continue;
      }
      if (/^[{[]\s*(?:\.\.\.|…)?\s*[}\]]$/.test(argsEntry.raw) || argsEntry.raw === '...') {
        // args 是 `{...}` / `...` 占位，不做嵌套校验。
        continue;
      }
      if (!argsEntry.raw.startsWith('{')) { fencedViolations.push(where + ' -> wps_call ' + target + ' args must be an object literal'); continue; }
      const nested = paramProblems(topEntries(argsEntry.raw), targetSchema);
      for (const k of nested.unknown) fencedViolations.push(where + ' -> wps_call ' + target + ' unknown arg ' + k);
      for (const k of nested.missing) fencedViolations.push(where + ' -> wps_call ' + target + ' missing required arg ' + k);
      for (const e of nested.badEnum) fencedViolations.push(where + ' -> wps_call ' + target + ' invalid enum ' + e);
    } else if (!advertised.has(ex.tool)) {
      const allow = WPS_CALL_ONLY_DIRECT_ALLOWLIST.find((a) => a.file === rel && a.tool === ex.tool);
      if (allow) allowlistHits.push(allow);
      else fencedViolations.push(where + ' -> calls a wps_call-only tool directly; use wps_call or an advertised tool');
    }
  }
}
for (const v of fencedViolations) check('fenced example matches schema (' + v.split(' -> ')[0] + ')', false, v);
check('fenced schema examples validated', fencedCount >= 60 && fencedViolations.length === 0, fencedCount + ' fenced examples, ' + fencedViolations.length + ' violations');
const staleAllowlist = WPS_CALL_ONLY_DIRECT_ALLOWLIST.filter((a) => !allowlistHits.includes(a));
check('wps_call-only direct-call allowlist is empty or still needed', staleAllowlist.length === 0, staleAllowlist.length ? 'stale entries: ' + staleAllowlist.map((a) => a.file + ' :: ' + a.tool).join(' ; ') : 'no exceptions');

// ---- 6) 已被实现推翻的说法不许再出现 -----------------------------------------------------
const BANNED = [
  '可选参数写错名不会被发现',            // 顶层未知参数现在会被拒绝
  '可选参数拼错是静默忽略',
  '传了不会被发现',
  '保留可回退版本',                      // save 会覆盖磁盘原件，不是备份
  '没连上就不要继续',                    // open/create 会启动 WPS
  '也可以按全名直接调用',                // 模型只能调用 tools/list 里的名字
  '按错误里列出的 accepted 名字重试',    // accepted 是桥接受的键，改调用参数修不了
  '演示是三个应用里工具最多的一个',
  '插入图片用 path',
  '没有 x、y 参数',
  '别把没保存的文档留在用户机器上',
  '缺字段/行失败目前可能仍返回成功文案',  // 现在行失败/零产出/保存失败是 shortfall，缺占位符会给 warning
  '请先调用 wps_word_enable_track_changes 开启修订模式', // 普通替换不要求先开修订
  '在执行校对修改前必须先开启修订模式',  // 同上：只有需要留痕时才开
  '先方向纸张、后边距',                  // 实际顺序：先纸张 → 再方向 → 最后边距
  '固定先应用方向与纸张、后应用边距',
  '坐标是**磅**、画布尺寸是**像素**',    // get_slide_info 同时回磅/像素；形状坐标磅，set_slide_size 像素
  '80 个真实任务配方',                    // 旧 playbook 已下架归档
  '一页最多 200 条',                      // wps_help {app} 默认每页 30
];
for (const file of mdFiles) {
  const raw = read(file);
  const hits = BANNED.filter((phrase) => raw.includes(phrase));
  check('no contradicting claim in ' + file, hits.length === 0, hits.join(' / ') || 'clean');
}

// ---- 6b) 过期 playbook 已下架归档 -----------------------------------------------------------
const OLD_PLAYBOOK = 'skills/wps-office-next/recipes/scenario-playbook.md';
const ARCHIVED_PLAYBOOK = 'docs/archive/scenario-playbook.md';
const archived = existsSync(ARCHIVED_PLAYBOOK) ? read(ARCHIVED_PLAYBOOK) : '';
const archivedBytes = existsSync(ARCHIVED_PLAYBOOK) ? statSync(ARCHIVED_PLAYBOOK).size : 0;
check('retired playbook stub is removed from the shipped skills', !existsSync(OLD_PLAYBOOK), OLD_PLAYBOOK);
check('playbook archive exists and is marked historical', archivedBytes > 10000 && archived.includes('历史归档') && archived.includes('勿作为工具能力依据'), archivedBytes + ' bytes');
check('playbook archive keeps the original body', archived.includes('# 80 场景任务配方') && archived.includes('## Excel（E1–E8、XL1–XL20）') && archived.includes('## 通用收尾（每个场景都做）'), '');
const oldPlaybookRefs = mdFiles.filter((f) => /recipes\/scenario-playbook\.md|docs\/archive\/scenario-playbook\.md/.test(read(f)));
check('no skill doc still routes to the retired playbook or a repo-only archive path', oldPlaybookRefs.length === 0, oldPlaybookRefs.join(', ') || 'clean');
const officeSkill = read('skills/wps-office-next/SKILL.md');
check('office-next SKILL no longer advertises 80 live recipes or links outside the npm package', !officeSkill.includes('80 个真实任务配方') && !officeSkill.includes('docs/archive/scenario-playbook.md'), '');

// ---- 7) 生成器 --check 只读且幂等 ---------------------------------------------------------
const snapshot = new Map(allSkillFiles.filter((f) => f.endsWith('.md')).map((f) => [f, readFileSync(f)]));
const runCheck = () => spawnSync(process.execPath, ['scripts/gen-skill-tools.mjs', '--check'], { encoding: 'utf8', windowsHide: true });
const first = runCheck();
check('gen-skill-tools --check passes', first.status === 0, (first.stderr || first.stdout || '').trim().split('\n').slice(-2).join(' | '));
const second = runCheck();
check('gen-skill-tools --check is stable across two runs', second.status === 0, 'exit=' + second.status);
const changed = [...snapshot].filter(([f, before]) => !readFileSync(f).equals(before)).map(([f]) => f);
check('--check does not touch the workspace', changed.length === 0, changed.join(', ') || 'no writes');

const failed = results.filter((r) => !r.ok).length;
console.log(failed === 0 ? 'SKILL QUALITY TESTS OK (' + results.length + ')' : 'SKILL QUALITY TESTS FAILED (' + failed + '/' + results.length + ')');
process.exit(failed === 0 ? 0 : 1);
