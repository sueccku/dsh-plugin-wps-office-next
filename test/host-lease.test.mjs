// S2 acceptance: the resident host holds a single-instance lease over WPS.
//
// Two DSH sessions each starting a host used to drive the same WPS instance at the same time,
// which surfaces as "it randomly hangs" with nothing to point at. The second host must now refuse
// with a readable Chinese message, and the lease must not be able to wedge WPS forever: it is
// taken over when the recorded owner is provably dead (its process, its client, or its heartbeat).
//
// This file needs no WPS and no mcp/dist build of the client - it drives host/wps-com-host.ps1
// directly. Run: node test/host-lease.test.mjs
//
// FIXES 129: it used to read/write the REAL lease at ~/.wps-office-mcp/com-host.json and take the
// global host mutex. Running test:static while a real DSH session owned the lease therefore
// overwrote that session's lease (or failed with a misleading "another DSH session" error).
// The host now honours WPS_OFFICE_STATE_DIR + WPS_OFFICE_MUTEX_NAME, so this test is hermetic:
// all lease churn happens in a temp dir under a private mutex, and the user's own lease is
// compared byte-for-byte before/after as an explicit assertion.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const HOST = resolve('host/wps-com-host.ps1');
const POWERSHELL = process.env.WPS_OFFICE_POWERSHELL ||
  join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const STATE_DIR = mkdtempSync(join(tmpdir(), 'wps-host-lease-'));
const STATE_FILE = join(STATE_DIR, 'com-host.json');
const MUTEX_NAME = 'Local\\dsh-plugin-wps-office-next-test-' + process.pid + '-' + Date.now();
const USER_LEASE = join(homedir(), '.wps-office-mcp', 'com-host.json');
const userLeaseBefore = existsSync(USER_LEASE) ? readFileSync(USER_LEASE) : null;
process.on('exit', () => { try { rmSync(STATE_DIR, { recursive: true, force: true }); } catch { /* best effort */ } });

const results = [];
function check(name, ok, detail) { results.push({ name, ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Start a host and collect its protocol frames until it says ready (or refuses). */
function startHost(clientPid) {
  const env = {
    ...process.env,
    WPS_OFFICE_CLIENT_PID: String(clientPid),
    WPS_OFFICE_STATE_DIR: STATE_DIR,
    WPS_OFFICE_MUTEX_NAME: MUTEX_NAME,
  };
  const child = spawn(POWERSHELL, ['-NoProfile', '-NoLogo', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-File', HOST], {
    windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env,
  });
  const state = { child, frames: [], exited: null, stderr: '' };
  let buf = '';
  child.stdout.on('data', (d) => {
    buf += d.toString();
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line) continue;
      try { state.frames.push(JSON.parse(line)); } catch { /* non-protocol line */ }
    }
  });
  child.stderr.on('data', (d) => { state.stderr += d.toString(); });
  child.on('exit', (code) => { state.exited = code; });
  state.ready = async (ms = 20000) => {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline) {
      const frame = state.frames.find((f) => f.ready !== undefined);
      if (frame) return frame;
      if (state.exited !== null) return null;
      await sleep(100);
    }
    return null;
  };
  state.stop = async () => {
    // Closing stdin is how the real client ends a host (ReadLine returns null, the loop breaks).
    // Force-killing immediately afterwards races the exit notification, so it is only a fallback.
    try { state.child.stdin.end(); } catch { /* already gone */ }
    const deadline = Date.now() + 4000;
    while (Date.now() < deadline && state.exited === null) await sleep(100);
    if (state.exited === null) { try { state.child.kill(); } catch { /* already gone */ } }
    await sleep(200);
  };
  return state;
}

const leaseOf = () => { try { return JSON.parse(readFileSync(STATE_FILE, 'utf8')); } catch { return null; } };
/** The exit event is asynchronous, so an assertion right after kill() races it. */
async function waitExit(state, ms = 5000) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline && state.exited === null) await sleep(100);
  return state.exited;
}

