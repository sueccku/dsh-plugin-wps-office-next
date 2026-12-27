"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.comHost = exports.ComHost = exports.Utf8LineReader = exports.POWERSHELL_EXE = exports.LONG_ACTIONS = exports.HOST_SCRIPT = void 0;
/**
 * Input: WPS action name and parameters
 * Output: WPS action result
 * Pos: Windows resident COM host client. Owns the long-lived PowerShell process,
 *      serializes calls, applies per-action timeouts and recovers from crashes.
 *      A timeout reports "state unknown" and shortens the next short call instead of retrying blindly,
 *      because the host cannot tell a blocked dialog from a dead WPS. Long-running actions
 *      (LONG_ACTIONS) are exempt: they always get their full long budget, otherwise a legitimate
 *      slow retry would be killed at the suspect leash forever and could never clear the suspicion.
 *      一旦我被修改，请更新我的头部注释。
 */
const child_process_1 = require("child_process");
const path = __importStar(require("path"));
const string_decoder_1 = require("string_decoder");
const logger_1 = require("../utils/logger");
const request_context_1 = require("../utils/request-context");
/** Path to the resident host script; overridable for tests and relocated installs. */
exports.HOST_SCRIPT = process.env.WPS_OFFICE_HOST_SCRIPT || path.join(__dirname, '../../..', 'host', 'wps-com-host.ps1');
/**
 * Actions that legitimately run for minutes (export, pivot, beautify, batch insert).
 *
 * Every name here must be a real bridge action: a typo silently downgrades the action to the default
 * 60s timeout, so a slow `calculateSheet` would be killed mid-flight and reported as「状态未知」.
 * FIXES 81 fixed three such names (`beautify` -> `beautifySlide`, `recalculate` -> `calculateSheet`,
 * `proofreadBasic` -> not a bridge action at all) and `scripts/verify.mjs` now asserts they all exist.
 */
exports.LONG_ACTIONS = new Set([
    'convertToPDF',
    'convertFormat',
    'exportChartAsImage',
    'exportRangeAsImage',
    'exportSlideAsImage',
    'createPivotTable',
    'updatePivotTable',
    'beautifySlide',
    'insertSlidesFromFile',
    'calculateSheet',
    'saveAs',
    'exportPdf',
    'mailMerge',
    'cleanData',
    'compressImages',
    'embedFonts',
]);
const DEFAULT_TIMEOUT_MS = envTimeoutMs('WPS_OFFICE_TIMEOUT_MS', 60000);
// 240s, not 300s: startup (60s) + action (240s) must stay below the 310s whole-request budget
// and the 330s DSH outer timeout. A 300s action plus a cold host could never finish there.
const LONG_TIMEOUT_MS = envTimeoutMs('WPS_OFFICE_LONG_TIMEOUT_MS', 240000);
const STARTUP_TIMEOUT_MS = envTimeoutMs('WPS_OFFICE_STARTUP_TIMEOUT_MS', 60000);
/**
 * After a timeout the host is killed but WPS itself is deliberately left alone: it may still be
 * showing a modal dialog, and force-closing it would throw away whatever the user had unsaved.
 * So the next non-long call runs under a short leash instead - it either proves WPS answers again
 * (and the normal timeout comes back) or fails fast with the same explanation, instead of hanging
 * the session for another full timeout. Long actions (LONG_ACTIONS) are never shortened by the
 * suspect leash: a 15s budget would kill a legitimate convertToPDF/saveAs/calculateSheet retry
 * before it could finish and report success, leaving the session stuck in suspect mode until some
 * fast tool happens to run. They keep their normal long budget even while WPS is suspect.
 */
const SUSPECT_TIMEOUT_MS = envTimeoutMs('WPS_OFFICE_SUSPECT_TIMEOUT_MS', 15000);
/** Approximate process start time recorded in the host lease (lets the host detect a reused client PID). */
const PROCESS_STARTED_UTC = new Date(Date.now() - process.uptime() * 1000).toISOString();
/**
 * Absolute path to Windows PowerShell 5.1. The action layer depends on 5.1 COM adapter
 * semantics, so the host is pinned to the in-box interpreter instead of whatever 'powershell'
 * resolves to on PATH.
 */
exports.POWERSHELL_EXE = process.env.WPS_OFFICE_POWERSHELL ||
    path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
