// Logging safety static tests (pure local, no WPS/host/network):
//   - logRequest at info only logs action + key names + type/length digest; it never logs parameter
//     values (bodies, notes, ranges, numbers), and sensitive keys (password/token/secret/credential/
//     apiKey/...) never have their values read or written (a throwing getter must not be invoked);
//   - sensitive-key matching (English + Chinese key names), generic meta sanitization (long-string
//     truncation, sensitive-key mask, array/object/depth caps, circular/bigint/Error/Buffer shaping)
//     and non-mutation of the caller's objects;
//   - logResponse data is opt-in debug only; at LOG_LEVEL=info, debug calls and response data never
//     reach the log files; with debug enabled the payload is written truncated + masked, and the
//     full body/password still never lands on disk;
//   - winston File transports for error.log + combined.log carry maxsize (5–10MB) and maxFiles (3–5)
//     rotation, no console transport unless MCP_CONSOLE_LOG is set, and logs live under
//     <HOME>/.wps-office-mcp/logs.
// Run: node test/logging-safety.test.mjs   (requires mcp/dist to be built; uses a temp HOME)
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
function check(name, ok, detail) {
  if (ok) { pass += 1; console.log('PASS ' + name); }
  else { fail += 1; console.log('FAIL ' + name + (detail ? '  ' + detail : '')); }
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const readIf = (p) => { try { return readFileSync(p, 'utf8'); } catch { return ''; } };
async function waitFor(predicate, timeoutMs = 6000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try { if (predicate()) return true; } catch { /* file not created yet */ }
    await sleep(25);
  }
  return false;
}
const parseMeta = (content, linePredicate) => {
  for (const line of String(content).split(/\r?\n/)) {
    if (!linePredicate(line)) continue;
    const idx = line.indexOf(' | ');
    if (idx < 0) return null;
    try { return JSON.parse(line.slice(idx + 3)); } catch { return null; }
  }
  return null;
};
const metaOf = (content, needle) => parseMeta(content, (line) => line.includes(needle));

const originalEnv = {
  HOME: process.env.HOME,
  USERPROFILE: process.env.USERPROFILE,
  LOG_LEVEL: process.env.LOG_LEVEL,
  MCP_CONSOLE_LOG: process.env.MCP_CONSOLE_LOG,
  WPS_OFFICE_LOG_DIR: process.env.WPS_OFFICE_LOG_DIR,
};
const home = mkdtempSync(join(tmpdir(), 'wps-logging-safety-'));
const logDir = join(home, '.wps-office-mcp', 'logs');
const combinedPath = join(logDir, 'combined.log');
const errorPath = join(logDir, 'error.log');
let loggerMod = null;