// ---------------- first host owns the lease ----------------
const a = startHost(process.pid);
const readyA = await a.ready();
check('first host becomes ready', !!readyA && readyA.ready === true, JSON.stringify(readyA).slice(0, 110));
check('ready frame carries its own pid and the client pid', !!readyA && Number(readyA.pid) > 0 && Number(readyA.clientPid) === process.pid, readyA ? 'pid=' + readyA.pid + ' clientPid=' + readyA.clientPid : 'no frame');

const lease = leaseOf();
check('lease file records the owner and a heartbeat', !!lease && Number(lease.hostPid) === Number(readyA.pid) && !!lease.updatedUtc, JSON.stringify(lease).slice(0, 140));
check('lease file records the owning client', !!lease && Number(lease.clientPid) === process.pid, lease ? 'clientPid=' + lease.clientPid : 'no lease');

// ---------------- second host refuses ----------------
const b = startHost(process.pid);
const readyB = await b.ready();
check('second host refuses instead of racing', !!readyB && readyB.ready === false, JSON.stringify(readyB || {}).slice(0, 110));
check('the refusal is a readable Chinese message naming the cause', !!readyB && /另一个 DSH 会话/.test(String(readyB.error)) && /WPS/.test(String(readyB.error)), readyB ? String(readyB.error).slice(0, 90) : 'no frame');
const bExit = await waitExit(b);
check('the refused host exits non-zero', bExit !== null && bExit !== 0, 'exit=' + bExit);
await b.stop();

// A refused host must not have disturbed the lease holder.
check('the lease holder is unaffected by the refusal', a.exited === null, 'exited=' + a.exited);

// ---------------- A4: 心跳停更不能把**仍存活**的宿主判成过期 --------------------------------
// 改进指南 §9 P0：旧规则把「心跳超过 120s」当成过期依据，于是用户闲置两分钟之后新开一个会话，
// 就会杀掉一个完全健康的宿主（而且在新会话里看起来像"顺利拿到了租约"，问题被藏起来）。
// 这里把租约的 updatedUtc 改老一小时，hostPid / startedUtc / clientPid 保持真实不变：
// 第二个宿主必须**拒绝**，宿主 a 必须继续活着；心跳只能出现在拒绝文案里当诊断。
writeFileSync(STATE_FILE, JSON.stringify({ ...lease, updatedUtc: new Date(Date.now() - 3600 * 1000).toISOString() }), 'utf8');
const s = startHost(process.pid);
const readyS = await s.ready();
check('A4: a stale heartbeat does not make a live owner stale', !!readyS && readyS.ready === false, JSON.stringify(readyS || {}).slice(0, 140));
check('A4: the refusal reports the heartbeat as a diagnostic', !!readyS && /心跳/.test(String(readyS.error)), readyS ? String(readyS.error).slice(-60) : 'no frame');
check('A4: the live host with a stale heartbeat was NOT killed', a.exited === null, 'exited=' + a.exited);
await s.stop();
writeFileSync(STATE_FILE, JSON.stringify(lease), 'utf8');   // 还原租约，后续断言照旧

// ---------------- lease is released on exit ----------------
await a.stop();
const aExit = await waitExit(a);
check('lease holder exited', aExit !== null, 'exit=' + aExit);
const c = startHost(process.pid);
const readyC = await c.ready();
check('a new host takes the lease once the owner exits', !!readyC && readyC.ready === true, JSON.stringify(readyC || {}).slice(0, 110));
await c.stop();
check('second holder exits too', (await waitExit(c)) !== null, 'exit=' + c.exited);