function timeoutFor(action, suspect = false) {
    // 长动作总是拿完整 long 预算：suspect 短超时只用于非长动作的快速探活/快速失败。
    if (exports.LONG_ACTIONS.has(action))
        return LONG_TIMEOUT_MS;
    return suspect ? Math.min(DEFAULT_TIMEOUT_MS, SUSPECT_TIMEOUT_MS) : DEFAULT_TIMEOUT_MS;
}
/** Parse a positive millisecond environment override; invalid/NaN values fall back safely. */
function envTimeoutMs(name, fallback) {
    const raw = process.env[name];
    if (raw === undefined || raw === '')
        return fallback;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}
/**
 * 按行切帧的 UTF-8 读取器。
 *
 * 为什么不能写 `buf += chunk.toString()`：一个 chunk 的边界可以落在多字节字符中间（中文一个字 3 字节），
 * `toString()` 会把半个字符解成 U+FFFD，整帧 JSON 里的中文就坏了。`scripts/gen-skill-tools.mjs`、
 * `test/spec-reproduction.test.mjs` 的收帧都吃过这个坑；正式客户端此前没修（改进指南 §9 P1）。
 * StringDecoder 会把不完整的尾部字节留到下一次 `write()` 再拼，所以任何切法都能还原。
 */
class Utf8LineReader {
    decoder = new string_decoder_1.StringDecoder('utf8');
    buffer = '';
    /** 喂一个 chunk，返回本次凑齐的完整行（已 trim，空行丢弃）。 */
    push(chunk) {
        this.buffer += typeof chunk === 'string' ? chunk : this.decoder.write(chunk);
        const lines = [];
        let index = this.buffer.indexOf('\n');
        while (index >= 0) {
            const line = this.buffer.slice(0, index).trim();
            this.buffer = this.buffer.slice(index + 1);
            if (line.length > 0)
                lines.push(line);
            index = this.buffer.indexOf('\n');
        }
        return lines;
    }
    /** 换一个子进程时必须清空：上一个进程的半帧不能混进新进程的输入。 */
    reset() {
        this.decoder = new string_decoder_1.StringDecoder('utf8');
        this.buffer = '';
    }
}
exports.Utf8LineReader = Utf8LineReader;
/**
 * Resident COM host.
 *
 * One PowerShell process is kept alive for the lifetime of the MCP server. Requests are
 * serialized because WPS COM automation is single threaded; a hung or crashed host is
 * killed and respawned on the next call.
 */