try {
  // Point the logger singleton at the temp HOME and force deterministic default settings BEFORE
  // requiring the module (it initializes once at import time).
  process.env.HOME = home;
  process.env.USERPROFILE = home;
  process.env.LOG_LEVEL = 'info';
  // Other test runners isolate logs with WPS_OFFICE_LOG_DIR; this file specifically verifies the
  // default (<HOME>/.wps-office-mcp/logs), so clear the override for its own logger import.
  delete process.env.WPS_OFFICE_LOG_DIR;
  delete process.env.MCP_CONSOLE_LOG;
  const require = createRequire(import.meta.url);
  loggerMod = require('../mcp/dist/utils/logger.js');
  const {
    logger, log, logRequest, logResponse, sanitizeMeta, summarizeParams, isSensitiveKey,
    LOG_ROTATION, REDACTED, MAX_LOG_STRING_LENGTH, MAX_LOG_ARRAY_ITEMS, MAX_LOG_OBJECT_KEYS,
  } = loggerMod;

  // ==================== 1) rotation + transport configuration ====================
  const transports = logger.transports || [];
  const tProp = (t, key) => (t[key] !== undefined ? t[key] : (t.options ? t.options[key] : undefined));
  const tFile = (t) => String(tProp(t, 'filename') || t.filename || '');
  const tFullPath = (t) => join(String(t.dirname || (t.options && t.options.dirname) || ''), tFile(t));
  const combinedT = transports.find((t) => tFile(t).endsWith('combined.log'));
  const errorT = transports.find((t) => tFile(t).endsWith('error.log'));
  check('logger: exactly two file transports by default (console only via MCP_CONSOLE_LOG)', transports.length === 2 && !!combinedT && !!errorT, JSON.stringify(transports.map(tFile)));
  check('logger: logs live under <HOME>/.wps-office-mcp/logs/combined.log + error.log', tFullPath(combinedT) === combinedPath && tFullPath(errorT) === errorPath, JSON.stringify({ combined: tFullPath(combinedT), error: tFullPath(errorT) }));
  check('logger: error.log keeps level=error (only errors), combined.log takes all levels', tProp(errorT, 'level') === 'error' && tProp(combinedT, 'level') !== 'error', JSON.stringify({ error: tProp(errorT, 'level'), combined: tProp(combinedT, 'level') }));
  const sizeOk = (t) => { const v = tProp(t, 'maxsize'); return typeof v === 'number' && v >= 5 * 1024 * 1024 && v <= 10 * 1024 * 1024; };
  const filesOk = (t) => { const v = tProp(t, 'maxFiles'); return typeof v === 'number' && v >= 3 && v <= 5; };
  check('logger: combined.log has maxsize in 5–10MB and maxFiles in 3–5', sizeOk(combinedT) && filesOk(combinedT), JSON.stringify({ maxsize: tProp(combinedT, 'maxsize'), maxFiles: tProp(combinedT, 'maxFiles') }));
  check('logger: error.log has maxsize in 5–10MB and maxFiles in 3–5', sizeOk(errorT) && filesOk(errorT), JSON.stringify({ maxsize: tProp(errorT, 'maxsize'), maxFiles: tProp(errorT, 'maxFiles') }));
  check('logger: both files share the exported LOG_ROTATION constants', LOG_ROTATION && LOG_ROTATION.maxsize >= 5 * 1024 * 1024 && LOG_ROTATION.maxsize <= 10 * 1024 * 1024 && LOG_ROTATION.maxFiles >= 3 && LOG_ROTATION.maxFiles <= 5 && tProp(combinedT, 'maxsize') === LOG_ROTATION.maxsize && tProp(errorT, 'maxsize') === LOG_ROTATION.maxsize && tProp(combinedT, 'maxFiles') === LOG_ROTATION.maxFiles && tProp(errorT, 'maxFiles') === LOG_ROTATION.maxFiles, JSON.stringify(LOG_ROTATION));

  // ==================== 2) sensitive-key matching ====================
  for (const key of ['password', 'Password', 'user_password', 'passwd', 'passphrase', 'pwd', 'secret', 'clientSecret', 'apiKey', 'api_key', 'access_token', 'token', 'credential', 'credentials', 'authorization', 'auth', 'cookie', 'x-api-key', 'otp', '密码', '口令', '密钥', '令牌', '凭证']) {
    check(`isSensitiveKey: ${JSON.stringify(key)} is sensitive`, isSensitiveKey(key) === true);
  }
  for (const key of ['range', 'data', 'text', 'notes', 'outputPath', 'sheet', 'passThrough', 'author', 'bypass', 'monkey', 'key', 'flag', 'nested', '']) {
    check(`isSensitiveKey: ${JSON.stringify(key)} is not sensitive`, isSensitiveKey(key) === false);
  }

  // ==================== 3) summarizeParams: names + type/length only ====================
  const params = {
    range: 'A1:B2',
    data: [['BODY-SECRET-1', 'x'], ['y']],
    password: 'PW-SECRET-2',
    apiToken: 'TOKEN-SECRET-3',
    notes: 'NOTE-SECRET-4'.repeat(20),
    count: 42,
    flag: true,
    nested: { password: 'NESTED-PW-SECRET-5', text: 'NESTED-BODY-SECRET-6', arr: [1, 2, 3] },
    credentials: { user: 'u', pass: 'p' },
    nothing: null,
  };
  const summary = summarizeParams(params);
  const summaryJson = JSON.stringify(summary);
  check('summarizeParams: string -> {type:"string", length}', JSON.stringify(summary.range) === JSON.stringify({ type: 'string', length: 5 }) && JSON.stringify(summary.notes) === JSON.stringify({ type: 'string', length: params.notes.length }), JSON.stringify(summary));
  check('summarizeParams: array -> {type:"array", length}', JSON.stringify(summary.data) === JSON.stringify({ type: 'array', length: 2 }), JSON.stringify(summary.data));
  check('summarizeParams: number/boolean/null -> type only (no value)', JSON.stringify(summary.count) === JSON.stringify({ type: 'number' }) && JSON.stringify(summary.flag) === JSON.stringify({ type: 'boolean' }) && JSON.stringify(summary.nothing) === JSON.stringify({ type: 'null' }), JSON.stringify(summary));
  check('summarizeParams: nested object -> {type:"object", length:keyCount} without inner keys/values', JSON.stringify(summary.nested) === JSON.stringify({ type: 'object', length: 3 }), JSON.stringify(summary.nested));
  check('summarizeParams: sensitive keys are REDACTED (no type/length)', summary.password === REDACTED && summary.apiToken === REDACTED && summary.credentials === REDACTED, JSON.stringify(summary));
  check('summarizeParams: result contains no parameter values (range/data/notes/numbers)', !summaryJson.includes('A1:B2') && !summaryJson.includes('BODY-SECRET-1') && !summaryJson.includes('NOTE-SECRET-4') && !summaryJson.includes('NESTED-BODY-SECRET-6') && !summaryJson.includes('42') && !summaryJson.includes('PW-SECRET-2') && !summaryJson.includes('TOKEN-SECRET-3'), summaryJson);
  let getterCalls = 0;
  const getterParams = {
    get password() { getterCalls++; throw new Error('sensitive getter must not be read'); },
    get apiToken() { getterCalls++; throw new Error('sensitive getter must not be read'); },
    safe: 'x',
  };
  let getterSummary = null;
  try { getterSummary = summarizeParams(getterParams); } catch { getterSummary = null; }
  check('summarizeParams: never reads sensitive-key values (throwing getters not invoked)', getterSummary !== null && getterCalls === 0 && getterSummary.password === REDACTED && getterSummary.apiToken === REDACTED && JSON.stringify(getterSummary.safe) === JSON.stringify({ type: 'string', length: 1 }), JSON.stringify({ getterCalls, getterSummary }));

  // ==================== 4) sanitizeMeta: truncation + masking + bounds ====================
  const longDefault = 'L'.repeat(MAX_LOG_STRING_LENGTH + 40) + '-DEFAULT-TAIL';
  const metaInput = {
    password: 'META-PW-SECRET',
    token: 'META-TOKEN-SECRET',
    nested: { apiKey: 'META-KEY-SECRET', text: longDefault, keep: 7 },
    longNote: longDefault,
    items: Array.from({ length: MAX_LOG_ARRAY_ITEMS + 5 }, (_, i) => `item-${i}`),
    manyKeys: Object.fromEntries(Array.from({ length: MAX_LOG_OBJECT_KEYS + 5 }, (_, i) => [`k${i}`, i])),
  };
  const clean = sanitizeMeta(metaInput);
  const cleanJson = JSON.stringify(clean);
  check('sanitizeMeta: top-level sensitive keys are masked', clean.password === REDACTED && clean.token === REDACTED, JSON.stringify({ password: clean.password, token: clean.token }));
  check('sanitizeMeta: nested sensitive keys are masked', clean.nested.apiKey === REDACTED && clean.nested.keep === 7, JSON.stringify(clean.nested));
  check('sanitizeMeta: long strings are truncated with a total-length marker and lose their tail', typeof clean.nested.text === 'string' && clean.nested.text.startsWith('L'.repeat(MAX_LOG_STRING_LENGTH)) && clean.nested.text.includes('truncated') && clean.nested.text.includes('total ') && clean.nested.text.length < longDefault.length && !clean.nested.text.includes('DEFAULT-TAIL') && clean.longNote.length < longDefault.length && !clean.longNote.includes('DEFAULT-TAIL'), JSON.stringify({ nested: clean.nested.text.length, note: clean.longNote.length, raw: longDefault.length }));
  check('sanitizeMeta: long arrays are capped with a "+N more items" marker', Array.isArray(clean.items) && clean.items.length === MAX_LOG_ARRAY_ITEMS + 1 && String(clean.items[clean.items.length - 1]).includes('+5 more items'), JSON.stringify({ length: clean.items.length, last: clean.items[clean.items.length - 1] }));
  check('sanitizeMeta: objects with too many keys are capped', Object.keys(clean.manyKeys).length === MAX_LOG_OBJECT_KEYS + 1 && typeof clean.manyKeys['…'] === 'string' && clean.manyKeys['…'].includes('+5 more keys'), JSON.stringify({ keys: Object.keys(clean.manyKeys).length, more: clean.manyKeys['…'] }));
  check('sanitizeMeta: serialized result contains no sensitive raw strings or full long text', !cleanJson.includes('META-PW-SECRET') && !cleanJson.includes('META-TOKEN-SECRET') && !cleanJson.includes('META-KEY-SECRET') && !cleanJson.includes('DEFAULT-TAIL') && !cleanJson.includes(longDefault), cleanJson.slice(0, 300));
  check('sanitizeMeta: does not mutate the caller input', metaInput.password === 'META-PW-SECRET' && metaInput.nested.apiKey === 'META-KEY-SECRET' && metaInput.nested.text === longDefault && metaInput.longNote === longDefault);
  const circular = { name: 'circle' };
  circular.self = circular;
  const cleanCircle = sanitizeMeta(circular);
  check('sanitizeMeta: circular references are replaced with [Circular] and remain JSON-serializable', cleanCircle.self === '[Circular]' && typeof JSON.stringify(cleanCircle) === 'string');
  const err = new Error('boom-message');
  const cleanSpecials = sanitizeMeta({ err, big: 9007199254740993n, bytes: Buffer.from('SECRET-BUFFER-BYTES'), fn: function named() {} });
  let specialsJson = '';
  try { specialsJson = JSON.stringify(cleanSpecials); } catch (e) { specialsJson = 'STRINGIFY-ERROR:' + e.message; }
  check('sanitizeMeta: Error/bigint/Buffer/function are converted into bounded JSON-safe forms', cleanSpecials.err && cleanSpecials.err.message === 'boom-message' && typeof cleanSpecials.big === 'string' && cleanSpecials.bytes === '[binary 19 bytes]' && cleanSpecials.fn === '[Function]' && specialsJson.startsWith('{') && !specialsJson.includes('SECRET-BUFFER-BYTES'), specialsJson.slice(0, 240));

  // ==================== 5) info mode: no values/debug/response data on disk ====================
  const markers = {
    infoPw: 'PW-INFO-SECRET-9001', infoToken: 'TOKEN-INFO-SECRET-9002', infoBody: 'INFO-BODY-MARKER-9003', infoTail: 'INFO-BODY-TAIL-9004',
    nestedPw: 'NESTED-PW-SECRET-9011', nestedBody: 'NESTED-INFO-BODY-9012',
    metaPw: 'META-INFO-PW-SECRET-9005', metaTail: 'META-LONG-TAIL-9006',
    debugBody: 'DEBUG-ONLY-BODY-9007', debugPw: 'DEBUG-ONLY-PW-9008', debugArgsTail: 'DEBUG-ARGS-TAIL-9013',
    responseData: 'RESPONSE-DATA-INFO-9009', errorMsg: 'ERR-MESSAGE-9014', errorPw: 'ERR-META-PW-SECRET-9010', errorTail: 'ERR-CTX-TAIL-9015',
  };
  const longBody = `${markers.infoBody} ${'b'.repeat(400)} ${markers.infoTail}`;
  const longMeta = `META-LONG-PREFIX ${'n'.repeat(400)} ${markers.metaTail}`;
  const infoRequest = {
    range: 'A1:B2',
    data: [[markers.infoBody]],
    password: markers.infoPw,
    accessToken: markers.infoToken,
    notes: longBody,
    flag: true,
    count: 42,
    nested: { password: markers.nestedPw, text: markers.nestedBody },
  };
  logRequest('writeRange', infoRequest);
  log.info('plain info message', { note: longMeta, password: markers.metaPw, count: 3 });
  logger.debug('debug-only args', { args: { text: `${markers.debugBody} ${'d'.repeat(300)} ${markers.debugArgsTail}`, password: markers.debugPw }, id: 7 });
  logResponse('writeRange', true, 12, { text: markers.responseData });
  log.error('boom error', new Error(markers.errorMsg), { password: markers.errorPw, context: `${'c'.repeat(300)} ${markers.errorTail}` });
  let getterLogCalls = 0;
  let getterLogThrew = false;
  try {
    logRequest('sensitiveGetter', {
      get password() { getterLogCalls++; return 'GETTER-PW-SECRET-9016'; },
      get apiToken() { getterLogCalls++; return 'GETTER-TOKEN-SECRET-9017'; },
      normal: 'ok',
    });
  } catch { getterLogThrew = true; }
  const infoFlushed = await waitFor(() => {
    const c = readIf(combinedPath);
    return c.includes('[INFO] [REQUEST] sensitiveGetter') && c.includes('[ERROR] boom error') && readIf(errorPath).includes('[ERROR] boom error');
  });
  check('info mode: combined.log + error.log received the expected lines', infoFlushed, JSON.stringify({ combined: readIf(combinedPath).length, error: readIf(errorPath).length }));
  const combinedInfo = readIf(combinedPath);
  const errorLog = readIf(errorPath);

  const reqMeta = metaOf(combinedInfo, '[INFO] [REQUEST] writeRange');
  check('logRequest info: meta carries action + key names + summary (parsed JSON)', !!reqMeta && reqMeta.action === 'writeRange' && JSON.stringify(reqMeta.keys) === JSON.stringify(Object.keys(infoRequest)), JSON.stringify(reqMeta && { action: reqMeta.action, keys: reqMeta.keys }));
  check('logRequest info: summary equals summarizeParams (type/length only)', !!reqMeta && JSON.stringify(reqMeta.summary) === JSON.stringify(summarizeParams(infoRequest)), JSON.stringify(reqMeta && reqMeta.summary));
  check('logRequest info: raw request values (range/data/notes/password/token/nested body) never reach the log', !combinedInfo.includes('A1:B2') && !combinedInfo.includes(markers.infoPw) && !combinedInfo.includes(markers.infoToken) && !combinedInfo.includes(markers.infoBody) && !combinedInfo.includes(markers.infoTail) && !combinedInfo.includes(markers.nestedPw) && !combinedInfo.includes(markers.nestedBody) && !combinedInfo.includes('"count":42'), '');
  check('logRequest info: summary line contains key names + type/length digest text', combinedInfo.includes('"keys":["range","data","password","accessToken","notes","flag","count","nested"]') && combinedInfo.includes('"password":"[REDACTED]"') && combinedInfo.includes('"accessToken":"[REDACTED]"') && combinedInfo.includes('"range":{"type":"string","length":5}') && combinedInfo.includes(`"notes":{"type":"string","length":${longBody.length}}`) && combinedInfo.includes('"data":{"type":"array","length":1}') && combinedInfo.includes('"flag":{"type":"boolean"}') && combinedInfo.includes('"count":{"type":"number"}') && combinedInfo.includes('"nested":{"type":"object","length":2}'), '');
  const plainMeta = metaOf(combinedInfo, 'plain info message');
  check('log.info meta: long string truncated (tail dropped), sensitive key masked', !!plainMeta && typeof plainMeta.note === 'string' && plainMeta.note.startsWith('META-LONG-PREFIX ') && plainMeta.note.includes('truncated') && plainMeta.note.length < longMeta.length && !plainMeta.note.includes(markers.metaTail) && plainMeta.password === REDACTED && plainMeta.count === 3, JSON.stringify(plainMeta && { noteLength: plainMeta.note && plainMeta.note.length, noteTail: String(plainMeta.note).slice(-40), password: plainMeta.password }));
  check('log.info meta: sensitive raw value and full long note are absent from combined.log', !combinedInfo.includes(markers.metaPw) && !combinedInfo.includes(markers.metaTail) && !combinedInfo.includes(longMeta), '');
  check('info mode: debug calls and args are not written at all', !combinedInfo.includes('debug-only args') && !combinedInfo.includes(markers.debugBody) && !combinedInfo.includes(markers.debugPw) && !combinedInfo.includes(markers.debugArgsTail), '');
  const respMetaInfo = metaOf(combinedInfo, '[INFO] [RESPONSE] writeRange - SUCCESS');
  check('logResponse info: success/duration recorded but response data is absent (opt-in debug only)', !!respMetaInfo && respMetaInfo.success === true && respMetaInfo.duration === 12 && !('data' in respMetaInfo) && !combinedInfo.includes(markers.responseData), JSON.stringify(respMetaInfo));
  const errMeta = metaOf(errorLog, '[ERROR] boom error');
  check('log.error: error.log has the error message/stack, masks sensitive meta, truncates long context', !!errMeta && errMeta.error === markers.errorMsg && typeof errMeta.stack === 'string' && errMeta.stack.startsWith('Error: ' + markers.errorMsg) && errMeta.password === REDACTED && typeof errMeta.context === 'string' && errMeta.context.includes('truncated') && !errMeta.context.includes(markers.errorTail) && !errorLog.includes(markers.errorPw), JSON.stringify(errMeta && { error: errMeta.error, password: errMeta.password, contextTail: String(errMeta.context).slice(-40) }));
  check('error.log only contains errors (requests/info lines are not duplicated there)', errorLog.includes('[ERROR] boom error') && !errorLog.includes('[REQUEST] writeRange') && !errorLog.includes('plain info message') && !!combinedInfo.includes('[ERROR] boom error'), '');
  const getterMeta = metaOf(combinedInfo, '[INFO] [REQUEST] sensitiveGetter');
  check('logRequest info: sensitive getters are never invoked and still masked in the log', getterLogThrew === false && getterLogCalls === 0 && !!getterMeta && getterMeta.summary.password === REDACTED && getterMeta.summary.apiToken === REDACTED && JSON.stringify(getterMeta.summary.normal) === JSON.stringify({ type: 'string', length: 2 }) && !combinedInfo.includes('GETTER-PW-SECRET-9016') && !combinedInfo.includes('GETTER-TOKEN-SECRET-9017'), JSON.stringify({ getterLogCalls, getterMeta }));

  // ==================== 6) debug opt-in: truncated + masked payload, still no full plaintext ====================
  logger.level = 'debug';
  const debugPayload = {
    text: `DEBUG-PAYLOAD-BODY-9301 ${'p'.repeat(300)} DEBUG-PAYLOAD-TAIL-9302`,
    password: 'DEBUG-PAYLOAD-PW-9303',
    nested: { secret: 'DEBUG-PAYLOAD-NESTED-SECRET-9304', count: 2 },
  };
  logRequest('debugCall', debugPayload);
  logger.debug('debug args', { args: { text: `DEBUG-ARGS-BODY-9305 ${'d'.repeat(300)} DEBUG-ARGS-TAIL-9306`, password: 'DEBUG-ARGS-PW-9307' }, id: 7 });
  logResponse('debugCall', true, 5, { text: 'DEBUG-RESPONSE-DATA-9308' });
  const debugFlushed = await waitFor(() => {
    const c = readIf(combinedPath);
    return c.includes('[DEBUG] [REQUEST] debugCall') && c.includes('[DEBUG] debug args') && c.includes('DEBUG-RESPONSE-DATA-9308');
  });
  check('debug mode: opt-in debug lines and response data are flushed', debugFlushed, '');
  const combinedDebug = readIf(combinedPath);
  const debugReqMeta = metaOf(combinedDebug, '[DEBUG] [REQUEST] debugCall');
  const debugPayloadText = debugReqMeta && debugReqMeta.payload && debugReqMeta.payload.text;
  check('debug mode: logRequest adds a [DEBUG] payload line with action + truncated text (tail dropped) + masked password/nested secret', !!debugReqMeta && debugReqMeta.action === 'debugCall' && typeof debugPayloadText === 'string' && debugPayloadText.startsWith('DEBUG-PAYLOAD-BODY-9301 ') && debugPayloadText.includes('truncated') && debugPayloadText.length < debugPayload.text.length && !debugPayloadText.includes('DEBUG-PAYLOAD-TAIL-9302') && debugReqMeta.payload.password === REDACTED && debugReqMeta.payload.nested.secret === REDACTED && debugReqMeta.payload.nested.count === 2, JSON.stringify(debugReqMeta && debugReqMeta.payload));
  const debugInfoMeta = metaOf(combinedDebug, '[INFO] [REQUEST] debugCall');
  check('debug mode: the info request line still carries only the summary digest', !!debugInfoMeta && JSON.stringify(debugInfoMeta.summary) === JSON.stringify(summarizeParams(debugPayload)) && !('payload' in debugInfoMeta), JSON.stringify(debugInfoMeta && debugInfoMeta.summary));
  const debugArgsMeta = metaOf(combinedDebug, '[DEBUG] debug args');
  const debugArgsText = debugArgsMeta && debugArgsMeta.args && debugArgsMeta.args.text;
  check('debug mode: logger.debug args are truncated + sensitive keys masked (no full args plaintext)', !!debugArgsMeta && typeof debugArgsText === 'string' && debugArgsText.startsWith('DEBUG-ARGS-BODY-9305 ') && debugArgsText.includes('truncated') && debugArgsText.length < 300 && !debugArgsText.includes('DEBUG-ARGS-TAIL-9306') && debugArgsMeta.args.password === REDACTED && debugArgsMeta.id === 7, JSON.stringify(debugArgsMeta && debugArgsMeta.args));
  const respMetaDebug = metaOf(combinedDebug, '[INFO] [RESPONSE] debugCall - SUCCESS');
  check('debug mode: logResponse includes sanitized data (opt-in)', !!respMetaDebug && respMetaDebug.data && respMetaDebug.data.text === 'DEBUG-RESPONSE-DATA-9308' && respMetaDebug.success === true && respMetaDebug.duration === 5, JSON.stringify(respMetaDebug));
  check('debug mode: full payload/args text and sensitive values never reach combined.log', !combinedDebug.includes('DEBUG-PAYLOAD-TAIL-9302') && !combinedDebug.includes('DEBUG-PAYLOAD-PW-9303') && !combinedDebug.includes('DEBUG-PAYLOAD-NESTED-SECRET-9304') && !combinedDebug.includes('DEBUG-ARGS-TAIL-9306') && !combinedDebug.includes('DEBUG-ARGS-PW-9307') && !combinedDebug.includes('p'.repeat(150)) && !combinedDebug.includes('d'.repeat(150)), '');

  // ==================== 7) turning debug back off restores info-only logging ====================
  logger.level = 'info';
  logRequest('afterDebugOff', { body: 'AFTER-DEBUG-OFF-BODY-9401', password: 'AFTER-DEBUG-OFF-PW-9402' });
  logResponse('afterDebugOff', true, 3, { text: 'AFTER-DEBUG-OFF-DATA-9403' });
  await waitFor(() => readIf(combinedPath).includes('[INFO] [REQUEST] afterDebugOff'));
  await sleep(120);
  const combinedAfter = readIf(combinedPath);
  check('after debug is turned off: no payload/data/debug lines for new calls', combinedAfter.includes('[INFO] [REQUEST] afterDebugOff') && !combinedAfter.includes('AFTER-DEBUG-OFF-BODY-9401') && !combinedAfter.includes('AFTER-DEBUG-OFF-DATA-9403') && !combinedAfter.includes('AFTER-DEBUG-OFF-PW-9402') && !combinedAfter.includes('[DEBUG] [REQUEST] afterDebugOff'), '');
  const afterMeta = metaOf(combinedAfter, '[INFO] [REQUEST] afterDebugOff');
  check('after debug is turned off: summary still records key names + lengths and masks the password', !!afterMeta && JSON.stringify(afterMeta.keys) === JSON.stringify(['body', 'password']) && afterMeta.summary.body.type === 'string' && afterMeta.summary.body.length === 'AFTER-DEBUG-OFF-BODY-9401'.length && afterMeta.summary.password === REDACTED, JSON.stringify(afterMeta && afterMeta.summary));
} catch (error) {
  check('logging-safety test ran without unexpected exceptions', false, String(error && error.stack || error).slice(0, 500));
} finally {
  try { if (loggerMod && loggerMod.logger) loggerMod.logger.close(); } catch { /* best effort */ }
  await sleep(120);
  try { rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* temp dir in OS temp; best effort */ }
  for (const key of Object.keys(originalEnv)) {
    if (originalEnv[key] === undefined) delete process.env[key]; else process.env[key] = originalEnv[key];
  }
}

console.log(fail === 0 ? 'LOGGING SAFETY TESTS OK (' + pass + ')' : 'LOGGING SAFETY TESTS FAILED (' + fail + '/' + (pass + fail) + ')');
process.exit(fail === 0 ? 0 : 1);