// ---------------- a dead owner is taken over ----------------
// The owner is given a client pid that dies immediately, which is what a killed MCP server looks
// like from the host's side. The next host must reclaim rather than report a phantom conflict.
const dummy = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore', windowsHide: true });
const dummyPid = dummy.pid;
await sleep(200);
const d = startHost(dummyPid);
const readyD = await d.ready();
check('host with a doomed client starts', !!readyD && readyD.ready === true, JSON.stringify(readyD || {}).slice(0, 110));
check('that host is the recorded owner', Number(leaseOf()?.hostPid) === Number(readyD?.pid), 'recorded=' + leaseOf()?.hostPid + ' actual=' + readyD?.pid);
try { dummy.kill(); } catch { /* already gone */ }
await sleep(400);

const e = startHost(process.pid);
const readyE = await e.ready();
check('a stale owner (dead client) is taken over, not reported as a conflict', !!readyE && readyE.ready === true, JSON.stringify(readyE || {}).slice(0, 130));
const dExit = await waitExit(d);
check('the stale owner was stopped', dExit !== null, 'exit=' + dExit);
check('the takeover winner is the new host', Number(leaseOf()?.hostPid) === Number(readyE?.pid), 'recorded=' + leaseOf()?.hostPid + ' actual=' + readyE?.pid);
await d.stop();
await e.stop();

// ---------------- a recycled pid must not look like a live owner (FIXES 96 / W5-1) ----------------
// 真实故障：租约里的 hostPid 指向一个**早就死掉的宿主**，但那个进程号被无关进程复用了。
// 只看"这个号在不在进程表里"就会判定占用者还活着 → 新宿主**永久拒绝接管**，
// 报「检测到另一个 DSH 会话正在控制 WPS」，而系统里其实一个宿主都没有 —— 用户只能手工删租约文件。
// 这里伪造一份租约：hostPid 用一个**活着的无关进程**（本测试 spawn 的），但 startedUtc 与它的真实
// 启动时刻对不上；心跳给新的（所以"心跳过期"那条救不了场，必须靠身份核对分辨）。
const impostor = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore', windowsHide: true });
await sleep(400);
writeFileSync(STATE_FILE, JSON.stringify({
  phase: 'idle',
  hostPid: impostor.pid,
  clientPid: process.pid,
  startedUtc: '2020-01-01T00:00:00.0000000Z',
  updatedUtc: new Date().toISOString(),
  busySinceUtc: '',
  lastAction: '',
  lastMs: 0,
}), 'utf8');

const f = startHost(process.pid);
const readyF = await f.ready();
check('a recycled pid is not mistaken for a live owner', !!readyF && readyF.ready === true, JSON.stringify(readyF || {}).slice(0, 140));
check('the unrelated process holding that pid was NOT killed', impostor.exitCode === null && impostor.signalCode === null, 'exitCode=' + impostor.exitCode + ' signal=' + impostor.signalCode);
await f.stop();
try { impostor.kill(); } catch { /* already gone */ }

// ---------------- state file hygiene ----------------
const finalLease = leaseOf();
check('state file is valid JSON after the churn', !!finalLease, JSON.stringify(finalLease || {}).slice(0, 110));
check('state file never records a pid of 0', !!finalLease && Number(finalLease.hostPid) > 0, finalLease ? 'hostPid=' + finalLease.hostPid : 'none');

// ---------------- FIXES 129: no side effects on the real user state ----------------
const userLeaseAfter = existsSync(USER_LEASE) ? readFileSync(USER_LEASE) : null;
const userLeaseUntouched = userLeaseBefore === null
  ? userLeaseAfter === null
  : userLeaseAfter !== null && Buffer.compare(userLeaseBefore, userLeaseAfter) === 0;
check('the real user lease file was not created or modified', userLeaseUntouched, USER_LEASE);

const failed = results.filter((r) => !r.ok).length;
console.log(failed === 0 ? 'HOST LEASE TESTS OK (' + results.length + ')' : 'HOST LEASE TESTS FAILED (' + failed + '/' + results.length + ')');
process.exit(failed === 0 ? 0 : 1);
