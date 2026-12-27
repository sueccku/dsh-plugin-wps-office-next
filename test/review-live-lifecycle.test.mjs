// Real-WPS acceptance for lifecycle/safety behavior that static tests cannot prove:
//   1) a persisted alert-suppression marker makes a fresh host restore external WPS
//      DisplayAlerts=true, while no marker leaves the external WPS setting alone;
//   2) a real long COM action that times out (and one that is aborted in flight) kills the
//      host, reports state-unknown, keeps ping from clearing suspect, and recovers only when
//      a real WPS-touching call succeeds.
// Requires no pre-existing registered WPS app instance. Run via scripts\run-tests.ps1.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { startServer, createReport } from './lib/harness.mjs';

const require = createRequire(import.meta.url);
const { check, finish } = createReport('REVIEW LIVE LIFECYCLE TESTS');
const PS = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const root = mkdtempSync(join(tmpdir(), 'wps-review-live-lifecycle-'));
const home = join(root, 'home');
const logs = join(root, 'logs');
// Windows PowerShell 5.1 resolves its module cache under LocalApplicationData. Give the isolated
// profile a real AppData\Local so that cache lands in the temp root, never in the repo cwd.
for (const d of [home, logs, join(home, 'AppData', 'Local'), join(home, 'AppData', 'Roaming')]) mkdirSync(d, { recursive: true });

function ps(script, timeout = 30000) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const r = spawnSync(PS, ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], {
    encoding: 'utf8', timeout, windowsHide: true,
  });
  return { status: r.status, stdout: String(r.stdout || '').trim(), stderr: String(r.stderr || '').trim(), error: r.error };
}

const ROT_SCRIPT = `
$ProgressPreference='SilentlyContinue'
$o=@{}
foreach($x in @(@('Ket.Application','Workbooks','excel'),@('Kwps.Application','Documents','word'),@('Kwpp.Application','Presentations','ppt'))){
  try { $a=[Runtime.InteropServices.Marshal]::GetActiveObject($x[0]); $e=@{running=$true;count=[int]$a.($x[1]).Count}; try{$e.alerts=[bool]$a.DisplayAlerts}catch{}; $o[$x[2]]=$e }
  catch { $o[$x[2]]=@{running=$false} }
}
$o | ConvertTo-Json -Compress -Depth 4
`;
function rot() {
  const r = ps(ROT_SCRIPT);
  try { return JSON.parse(r.stdout); } catch { return { parseError: r.stdout || r.stderr || 'no output' }; }
}
function setExternalAlerts(enabled) {
  return ps(`$ProgressPreference='SilentlyContinue'; $xl=[Runtime.InteropServices.Marshal]::GetActiveObject('Ket.Application'); $xl.DisplayAlerts=$${enabled ? 'true' : 'false'}; 'SET'`);
}
function fillRange(address) {
  return ps(`$ProgressPreference='SilentlyContinue'; $xl=[Runtime.InteropServices.Marshal]::GetActiveObject('Ket.Application'); $ws=$xl.Workbooks.Item(1).Worksheets.Item(1); $ws.Range('${address}').Value2='  x  '; 'FILLED'`);
}
function cleanupExternalExcel() {
  return ps(`
$ProgressPreference='SilentlyContinue'
try {
  $xl=[Runtime.InteropServices.Marshal]::GetActiveObject('Ket.Application')
  try { $xl.DisplayAlerts=$true } catch { }
  for($i=$xl.Workbooks.Count;$i -ge 1;$i--){ try { $xl.Workbooks.Item($i).Close($false) } catch { } }
  try { $xl.Quit() } catch { }
  'QUIT'
} catch { 'NONE' }
`, 30000);
}
function serverEnv(stateDir, label) {
  return {
    HOME: home, USERPROFILE: home, WPS_OFFICE_LOG_DIR: logs,
    WPS_OFFICE_STATE_DIR: stateDir,
    WPS_OFFICE_MUTEX_NAME: 'Local\\dsh-review-live-' + label + '-' + process.pid + '-' + Date.now(),
    WPS_OFFICE_TOOLSET: 'standard', WPS_OFFICE_CAPABILITY: 'standard',
  };
}

