// S5: empty catch blocks are a ledger, not an accident.
//
// Every empty catch in the two hand-maintained PowerShell files must be registered here with a reason.
// A NEW empty catch fails this test until it is registered, and a REMOVED one fails until the ledger is
// tightened. The generated host/wps-actions.ps1 is not scanned: CI already asserts it is byte-identical
// to a regeneration of mcp/scripts/wps-com.ps1.
// Run: node test/silent-catch.test.mjs
import { readFileSync } from "node:fs";

/**
 * file -> { "<trimmed source line>": { count, reason } }.
 * The key is the source line containing the empty catch, normalised to single spaces, so moving the
 * code does not break the ledger but changing or adding one does.
 */
const ALLOWLIST = {
  "mcp/scripts/wps-com.ps1": {
    "try { $active.Visible = $true } catch { }": { count: 1, reason: "Get-WpsApp: show the reused instance for every kind, Excel included (FIXES 104); harmless if it refuses" },
    "try { $created.Visible = $true } catch { }": { count: 1, reason: "Get-WpsApp: same, for the freshly created instance (FIXES 104: no Excel exception)" },
    "} catch { }": { count: 13, reason: "function-level fallback: Get-WpsApp / Get-RangeAddressSafe / Get-ListObjectAddress / Get-WpsRangeImpact / Get-WpsAppRealVersion fall back to a default when the read fails, the FIXES 66 ownership record (Save-WpsOwnedApps / Clear-WpsOwnedApps) plus the per-kind reclaim quit are best effort, and Format-WpsInputPathError skips path normalisation when it throws；FIXES 86 的 setFont 读回整体降级为 warning；Close-WordDocQuietly（S5 走查新增）关不下临时文档时也要继续把余下的行做完；新增函数级 best-effort 回滚/标记/状态恢复失败时均不改变动作结论" },
    "try { Save-WpsOwnedApps } catch { }": { count: 1, reason: "Get-WpsApp: recording a newly created owned instance must not fail the action that acquired it" },
    "try { $hostStarted = [System.Diagnostics.Process]::GetCurrentProcess().StartTime.ToUniversalTime().ToString('o') } catch { }": { count: 1, reason: "Save-WpsOwnedApps: the optional host start time is diagnostic; an unreadable StartTime must not block ownership bookkeeping" },
    "try { Write-WpsJsonAtomic $path $rec } catch { }": { count: 1, reason: "orphan reclaim partial-ledger update is best effort; a failed atomic write leaves the original ledger in place" },
    "try { if ($kind -eq 'ppt') { $app.DisplayAlerts = 1 } else { $app.DisplayAlerts = $true } } catch { }": { count: 1, reason: "Reset-WpsGlobalAlertDefaults: resetting alerts on one external WPS instance is best effort, other instances still get reset" },
    "try { $app.AskToUpdateLinks = $true } catch { }": { count: 1, reason: "Reset-WpsGlobalAlertDefaults: AskToUpdateLinks may be unsupported; alerts are the security-relevant property" },
    "try { $createdName = [string]$ppt.ActivePresentation.Name } catch { }": { count: 1, reason: "createPresentation: the binding follow-up can fall back to the existing getActivePresentation lookup when Name is unavailable" },
    "try { $prevScreenUpdating = [bool]$excel.ScreenUpdating; $excel.ScreenUpdating = $false } catch { }": { count: 1, reason: "cleanData: disabling screen updating is a performance optimisation; the cleanup still runs if the property is unavailable" },
    "if ($null -ne $prevScreenUpdating) { try { $excel.ScreenUpdating = $prevScreenUpdating } catch { } }": { count: 1, reason: "cleanData: restoring ScreenUpdating after the operation is best effort, the action result is already in hand" },
    "try { $prevAlerts = Set-WpsAlertsSuppressed $word 'word' } catch { }": { count: 1, reason: "Close-WordDocQuietly (S5 walkthrough): suppressing save prompts is best effort; closing must still be attempted" },
    "try { $doc.Close(0) } catch { }": { count: 1, reason: "mail merge builds one temporary document per data row; a single failed close must not abandon the remaining rows" },
    "try { Restore-WpsAlerts $word $prevAlerts } catch { }": { count: 1, reason: "Close-WordDocQuietly: restoring DisplayAlerts is best effort, the document is already closed" },
    "try { $insertAt.InsertBreak(7) } catch { }": { count: 1, reason: "mailMerge single-document mode: a missing page break only makes the merged copy less readable, it must not stop the other records" },
    "try { $openCount = [int]$word.Documents.Count } catch { }": { count: 1, reason: "Get-ActiveWordDocument: count open documents to warn about an ambiguous active target; skip the warning if the count cannot be read" },
    "try { $app.Quit(); $closed += $kind } catch { }": { count: 1, reason: "Close-WpsAppsStartedByUs: a failed Quit only means one instance is not released" },
    "try { $app.DisplayAlerts = $prev } catch { }": { count: 1, reason: "Restore-WpsAlerts: a failed restore degrades to silence, the action result is already in hand" },
    "try { return [int]$range.Application.WorksheetFunction.CountA($range) } catch { }": { count: 1, reason: "Get-WpsRangeNonEmpty: preferred count path; falls through on failure" },
    "try { return [int]$range.Application.CountA($range) } catch { }": { count: 1, reason: "Get-WpsRangeNonEmpty: fallback count path; falls through again" },
    "try { $impact.address = Get-RangeAddressSafe $range $null } catch { }": { count: 1, reason: "Get-WpsRangeImpact: best-effort stats degrade to null/empty" },
    "try { $impact.cells = [int]$range.Count } catch { }": { count: 1, reason: "Get-WpsRangeImpact: best-effort stats degrade to null/empty" },
"try { $preview += ((([string]$doc.Comments.Item([int]$p.index).Range.Text) -replace \"[`r`n`a]\", \" \").Trim()) } catch { }": { count: 1, reason: "deleteComment: capture the note text; if it cannot be read, report without a sample (FIXES 100: trim the comment mark)" },
"try { $preview += ((([string]$doc.Comments.Item($i).Range.Text) -replace \"[`r`n`a]\", \" \").Trim()) } catch { }": { count: 1, reason: "deleteComment: same, per-item in the loop (FIXES 100: trim the comment mark)" },
"try { if ($cell.Comment) { $hadComment = $true; $oldText = ((([string]$cell.Comment.Text()) -replace \"[`r`n`a]\", \" \").Trim()) } } catch { }": { count: 2, reason: "add/deleteCellComment: read the previous note text; if it cannot be read, report without a sample (FIXES 100: trim the comment mark)" },

    "try { $prevAskLinks = [bool]$excel.AskToUpdateLinks; $excel.AskToUpdateLinks = $false } catch { }": { count: 1, reason: "openWorkbook: remember and suppress AskToUpdateLinks; skip if the property is unavailable" },
    "try { if ($null -ne $prevAskLinks) { $excel.AskToUpdateLinks = $prevAskLinks } } catch { }": { count: 1, reason: "openWorkbook: restore AskToUpdateLinks; best effort" },
    "$ver = \"\"; try { $ver = [string]$excel.Version } catch { }": { count: 1, reason: "getAppInfo: read the running WPS version; report empty if unavailable" },
    "$bld = \"\"; try { $bld = [string]$excel.Build } catch { }": { count: 1, reason: "getAppInfo: read the running WPS build; report empty if unavailable" },
    "$ver = \"\"; try { $ver = [string]$word.Version } catch { }": { count: 1, reason: "getAppInfo: read the running WPS version; report empty if unavailable" },
    "$bld = \"\"; try { $bld = [string]$word.Build } catch { }": { count: 1, reason: "getAppInfo: read the running WPS build; report empty if unavailable" },
    "$ver = \"\"; try { $ver = [string]$ppt.Version } catch { }": { count: 1, reason: "getAppInfo: read the running WPS version; report empty if unavailable" },
    "$bld = \"\"; try { $bld = [string]$ppt.Build } catch { }": { count: 1, reason: "getAppInfo: read the running WPS build; report empty if unavailable" },
    "try { $openCount = [int]$ppt.Presentations.Count } catch { }": { count: 1, reason: "Get-TargetPres: count open presentations to warn about an ambiguous active target; skip the warning if the count cannot be read" },
    "try { $openCount = [int]$excel.Workbooks.Count } catch { }": { count: 2, reason: "Get-WorksheetByParam / Resolve-Worksheet: count open workbooks to warn about an ambiguous active target; skip the warning if the count cannot be read" },
  },
  "host/wps-com-host.ps1": {
    "} catch { }": { count: 4, reason: "Update-HostState: bookkeeping must never take an action down; alert-marker startup cleanup and state-file housekeeping are best effort and must not stop the host from serving" },
    "try { Stop-Process -Id ([int]$state.hostPid) -Force -ErrorAction SilentlyContinue } catch { }": { count: 1, reason: "Acquire-HostMutex: stopping the stale host is best effort" },
    "try { if ($mutex.WaitOne(5000)) { return $mutex } } catch [System.Threading.AbandonedMutexException] { return $mutex } catch { }": { count: 1, reason: "Acquire-HostMutex: takeover failure ends in refusing to start, which the caller reports" },
    "try { $null = Close-WpsAppsStartedByUs } catch { }": { count: 1, reason: "FIXES 65 exit net: releasing our own WPS instances must never turn a clean EOF exit into a crash" },
    "try { $null = Invoke-WpsOrphanReclaim } catch { }": { count: 1, reason: "FIXES 66 reclaim is best effort; a failed reclaim must never stop the host from serving" },
    "try { $null = Save-WpsOwnedApps } catch { }": { count: 1, reason: "A4: refreshing the owned-instances record after each action keeps the reclaim-time identity check current; bookkeeping must never fail the action" },
    "try { if ($null -ne $req.params.presentationName) { $explicitTarget = [string]$req.params.presentationName } } catch { }": { count: 1, reason: "target guard: reading the explicit presentationName is best effort; missing/unreadable means fall back to the active presentation check" },
    "try { if ($null -ne $req.params.name) { $explicitTarget = [string]$req.params.name } } catch { }": { count: 2, reason: "target guard: reading close*(name) for PPT/Excel/Word is best effort; missing/unreadable means fall back to the active-object check" },
  },
};