class ComHost {
    child = null;
    /** 按字节收帧的 stdout 读取器（见 Utf8LineReader：chunk 边界会切开中文）。 */
    stdoutReader = new Utf8LineReader();
    stderrDecoder = new string_decoder_1.StringDecoder('utf8');
    readyWaiters = [];
    inflight = null;
    sequence = 0;
    chain = Promise.resolve();
    stderrTail = [];
    /**
     * Set by a timeout and cleared by the next successful frame: while it is set, non-long calls use
     * the short suspect timeout so a blocked WPS cannot pin the session for a full minute per call.
     * LONG_ACTIONS keep their normal long budget (see timeoutFor) so a slow retry can still succeed
     * and clear the flag.
     */
    suspect = false;
    /** Once stopped, this host is intentionally final: queued/new calls must not respawn WPS work. */
    stopping = false;
    /**
     * The host killed most recently, kept until its process is really gone. The next spawn waits for
     * that exit, because the host holds a single-instance lease over WPS and a successor that arrives
     * while the corpse still owns it would be refused as a second session.
     */
    awaitingExit = null;
    /** True while a host process is attached. */
    get isRunning() {
        return this.child !== null && !this.child.killed;
    }
    /** True while WPS is presumed blocked after a timeout (short-timeout mode). */
    get isSuspect() {
        return this.suspect;
    }
    /** Invoke one WPS action through the resident host. */
    invoke(action, params = {}, options = {}) {
        // Callers can pass limits explicitly; otherwise inherit the current tools/call context. That
        // makes every first-party handler deadline-aware without changing 300+ handler signatures.
        const ctx = (0, request_context_1.getRequestContext)();
        const opts = {
            ...options,
            signal: options.signal ?? ctx.signal,
            deadlineAt: options.deadlineAt ?? ctx.deadlineAt,
        };
        if (this.stopping)
            return Promise.reject(new Error('COM host 已停止，不再接受新的操作'));
        const early = this.limitError(action, opts);
        if (early)
            return Promise.reject(early);
        const run = this.chain.then(async () => {
            // Queued work can expire/be cancelled while earlier calls are running. Re-check here so it
            // never reaches WPS after its caller already gave up (the "ghost write" this guards).
            const queuedError = this.limitError(action, opts);
            if (queuedError)
                throw queuedError;
            return this.dispatch(action, params, opts);
        });
        this.chain = run.then(() => undefined, () => undefined);
        return this.withLimits(run, action, opts);
    }
    /** Reject one queued call as soon as its caller's abort/deadline fires, without blocking the chain. */
    withLimits(work, action, opts) {
        const signal = opts.signal;
        const deadlineAt = opts.deadlineAt;
        if (!signal && deadlineAt === undefined)
            return work;
        return new Promise((resolve, reject) => {
            let settled = false;
            let timer;
            const cleanup = () => {
                if (timer)
                    clearTimeout(timer);
                if (signal)
                    signal.removeEventListener('abort', onAbort);
            };
            const finish = (fn, value) => {
                if (settled)
                    return;
                settled = true;
                cleanup();
                fn(value);
            };
            const onAbort = () => {
                finish(reject, new Error('操作已取消（调用方在返回前撤销了请求）；已发送给 WPS 的写操作可能仍会完成，状态未知'));
            };
            if (signal) {
                if (signal.aborted) {
                    onAbort();
                    return;
                }
                signal.addEventListener('abort', onAbort, { once: true });
            }
            if (deadlineAt !== undefined) {
                const wait = Math.max(0, deadlineAt - Date.now());
                timer = setTimeout(() => {
                    finish(reject, new Error('操作已超过本次请求的总时限（' + action + '）；本次调用未完成，状态未知'));
                }, wait);
            }
            work.then((value) => finish(resolve, value), (error) => finish(reject, error));
        });
    }
    /** Error if this call is already cancelled or past its whole-request deadline. */
    limitError(action, opts) {
        if (opts.signal?.aborted) {
            return new Error('操作已取消（调用方在派发前撤销了请求）；本次动作未执行');
        }
        if (opts.deadlineAt !== undefined && Date.now() >= opts.deadlineAt) {
            return new Error('操作已超过本次请求的总时限（' + action + '）；本次动作未执行');
        }
        return null;
    }
    /** Stop the host for good; queued/new calls are rejected instead of respawning a fresh host. */
    async stop() {
        if (this.stopping)
            return;
        this.stopping = true;
        const child = this.child;
        this.child = null;
        this.failInflight(new Error('COM host stopped'));
        this.failReady(new Error('COM host stopped'));
        if (child && !child.killed) {
            // Ask the host to release the WPS instances it started (only ones it owns and that hold no
            // unsaved work) before the hard kill. A host wedged inside COM will not answer, so this waits
            // only briefly and then kills anyway - WPS is never force-closed here (FIXES 57).
            try {
                child.stdin?.write(JSON.stringify({ id: 0, action: '__shutdown', params: {} }) + '\n');
            }
            catch { }
            await new Promise((resolve) => {
                const timer = setTimeout(resolve, 4000);
                child.once('exit', () => { clearTimeout(timer); resolve(); });
            });
        }
        if (child && !child.killed) {
            this.awaitingExit = child;
            child.once('exit', () => { if (this.awaitingExit === child)
                this.awaitingExit = null; });
            try {
                child.kill();
            }
            catch {
                this.awaitingExit = null;
            }
        }
    }
    async dispatch(action, params, opts = {}) {
        await this.ensureStarted();
        const id = ++this.sequence;
        return new Promise((resolve, reject) => {
            const child = this.child;
            if (!child || !child.stdin || child.killed) {
                reject(new Error('COM host is not available'));
                return;
            }
            const limit = this.limitError(action, opts);
            if (limit) {
                reject(limit);
                return;
            }
            const normalTimeoutMs = timeoutFor(action, this.suspect);
            const remaining = opts.deadlineAt !== undefined ? Math.max(1, opts.deadlineAt - Date.now()) : undefined;
            const timeoutMs = remaining !== undefined ? Math.min(normalTimeoutMs, remaining) : normalTimeoutMs;
            const deadlineBound = remaining !== undefined && remaining <= normalTimeoutMs;
            let settled = false;
            let abortHandler = null;
            let rejectOnce = () => undefined;
            const cleanup = () => {
                clearTimeout(timer);
                if (abortHandler && opts.signal)
                    opts.signal.removeEventListener('abort', abortHandler);
            };
            const timer = setTimeout(() => {
                // A timed-out action means the host is stuck inside COM; the process is not reusable.
                // WPS itself is left running on purpose - see SUSPECT_TIMEOUT_MS.
                this.suspect = true;
                logger_1.log.warn('COM host timeout; WPS state unknown, host killed', { action, id, timeoutMs, deadlineBound });
                this.inflight = null;
                this.killChild(new Error('COM host timeout calling ' + action));
                rejectOnce(new Error((deadlineBound ? '已到本次请求的总时限：' : '操作超时：') + action + ' 超过 ' + timeoutMs + 'ms 未返回。' +
                    '状态未知：WPS 可能正被一个对话框阻塞（例如文档密码框），也可能已经无响应；' +
                    '插件不会自动关闭 WPS，以免丢掉你未保存的内容；该动作可能已经写入，重试前先核对文件。' +
                    '下一步：切到 WPS 窗口处理弹出的对话框，然后重试' +
                    '（后续快速调用/非长动作会先用 ' + SUSPECT_TIMEOUT_MS + 'ms 的短超时快速失败，' +
                    '长动作仍用正常长超时；只有一次真正读/写 WPS 成功才恢复）。'));
            }, timeoutMs);
            const resolveOnce = (value) => {
                if (settled)
                    return;
                settled = true;
                cleanup();
                resolve(value);
            };
            rejectOnce = (error) => {
                if (settled)
                    return;
                settled = true;
                cleanup();
                reject(error);
            };
            this.inflight = { id, resolve: resolveOnce, reject: rejectOnce, timer };
            if (opts.signal) {
                abortHandler = () => {
                    if (settled)
                        return;
                    // COM has no reliable cancellation. Kill the host to stop further dispatch into the
                    // potentially blocked STA, but do not kill WPS; the action may already be in flight.
                    this.suspect = true;
                    logger_1.log.warn('COM call cancelled by caller; host killed, WPS state unknown', { action, id });
                    if (this.inflight?.id === id)
                        this.inflight = null;
                    this.killChild(new Error('COM call cancelled: ' + action));
                    rejectOnce(new Error('操作已取消：' + action + '。状态未知：请求可能已经写入 WPS；请先核对文件再决定是否重试'));
                };
                opts.signal.addEventListener('abort', abortHandler, { once: true });
                if (opts.signal.aborted) {
                    abortHandler();
                    return;
                }
            }
            const frame = JSON.stringify({ id, action, params, ...(opts.guard ? { guard: opts.guard } : {}) });
            child.stdin.write(frame + '\n', (error) => {
                if (error) {
                    if (this.inflight?.id === id)
                        this.inflight = null;
                    rejectOnce(new Error('COM host write failed: ' + error.message));
                }
            });
        });
    }
    async ensureStarted() {
        if (this.stopping)
            throw new Error('COM host 已停止');
        if (this.isRunning)
            return;
        // A host killed a moment ago may still be tearing down; spawning into that window would look
        // like a second DSH session to the lease and fail for a reason the user cannot act on.
        const dying = this.awaitingExit;
        if (dying && dying.exitCode === null && dying.signalCode === null) {
            await new Promise((resolve) => {
                const timer = setTimeout(() => resolve(), 3000);
                dying.once('exit', () => { clearTimeout(timer); resolve(); });
            });
        }
        if (this.awaitingExit === dying)
            this.awaitingExit = null;
        if (this.isRunning)
            return;
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                this.readyWaiters = this.readyWaiters.filter((w) => w.timer !== timer);
                this.killChild(new Error('COM host startup timed out'));
                reject(new Error('COM host 启动超时（' + STARTUP_TIMEOUT_MS + 'ms）: ' + exports.HOST_SCRIPT));
            }, STARTUP_TIMEOUT_MS);
            this.readyWaiters.push({ resolve, reject, timer });
            if (this.child)
                return; // a start is already in flight
            logger_1.log.info('Starting resident COM host', { script: exports.HOST_SCRIPT });
            this.stderrTail = [];
            this.stdoutReader.reset();
            this.stderrDecoder = new string_decoder_1.StringDecoder('utf8');
            let child;
            try {
                child = (0, child_process_1.spawn)(exports.POWERSHELL_EXE, ['-NoProfile', '-NoLogo', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', exports.HOST_SCRIPT], {
                    windowsHide: true,
                    stdio: ['pipe', 'pipe', 'pipe'],
                    // The host records this pid in its single-instance lease, so a host left behind by a
                    // dead MCP server can be recognised as stale and taken over instead of blocking WPS.
                    env: {
                        ...process.env,
                        WPS_OFFICE_CLIENT_PID: String(process.pid),
                        WPS_OFFICE_CLIENT_STARTED_UTC: PROCESS_STARTED_UTC,
                    },
                });
            }
            catch (error) {
                this.failReady(new Error('COM host spawn failed: ' + error.message));
                return;
            }
            this.child = child;
            child.stdout?.on('data', (chunk) => this.onStdout(child, chunk));
            child.stderr?.on('data', (chunk) => this.onStderr(child, chunk));
            child.on('error', (error) => {
                if (this.child !== child)
                    return;
                this.killChild(new Error('COM host process error: ' + error.message));
            });
            child.on('exit', (code, signal) => {
                // A host that was already replaced must not be able to kill its successor: the timeout
                // path kills the old process and the caller's next call spawns a new one immediately, and
                // the old process's exit event then arrives after that new host is already attached.
                if (this.child !== child)
                    return;
                const detail = 'COM host exited (code=' + String(code) + ', signal=' + String(signal) + ')';
                this.killChild(new Error(detail + (this.stderrTail.length ? ' :: ' + this.stderrTail.join(' | ') : '')));
            });
        });
    }
    onStdout(child, chunk) {
        // Output from a host that was already replaced must not be mixed into the current buffer.
        if (this.child !== child)
            return;
        // 按字节收帧：StringDecoder 会把被切开的半个中文字留到下一次喂进来（见 Utf8LineReader）。
        for (const line of this.stdoutReader.push(chunk))
            this.onFrame(line);
    }
    onFrame(line) {
        let frame;
        try {
            frame = JSON.parse(line);
        }
        catch {
            // The protocol owns stdout; anything else is a defect worth surfacing.
            logger_1.log.warn('COM host wrote a non-JSON stdout line', { line: line.slice(0, 200) });
            return;
        }
        if (frame.ready === true) {
            const major = Number(String(frame.psVersion || '').split('.')[0]);
            if (frame.psVersion && major !== 5) {
                this.killChild(new Error('resident COM host reported PowerShell ' + frame.psVersion + '; this host requires Windows PowerShell 5.1 at ' + exports.POWERSHELL_EXE));
                return;
            }
            logger_1.log.info('Resident COM host ready', { pid: frame.pid, clientPid: frame.clientPid, psVersion: frame.psVersion, exe: exports.POWERSHELL_EXE });
            // Deliberately NOT clearing `suspect` here: a freshly spawned host saying "ready" says
            // nothing about WPS, and clearing it would hand a still-blocked WPS a full timeout again.
            this.failReady(null);
            return;
        }
        if (frame.ready === false) {
            this.killChild(new Error(String(frame.error || 'resident COM host refused to start')));
            return;
        }
        const inflight = this.inflight;
        if (!inflight || frame.id !== inflight.id) {
            logger_1.log.warn('COM host frame without a matching request', { id: frame.id });
            return;
        }
        clearTimeout(inflight.timer);
        this.inflight = null;
        // Only a successful action that actually reached WPS proves the blocked WPS is responsive
        // again. ping / local validation / TARGET_MISMATCH / unknown action never clear suspicion.
        if (frame.wpsTouched === true && frame.result?.success === true)
            this.suspect = false;
        inflight.resolve(frame.result || { success: false, error: 'COM host returned no result' });
    }
    onStderr(child, chunk) {
        if (this.child !== child)
            return;
        // stderr 是给人看的诊断文本，同样走 StringDecoder，免得中文报错被切成 U+FFFD。
        const text = this.stderrDecoder.write(chunk).trim();
        if (!text)
            return;
        // Keep a bounded diagnostic tail: this text is attached to host-exit errors that are shown
        // to the model, so one bad PowerShell stack must never inject hundreds of KB into context.
        this.stderrTail.push(text.length > 500 ? text.slice(0, 500) + '…[truncated]' : text);
        if (this.stderrTail.length > 8)
            this.stderrTail.shift();
        logger_1.log.debug('COM host stderr', { text: text.slice(0, 400) });
    }
    failReady(error) {
        const waiters = this.readyWaiters;
        this.readyWaiters = [];
        for (const waiter of waiters) {
            clearTimeout(waiter.timer);
            if (error)
                waiter.reject(error);
            else
                waiter.resolve();
        }
    }
    failInflight(error) {
        const inflight = this.inflight;
        if (!inflight)
            return;
        clearTimeout(inflight.timer);
        this.inflight = null;
        inflight.reject(error);
    }
    killChild(cause) {
        const child = this.child;
        this.child = null;
        this.stdoutReader.reset();
        if (child && !child.killed) {
            this.awaitingExit = child;
            child.once('exit', () => { if (this.awaitingExit === child)
                this.awaitingExit = null; });
            try {
                child.kill();
            }
            catch {
                this.awaitingExit = null;
            }
        }
        this.failReady(cause);
        this.failInflight(cause);
    }
}
exports.ComHost = ComHost;
/** Shared host instance used by the WPS client. */
exports.comHost = new ComHost();
exports.default = exports.comHost;
//# sourceMappingURL=com-host.js.map