let externalStarted = false;
let srv = null;
let host = null;
try {
  const pre = rot();
  const free = pre && pre.parseError === undefined && pre.excel && pre.word && pre.ppt && !pre.excel.running && !pre.word.running && !pre.ppt.running;
  check('precondition: no registered WPS app instance is running', free, JSON.stringify(pre));
  if (free) {
    // Start an Excel instance outside any plugin host. Visible + one workbook keeps it alive,
    // and because no host started it, the plugin must treat it as the user's instance.
    const started = ps(`
$ProgressPreference='SilentlyContinue'
$ErrorActionPreference='Stop'
$xl=New-Object -ComObject Ket.Application
$xl.Visible=$true
$xl.DisplayAlerts=$true
$null=$xl.Workbooks.Add()
$xl.Workbooks.Item(1).Worksheets.Item(1).Range('A1').Value2='live-lifecycle'
'STARTED'
`);
    externalStarted = started.status === 0 && started.stdout.includes('STARTED');
    check('external (unowned) Excel instance started', externalStarted, started.stdout.slice(-120) + ' ' + started.stderr.slice(0, 120));
  }

  if (externalStarted) {
    let state = rot();
    check('external Excel has one visible-protected workbook', state.excel?.running === true && state.excel.count === 1 && state.excel.alerts === true, JSON.stringify(state));

    // ---------- A) marker present: fresh host restores DisplayAlerts=true ----------
    const markerEnv = join(root, 'state-marker');
    mkdirSync(markerEnv, { recursive: true });
    const marker = join(markerEnv, 'alerts-suppressed.flag');
    writeFileSync(marker, 'excel', 'utf8');
    setExternalAlerts(false);
    state = rot();
    check('external Excel DisplayAlerts can be polluted to false', state.excel?.alerts === false, JSON.stringify(state));
    srv = startServer({ clientName: 'review-marker-reset', env: serverEnv(markerEnv, 'marker') });
    const resetCall = await srv.call('wps_call', { tool: 'wps_common_get_app_info', args: {} }, 60000);
    check('host starts and serves a WPS call with a reset marker', srv.ok(resetCall), srv.text(resetCall).replace(/\s+/g, ' ').slice(0, 120));
    await sleep(300);
    state = rot();
    check('startup reset restores external WPS DisplayAlerts to true', state.excel?.running === true && state.excel.alerts === true, JSON.stringify(state));
    check('startup reset removes the persisted marker', !existsSync(marker), marker);
    await srv.stop();
    srv = null;
    state = rot();
    check('external Excel remains alive after the plugin host stops (not owned)', state.excel?.running === true && state.excel.count === 1, JSON.stringify(state));

    // ---------- B) no marker: a deliberately-false external setting is left alone ----------
    setExternalAlerts(false);
    state = rot();
    check('external Excel is false again before the no-marker host starts', state.excel?.alerts === false, JSON.stringify(state));
    const noMarkerEnv = join(root, 'state-no-marker');
    mkdirSync(noMarkerEnv, { recursive: true });
    srv = startServer({ clientName: 'review-no-marker', env: serverEnv(noMarkerEnv, 'no-marker') });
    const calmCall = await srv.call('wps_call', { tool: 'wps_common_get_app_info', args: {} }, 60000);
    check('no-marker host starts and serves a WPS call', srv.ok(calmCall), srv.text(calmCall).replace(/\s+/g, ' ').slice(0, 120));
    await sleep(300);
    state = rot();
    check('without a marker, fresh host does not destroy the user setting', state.excel?.running === true && state.excel.alerts === false, JSON.stringify(state));
    await srv.stop();
    srv = null;
    setExternalAlerts(true);
    state = rot();
    check('DisplayAlerts restored to true before timeout tests', state.excel?.alerts === true, JSON.stringify(state));

    // ---------- C) real COM timeout + state recovery ----------
    const fill = fillRange('A1:B10000');
    check('20,000-cell cleanup range filled for a real slow action', fill.status === 0 && fill.stdout.includes('FILLED'), fill.stdout + ' ' + fill.stderr.slice(0, 100));
    const timeoutState = join(root, 'state-timeout');
    mkdirSync(timeoutState, { recursive: true });
    process.env.WPS_OFFICE_HOST_SCRIPT = resolve('host', 'wps-com-host.ps1');
    process.env.WPS_OFFICE_TIMEOUT_MS = '2000';
    process.env.WPS_OFFICE_LONG_TIMEOUT_MS = '3000';
    process.env.WPS_OFFICE_STARTUP_TIMEOUT_MS = '30000';
    process.env.WPS_OFFICE_SUSPECT_TIMEOUT_MS = '1000';
    process.env.WPS_OFFICE_STATE_DIR = timeoutState;
    process.env.WPS_OFFICE_MUTEX_NAME = 'Local\\dsh-review-timeout-' + process.pid + '-' + Date.now();
    process.env.HOME = home; process.env.USERPROFILE = home; process.env.WPS_OFFICE_LOG_DIR = logs;
    const { ComHost } = require('../mcp/dist/client/com-host.js');
    host = new ComHost();
    const coldPing = await host.invoke('ping', {});
    check('dedicated ComHost starts on real PowerShell 5.1', coldPing.success === true, JSON.stringify(coldPing).slice(0, 80));
    let timeoutErr = null;
    let timeoutResolved = null;
    try {
      timeoutResolved = await host.invoke('cleanData', { range: 'A1:B10000', operations: ['trim'] });
    } catch (error) {
      timeoutErr = String(error && error.message || error);
    }
    check('a slow real cleanData exceeds its timeout and rejects', timeoutErr !== null && /操作超时|已到本次请求的总时限/.test(timeoutErr), timeoutErr || JSON.stringify(timeoutResolved).slice(0, 100));
    check('timeout reports state unknown', /状态未知/.test(timeoutErr || ''), (timeoutErr || '').slice(0, 140));
    check('timeout marks ComHost suspect', host.isSuspect === true, 'isSuspect=' + host.isSuspect);
    const pingAfterTimeout = await host.invoke('ping', {});
    check('ping succeeds after timeout without touching WPS', pingAfterTimeout.success === true, JSON.stringify(pingAfterTimeout).slice(0, 80));
    check('ping does not clear suspect', host.isSuspect === true, 'isSuspect=' + host.isSuspect);
    let recovered = null;
    for (let i = 0; i < 25 && !recovered; i++) {
      await sleep(1500);
      try {
        const r = await host.invoke('getAppInfo', {});
        if (r && r.success === true) recovered = r;
      } catch { /* WPS may still be finishing the cancelled action */ }
    }
    check('a real WPS-touching call succeeds after the long action settles', !!recovered, recovered ? 'getAppInfo ok' : 'never recovered');
    check('WPS-touching success clears suspect', !!recovered && host.isSuspect === false, 'isSuspect=' + host.isSuspect);

    // ---------- D) abort in-flight real COM action ----------
    if (recovered) {
      const refill = fillRange('A1:B8000');
      check('range refilled for the abort case', refill.status === 0 && refill.stdout.includes('FILLED'), refill.stdout + ' ' + refill.stderr.slice(0, 100));
      const ac = new AbortController();
      let abortErr = null;
      const p = host.invoke('cleanData', { range: 'A1:B8000', operations: ['trim'] }, { signal: ac.signal }).catch((error) => { abortErr = String(error && error.message || error); });
      setTimeout(() => ac.abort(), 350);
      await p;
      check('in-flight abort rejects with cancellation and state unknown', abortErr !== null && /取消/.test(abortErr) && /状态未知/.test(abortErr), (abortErr || '').slice(0, 140));
      check('abort marks ComHost suspect', host.isSuspect === true, 'isSuspect=' + host.isSuspect);
      const pingAfterAbort = await host.invoke('ping', {});
      check('ping after abort succeeds and does not clear suspect', pingAfterAbort.success === true && host.isSuspect === true, JSON.stringify({ ok: pingAfterAbort.success, suspect: host.isSuspect }));
      let recovered2 = null;
      for (let i = 0; i < 20 && !recovered2; i++) {
        await sleep(1500);
        try {
          const r = await host.invoke('getAppInfo', {});
          if (r && r.success === true) recovered2 = r;
        } catch { /* still finishing */ }
      }
      check('WPS becomes responsive again after the aborted action settles', !!recovered2, recovered2 ? 'getAppInfo ok' : 'never recovered');
      check('post-abort WPS success clears suspect', !!recovered2 && host.isSuspect === false, 'isSuspect=' + host.isSuspect);
    } else {
      check('in-flight abort rejects with cancellation and state unknown', false, 'skipped because WPS did not recover from timeout');
      check('abort marks ComHost suspect', false, 'skipped');
      check('ping after abort succeeds and does not clear suspect', false, 'skipped');
      check('WPS becomes responsive again after the aborted action settles', false, 'skipped');
      check('post-abort WPS success clears suspect', false, 'skipped');
    }
  }
} catch (error) {
  check('live lifecycle test did not throw', false, String((error && error.stack) || error).slice(0, 500));
} finally {
  if (host) { try { await host.stop(); } catch { /* already gone */ } }
  if (srv) { try { await srv.stop(); } catch { /* already gone */ } }
  if (externalStarted) {
    const quit = cleanupExternalExcel();
    await sleep(1200);
    if (existsSync(join(root, 'home'))) { /* keep rm best-effort until after quit */ }
    check('external Excel was closed by the test cleanup', quit.stdout.includes('QUIT') || quit.stdout.includes('NONE'), quit.stdout.slice(0, 80));
  }
  try { rmSync(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 }); } catch { /* best effort */ }
}
finish();