function findEmptyCatches(file) {
  const src = readFileSync(file, "utf8");
  const lines = src.split(/\r?\n/);
  const found = [];
  const re = /\bcatch\b/g;
  let m;
  while ((m = re.exec(src))) {
    let i = m.index + m[0].length;
    while (src[i] === " " || src[i] === "\t") i++;
    if (src[i] === "[") { const close = src.indexOf("]", i); if (close < 0) continue; i = close + 1; }
    while (src[i] === " " || src[i] === "\t") i++;
    if (src[i] !== "{") continue;
    let depth = 0, j = i;
    for (; j < src.length; j++) {
      if (src[j] === "{") depth++;
      else if (src[j] === "}") { depth--; if (depth === 0) { j++; break; } }
    }
    const body = src.slice(i + 1, j - 1);
    const stripped = body.replace(/^[ \t]*#.*$/gm, "").replace(/\s+/g, "");
    if (stripped === "") {
      const line = src.slice(0, m.index).split("\n").length;
      found.push(lines[line - 1].trim().replace(/\s+/g, " "));
    }
    re.lastIndex = j;
  }
  return found;
}

const results = [];
function check(name, ok, detail) { results.push({ name, ok }); console.log((ok ? "PASS " : "FAIL ") + name + (detail ? "  " + detail : "")); }

for (const file of Object.keys(ALLOWLIST)) {
  const found = findEmptyCatches(file);
  const foundCounts = {};
  for (const line of found) foundCounts[line] = (foundCounts[line] || 0) + 1;
  const allow = ALLOWLIST[file];

  const unregistered = [];
  for (const [line, n] of Object.entries(foundCounts)) {
    const a = allow[line] ? allow[line].count : 0;
    if (n > a) unregistered.push(n - a + "x " + JSON.stringify(line.slice(0, 90)));
  }
  const stale = [];
  for (const [line, entry] of Object.entries(allow)) {
    const n = foundCounts[line] || 0;
    if (entry.count > n) stale.push(JSON.stringify(line.slice(0, 90)) + " expected " + entry.count + " found " + n);
  }
  const total = found.length;
  const allowTotal = Object.values(allow).reduce((n, e) => n + e.count, 0);

  check(file + ": no unregistered empty catch", unregistered.length === 0, unregistered.length ? unregistered.join(" | ") : total + " registered");
  check(file + ": no stale allowlist entry", stale.length === 0, stale.length ? stale.join(" | ") : "all entries still present");
  check(file + ": every entry carries a reason", Object.values(allow).every((e) => typeof e.reason === "string" && e.reason.length > 10), Object.keys(allow).length + " entries");
  check(file + ": total count matches the ledger", total === allowTotal, "found=" + total + " ledger=" + allowTotal);
}

const failed = results.filter((r) => !r.ok).length;
console.log(failed === 0 ? "SILENT CATCH TESTS OK (" + results.length + ")" : "SILENT CATCH TESTS FAILED (" + failed + "/" + results.length + ")");
process.exit(failed === 0 ? 0 : 1);
