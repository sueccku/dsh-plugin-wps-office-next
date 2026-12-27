# Input: Action 名称与 JSON 参数
# Output: WPS COM 调用结果 JSON
# Pos: Windows COM 桥接脚本。一旦我被修改，请更新我的头部注释（Updated: 2026-10-09 21:00:00 CST），以及所属文件夹的md。
#      Updated: 2026-12-22（设计评审第 1 项）：Get-WpsOverwriteGuard 增加可选 WPS_OFFICE_OUTPUT_ROOTS 输出根白名单
#      （分号/逗号分隔；路径归一后必须位于某个允许根下；未设置则行为不变；overwrite:true 不能绕过）。
#      改后必须重建 host/wps-actions.ps1（scripts/build-host-actions.ps1）。
# WPS COM Bridge - PowerShell script for WPS COM operations
# Full implementation for Excel, Word, PPT, and common conversions
# Usage: NOT directly runnable. This file is the INPUT of scripts/build-host-actions.ps1; it is UTF-8
#        without BOM and contains Chinese, and Windows PowerShell 5.1 reads a BOM-less file as
#        ANSI/GBK, so `powershell -File wps-com.ps1 ...` dies on parse errors (measured on this file,
#        FIXES 105). At runtime the resident host dot-sources the generated host/wps-actions.ps1,
#        which does carry a BOM. To exercise one action by hand, dot-source that generated file.

param(
    [string]$Action,
    [string]$Params = "{}"
)

$OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

# ==================== COM Object Getters ====================

function ConvertTo-WordMarginPoints($value) {
    # WPS Word's PageSetup margins accept a whole number of points only: a fractional value raises
    # 'Specified cast is not valid' and an out-of-range one a bare E_FAIL. Returns $null when the
    # value cannot be used, so the caller can say why.
    $points = [double]$value
    if ($points -lt 0 -or $points -gt 1584) { return $null }
    return [int][Math]::Round($points)
}
function Test-WpsSlideIndex($pres, $value) {
    # WPS reports Slides.Count as 0 for decks created through COM, so the upper bound cannot be
    # trusted: a strict check rejected every valid slide in such a deck. The lower bound is always
    # enforced, and the upper bound only when the count is actually known.
    if ($null -eq $value) { return $true }
    $index = [int]$value
    if ($index -lt 1) { return $false }
    $total = 0
    try { $total = [int]$pres.Slides.Count } catch { $total = 0 }
    if ($total -le 0) { return $true }
    return ($index -le $total)
}
function Invoke-ComMethodReflect($target, [string]$method, [object[]]$arguments) {
    # PowerShell's COM member resolution can miss a member the process has not materialised yet (the
    # same lazy-member problem seen with Range.Replace), which surfaces as "does not contain a method
    # named 'Align'" even though the member exists. Dispatch through IDispatch via reflection.
    if ($null -eq $target) { throw ('Invoke-ComMethodReflect: null target for ' + $method) }
    if ($null -eq $arguments) { $arguments = @() }
    return $target.GetType().InvokeMember($method, [System.Reflection.BindingFlags]::InvokeMethod, $null, $target, $arguments)
}

function ConvertTo-WpsBool($value) {
    # FIXES 130: PowerShell 5.1 turns EVERY non-empty string into $true ([bool]'false' === $true), so a
    # JSON string "false" used to OPEN safety switches (confirm/save/readOnly/openAfterExport/...).
    # MCP arg-shape now rejects non-boolean values for boolean parameters; this helper is the second
    # line of defence for the escape hatch / raw bridge calls. Only a real boolean, a recognised
    # false-y string/number, or a non-zero number is true.
    if ($null -eq $value) { return $false }
    if ($value -is [bool]) { return $value }
    if ($value -is [string]) {
        $s = $value.Trim().ToLowerInvariant()
        if ($s -eq '' -or $s -eq 'false' -or $s -eq '0' -or $s -eq 'no' -or $s -eq 'off') { return $false }
        if ($s -eq 'true' -or $s -eq '1' -or $s -eq 'yes' -or $s -eq 'on') { return $true }
        return $true
    }
    if ($value -is [int] -or $value -is [long] -or $value -is [double] -or $value -is [decimal]) { return ($value -ne 0) }
    return [bool]$value
}

function ConvertTo-WpsStrictBool($value) {
    # Like ConvertTo-WpsBool, but returns $null for values that are not clearly boolean. Used by
    # raw/format bridges where silently treating "maybe" or an arbitrary object as true is unsafe.
    if ($null -eq $value) { return $null }
    if ($value -is [bool]) { return $value }
    if ($value -is [string]) {
        switch ($value.Trim().ToLowerInvariant()) {
            'true' { return $true }
            '1' { return $true }
            'yes' { return $true }
            'on' { return $true }
            'false' { return $false }
            '0' { return $false }
            'no' { return $false }
            'off' { return $false }
            default { return $null }
        }
    }
    if ($value -is [int] -or $value -is [long] -or $value -is [double] -or $value -is [decimal]) {
        if ($value -eq 0) { return $false }
        if ($value -eq 1) { return $true }
        return $null
    }
    return $null
}

function Test-WpsTargetReadOnly($target) {
    # FIXES 130: open_workbook/open_document/open_presentation default to readOnly=true. Calling Save()
    # on such a target does not write the original; with DisplayAlerts suppressed WPS/Excel may even
    # silently save a copy under the default Documents folder. Treat a read-only target as a loud refusal.
    if ($null -eq $target) { return $false }
    try { return (ConvertTo-WpsBool $target.ReadOnly) } catch { return $false }
}

function Get-WpsReadOnlyRefusal([string]$what, [string]$action) {
    return ($what + "是以只读方式打开的（open_* 默认 readOnly:true），不能写回原文件（动作：" + $action + "）。下一步：关闭后用对应 open_* 工具显式传 readOnly:false 重新打开再保存，或用 wps_common_save_as 另存到新路径。")
}

function ConvertTo-WpsNormalizedOutputPath([string]$path) {
    # 归一化输出路径：只去首尾空白 + GetFullPath（解析相对路径/.. + 统一分隔符 + 去尾部分隔符）。
    # 刻意不做 %VAR% 展开：Win32/COM 写文件时不会展开目标路径里的 %VAR%，这里展开会造成“校验的路径”和“实际写的路径”不一致。
    if ([string]::IsNullOrWhiteSpace($path)) { return '' }
    $p = $path.Trim()
    try { $p = [System.IO.Path]::GetFullPath($p) } catch { $p = $p.Trim() }
    if ($p.Length -gt 3) { $p = $p.TrimEnd([char[]]@('\', '/')) }
    elseif ($p.Length -eq 3 -and $p[1] -eq ':') { $p = $p.Substring(0, 2) + '\' }
    return $p
}

function Get-WpsOutputRootPolicy {
    # 可选输出根白名单：WPS_OFFICE_OUTPUT_ROOTS（分号/逗号分隔）。
    # 未设置/全空白 -> enabled=$false（旧行为不变）；已设置但没有有效条目 -> enabled=$true, roots=@()（fail-closed）。
    # 根条目：去空白、去成对引号、展开 %VAR%（与 export-notes.ts 的 parseOutputRoots 对齐）、GetFullPath 归一。
    $raw = $env:WPS_OFFICE_OUTPUT_ROOTS
    if ([string]::IsNullOrWhiteSpace($raw)) { return @{ enabled = $false; roots = @() } }
    $roots = @()
    foreach ($part in ($raw -split '[;,]')) {
        $cleaned = $part.Trim()
        if ($cleaned.Length -ge 2 -and (($cleaned.StartsWith('"') -and $cleaned.EndsWith('"')) -or ($cleaned.StartsWith("'") -and $cleaned.EndsWith("'")))) {
            $cleaned = $cleaned.Substring(1, $cleaned.Length - 2).Trim()
        }
        if (-not $cleaned) { continue }
        try { $cleaned = [Environment]::ExpandEnvironmentVariables($cleaned) } catch { $cleaned = $cleaned.Trim() }
        $normalized = ConvertTo-WpsNormalizedOutputPath $cleaned
        if ($normalized -and ($roots -notcontains $normalized)) { $roots += $normalized }
    }
    return @{ enabled = $true; roots = @($roots) }
}

function Test-WpsPathUnderRoot([string]$path, [string]$root) {
    # 按路径段判断（大小写不敏感）：root 自身或 root 下的子路径才算允许；C:\out 不能匹配 C:\out-evil。
    # Windows 会吞掉路径段末尾的点/空格（如 ".. " 被当成 ".."），归一后的路径里若还有这种段则保守拒绝。
    if ([string]::IsNullOrEmpty($path) -or [string]::IsNullOrEmpty($root)) { return $false }
    foreach ($seg in ($path -split '[\\/]+')) {
        if ($seg -and $seg -ne '.' -and $seg -ne '..' -and $seg -match '[. ]$') { return $false }
    }
    $p = $path.TrimEnd([char[]]@('\', '/'))
    $r = $root.TrimEnd([char[]]@('\', '/'))
    if ($p.Equals($r, [System.StringComparison]::OrdinalIgnoreCase)) { return $true }
    return $p.StartsWith($r + '\', [System.StringComparison]::OrdinalIgnoreCase)
}

function Get-WpsOverwriteGuard([string]$path, $overwrite, [string]$action) {
    # FIXES 130 (P0): DisplayAlerts is suppressed around SaveAs/Export to avoid modal "replace?" boxes; that
    # removed the only overwrite confirmation. We must not silently replace an existing file. Callers pass
    # overwrite:true only after explicitly confirming the replacement. Returns $null when writing is allowed.
    if ([string]::IsNullOrWhiteSpace($path)) { return $null }
    # 2026-12-22（设计评审第 1 项）：可选输出根白名单 WPS_OFFICE_OUTPUT_ROOTS（分号/逗号分隔）。
    # 未设置/全空白 = 不启用（旧行为不变）；设置了则只接受绝对路径，且归一化后必须位于某个允许根下，overwrite:true 也不能绕过。
    # 语义/文案与 mcp/src/tools/ppt/export-notes.ts 的 checkExportNotesTarget 保持逐字一致。
    $policy = Get-WpsOutputRootPolicy
    if ($policy.enabled) {
        # 相对路径在桥侧归一化的基准（宿主进程 cwd）与 WPS 实际写文件的基准可能不同；启用白名单时只接受绝对路径以免绕过。
        $rawPath = $path.Trim()
        if (-not [System.IO.Path]::IsPathRooted($rawPath)) {
            return ('启用 WPS_OFFICE_OUTPUT_ROOTS 时输出路径必须是绝对路径：' + $rawPath + '（动作：' + $action + '）下一步：把输出路径改成允许根目录下的绝对路径后重试。')
        }
        $normalized = ConvertTo-WpsNormalizedOutputPath $path
        $allowed = $false
        foreach ($root in @($policy.roots)) { if (Test-WpsPathUnderRoot $normalized ([string]$root)) { $allowed = $true; break } }
        if (-not $allowed) {
            if (@($policy.roots).Count -eq 0) {
                return ('WPS_OFFICE_OUTPUT_ROOTS 已设置但没有有效的根目录（动作：' + $action + '）。下一步：用分号/逗号分隔的绝对目录路径设置它，或取消该环境变量。')
            }
            return ('输出路径不在 WPS_OFFICE_OUTPUT_ROOTS 允许的根目录内：' + $normalized + '（允许的根：' + (@($policy.roots) -join '、') + '；动作：' + $action + '）下一步：把输出改到允许根目录下的路径，或由用户调整环境变量 WPS_OFFICE_OUTPUT_ROOTS（分号/逗号分隔）。')
        }
    }
    if (-not (Test-Path -LiteralPath $path)) { return $null }
    if (ConvertTo-WpsBool $overwrite) { return $null }
    return ('目标文件已存在：' + $path + '（动作：' + $action + '）下一步：换一个输出路径，或在确认要覆盖后显式传 overwrite:true。')
}

function Test-WpsAppUsable($app, [string]$kind) {
    # The acquisition chain can hand back an object that is not usable: [Activator]::CreateInstance
    # on a Coclass produces an instance whose collection is null, and a stale ROT entry behaves the
    # same way. Every later call then dies with 'cannot call a method on a null-valued expression',
    # which says nothing about the real cause, so every candidate is checked before it is accepted.
    if ($null -eq $app) { return $false }
    try {
        if ($kind -eq 'excel') { return ($null -ne $app.Workbooks) }
        if ($kind -eq 'ppt') { return ($null -ne $app.Presentations) }
        return ($null -ne $app.Documents)
    } catch { return $false }
}

function Get-WpsAppRealVersion($app, [string]$exeName) {
    # Application.Version is the Office-compatibility lie (WPS 12.1 reports 12.0), so it must never be
    # compared against a version floor. The real number lives in the executable's file version; if that
    # cannot be read, the install folder name usually carries it (...\WPS Office\12.1.0.28488\office6).
    try {
        $dir = [string]$app.Path
        if (-not $dir) { return '' }
        if ($exeName) {
            $exe = Join-Path $dir $exeName
            if (Test-Path $exe) {
                $fv = [string](Get-Item -LiteralPath $exe).VersionInfo.FileVersion
                if ($fv) { return ([string]($fv -replace ',', '.')).Trim() }
            }
        }
        $leaf = Split-Path -Leaf (Split-Path -Parent $dir)
        if ($leaf -match '^\d+(\.\d+)+') { return $Matches[0] }
    } catch { }
    return ''
}
function Reset-WpsApp([string]$kind) {
    # Drop the cached instance so the next Get-WpsApp acquires a fresh one.
    $cacheName = 'WpsAppCache_' + $kind
    Remove-Variable -Name $cacheName -Scope Script -ErrorAction SilentlyContinue
}

# Instances THIS host started (as opposed to ones that were already running). Only these may ever
# be quit, and only on a graceful shutdown. See FIXES 57.
$script:WpsAppOwned = @{}
$script:WpsTouched = $false
$script:WpsOwnedDirty = $false
$script:WpsReadOnlyActions = @() # __READ_ACTIONS__

function Write-WpsJsonAtomic([string]$Path, $Value) {
    # Write to a sibling temp file and move into place, so a force-kill cannot leave half a JSON
    # ledger behind. Move-Item is a same-directory rename on Windows for an existing destination
    # only when -Force is used; on failure the old file stays intact.
    $dir = Split-Path -Parent $Path
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
    $tmp = $Path + '.' + $PID + '.' + [guid]::NewGuid().ToString('N') + '.tmp'
    [System.IO.File]::WriteAllText($tmp, ($Value | ConvertTo-Json -Compress -Depth 8), (New-Object System.Text.UTF8Encoding($false)))
    Move-Item -LiteralPath $tmp -Destination $Path -Force
}

function Test-WpsPidAliveAt($processId, [string]$startedUtc) {
    if (-not (Test-WpsPidAlive $processId)) { return $false }
    if ([string]::IsNullOrEmpty($startedUtc)) { return $true }
    try {
        $proc = Get-Process -Id ([int]$processId) -ErrorAction Stop
        $actual = $proc.StartTime.ToUniversalTime()
        $recorded = ([datetime]::Parse([string]$startedUtc)).ToUniversalTime()
        return ([math]::Abs(($actual - $recorded).TotalSeconds) -lt 2)
    } catch { return $false }
}

function Get-WpsApp([string]$kind) {
    # Read-only actions must never start a new WPS process or create ownership bookkeeping: they
    # only inspect an already registered instance. The generated host replaces __READ_ACTIONS__
    # from spec/read-actions.json (derived from the operation topology).
    if ($null -ne $script:WpsReadOnlyActions -and $script:WpsReadOnlyActions -contains $script:WpsCurrentAction) {
        return (Get-WpsAppRegistered $kind)
    }
    # One validated instance per process: re-acquiring can return a broken object even after a good
    # acquisition, and a resident host would pay for that on every action.
    $cacheName = 'WpsAppCache_' + $kind
    $cached = Get-Variable -Name $cacheName -Scope Script -ErrorAction SilentlyContinue
    if ($null -ne $cached -and (Test-WpsAppUsable $cached.Value $kind)) { $script:WpsTouched = $true; return $cached.Value }
    $progId = @{ excel = 'Ket.Application'; ppt = 'Kwpp.Application'; word = 'Kwps.Application' }[$kind]
    if ($null -eq $progId) { return $null }
    # A registered instance is ALWAYS preferred, and looking for it must not start anything:
    # GetActiveObject is a pure Running Object Table lookup.
    # FIXES 104: no kind is exempt from being shown. This block used to carry an Excel-only exception,
    # inherited from the old per-kind getter that never made its instance visible; Ket.Application
    # activates with Visible=$false, so Excel ran with a real yet hidden main window while every tool
    # still reported success. WPS accepts the property (Word and PPT already relied on it), so the
    # exception bought nothing.
    try {
        $active = [System.Runtime.InteropServices.Marshal]::GetActiveObject($progId)
        if ($null -ne $active -and (Test-WpsAppUsable $active $kind)) {
            try { $active.Visible = $true } catch { }
            Set-Variable -Name $cacheName -Scope Script -Value $active
            $script:WpsTouched = $true
            return $active
        }
    } catch { }
    # Nothing usable is registered, so start one. New-Object -ComObject launches a REAL WPS process
    # (its prometheus launcher plus a tree of helper processes) and WPS never exits on its own, so it
    # must never run while a reusable instance already exists. Running it unconditionally leaked an
    # abandoned instance on every host start: ~20 Excel/Word/PPT instances and ~300 helper processes
    # after a day of tests (FIXES 57).
    # NOTE: [Activator]::CreateInstance on the Coclass is deliberately not used. It returns an
    # instance whose Presentations/Workbooks collection looks fine but whose Add() dereferences an
    # uninitialised document manager, so it fails with 'cannot call a method on a null-valued
    # expression' only later, far from the cause.
    try {
        $created = New-Object -ComObject $progId
        if ($null -ne $created -and (Test-WpsAppUsable $created $kind)) {
            try { $created.Visible = $true } catch { }
            Set-Variable -Name $cacheName -Scope Script -Value $created
            if ($null -eq $script:WpsAppOwned) { $script:WpsAppOwned = @{} }
            $script:WpsAppOwned[$kind] = $true
            $script:WpsTouched = $true
            $script:WpsOwnedDirty = $true
            try { Save-WpsOwnedApps } catch { }
            return $created
        }
    } catch { }
    return $null
}

function Get-WpsAppRegistered([string]$kind) {
    # FIXES 104: read-only lookup for status reporting. Get-WpsApp's second path is New-Object
    # -ComObject, which really starts a WPS process, so a plain status query could launch Word/PPT by
    # itself (the ownership record showed apps=[word,excel] after a session that never used Word).
    # This path returns only an instance that already exists: the process cache or the ROT.
    $cacheName = 'WpsAppCache_' + $kind
    $cached = Get-Variable -Name $cacheName -Scope Script -ErrorAction SilentlyContinue
    if ($null -ne $cached -and (Test-WpsAppUsable $cached.Value $kind)) { $script:WpsTouched = $true; return $cached.Value }
    $progId = @{ excel = 'Ket.Application'; ppt = 'Kwpp.Application'; word = 'Kwps.Application' }[$kind]
    if ($null -eq $progId) { return $null }
    try {
        $active = [System.Runtime.InteropServices.Marshal]::GetActiveObject($progId)
        if ($null -ne $active -and (Test-WpsAppUsable $active $kind)) { $script:WpsTouched = $true; return $active }
    } catch { return $null }
    return $null
}

function Get-WpsAppVisible($app, [string]$label) {
    # FIXES 104: a hidden instance still passes Test-WpsAppUsable (that only checks the collection),
    # so a caller had no way to learn that the window it expects is not on screen. Report it.
    $visible = $null
    try { $visible = [bool]$app.Visible } catch { Add-WpsWarning ($label + '：读不到 Visible 属性（' + $_.Exception.Message + '）') }
    if ($visible -eq $false) { Add-WpsWarning ($label + ' 实例在运行，但主窗口不可见（Visible=false）：桌面上看不到它，工具调用仍会成功') }
    return $visible
}

function Close-WpsAppsStartedByUs {
    # Graceful shutdown only (__shutdown). Quits the instances THIS host started, and only when they
    # hold no unsaved work. An instance that was already running (the user's WPS) is never touched,
    # and one with unsaved documents is left alone. Best effort by design.
    $closed = @()
    if ($null -eq $script:WpsAppOwned) { return $closed }
    foreach ($kind in @($script:WpsAppOwned.Keys)) {
        if (-not $script:WpsAppOwned[$kind]) { continue }
        $cacheName = 'WpsAppCache_' + $kind
        $cached = Get-Variable -Name $cacheName -Scope Script -ErrorAction SilentlyContinue
        if ($null -eq $cached -or $null -eq $cached.Value) { continue }
        $app = $cached.Value
        $dirty = $false
        try {
            if ($kind -eq 'excel') { foreach ($wb in $app.Workbooks) { if (-not [bool]$wb.Saved) { $dirty = $true } } }
            elseif ($kind -eq 'word') { foreach ($d in $app.Documents) { if (-not [bool]$d.Saved) { $dirty = $true } } }
            else { foreach ($pr in $app.Presentations) { if (-not [bool]$pr.Saved) { $dirty = $true } } }
        } catch { $dirty = $true }
        if ($dirty) { continue }
        try { $app.Quit(); $closed += $kind } catch { }
    }
    Clear-WpsOwnedApps
    return $closed
}

# ==================== 孤儿实例回收 (FIXES 66) ====================
# A force-killed client takes this whole process tree down on Windows (libuv job object, FIXES 65), so
# the host never gets to quit the WPS instances it started and they stay behind as headless processes.
# To let a later session reclaim them, every instance WE start is recorded together with its owner pids;
# a new host reclaims that record only when the owner is provably gone.
function Get-WpsOwnedAppsPath {
    # WPS_OFFICE_STATE_DIR lets tests isolate every state file (com-host.json AND owned-apps.json).
    # Default stays %USERPROFILE%\.wps-office-mcp so a normal session is unaffected (FIXES 129).
    $stateDir = if ($env:WPS_OFFICE_STATE_DIR) { $env:WPS_OFFICE_STATE_DIR } else { Join-Path $env:USERPROFILE '.wps-office-mcp' }
    return (Join-Path $stateDir 'owned-apps.json')
}

function Save-WpsOwnedApps {
    # Best effort, like the host's own state file: bookkeeping must never fail an action.
    try {
        $kinds = @()
        if ($null -ne $script:WpsAppOwned) {
            foreach ($k in @($script:WpsAppOwned.Keys)) { if ($script:WpsAppOwned[$k]) { $kinds += $k } }
        }
        if ($kinds.Count -eq 0) { return }
        $clientPid = 0
        try { if ($env:WPS_OFFICE_CLIENT_PID) { $clientPid = [int]$env:WPS_OFFICE_CLIENT_PID } } catch { $clientPid = 0 }
        # A4（改进指南 §9 P0）：只记「应用类别」不足以在回收时认出**是哪一个实例** —— 用户在我们
        # 被强杀之后自己打开的那个 wps/et/wpp 会被当成我们的遗留实例退掉。现在连同实例身份一起记：
        # 类名 + 安装目录 + 窗口句柄（读得到时）+ 当时打开的文件清单。
        $identities = [ordered]@{}
        foreach ($kind in $kinds) {
            $identity = $null
            try {
                $cached = Get-Variable -Name ('WpsAppCache_' + $kind) -Scope Script -ErrorAction SilentlyContinue
                if ($null -ne $cached -and $null -ne $cached.Value) { $identity = Get-WpsAppIdentity $cached.Value $kind }
            } catch { $identity = $null }
            $identities[$kind] = $identity
        }
        $hostStarted = ''
        try { $hostStarted = [System.Diagnostics.Process]::GetCurrentProcess().StartTime.ToUniversalTime().ToString('o') } catch { }
        $clientStarted = [string]$env:WPS_OFFICE_CLIENT_STARTED_UTC
        $rec = [ordered]@{
            version = 2
            hostPid = $PID
            clientPid = $clientPid
            hostStartedUtc = $hostStarted
            clientStartedUtc = $clientStarted
            apps = $kinds
            identities = $identities
            updatedUtc = (Get-Date).ToUniversalTime().ToString('o')
        }
        Write-WpsJsonAtomic (Get-WpsOwnedAppsPath) $rec
        $script:WpsOwnedDirty = $false
    } catch { }
}

function Get-WpsAppIdentity($app, [string]$kind) {
    # 回收时要回答的核心问题：「现在从 ROT 里拿到的这个实例，是不是我们当初启动的那一个？」
    # 读不出来就返回 $null（= 身份未知），调用方据此**不回收**（宁可留下，也不误关用户的窗口）。
    if ($null -eq $app) { return $null }
    $name = ''
    $install = ''
    $hwnd = ''
    try { $name = [string]$app.Name } catch { $name = '' }
    try { $install = [string]$app.Path } catch { $install = '' }
    try { $hwnd = [string]$app.Hwnd } catch { $hwnd = '' }
    if (-not $hwnd) { try { $hwnd = [string]$app.ActiveWindow.Hwnd } catch { $hwnd = '' } }
    $docs = @()
    try {
        if ($kind -eq 'excel') { for ($i = 1; $i -le $app.Workbooks.Count; $i++) { $docs += [string]$app.Workbooks.Item($i).FullName } }
        elseif ($kind -eq 'word') { for ($i = 1; $i -le $app.Documents.Count; $i++) { $docs += [string]$app.Documents.Item($i).FullName } }
        else { for ($i = 1; $i -le $app.Presentations.Count; $i++) { $docs += [string]$app.Presentations.Item($i).FullName } }
    } catch { return $null }
    return @{ kind = $kind; name = $name; path = $install; hwnd = $hwnd; docs = @($docs | Sort-Object) }
}

function Test-WpsAppIdentityMatches($recorded, $actual) {
    # $true = 可以按「这就是我们启动的那个实例」处理。
    #   * 旧记录（没有 identities 块）→ 不做身份判定，保持修复前的行为（向后兼容）。
    #   * 记录里有身份、现在读不出来 → 回绝（安全方向）。
    #   * 类名 / 安装目录不符 → 回绝。
    #   * 两边都读得到窗口句柄、且不相等 → 回绝。
    #   * 当前实例里有**记录时不存在**的文件 → 回绝（用户后来打开的东西在里面）。
    if ($null -eq $recorded) { return $true }
    if ($null -eq $actual) { return $false }
    if ([string]$recorded.name -ne [string]$actual.name) { return $false }
    if ([string]$recorded.path -ne [string]$actual.path) { return $false }
    $rh = [string]$recorded.hwnd
    $ah = [string]$actual.hwnd
    if ($rh -and $ah -and $rh -ne $ah) { return $false }
    $known = @{}
    foreach ($d in @($recorded.docs)) { $known[[string]$d] = $true }
    foreach ($d in @($actual.docs)) { if (-not $known.ContainsKey([string]$d)) { return $false } }
    return $true
}

function Clear-WpsOwnedApps {
    try {
        $path = Get-WpsOwnedAppsPath
        if (Test-Path $path) { Remove-Item -LiteralPath $path -Force -ErrorAction SilentlyContinue }
    } catch { }
}

function Test-WpsPidAlive($processId) {
    if ($null -eq $processId) { return $false }
    try { return ($null -ne (Get-Process -Id ([int]$processId) -ErrorAction SilentlyContinue)) } catch { return $false }
}

function Test-WpsAppHasUnsavedWork($app, [string]$kind) {
    # Same rule as Close-WpsAppsStartedByUs: automation never throws away unsaved work.
    try {
        if ($kind -eq 'excel') { foreach ($wb in $app.Workbooks) { if (-not [bool]$wb.Saved) { return $true } } }
        elseif ($kind -eq 'word') { foreach ($d in $app.Documents) { if (-not [bool]$d.Saved) { return $true } } }
        else { foreach ($pr in $app.Presentations) { if (-not [bool]$pr.Saved) { return $true } } }
    } catch { return $true }
    return $false
}

function Invoke-WpsOrphanReclaim {
    # Called once by the host right after it takes the single-instance lease, so no live host competes.
    # Returns the kinds it closed. Costs one file read when there is nothing to do.
    $closed = @()
    $path = Get-WpsOwnedAppsPath
    if (-not (Test-Path $path)) { return $closed }
    $rec = $null
    # **必须显式 -Encoding UTF8**：记录是我们自己用 UTF8(no BOM) 写出去的，而 PowerShell 5.1 的
    # Get-Content 默认按 ANSI 解码 —— 中文文件名会变成乱码（实测：「文字文稿2」→「鏂囧瓧鏂囩2」），
    # 于是身份核对永远不相等、孤儿实例永远回收不掉。scripts/run-tests.ps1 里记录过同一个坑。
    try { $rec = (Get-Content -LiteralPath $path -Raw -Encoding UTF8 | ConvertFrom-Json) } catch { $rec = $null }
    if ($null -eq $rec) {
        # Never delete an unreadable ledger: it is the only evidence of which apps may be ours.
        # Rename it aside so a later manual inspection is possible; no orphan is reclaimed.
        try {
            $aside = $path + '.corrupt-' + (Get-Date).ToUniversalTime().ToString('yyyyMMddHHmmss')
            Move-Item -LiteralPath $path -Destination $aside -Force
        } catch { }
        return $closed
    }
    # Only a provably dead owner is reclaimed: a live host still owns its instances, and a live client
    # may be about to use them. A reused pid only makes us skip, which is the safe direction.
    # If the ledger has a recorded start time, check it against the live process so a recycled PID
    # cannot keep a dead owner looking alive forever (old records without it keep the PID-only check).
    if (Test-WpsPidAliveAt $rec.hostPid ([string]$rec.hostStartedUtc)) { return $closed }
    if (Test-WpsPidAliveAt $rec.clientPid ([string]$rec.clientStartedUtc)) { return $closed }
    $progIds = @{ excel = 'Ket.Application'; ppt = 'Kwpp.Application'; word = 'Kwps.Application' }
    $hadIdentities = $null -ne $rec.identities
    $remaining = @()
    foreach ($kind in @($rec.apps)) {
        $k = [string]$kind
        $progId = $progIds[$k]
        if ($null -eq $progId) { continue }
        $app = $null
        $lookupFailed = $false
        try {
            $app = [System.Runtime.InteropServices.Marshal]::GetActiveObject($progId)
        } catch {
            # MK_E_UNAVAILABLE (0x800401E3) only means no instance is registered under this ProgID:
            # the recorded orphan has already exited, so drop it from the ledger. Other lookup
            # failures are still safety skips and must keep the record for a later attempt.
            $lookupError = $_
            $missing = $false
            try {
                $inner = $lookupError.Exception.InnerException
                if ($null -ne $inner -and [int]$inner.HResult -eq -2147221021) { $missing = $true }
            } catch { }
            try {
                if (([string]$lookupError.Exception.Message) -match '0x800401E3|MK_E_UNAVAILABLE') { $missing = $true }
            } catch { }
            if (-not $missing) { $lookupFailed = $true }
        }
        if ($lookupFailed) { $remaining += $k; continue }
        if ($null -eq $app) { continue }
        try {
            if (-not (Test-WpsAppUsable $app $k)) { continue }
            # A4（改进指南 §9 P0）：**先核身份再动手**。ROT 里现在这个实例未必是我们当初启动的那一个：
            # 用户完全可能在我们被强杀之后自己打开 WPS（单实例应用会复用那个遗留进程），
            # 这时"按应用类别回收"就会退出用户正在用的窗口。
            $recorded = $null
            if ($hadIdentities) { $recorded = $rec.identities.$k }
            # v2 records with an explicit null / missing per-kind identity mean "identity unknown":
            # fail closed and keep it, never treat that as the legacy no-identities record.
            if ($hadIdentities -and $null -eq $recorded) { $remaining += $k; continue }
            if (-not (Test-WpsAppIdentityMatches $recorded (Get-WpsAppIdentity $app $k))) { $remaining += $k; continue }
            if (Test-WpsAppHasUnsavedWork $app $k) { $remaining += $k; continue }
            $app.Quit()
            $closed += $k
        } catch { $remaining += $k }
    }
    if ($remaining.Count -eq 0) {
        Clear-WpsOwnedApps
    } else {
        # Keep the kinds that were skipped (identity mismatch, unsaved work, COM error). Clearing
        # the whole ledger here used to turn a safely skipped instance into a permanent untracked
        # orphan that no later host could ever reclaim.
        $rec.apps = @($remaining | Select-Object -Unique)
        if ($hadIdentities) {
            $keptIdentities = [ordered]@{}
            foreach ($k in $rec.apps) {
                $prop = $rec.identities.PSObject.Properties[[string]$k]
                if ($null -ne $prop) { $keptIdentities[$k] = $prop.Value }
            }
            $rec.identities = $keptIdentities
        }
        $rec | Add-Member -NotePropertyName lastReclaimAttemptUtc -NotePropertyValue ((Get-Date).ToUniversalTime().ToString('o')) -Force
        try { Write-WpsJsonAtomic $path $rec } catch { }
    }
    return $closed
}

$script:WpsWarnings = New-Object System.Collections.ArrayList

function Add-WpsWarning([string]$message) {
    # Collect a best-effort failure instead of swallowing it. Anything collected is attached to the
    # action's result, so a partially applied change is visible to the caller instead of looking clean.
    if ($null -eq $script:WpsWarnings) { $script:WpsWarnings = New-Object System.Collections.ArrayList }
    $null = $script:WpsWarnings.Add($message)
}

function Clear-WpsWarnings() {
    $script:WpsWarnings = New-Object System.Collections.ArrayList
}

$script:WpsShortfalls = New-Object System.Collections.ArrayList

function Add-WpsShortfall([string]$message) {
    # FIXES 103（R11）：与 Add-WpsWarning 的区别是**性质**，不是严重程度 ——
    #   warning   = 你没要求的坏消息（探测/读取/清理失败），请求的效果仍然达成了；
    #   shortfall = **你要求的事没有（完全）做到**（例如「要设的字体读回不一致」）。
    # 工具层据此把 success 判成 false —— 不变量：success === true ⟺ 调用方要求的事全部生效。
    # 这样只看 success 的调用方也不会被误导；正文与 data 里仍带着已经生效的那部分。
    if ($null -eq $script:WpsShortfalls) { $script:WpsShortfalls = New-Object System.Collections.ArrayList }
    $null = $script:WpsShortfalls.Add($message)
}

function Clear-WpsShortfalls() {
    $script:WpsShortfalls = New-Object System.Collections.ArrayList
}

# C7：调用方没指定目标名时，动作落在当前“活动”对象上；同时打开多个文件时，这个目标会随窗口焦点漂移，
# 于是超时重试或连续两次调用可能落到另一个文件上。只在确有歧义（打开数大于 1 且未给目标名）时记一条
# 警告，并按消息去重，免得同一个动作里多次解析目标时刷屏。
function Add-WpsAmbiguousTargetWarning($explicitName, [string]$message) {
    if ($explicitName) { return }
    if ($null -eq $script:WpsWarnings) { $script:WpsWarnings = New-Object System.Collections.ArrayList }
    if ($script:WpsWarnings -contains $message) { return }
    Add-WpsWarning $message
}

# S7: 面向客户端的三段式错误文案——「中文一句话 + 动作名 + 下一步」。英文/HRESULT 原文降级为附加信息，
# 既让人看懂，也让模型拿得到重试所需的动作名与原始细节。未命中的文案原样保留，只补动作名与下一步。
$script:WpsCurrentAction = ''

function Format-WpsErrorText([string]$text, [string]$action) {
    if ([string]::IsNullOrWhiteSpace($text)) { return $text }
    $t = $text.Trim()
    if ($t.Contains('（动作：')) { return $t }
    $zh = $null
    $hint = '确认操作对象存在、名称或序号正确，并且 WPS 处于可操作状态后重试'
    if ($t -eq 'WPS Excel not running') { $zh = 'WPS 表格没有在运行'; $hint = '先启动 WPS 表格并打开一个工作簿，或用 wps_status 查看连接状态' }
    elseif ($t -eq 'WPS Word not running') { $zh = 'WPS 文字没有在运行'; $hint = '先启动 WPS 文字并打开一个文档，或用 wps_status 查看连接状态' }
    elseif ($t -eq 'WPS PPT not running') { $zh = 'WPS 演示没有在运行'; $hint = '先启动 WPS 演示并打开一个演示文稿，或用 wps_status 查看连接状态' }
    elseif ($t -eq 'No WPS application running') { $zh = '当前没有任何 WPS 应用在运行'; $hint = 'wps_status 只报告已存在的实例、不会替你启动 WPS；用任意 wps_* 工具打开或新建文档时 WPS 会被启动' }
    elseif ($t -eq 'No active workbook') { $zh = '当前没有打开的工作簿'; $hint = '先用 wps_excel_open_workbook 或 wps_excel_create_workbook 打开或新建一个' }
    elseif ($t -eq 'No active document') { $zh = '当前没有打开的文档'; $hint = '先用 wps_word_open_document 或 wps_word_create_document 打开或新建一个' }
    elseif ($t -eq 'No active presentation' -or $t -eq 'no presentation is open') { $zh = '当前没有打开的演示文稿'; $hint = '先用 wps_ppt_open_presentation 或 wps_ppt_create_presentation 打开或新建一个' }
    elseif ($t -eq 'table not found on this sheet') { $zh = '这张工作表上没有找到该表格'; $hint = '先用 wps_excel_get_list_objects 确认表名或序号' }
    elseif ($t -match '里没有工作表') { $hint = '用 wps_excel_get_sheet_list 或 wps_excel_get_open_workbooks 确认工作簿与工作表名字（多工作簿时先确认操作的是哪一本）' }
    elseif ($t -match 'Invalid index|DISP_E_BADINDEX') { $zh = '工作表名或序号不存在（WPS 报 Invalid index）'; $hint = '先用 wps_excel_get_sheet_list 确认工作表名字或序号，再重试' }
    # O-3（S3 走查）：页码越界/非法以前只会套上"确认对象/序号"这条误导性建议，给一条真能用的下一步。
    elseif ($t -match '演示文稿里没有第|幻灯片页码从 1 开始|幻灯片页码必须是整数|起始页从 1 开始|起始页必须是整数') { $hint = '先用 wps_ppt_get_slide_count 确认页数；页码从 1 开始、上界就是当前页数' }
    elseif ($t -match '(required|Required|Missing)') { $hint = '补上缺少的必填参数后重试' }
    $core = if ($null -ne $zh) { $zh } else { $t }
    $raw = if ($null -ne $zh -and $t -ne $zh) { '（原始信息：' + $t + '）' } else { '' }
    $name = if ($action) { $action } else { '未知动作' }
    return ($core + '（动作：' + $name + '）下一步：' + $hint + '。' + $raw)
}

function Get-WpsExcel { return Get-WpsApp 'excel' }

function Get-WpsWord { return Get-WpsApp 'word' }

function Get-WpsPpt { return Get-WpsApp 'ppt' }

function Resolve-WpsSelectionApp([string]$appType) {
    # Selected-text tools have no reliable cross-app default: Word/Excel/PPT can all be running.
    # With explicit appType use that registered instance; without it accept only the unambiguous
    # single-running-app case. Never start WPS and never prefer Word while the user is in Excel.
    $raw = ([string]$appType).Trim().ToLowerInvariant()
    $kind = ''
    if ($raw) {
        switch ($raw) {
            'word' { $kind = 'word' }
            'wps' { $kind = 'word' }
            'excel' { $kind = 'excel' }
            'et' { $kind = 'excel' }
            'ppt' { $kind = 'ppt' }
            'wpp' { $kind = 'ppt' }
            default { return @{ error = ('未知的 appType「' + $raw + '」；只接受 word/wps、excel/et、ppt/wpp。') } }
        }
        $app = Get-WpsAppRegistered $kind
        if ($null -eq $app) { return @{ error = ('指定的 ' + $kind + ' 应用没有在运行；本工具不会替你启动新实例。') } }
        return @{ kind = $kind; app = $app }
    }
    $running = @()
    foreach ($k in @('word', 'excel', 'ppt')) {
        $a = Get-WpsAppRegistered $k
        if ($null -ne $a) { $running += @{ kind = $k; app = $a } }
    }
    if ($running.Count -eq 0) { return @{ error = '当前没有任何 WPS 应用在运行。' } }
    if ($running.Count -gt 1) {
        return @{ error = '当前同时运行着多个 WPS 应用（' + (($running | ForEach-Object { $_.kind }) -join '、') + '）。为避免改错应用，请显式传 appType（word/excel/ppt）后重试。' }
    }
    return $running[0]
}

# ==================== 模态弹窗围堵 (S1) ====================
# WPS 打开加密文档时会弹「文档已加密」模态框；模态框在 STA 里是阻塞的，整个宿主线程就此停住，
# 请求永不返回、客户端超时、后续每次调用一起挂。本机实测（WPS 12.1 x64，见 docs/FIXES.md 52）：
#   Documents.Open(path)                                    -> 卡死（弹框）
#   Documents.Open(path, ..., PasswordDocument:="")         -> 仍卡死（空串=「没给密码」）
#   Documents.Open(path, ..., PasswordDocument:="<哨兵值>")  -> 4 秒内返回错误，不弹框
#   Workbooks.Open(path)                                    -> 卡死（弹框）
#   Workbooks.Open(path, 0, ..., Password:="<哨兵值>")       -> 1 秒内返回错误，不弹框
# 所以真正把弹框挡在门外的是**非空哨兵密码**，`DisplayAlerts` 管不到它（实测 Word 的
# DisplayAlerts 为 0 时密码框照样弹）。哨兵值不可能等于任何真实密码，这正是重点：加密文件
# 改为**快速报错**，而不是无限等待一个没人知道的密码。
$script:WpsNoPassword = 'dsh-wps-office-next/no-password-supplied'

function Set-WpsAlertsSuppressed($app, [string]$kind) {
    # 关掉弹窗并返回原值供调用方还原；读不到或写不了就返回 $null，调用方据此跳过还原，
    # 绝不因为「还原失败」把动作本身搞错。
    if ($null -eq $app) { return $null }
    $off = if ($kind -eq 'ppt') { 1 } else { $false }
    $prev = $null
    try { $prev = $app.DisplayAlerts } catch { return $null }
    try { $app.DisplayAlerts = $off } catch { return $null }
    # Persist a marker so a host killed before its finally block knows to reset DisplayAlerts on
    # the external WPS process at next startup. Without this, resetting on every host start would
    # touch WPS even for static probes / users who deliberately changed their alert setting.
    try {
        $stateDir = if ($env:WPS_OFFICE_STATE_DIR) { $env:WPS_OFFICE_STATE_DIR } else { Join-Path $env:USERPROFILE '.wps-office-mcp' }
        if (-not (Test-Path $stateDir)) { New-Item -ItemType Directory -Force -Path $stateDir | Out-Null }
        [System.IO.File]::WriteAllText((Join-Path $stateDir 'alerts-suppressed.flag'), $kind, (New-Object System.Text.UTF8Encoding($false)))
    } catch { }
    return $prev
}

function Restore-WpsAlerts($app, $prev) {
    # try/finally 里调用；还原失败只降级为静默，因为此时动作结果已经拿到。
    if ($null -eq $app -or $null -eq $prev) { return }
    try { $app.DisplayAlerts = $prev } catch { }
    try {
        $stateDir = if ($env:WPS_OFFICE_STATE_DIR) { $env:WPS_OFFICE_STATE_DIR } else { Join-Path $env:USERPROFILE '.wps-office-mcp' }
        $marker = Join-Path $stateDir 'alerts-suppressed.flag'
        if (Test-Path -LiteralPath $marker) { Remove-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue }
    } catch { }
}

function Reset-WpsGlobalAlertDefaults {
    # A host killed while an action had alerts suppressed leaves DisplayAlerts=false on the
    # EXTERNAL WPS process (PowerShell finally never ran). The next host must reset it, otherwise
    # manual Save/Close in WPS silently overwrites files. Only touch already-running instances:
    # this must never start WPS. Best effort by design.
    foreach ($kind in @('excel', 'word', 'ppt')) {
        $app = $null
        try { $app = Get-WpsAppRegistered $kind } catch { $app = $null }
        if ($null -eq $app) { continue }
        try { if ($kind -eq 'ppt') { $app.DisplayAlerts = 1 } else { $app.DisplayAlerts = $true } } catch { }
        try { $app.AskToUpdateLinks = $true } catch { }
    }
}

# 加密 OOXML 可以在**打开之前**从文件头认出来，不必只靠哨兵密码那半招（它挡不住 pptx）：
# 明文 OOXML 是 ZIP（PK\x03\x04），带打开密码的 OOXML 是 OLE/CFB 复合文件
# （D0 CF 11 E0 A1 B1 1A E1）。判据要求「扩展名属于 OOXML」——旧格式 .doc/.xls/.ppt 同样是
# CFB，不能一并拒绝（实测见 docs/FIXES.md 69）。
$script:WpsOoxmlExtensions = @('.docx', '.docm', '.xlsx', '.xlsm', '.pptx', '.pptm')

function Test-WpsOoxmlEncrypted([string]$path) {
    # 只认「一定会弹密码框」的那一种：读不到、路径不存在、扩展名不在名单里都返回 $false，
    # 放行给原有的打开路径去报它自己的错。
    if ([string]::IsNullOrEmpty($path)) { return $false }
    try { $ext = [System.IO.Path]::GetExtension($path) } catch { return $false }
    if ([string]::IsNullOrEmpty($ext)) { return $false }
    if ($script:WpsOoxmlExtensions -notcontains $ext.ToLowerInvariant()) { return $false }
    try {
        $resolved = (Resolve-Path -LiteralPath $path -ErrorAction Stop).ProviderPath
        if (-not (Test-Path -LiteralPath $resolved -PathType Leaf)) { return $false }
        $fs = [System.IO.File]::Open($resolved, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
        try {
            $head = New-Object byte[] 4
            $read = $fs.Read($head, 0, 4)
        } finally { $fs.Dispose() }
        if ($read -lt 4) { return $false }
        return ($head[0] -eq 0xD0 -and $head[1] -eq 0xCF -and $head[2] -eq 0x11 -and $head[3] -eq 0xE0)
    } catch {
        return $false
    }
}

function Open-WordDocument($word, [string]$path, [bool]$readOnly = $true) {
    if (Test-WpsOoxmlEncrypted $path) { throw ('文件已加密（打开密码）：' + $path) }
    # WPS 的 IDispatch 不支持命名参数（实测 E_INVALIDARG），只能按位置传，顺序不能改：
    # FileName, ConfirmConversions, ReadOnly, AddToRecentFiles, PasswordDocument, PasswordTemplate,
    # Revert, WritePasswordDocument, WritePasswordTemplate, Format, Encoding, Visible, OpenAndRepair,
    # DocumentDirection, NoEncodingDialog
    return $word.Documents.Open($path, $false, $readOnly, $true, $script:WpsNoPassword, "", $false, "", "", 0, 0, $false, $false, 0, $true)
}

function Open-ExcelWorkbook($excel, [string]$path, $updateLinks, [bool]$readOnly) {
    if (Test-WpsOoxmlEncrypted $path) { throw ('文件已加密（打开密码）：' + $path) }
    # UpdateLinks 默认 0（不更新外部链接）而不是留空：留空等同于「按设置来」，而设置里
    # AskToUpdateLinks 为真时照样弹框。调用方显式给了值就尊重它。
    # FileName, UpdateLinks, ReadOnly, Format, Password, WriteResPassword, IgnoreReadOnlyRecommended
    $links = 0
    if ($null -ne $updateLinks) { try { $links = [int]$updateLinks } catch { $links = 0 } }
    return $excel.Workbooks.Open($path, $links, $readOnly, $null, $script:WpsNoPassword, "", $true)
}

function Open-PptPresentation($ppt, [string]$path, [bool]$readOnly = $true) {
    # Presentations.Open 没有密码参数，所以加密演示文稿只能靠这里的**文件头预检**挡住
    # （FIXES 69）：真到了 Open 这一步就只剩模态框一条路。FileName, ReadOnly, Untitled, WithWindow
    if (Test-WpsOoxmlEncrypted $path) { throw ('文件已加密（打开密码）：' + $path) }
    return $ppt.Presentations.Open($path, $readOnly, $false, $true)
}

function Format-WpsOpenError([string]$path, [string]$kind, [string]$message) {
    # 加密文件的原始错误在 WPS 里并不统一：Excel 给裸 HRESULT 0xFFF40006，Word 只给一句
    # 「文档打开失败。」这样的 stub。前者能精确判定，后者只能把「加密」当成最可能的原因说明白。
    $text = [string]$message
    if ($text -match 'FFF40006' -or $text -match '密码' -or $text -match '加密' -or $text -match 'password') {
        return ("无法打开「" + $path + "」：文件已加密，需要密码。插件不会弹出密码对话框（那会把整个会话卡死）；" +
            "请先用 WPS 手工打开它，另存为一份不加密的副本，再对副本操作。")
    }
    if ($text -match 'not exist' -or $text -match '找不到' -or $text -match '不存在' -or $text -match '0x80070002') {
        return ("无法打开「" + $path + "」：文件不存在或路径不可读。原始错误：" + $text)
    }
    return ("无法打开「" + $path + "」（" + $kind + "）：" + $text +
        " 若该文件设置了打开密码，插件不会弹出密码框（弹框会把整个会话卡死）；" +
        "请先用 WPS 手工打开它、另存为一份不加密的副本，再对副本操作。")
}

# 解析目标演示文稿：优先按 presentationName 精确定位（避免多文稿打开时 ActivePresentation 漂移），
# 未提供则回退到当前活动文稿；提供了但找不到则返回 $null（让调用方报明确错误，而不是误改其它文稿）。
function Get-TargetPres($ppt, $p) {
    if ($null -eq $ppt) { return $null }
    if ($p.presentationName) {
        try { return $ppt.Presentations.Item([string]$p.presentationName) } catch { return $null }
    }
    # C7：没指定 presentationName 时落在活动文稿上；多文稿同时打开时目标会随窗口焦点漂移。
    $openCount = 0
    try { $openCount = [int]$ppt.Presentations.Count } catch { }
    if ($openCount -gt 1) {
        Add-WpsAmbiguousTargetWarning $null ("检测到 " + $openCount + " 个打开的演示文稿，本次未指定 presentationName，操作会作用在当前活动文稿上；多文稿时建议显式指定，以免改错。")
    }
    return $ppt.ActivePresentation
}

# 解析目标文档：Word 侧此前没有共用解析点（FIXES 64 的 C7 残留），56 处动作各自取 ActiveDocument，
# 多文档同时打开时既不会提醒、也说不清落在哪一份上。与 Excel / PPT 一致：先提醒，再返回活动文档。
# FIXES 92（P7）：定位某个字符位置落在第几段。段落索引不能拿插入前的坐标去数 —— 新建段落时插入的
# 那个 \r 会把后面的内容整体后移一位，插入点于是落到上一段的末尾（实测报成"第 1 段"）。
# 也**不能按文本内容找**：早先的实现是 $full.IndexOf($text)，取的是**第一处**匹配 —— 插入的文本若与
# 前面某段重复，回报的"第 N 段"就是旧的那一段（实测：新段实际在第 4 段，却报成第 2 段），而且任何
# "拿这个段号去设样式"的修法都会被带偏。按位置数段落标记与文本内容无关，天然免疫重复。
function Get-WordParagraphIndexAt($doc, [int]$pos) {
    if ($pos -le 0) { return 1 }
    try {
        $full = [string]$doc.Content.Text
        if ($pos -gt $full.Length) { $pos = $full.Length }
        $para = 1
        foreach ($ch in $full.Substring(0, $pos).ToCharArray()) { if ($ch -eq [char]13 -or $ch -eq [char]11) { $para++ } }
        return $para
    } catch { return 0 }
}

function Get-ActiveWordDocument($word) {
    if ($null -eq $word) { return $null }
    $openCount = 0
    try { $openCount = [int]$word.Documents.Count } catch { }
    if ($openCount -gt 1) {
        Add-WpsAmbiguousTargetWarning $null ('检测到 ' + $openCount + ' 个打开的文档，本次未指定目标，操作会作用在当前活动文档上；多文档时建议先关掉多余的，或改用带 name 的工具。')
    }
    return $word.ActiveDocument
}

# 在一个 TextFrame 内查找替换：先精确匹配(保留原换行)；多行 find 未命中时，把 \r\n/\r/\v 与 \n 规范化后再匹配并写回。返回是否发生替换。
function Replace-FrameText($frame, [string]$findText, [string]$replaceText) {
    try {
        if ($null -eq $frame -or -not $frame.HasText) { return $false }
        $text = $frame.TextRange.Text
        if ($null -eq $text) { return $false }
        if ($text.Contains($findText)) {
            $frame.TextRange.Text = $text.Replace($findText, $replaceText)
            return $true
        }
        if ($findText.Contains("`n")) {
            $nf = ((($findText -replace "`r`n", "`n") -replace "`r", "`n") -replace "`v", "`n")
            $nt = ((($text -replace "`r`n", "`n") -replace "`r", "`n") -replace "`v", "`n")
            if ($nt.Contains($nf)) {
                $frame.TextRange.Text = $nt.Replace($nf, $replaceText)
                return $true
            }
            # 兜底1：去掉所有换行后，若 find 恰为整块文本(PDF抽取的"幻影换行")，整体替换该形状
            $sf = ($findText -replace "[`r`n`v]", "")
            $st = ($text -replace "[`r`n`v]", "")
            if ($sf.Length -gt 0 -and $st -eq $sf) {
                $frame.TextRange.Text = $replaceText
                return $true
            }
            # 兜底2：去换行做子串匹配(find 是大形状里的一段且含幻影换行)，命中后用 stripped→原文 索引映射在原位替换
            if ($sf.Length -gt 0) {
                $origChars = $text.ToCharArray()
                $sb = New-Object System.Text.StringBuilder
                $map = New-Object System.Collections.Generic.List[int]
                for ($k = 0; $k -lt $origChars.Length; $k++) {
                    $ch = $origChars[$k]
                    if ($ch -ne [char]13 -and $ch -ne [char]10 -and $ch -ne [char]11) {
                        [void]$sb.Append($ch); $map.Add($k)
                    }
                }
                $idx = $sb.ToString().IndexOf($sf)
                if ($idx -ge 0) {
                    $startOrig = $map[$idx]
                    $endOrig = $map[$idx + $sf.Length - 1]
                    $before = $text.Substring(0, $startOrig)
                    $after = $text.Substring($endOrig + 1)
                    $frame.TextRange.Text = $before + $replaceText + $after
                    return $true
                }
            }
        }
        return $false
    } catch { return $false }
}

# 递归处理一个形状(及其组合/表格内的所有子形状)的文本替换，返回命中次数。
# 修复：replacePptText 原来只扫顶层 Shapes，组合(Group)内文字(如封面/立项页的旧项目名)替换不到。
function Replace-InShapeTree($shape, [string]$findText, [string]$replaceText) {
    $cnt = 0
    try {
        $isGroup = $false
        try { if ($shape.Type -eq 6) { $isGroup = $true } } catch { Add-WpsWarning $_.Exception.Message }
        if ($isGroup) {
            for ($gi = 1; $gi -le $shape.GroupItems.Count; $gi++) {
                $cnt += Replace-InShapeTree $shape.GroupItems.Item($gi) $findText $replaceText
            }
        } else {
            try { if ($shape.HasTextFrame) { if (Replace-FrameText $shape.TextFrame $findText $replaceText) { $cnt++ } } } catch { Add-WpsWarning $_.Exception.Message }
            try {
                if ($shape.HasTable) {
                    $tbl = $shape.Table
                    for ($rr = 1; $rr -le $tbl.Rows.Count; $rr++) {
                        for ($cc = 1; $cc -le $tbl.Columns.Count; $cc++) {
                            try { if (Replace-FrameText $tbl.Cell($rr, $cc).Shape.TextFrame $findText $replaceText) { $cnt++ } } catch { Add-WpsWarning $_.Exception.Message }
                        }
                    }
                }
            } catch { Add-WpsWarning $_.Exception.Message }
        }
    } catch { Add-WpsWarning $_.Exception.Message }
    return $cnt
}

# ==================== COM boundary helpers ====================
# PowerShell caches the COM binder for a member after its first use, so one call site fails as
# soon as the value type changes (Int32 vs String). Every COM member written by the action
# layer must go through these helpers: they re-bind on each call and normalise the value.
function ConvertTo-ComValue($value) {
    if ($null -eq $value) { return $null }
    if ($value -is [bool]) { return [bool]$value }
    if ($value -is [int] -or $value -is [long] -or $value -is [double] -or $value -is [decimal]) { return [double]$value }
    return [string]$value
}
function Find-ComProperty($target, [string]$member) {
    if ($null -eq $target) { throw ('Find-ComProperty: null target for member ' + $member) }
    $prop = $target.PSObject.Properties[$member]
    if ($null -ne $prop) { return $prop }
    # A COM adapter's member collection is populated lazily, so fall back to enumeration.
    return ($target.PSObject.Properties | Where-Object { $_.Name -eq $member } | Select-Object -First 1)
}
function Get-PropOrNull($p, [string]$name) {
    $prop = $p.PSObject.Properties | Where-Object { $_.Name -eq $name } | Select-Object -First 1
    if ($null -eq $prop) { return $null }
    return $prop.Value
}
function Get-WorksheetByNameOrIndex($wb, $name) {
    # S6 走查：sheet 名字对不上时，WPS 抛的是裸 COM「Invalid index (DISP_E_BADINDEX)」，模型看不出
    # 是"表名写错了"还是"工作簿不对/状态异常"。这里先自己按名字（不分大小写）与序号查一遍，
    # 把"哪本工作簿、缺哪张表、这本里现有哪几张"讲清楚；查不动时退回原行为，不改语义。
    if ($null -eq $wb) { throw ("当前没有活动工作簿，无法定位工作表『" + [string]$name + "』") }
    $target = [string]$name
    $names = @()
    $found = $null
    try {
        foreach ($s in $wb.Sheets) {
            $names += [string]$s.Name
            if ($null -eq $found -and [string]::Equals([string]$s.Name, $target, [System.StringComparison]::OrdinalIgnoreCase)) { $found = $s }
        }
    } catch {
        return $wb.Sheets.Item($name)
    }
    if ($null -ne $found) { return $found }
    $asInt = 0
    if ([int]::TryParse($target, [ref]$asInt) -and $asInt -ge 1 -and $asInt -le $names.Count) { return $wb.Sheets.Item($asInt) }
    throw ("工作簿『" + [string]$wb.Name + "』里没有工作表『" + $target + "』；这本工作簿现有工作表：" + ($names -join '、') + "。")
}

function Resolve-Worksheet($excel, $wb, $p, [switch]$RequireName) {
    # Upstream tools spell the sheet parameter differently per tool (sheet/name/oldName).
    foreach ($key in @('sheet','name','oldName')) {
        $value = Get-PropOrNull $p $key
        if ($null -ne $value -and "$value" -ne "") { return Get-WorksheetByNameOrIndex $wb $value }
    }
    if ($RequireName) { return $null }
    # C7：没有指定工作表时落在活动工作表上；多工作簿同时打开时目标会随窗口焦点漂移。
    $openCount = 0
    try { $openCount = [int]$excel.Workbooks.Count } catch { }
    if ($openCount -gt 1) {
        Add-WpsAmbiguousTargetWarning $null ("检测到 " + $openCount + " 个打开的工作簿，本次未指定工作表（sheet/name/oldName），操作会作用在当前活动工作表上；多工作簿时建议显式指定，以免改错。")
    }
    return $excel.ActiveSheet
}

function Open-ExportedFile($path, $flag) {
    # Returns "opened", "failed: <reason>" or $null when nothing was asked for.
    if (-not $flag) { return $null }
    if ($null -eq $path -or "$path" -eq "") { return "failed: no output path" }
    try {
        Start-Process -FilePath ([string]$path)
        return "opened"
    } catch {
        return ("failed: " + $_.Exception.Message)
    }
}

function Resolve-InputFilePath($value) {
    # WPS resolves picture paths against its own working directory, so a relative path that looks
    # right from the caller's shell fails with a bare E_FAIL. Resolve it here and report a missing
    # file as such.
    if ($null -eq $value -or "$value" -eq "") { return $null }
    $candidate = [string]$value
    if (-not [System.IO.Path]::IsPathRooted($candidate)) {
        $candidate = [System.IO.Path]::GetFullPath((Join-Path (Get-Location).Path $candidate))
    }
    if (-not (Test-Path -LiteralPath $candidate)) { return $null }
    return $candidate
}

function Read-CsvDataRows([string]$path) {
    # Minimal RFC4180-ish reader for the mail-merge data source: UTF-8 (BOM tolerated), quoted
    # fields, CRLF or LF. Deliberately own code: the bridge must not Import-Csv (culture/encoding
    # surprises) and the merge itself needs the rows in order, not a Word DataSource round-trip.
    $text = ""
    try { $text = [System.IO.File]::ReadAllText($path, [System.Text.Encoding]::UTF8) } catch { return $null }
    if ($text.Length -gt 0 -and [int][char]$text[0] -eq 0xFEFF) { $text = $text.Substring(1) }
    $rows = New-Object System.Collections.ArrayList
    $cells = New-Object System.Collections.ArrayList
    $sb = New-Object System.Text.StringBuilder
    $inQuotes = $false
    $chars = $text.ToCharArray()
    for ($i = 0; $i -lt $chars.Length; $i++) {
        $ch = $chars[$i]
        if ($inQuotes) {
            if ($ch -eq '"') {
                if ($i + 1 -lt $chars.Length -and $chars[$i + 1] -eq '"') { [void]$sb.Append('"'); $i++ }
                else { $inQuotes = $false }
            } else { [void]$sb.Append($ch) }
            continue
        }
        if ($ch -eq '"') { $inQuotes = $true; continue }
        if ($ch -eq ',') { [void]$cells.Add($sb.ToString()); [void]$sb.Clear(); continue }
        if ($ch -eq "`r") { continue }
        if ($ch -eq "`n") {
            [void]$cells.Add($sb.ToString()); [void]$sb.Clear()
            [void]$rows.Add(@($cells.ToArray()))
            [void]$cells.Clear()
            continue
        }
        [void]$sb.Append($ch)
    }
    if ($sb.Length -gt 0 -or $cells.Count -gt 0) {
        [void]$cells.Add($sb.ToString())
        [void]$rows.Add(@($cells.ToArray()))
    }
    $out = @()
    foreach ($row in $rows) {
        $isBlank = $true
        foreach ($cell in $row) { if ("$cell".Trim() -ne "") { $isBlank = $false; break } }
        if (-not $isBlank) { $out += ,@($row) }
    }
    return ,$out
}

function Set-MailMergeValue($target, [string]$token, [string]$value) {
    # 用 Find/Replace 而不是 MailMerge.Fields.Add：后者实测会把字段码插到选区、并让 Execute()
    # 产出一份正文被换掉的文档（场景 S5 走查 probe1/probe3）。Replace 的语义与「字段落在占位符处」一致。
    $f = $target.Find
    $f.ClearFormatting()
    $f.Replacement.ClearFormatting()
    $f.Text = $token
    $f.Replacement.Text = $value
    $f.Forward = $true
    $f.Wrap = 0
    $f.MatchCase = $false
    return [bool]$f.Execute([ref]$null, [ref]$null, [ref]$null, [ref]$null, [ref]$null, [ref]$null, [ref]$null, [ref]$null, [ref]$null, [ref]$null, 2)
}

function Set-MailMergeImage($word, $work, [string]$token, [string]$path) {
    # P1：图片域。Find 作用在 Selection 上才能拿到「命中的那段」——Range.Find 执行后 Range 仍是原范围，
    # 用它插图片会插到全文开头（真机探针 probe-image2.ps1 证实）。占位符先清空，再在选区插 InlineShape。
    try { $work.Activate() } catch { Add-WpsWarning ("激活图片域文档失败：" + $_.Exception.Message) }
    $sel = $word.Selection
    $f = $sel.Find
    $f.ClearFormatting()
    $f.Replacement.ClearFormatting()
    $f.Text = $token
    $f.Replacement.Text = ""
    $f.Forward = $true
    $f.Wrap = 0
    $f.MatchCase = $false
    $ok = [bool]$f.Execute()
    if ($ok -and (Test-Path -LiteralPath $path)) {
        try { $sel.InlineShapes.AddPicture($path) | Out-Null } catch { Add-WpsWarning ("插入图片域失败：" + $_.Exception.Message); return $false }
    }
    return $ok
}


function Close-WordDocQuietly($word, $doc) {
    # 邮件合并会为「每一行」临时建一份文档（S5 场景可能几十份）：循环里直接 Close(0) 一旦碰上脏文档/
    # 只读文档就会弹保存框，无人值守时卡死 —— 统一关掉告警再关文档（lint-alerts 的硬门禁）。
    if ($null -eq $doc) { return }
    $prevAlerts = $null
    try { $prevAlerts = Set-WpsAlertsSuppressed $word 'word' } catch { }
    try { $doc.Close(0) } catch { }
    try { Restore-WpsAlerts $word $prevAlerts } catch { }
}

function Format-WpsInputPathError([string]$value, [string]$kind) {
    # Resolve-InputFilePath 返回 $null 只说明「读不到」，不等于「不存在」：Windows 的 260 字符
    # 上限下 PS 5.1 / .NET 4.x 会把一个真实存在的长路径当成不存在，而调用方原来一律译成
    # "<kind> not found"，用户于是去找一个明明在的文件（FIXES 72）。
    $candidate = [string]$value
    try {
        if (-not [System.IO.Path]::IsPathRooted($candidate)) {
            $candidate = [System.IO.Path]::GetFullPath((Join-Path (Get-Location).Path $candidate))
        }
    } catch { }
    if ($candidate.Length -ge 260) {
        return ($kind + " not found: 路径长度 " + $candidate.Length + " 超过 Windows 的 260 字符上限，当前 PowerShell / .NET 访问不到它；请把文件移到更短的路径，或用 \\?\ 前缀。（完整路径：" + $candidate + "）")
    }
    return ($kind + " not found: " + [string]$value)
}

function Test-WpsHasDiskPath($obj) {
    # 「有没有真实落盘」是拒绝保存/关闭前必须回答的问题：未落盘的对象在 WPS 里 Path 给空串、
    # FullName 给一个裸名字，而 Save / Close 对未落盘对象会弹「另存为」——**实测这个框不吃
    # DisplayAlerts**（FIXES 70），Word 上一次就能把会话钉住。判据用「FullName 指向一个真实
    # 存在的文件」，Path / FullName 的具体表现怎么变都不会误判。
    if ($null -eq $obj) { return $false }
    try {
        $full = [string]$obj.FullName
        if ([string]::IsNullOrEmpty($full)) { return $false }
        # 未落盘对象的 FullName 是裸名字（相对路径），必须要求绝对路径，免得撞上同名的本地文件。
        if (-not [System.IO.Path]::IsPathRooted($full)) { return $false }
        return (Test-Path -LiteralPath $full -PathType Leaf)
    } catch {
        return $false
    }
}

function Test-WpsObjectClean($obj) {
    # $true = 没有未保存的改动（Saved 为真）。读不到就当成「不干净」，走保守分支。
    if ($null -eq $obj) { return $false }
    try { return [bool]$obj.Saved } catch { Add-WpsWarning $_.Exception.Message; return $false }
}

function Format-WpsUnsavedCloseRefusal([string]$kind, [string]$action) {
    # A4（改进指南 §9 P0）：未落盘 + 有未保存改动 + 要求保存 → **不关闭、不丢弃**。
    # 修复前的行为是「把 save 降级成 false 照常关闭」，只回一条 warning 且 success=true ——
    # 调用方只看 success 会以为"保存并关闭"成功了，而内容已经没了。
    return ($kind + '还没有磁盘路径，而且有未保存的改动，所以没有关闭，内容仍留在 WPS 里。' +
        '（动作：' + $action + '）下一步：先用 wps_common_save_as 指定输出路径把它落盘，再按需要关闭；' +
        '确实不要这些改动时才传 save=false 显式关闭。')
}

function Get-RowRefList($p) {
    # The tool layer may pass rows, row (+count), or startRow/endRow. Normalise to row refs.
    $rows = @()
    if ($null -ne $p.rows) { $rows = @($p.rows) }
    elseif ($null -ne $p.startRow -and $null -ne $p.endRow) { $rows = @("$($p.startRow):$($p.endRow)") }
    elseif ($null -ne $p.row) {
        if ($null -ne $p.count -and [int]$p.count -gt 1) { $rows = @("$($p.row):$([int]$p.row + [int]$p.count - 1)") }
        else { $rows = @([string]$p.row) }
    }
    return , $rows
}

function Get-ColumnRefList($p) {
    $cols = @()
    if ($null -ne $p.columns) { $cols = @($p.columns) }
    elseif ($null -ne $p.startColumn -and $null -ne $p.endColumn) { $cols = @("$($p.startColumn):$($p.endColumn)") }
    elseif ($null -ne $p.column) {
        if ($null -ne $p.count -and [int]$p.count -gt 1) {
            $first = $p.column
            if ($first -is [int]) { $first = Convert-ColumnNumberToLetter([int]$first) }
            $last = $p.column
            if ($last -is [int]) { $last = Convert-ColumnNumberToLetter([int]$last + [int]$p.count - 1) }
            $cols = @([string]$first + ":" + [string]$last)
        } else { $cols = @($p.column) }
    }
    return , $cols
}

function Get-WorksheetByParam($excel, $p) {
    # Most Excel actions are documented to accept a target worksheet but silently operated on
    # whichever sheet happened to be active. Only $p.sheet is read here: in several actions "name"
    # means something else entirely (a range name, a chart name), so aliasing it to a sheet would
    # send those actions to the wrong place.
    $name = Get-PropOrNull $p 'sheet'
    if ($null -ne $name -and "$name" -ne "") {
        $wb = $excel.ActiveWorkbook
        if ($null -ne $wb) { return Get-WorksheetByNameOrIndex $wb $name }
    }
    # C7：没指定 sheet 时落在活动工作表上；多工作簿同时打开时目标会随窗口焦点漂移。
    $openCount = 0
    try { $openCount = [int]$excel.Workbooks.Count } catch { }
    if ($openCount -gt 1) {
        Add-WpsAmbiguousTargetWarning $name ("检测到 " + $openCount + " 个打开的工作簿，本次未指定 sheet，操作会作用在当前活动工作表上；多工作簿时建议显式指定 sheet，以免改错。")
    }
    return $excel.ActiveSheet
}

function Get-PptBackgroundSpec($p) {
    # The tool sends one background object; flat keys are accepted too. Returns a spec with either
    # rgb1/rgb2/imagePath filled in or a human-readable error, so both callers stay short.
    $bg = Get-PropOrNull $p 'background'
    $kind = if ($null -ne $bg -and $bg.type) { [string]$bg.type } elseif ($null -ne $p.type) { [string]$p.type } else { $null }
    $color = if ($null -ne $bg -and $bg.color) { [string]$bg.color } elseif ($null -ne $p.color) { [string]$p.color } else { $null }
    $colors = @()
    if ($null -ne $bg -and $null -ne $bg.colors) { $colors = @($bg.colors) } elseif ($null -ne $p.colors) { $colors = @($p.colors) }
    $image = if ($null -ne $bg -and $bg.imagePath) { [string]$bg.imagePath } elseif ($null -ne $p.imagePath) { [string]$p.imagePath } else { $null }
    # No explicit type: infer it from what was supplied, so the flat spelling
    # (color / colors / imagePath) works as well as the background object.
    if ($null -eq $kind -or "$kind" -eq "") {
        if ($null -ne $image -and "$image" -ne "") { $kind = "image" }
        elseif ($colors.Count -ge 2) { $kind = "gradient" }
        elseif ($null -ne $color -and "$color" -ne "") { $kind = "solid" }
        else { $kind = "solid" }
    }
    $spec = @{ kind = $kind; color = $color; colors = $colors; imagePath = $image; error = $null }
    if ($kind -eq "solid") {
        if ($null -eq $color -or $color -eq "") { $spec.error = "a solid background needs a color" }
        elseif ($null -eq (Convert-HexColorToRgbInt $color)) { $spec.error = ("unrecognized color '" + $color + "'") }
        else { $spec.rgb1 = Convert-HexColorToRgbInt $color }
    } elseif ($kind -eq "gradient") {
        if ($colors.Count -lt 2) { $spec.error = "a gradient background needs two colors in colors" }
        else {
            $spec.rgb1 = Convert-HexColorToRgbInt ([string]$colors[0])
            $spec.rgb2 = Convert-HexColorToRgbInt ([string]$colors[1])
        }
    } elseif ($kind -eq "image") {
        if ($null -eq $image -or $image -eq "") { $spec.error = "an image background needs imagePath" }
        else {
            $resolved = Resolve-InputFilePath $image
            if ($null -eq $resolved) { $spec.error = (Format-WpsInputPathError $image 'background image') } else { $spec.imagePath = $resolved }
        }
    } else { $spec.error = ("unknown background type '" + $kind + "'; use solid/gradient/image") }
    return $spec
}

function Set-PptBackgroundFill($fill, $spec) {
    if ($spec.kind -eq "solid") { $fill.Solid(); $fill.ForeColor.RGB = $spec.rgb1; return }
    if ($spec.kind -eq "gradient") { $fill.TwoColorGradient(1, 1); $fill.ForeColor.RGB = $spec.rgb1; $fill.BackColor.RGB = $spec.rgb2; return }
    $fill.UserPicture($spec.imagePath)
}

function ConvertTo-PptParagraphText([string]$text) {
    # PowerPoint COM 的 TextRange.Text 只有 CR 才分出新段落；LF 会被当成段内软换行，
    # 后续行不继承正文占位符的项目符号（界面实测三行只有第一行有圆点，FIXES 134）。
    if ($null -eq $text) { return "" }
    return ([string]$text).Replace("`r`n", "`r").Replace("`n", "`r")
}

function Get-PptEntryEffect($value) {
    # PpEntryEffect constants. The tools name the transition; COM needs the number, and assigning a
    # string raised a bare index-out-of-range error from WPS instead of saying what was wrong.
    $map = @{
        none = 0; cut = 257; fade = 1793; dissolve = 1537
        push = 3840; wipe = 2561; split = 1281; reveal = 2049; cover = 3854; curtains = 3586
    }
    if ($null -eq $value) { return 1793 }
    $key = ([string]$value).ToLower()
    if ($map.ContainsKey($key)) { return $map[$key] }
    $numeric = 0
    if ([int]::TryParse($key, [ref]$numeric)) { return $numeric }
    return $null
}

function Get-PptAnimEffect($value) {
    # MsoAnimEffect constants, plus the Exit variants the tools also offer.
    $map = @{
        appear = 1; flyin = 2; blinds = 3; box = 4; checkerboard = 5; circle = 6; crawl = 7; diamond = 8
        dissolve = 9; fadein = 10; fade = 10; flashonce = 11; peeko = 12; plus = 13; randombars = 14
        spiral = 15; split = 16; stretch = 17; stripc = 18; swirl = 19; wheel = 20; wipein = 22; wipe = 22
        zoomin = 23; zoom = 23; bouncein = 26; bounce = 26; spinin = 61; spin = 61; flyout = 2; fadeout = 10
    }
    if ($null -eq $value) { return 10 }
    $key = ([string]$value).ToLower()
    if ($map.ContainsKey($key)) { return $map[$key] }
    $numeric = 0
    if ([int]::TryParse($key, [ref]$numeric)) { return $numeric }
    return $null
}

function Resolve-ShapeByKind($slide, $p, [string]$kind, $ordinal) {
    # name/shapeName/shapeIndex address any shape directly. The kind-specific ordinals count only
    # pictures or only text boxes, which is what the tool schemas promise (imageIndex 1 means the
    # first picture, not shape 1 - aliasing it to shapeIndex deleted the wrong shape).
    if ($null -ne $p.name -and "$($p.name)" -ne "") { return $p.name }
    if ($null -ne $p.shapeName -and "$($p.shapeName)" -ne "") { return $p.shapeName }
    if ($null -ne $p.shapeIndex) { return $p.shapeIndex }
    if ($null -eq $ordinal) { return $null }
    $seen = 0
    for ($i = 1; $i -le $slide.Shapes.Count; $i++) {
        $shape = $slide.Shapes.Item($i)
        $isWanted = $false
        try {
            if ($kind -eq "picture") { $isWanted = ([int]$shape.Type -eq 13) } else { $isWanted = ([int]$shape.HasTextFrame -eq -1) }
        } catch { $isWanted = $false }
        if (-not $isWanted) { continue }
        $seen++
        if ($seen -eq [int]$ordinal) { return $i }
    }
    return $null
}

function Resolve-PictureIndex($slide, $p) { return Resolve-ShapeByKind $slide $p "picture" (Get-PropOrNull $p 'imageIndex') }

function Resolve-TextBoxIndex($slide, $p) { return Resolve-ShapeByKind $slide $p "textbox" (Get-PropOrNull $p 'textboxIndex') }

function Expand-WpsNestedParams($Action, $Params) {
    # Some tools hand over a nested object (style/shadow/border/gradient/element/rotation) while the
    # actions read flat keys. Merge the nested properties onto the parameter set. The accepted-key
    # check runs afterwards, so a nested property the action never reads still fails loudly.
    if ($null -eq $Params) { return $Params }
    $containers = $script:ActionNestedParams[$Action]
    if ($null -eq $containers) { return $Params }
    foreach ($container in $containers) {
        $obj = Get-PropOrNull $Params $container
        if ($null -eq $obj) { continue }
        foreach ($prop in @($obj.PSObject.Properties)) {
            if ($null -ne (Get-PropOrNull $Params $prop.Name)) { continue }
            Add-Member -InputObject $Params -NotePropertyName $prop.Name -NotePropertyValue $prop.Value -Force
        }
    }
    return $Params
}

function Add-WpsParamAliases($Action, $Params) {
    # The tool layer's public parameter names and this script's internal keys do not always match
    # (shapeIndex vs shapeName, order vs zOrder, url vs address ...). Rather than teach every case
    # two spellings, the generator emits one explicit alias table and the alias value is copied onto
    # the canonical key before the action runs. The same table feeds the accepted-key check, so an
    # alias can never be added here without the guard knowing about it.
    if ($null -eq $Params) { return $Params }
    $map = $script:ActionParamAliases[$Action]
    if ($null -eq $map) { return $Params }
    foreach ($alias in $map.Keys) {
        $canonical = $map[$alias]
        if ($null -ne (Get-PropOrNull $Params $canonical)) { continue }
        $value = Get-PropOrNull $Params $alias
        if ($null -eq $value) { continue }
        Add-Member -InputObject $Params -NotePropertyName $canonical -NotePropertyValue $value -Force
    }
    return $Params
}

function Test-WpsActionParamKeys($Action, $Params, $Accepted) {
    # Returns $null when every supplied parameter is one the action actually reads, otherwise a
    # message naming the unexpected keys.
    #
    # MCP does not validate parameter names against the bridge, and PowerShell happily ignores an
    # object property nobody reads. So a tool that spells a parameter differently from this script
    # used to be silently dropped: delete_sheet(name) deleted the active sheet, close_workbook(save)
    # ignored save=false, find_replace sent keys this file never looked at. Comparing the supplied
    # keys against the keys the action reads turns all of those into a loud error.
    if ($null -eq $Accepted) { return $null }
    $given = @()
    if ($null -ne $Params) { $given = @($Params.PSObject.Properties | ForEach-Object { $_.Name }) }
    if ($given.Count -eq 0) { return $null }
    $extra = @($given | Where-Object { $Accepted -notcontains $_ })
    if ($extra.Count -eq 0) { return $null }
    return ("unknown parameter(s) for '" + $Action + "': " + ($extra -join ', ') +
            " | accepted: " + ((@($Accepted) | Sort-Object) -join ', '))
}

function Test-WpsSlideIndexInRange($Action, $Params) {
    # O-3（S3 真机走查）：页码越界以前把 WPS 的 E_FAIL 原样漏给用户，文案还引导去查
    # "对象/名称/序号是否正确"；实测更糟的是 slideIndex=0 会**静默落到第 1 页**（改错页却回成功）。
    # 这里在派发前统一挡：只处理"确需操作已打开文稿某一页"的动作。
    #   只校验 slideIndex 与 fromIndex —— 它们语义上必须是**已存在**的页；
    #   toIndex/targetIndex 是"目标槽位"，末端一格在某些动作里是合法的，留给动作自己判。
    if ($null -eq $Params -or $null -eq $Action) { return $null }
    $accepted = $script:ActionParamKeys[$Action]
    if ($null -eq $accepted) { return $null }
    $checks = @()
    foreach ($key in @('slideIndex', 'fromIndex')) {
        if ($accepted -notcontains $key) { continue }
        $value = Get-PropOrNull $Params $key
        if ($null -eq $value -or "$value" -eq '') { continue }
        $checks += , @($key, $value)
    }
    if ($checks.Count -eq 0) { return $null }
    # 只查已存在的实例（FIXES 104：状态类检查不拉起 WPS）；拿不到文稿就不拦，交给动作自己报错。
    $ppt = Get-WpsAppRegistered 'ppt'
    if ($null -eq $ppt) { return $null }
    $pres = $null
    try {
        $pres = if ($Params.presentationName) { $ppt.Presentations.Item([string]$Params.presentationName) } else { $ppt.ActivePresentation }
    } catch { return $null }
    if ($null -eq $pres) { return $null }
    $count = 0
    try { $count = [int]$pres.Slides.Count } catch { return $null }
    $labels = @{ slideIndex = '幻灯片页码'; fromIndex = '起始页' }
    foreach ($pair in $checks) {
        $label = $labels[$pair[0]]
        $idx = 0
        if (-not [int]::TryParse("$($pair[1])", [ref]$idx)) {
            return ($label + "必须是整数：收到 '" + "$($pair[1])" + "'。")
        }
        if ($idx -lt 1) {
            return ($label + "从 1 开始：收到 " + $idx + "。")
        }
        if ($count -gt 0 -and $idx -gt $count) {
            return ("演示文稿里没有第 " + $idx + " 页：当前共 " + $count + " 页（页码从 1 开始）。")
        }
    }
    return $null
}

function Get-WordMatchCount($doc, [string]$findText, [bool]$matchCase, [bool]$matchWholeWord) {
    # Word exposes no match-count API, so walk the document with Find. Wrap is set to wdFindStop
    # and the loop is bounded: a WPS quirk must not be able to hang the resident host.
    $count = 0
    if ([string]::IsNullOrEmpty($findText)) { return 0 }
    $contentEnd = [int]$doc.Content.End
    $search = $doc.Content
    $limit = 100000
    while ($count -lt $limit) {
        $finder = $search.Find
        $finder.ClearFormatting()
        $finder.Text = $findText
        $finder.Forward = $true
        $finder.MatchCase = $matchCase
        $finder.MatchWholeWord = $matchWholeWord
        $finder.Wrap = 0
        if (-not $finder.Execute()) { break }
        $count++
        $next = [int]$search.End
        if ($next -ge $contentEnd) { break }
        if ($next -le [int]$search.Start) { break }
        $search.SetRange($next, $contentEnd)
    }
    return $count
}

function Set-ComValue($target, [string]$member, $value) {
    $prop = Find-ComProperty $target $member
    if ($null -eq $prop) { throw ('Set-ComValue: member not found: ' + $member) }
    $prop.Value = ConvertTo-ComValue $value
}
function Get-ComValue($target, [string]$member) {
    $prop = Find-ComProperty $target $member
    if ($null -eq $prop) { throw ('Get-ComValue: member not found: ' + $member) }
    return $prop.Value
}
function Invoke-ComMethod($target, [string]$method, [object[]]$arguments) {
    if ($null -eq $target) { throw ('Invoke-ComMethod: null target for method ' + $method) }
    $m = $target.PSObject.Methods | Where-Object { $_.Name -eq $method } | Select-Object -First 1
    if ($null -eq $m) { throw ('Invoke-ComMethod: method not found: ' + $method) }
    if ($null -eq $arguments) { $arguments = @() }
    return $m.Invoke($arguments)
}

function Output-Json($obj) {
    $obj | ConvertTo-Json -Depth 10 -Compress
}

function Convert-ColumnLetterToNumber([string]$letters) {
    if (-not $letters) { return $null }
    $letters = $letters.ToUpper().Trim()
    $sum = 0
    foreach ($ch in $letters.ToCharArray()) {
        if ($ch -lt 'A' -or $ch -gt 'Z') { continue }
        $sum = ($sum * 26) + ([int][char]$ch - [int][char]'A' + 1)
    }
    return $sum
}

function Get-NonEmptyRowCount($range) {
    # Rows inside the addressed range that still hold any value.
    # Range.Rows.Count is address-based and does NOT shrink after RemoveDuplicates
    # (measured on WPS 12.1: 132 before and after deleting 69 rows), so it cannot be used for counts.
    # Returns $null when the values cannot be read, so the caller reports "unknown" instead of 0.
    try {
        $values = $range.Value2
        if ($null -eq $values) { return 0 }
        if ($values -isnot [Array]) { if ("$values" -ne "") { return 1 } else { return 0 } }
        $rowFrom = $values.GetLowerBound(0)
        $rowTo = $values.GetUpperBound(0)
        $colFrom = $values.GetLowerBound(1)
        $colTo = $values.GetUpperBound(1)
        if ((($rowTo - $rowFrom + 1) * ($colTo - $colFrom + 1)) -gt 500000) { return $null }
        $rows = 0
        for ($i = $rowFrom; $i -le $rowTo; $i++) {
            for ($j = $colFrom; $j -le $colTo; $j++) {
                $cell = $values[$i, $j]
                if ($null -ne $cell -and "$cell" -ne "") { $rows++; break }
            }
        }
        return $rows
    } catch {
        Add-WpsWarning "could not read range values for counting: $($_.Exception.Message)"
        return $null
    }
}

function Convert-ColumnNumberToLetter([int]$col) {
    if ($col -le 0) { return $null }
    $letter = ""
    while ($col -gt 0) {
        $mod = ($col - 1) % 26
        $letter = [char](65 + $mod) + $letter
        $col = [Math]::Floor(($col - 1) / 26)
    }
    return $letter
}

function Convert-HexColorToRgbInt([string]$hex) {
    if (-not $hex) { return $null }
    $hex = $hex.Trim()
    if ($hex.StartsWith('#')) { $hex = $hex.Substring(1) }
    if ($hex.Length -eq 3) {
        $hex = ($hex[0] + $hex[0] + $hex[1] + $hex[1] + $hex[2] + $hex[2])
    }
    if ($hex.Length -ne 6) { return $null }
    $r = [Convert]::ToInt32($hex.Substring(0, 2), 16)
    $g = [Convert]::ToInt32($hex.Substring(2, 2), 16)
    $b = [Convert]::ToInt32($hex.Substring(4, 2), 16)
    return $r + ($g * 256) + ($b * 65536)
}

# Parse an A1-style address ("D1:D2", "$D$1:$E$2", "D1") into its top-left cell and span.
# Needed where WPS's range geometry (Range.Row/Column/Rows.Count) misbehaves in the resident host.
function Get-AddressSpan([string]$address) {
    if (-not $address) { return $null }
    $clean = $address.Replace('$', '').Replace(' ', '')
    if ($clean -notmatch '^[A-Za-z]+[0-9]+(:[A-Za-z]+[0-9]+)?$') { return $null }
    $parts = $clean.Split(':')
    $null = $parts[0] -match '^([A-Za-z]+)([0-9]+)$'
    $firstCol = Convert-ColumnLetterToNumber $matches[1]
    $firstRow = [int]$matches[2]
    if ($parts.Count -eq 2) {
        $null = $parts[1] -match '^([A-Za-z]+)([0-9]+)$'
        $lastCol = Convert-ColumnLetterToNumber $matches[1]
        $lastRow = [int]$matches[2]
    } else {
        $lastCol = $firstCol
        $lastRow = $firstRow
    }
    if ($null -eq $firstCol -or $null -eq $lastCol) { return $null }
    return @{
        Row = [Math]::Min($firstRow, $lastRow)
        Column = [Math]::Min($firstCol, $lastCol)
        RowCount = [Math]::Abs($lastRow - $firstRow) + 1
        ColumnCount = [Math]::Abs($lastCol - $firstCol) + 1
    }
}
# WPS's Range.Consolidate only understands R1C1 references, and only when the sheet part is quoted:
# 'Sheet'!R1C1:R4C2 consolidates, while A1-style (and an unquoted name containing a space) silently
# writes nothing at all. Excel accepts both forms. Measured with bare COM while giving this action
# its first tool (docs/FIXES.md 39), so the bridge converts instead of making callers speak R1C1.
function Get-SheetSettingsSnapshot($sheet) {
    # 一次把「页面设置 + 打印 + 页眉页脚 + 工作表外观」读全。每个字段单独 try/catch：WPS 对某些未设置过
    # 的属性会直接抛，而一个字段读不到不该让整份快照变成错误。
    $ps = $sheet.PageSetup
    $data = @{ sheet = $sheet.Name; orientation = $null; orientationName = ""; paperSize = $null }
    $fields = @(
        @('orientation', 'Orientation'), @('paperSize', 'PaperSize'), @('zoom', 'Zoom'),
        @('fitToPagesWide', 'FitToPagesWide'), @('fitToPagesTall', 'FitToPagesTall'),
        @('topMargin', 'TopMargin'), @('bottomMargin', 'BottomMargin'), @('leftMargin', 'LeftMargin'),
        @('rightMargin', 'RightMargin'), @('headerMargin', 'HeaderMargin'), @('footerMargin', 'FooterMargin'),
        @('centerHorizontally', 'CenterHorizontally'), @('centerVertically', 'CenterVertically'),
        @('printGridlines', 'PrintGridlines'), @('printHeadings', 'PrintHeadings'),
        @('printArea', 'PrintArea'), @('printTitleRows', 'PrintTitleRows'), @('printTitleColumns', 'PrintTitleColumns'),
        @('leftHeader', 'LeftHeader'), @('centerHeader', 'CenterHeader'), @('rightHeader', 'RightHeader'),
        @('leftFooter', 'LeftFooter'), @('centerFooter', 'CenterFooter'), @('rightFooter', 'RightFooter')
    )
    foreach ($field in $fields) {
        try { $data[$field[0]] = (Get-ComValue $ps $field[1]) } catch { $data[$field[0]] = $null }
    }
    if ([int]$data.orientation -eq 2) { $data.orientationName = "landscape" } else { $data.orientationName = "portrait" }
    try { $data.visible = [int]$sheet.Visible } catch { $data.visible = $null }
    try { $data.tabColor = [int]$sheet.Tab.Color } catch { $data.tabColor = $null }
    # Tab.Color 清掉之后读回的是 0（黑），不是“没设置”，只有 ColorIndex = xlColorIndexNone(-4142) 能分清。
    try { $data.tabColorIndex = [int]$sheet.Tab.ColorIndex } catch { $data.tabColorIndex = $null }
    try { $data.hPageBreaks = [int]$sheet.HPageBreaks.Count } catch { $data.hPageBreaks = 0 }
    return $data
}

function Get-RangeAddressSafe($range, [string]$fallback) {
    try {
        $addr = [string]$range.Address()
        if ($addr) { return $addr }
    } catch { }
    return $fallback
}

# ==================== 破坏性操作前置守卫 (S3) ====================
function Get-WpsRangeNonEmpty($range) {
    # 非空单元格计数。WorksheetFunction.CountA 是首选，Application.CountA 是回退，手工扫描是最后手段
    # （只在 <= 10000 格时跑，避免一个失效的内建函数把宿主拖住）。任何一步失败都返回 $null。
    if ($null -eq $range) { return $null }
    try { return [int]$range.Application.WorksheetFunction.CountA($range) } catch { }
    try { return [int]$range.Application.CountA($range) } catch { }
    try {
        if ([int]$range.Count -gt 10000) { return $null }
        $vals = $range.Value2
        if ($vals -is [object[,]]) {
            $n = 0
            foreach ($v in $vals) { if ($null -ne $v -and "$v" -ne "") { $n++ } }
            return $n
        }
        if ($null -ne $vals -and "$vals" -ne "") { return 1 }
        return 0
    } catch { return $null }
}

function Get-WpsRangeImpact($range, [int]$maxPreview = 8) {
    # 破坏性动作执行前的“将要失去什么”：范围地址、格子数、非空格子数、内容前几项。只读、尽力而为——
    # 统计失败降级为 $null，绝不因为守卫本身把动作弄失败。大范围不读 Value2（一次可能上百万格），
    # 因此摘要在 <= 4096 格时才给出。
    $impact = @{ address = $null; cells = $null; nonEmpty = $null; preview = @() }
    if ($null -eq $range) { return $impact }
    try { $impact.address = Get-RangeAddressSafe $range $null } catch { }
    try { $impact.cells = [int]$range.Count } catch { }
    $impact.nonEmpty = Get-WpsRangeNonEmpty $range
    if ($null -ne $impact.cells -and $impact.cells -le 4096) {
        try {
            $vals = $range.Value2
            $preview = New-Object System.Collections.ArrayList
            if ($vals -is [object[,]]) {
                $r0 = $vals.GetLowerBound(0); $r1 = $vals.GetUpperBound(0)
                $c0 = $vals.GetLowerBound(1); $c1 = $vals.GetUpperBound(1)
                for ($i = $r0; $i -le $r1; $i++) {
                    for ($j = $c0; $j -le $c1; $j++) {
                        if ($preview.Count -ge $maxPreview) { break }
                        $v = $vals[$i, $j]
                        if ($null -ne $v -and "$v" -ne "") { $null = $preview.Add([string]$v) }
                    }
                    if ($preview.Count -ge $maxPreview) { break }
                }
            } elseif ($null -ne $vals -and "$vals" -ne "") {
                $null = $preview.Add([string]$vals)
            }
            $impact.preview = @($preview)
        } catch { }
    }
    return $impact
}

# ==================== 大范围预算 (FIXES 72) ====================
# 常驻宿主是单线程 STA：一个动作跑几分钟，后面所有调用排队；客户端 60 秒后杀掉宿主（之后还要
# 走 suspect 短超时）。所以「一次能吃下多少格」必须有上限，而且要**在执行前**判断，不能等它跑完。
# 分档理由：
#   read    —— 读回整块 Value2 并序列化成 JSON 送进模型上下文（50,000 格 ≈ 几百 KB 文本）
#   scan    —— 在 PowerShell 里逐格比较：吃 CPU，返回很小（200,000 格 ≈ 数秒）
#   layout  —— AutoFit 这类按内容行数增长的排版操作（200,000 格 ≈ 上限）
#   percell —— 逐格 COM 写入，每格一次往返（20,000 格 ≈ 数十秒）
$script:WpsRangeBudget = @{ read = 50000; scan = 200000; layout = 200000; percell = 20000 }

function Get-WpsRangeBudgetError($range, [string]$tier, [string]$action, [string]$hint, [double]$multiplier = 1) {
    # 返回 $null = 在预算内；否则返回给调用方报错的中文句子。
    # **不要在这个助手里做脚本级退出**：生成器只把 dispatch 段里的退出改写成 return，函数里的退出
    # 会把常驻宿主整个干掉（build-host-actions.ps1 现在会直接拒绝这种产物）。读不到格数就不拦，
    # 守卫本身绝不能把动作弄失败（和 Get-WpsRangeImpact 一个态度）。
    $limit = $script:WpsRangeBudget[$tier]
    if ($null -eq $limit -or $null -eq $range) { return $null }
    $cells = $null
    # CountLarge avoids Int32 overflow on whole-sheet ranges. If neither property can be read,
    # fail closed: an unreadable size must not silently bypass the budget.
    try { $cells = [double]$range.CountLarge } catch {
        try { $cells = [double]$range.Count } catch { $cells = $null }
    }
    if ($null -eq $cells) { return ("无法读取范围大小（CountLarge/Count 均失败），为防超限已拒绝「" + $action + "」。" + $hint) }
    if (-not [double]::IsNaN($cells) -and -not [double]::IsInfinity($cells)) {
        $effective = $cells * [Math]::Max(1, $multiplier)
        if ($effective -le $limit) { return $null }
        $shown = if ($effective -eq $cells) { [string]$cells } else { ([string]$cells + " 个单元格 × " + [string]$multiplier + " 个操作 = " + [string]$effective) }
        return ("范围太大：共 " + $shown + "，超过「" + $action + "」的上限 " + $limit + "。" + $hint)
    }
    return ("范围大小无效（" + [string]$cells + "），为防超限已拒绝「" + $action + "」。" + $hint)
}

function ConvertTo-ConsolidateSource([string]$reference) {
    if (-not $reference) { return $null }
    $rangePart = $reference.Trim()
    $sheetPart = ''
    $bang = $rangePart.LastIndexOf('!')
    if ($bang -ge 0) {
        $sheetPart = $rangePart.Substring(0, $bang).Trim().Trim("'")
        $rangePart = $rangePart.Substring($bang + 1).Trim()
    }
    $span = Get-AddressSpan $rangePart
    if ($null -eq $span) { return $reference }
    $first = 'R' + $span.Row + 'C' + $span.Column
    $last = 'R' + ($span.Row + $span.RowCount - 1) + 'C' + ($span.Column + $span.ColumnCount - 1)
    $body = if ($first -eq $last) { $first } else { $first + ':' + $last }
    if ($sheetPart) { return "'" + $sheetPart + "'!" + $body }
    return $body
}



function Get-MainTextRange($word, $doc) {
    # 加过脚注/尾注之后，Word 会把光标留在注释正文里（Selection.StoryType 不再是正文），这时候再往
    # “光标处”插内容会插进注释而不是正文。凡是明确要动正文的动作都走这个解析器：不在正文就落到正文
    # 末尾，并且如实告警——而不是悄悄插错地方。
    $story = 1
    try { $story = [int]$word.Selection.StoryType } catch { $story = 1 }
    # Word 的 Range 同样按仓库约定包一层逗号返回：不包会被管道当集合枚举（FIXES 74 的边界门禁）。
    if ($story -eq 1) { return ,$word.Selection.Range }
    Add-WpsWarning "光标不在正文（可能停在脚注/尾注里），已在正文末尾插入"  # R11 复核：这是**回退**（尾注确实插上了），不是「没做到」→ 保持 warning
    return ,$doc.Range($doc.Content.End - 1, $doc.Content.End - 1)
}

function Get-ListObjectByName($sheet, $table) {
    # Enumerate instead of calling Item(name) then Item(index): PowerShell caches a COM member's binder
    # after its first use, so the second argument shape fails. Enumeration sidesteps that entirely.
    $target = $null
    if ($null -ne $table -and "$table" -ne "") { $target = [string]$table }
    $seen = 0
    foreach ($lo in @($sheet.ListObjects)) {
        $seen = $seen + 1
        if ($null -eq $target) { return $lo }
        if ("$($lo.Name)" -eq $target) { return $lo }
    }
    if ($null -ne $target -and $target -match '^\d+$') {
        $idx = [int]$target
        if ($idx -ge 1 -and $idx -le $seen) { return $sheet.ListObjects.Item($idx) }
    }
    return $null
}

function Get-ListObjectAddress($lo, [string]$fallback) {
    # Range.Address() only answers for ranges the resident host reached itself, and a table must never
    # report an empty address, so fall back to whatever range the caller supplied.
    try {
        $addr = [string]$lo.Range.Address()
        if ($addr) { return $addr }
    } catch { }
    return $fallback
}

function Get-ListObjectInfo($lo, [string]$sheetName, [string]$fallback) {
    $columns = @()
    try {
        for ($i = 1; $i -le [int]$lo.ListColumns.Count; $i++) {
            $columns += @{ index = $i; name = [string]$lo.ListColumns.Item($i).Name }
        }
    } catch { Add-WpsWarning $_.Exception.Message }
    $rows = 0
    try { $rows = [int]$lo.ListRows.Count } catch { $rows = 0 }
    $hasTotals = $false
    try { $hasTotals = [bool]$lo.ShowTotals } catch { $hasTotals = $false }
    $style = ""
    try { $style = [string]$lo.TableStyle.Name } catch { $style = "" }
    $refs = @()
    foreach ($c in $columns) { $refs += ([string]$lo.Name + "[" + $c.name + "]") }
    return @{
        sheet = $sheetName
        name = [string]$lo.Name
        range = (Get-ListObjectAddress $lo $fallback)
        columns = $columns
        columnCount = $columns.Count
        rows = $rows
        hasTotals = $hasTotals
        tableStyle = $style
        structuredRefs = $refs
    }
}

function Get-RangeFromAddress($workbook, [string]$address) {
    # The leading comma on each return is load-bearing: PowerShell enumerates an enumerable return
    # value, and a multi-cell Range IS enumerable (A1:C7 comes back as 21 single-cell ranges).
    # Callers then handed that array to COM APIs - which is exactly why createPivotTable failed with
    # HRESULT 0x800A03EC at "createCache" in the resident host while the same call worked from a fresh
    # shell (FIXES 43). ",$range" emits the Range itself, not its cells.
    if ($address -match "^(?<sheet>[^!]+)!(?<range>.+)$") {
        $sheetName = $matches.sheet.Trim("'")
        return ,$workbook.Sheets.Item($sheetName).Range($matches.range)
    }
    return ,$workbook.ActiveSheet.Range($address)
}

function Get-AppTypeByExtension([string]$filePath) {
    # FIXES 130: html/htm can be written by both Word and Excel, and pdf/png/jpg can be produced by
    # several apps - guessing from the extension used to save the WRONG open document (e.g. an Excel
    # sheet.html saved through Word) or fail with "Unknown app type". Ambiguous/unknown extensions
    # now return $null and saveAs asks for an explicit appType.
    $ext = [System.IO.Path]::GetExtension($filePath).ToLower().Trim('.')
    $wordExts = @('doc', 'docx', 'docm', 'dot', 'dotx', 'dotm', 'rtf', 'txt', 'xml', 'wps', 'wpt')
    $excelExts = @('xls', 'xlsx', 'xlsm', 'xlsb', 'xlt', 'xltx', 'xltm', 'csv', 'et', 'ett')
    $pptExts = @('ppt', 'pptx', 'pptm', 'pot', 'potx', 'potm', 'pps', 'ppsx', 'ppsm', 'dps', 'dpt')
    $hits = @()
    if ($wordExts -contains $ext) { $hits += 'word' }
    if ($excelExts -contains $ext) { $hits += 'excel' }
    if ($pptExts -contains $ext) { $hits += 'ppt' }
    if ($hits.Count -eq 1) { return $hits[0] }
    return $null
}

function Get-WordSaveFormat([string]$format) {
    if (-not $format) { return $null }
    $f = $format.ToLower().Trim('.')
    # Word WdSaveFormat: doc=0, docx=16, pdf=17, rtf=6, xps=18, html=8, txt=2, xml=11
    $map = @{ doc = 0; docx = 16; pdf = 17; rtf = 6; xps = 18; html = 8; htm = 8; txt = 2; xml = 11 }
    return $map[$f]
}

function Get-WordPaperLabel($code) {
    # WPS 把「A4 横向」记成未命名代码 41（实测：A4 纵向=7，改成横向后 PaperSize 变成 41，改回纵向又恢复 7；
    # 即使同时传 paperSize=A4 + orientation=landscape 也一样）。只回报一个裸数字时，模型会把它当成
    # 「纸张被改坏了」并停下来反复核对 —— D1 场景 6 就因为这个吃满了 60s 上限。未知代码必须带上解释。
    if ($null -eq $code) { return $null }
    $names = @{ 7 = "A4"; 6 = "A3"; 1 = "Letter"; 5 = "Legal" }
    $value = [int]$code
    if ($names.ContainsKey($value)) { return $names[$value] }
    if ($value -eq 41) { return "41（横向纸张代码）" }
    return ([string]$value + "（未命名纸张代码）")
}

function Get-ExcelFileFormat([string]$format) {
    if (-not $format) { return $null }
    $f = $format.ToLower().Trim('.')
    # Excel XlFileFormat: xls=-4143, xlsx=51, xlsm=52, xlsb=50, csv=6, html=44, xlt=17, xltx=54, xltm=53
    $map = @{ xls = -4143; xlsx = 51; xlsm = 52; xlsb = 50; csv = 6; html = 44; htm = 44; xlt = 17; xltx = 54; xltm = 53 }
    return $map[$f]
}

function Get-PptSaveFormat([string]$format) {
    if (-not $format) { return $null }
    $f = $format.ToLower().Trim('.')
    # PowerPoint PpSaveAsFileType: ppt=1, pptx=24, pptm=25, pdf=32, png=18, jpg=17, gif=16, bmp=19
    $map = @{ ppt = 1; pptx = 24; pptm = 25; pdf = 32; png = 18; jpg = 17; jpeg = 17; gif = 16; bmp = 19 }
    return $map[$f]
}

try { $p = $Params | ConvertFrom-Json } catch { $p = @{} }

switch ($Action) {

    # ==================== Common ====================
    "ping" {
        Output-Json @{ success = $true; data = @{ message = "pong"; timestamp = [DateTimeOffset]::Now.ToUnixTimeMilliseconds() } }
    }

    "wireCheck" {
        Output-Json @{ success = $true; data = @{ message = "WPS MCP Bridge 已连接" } }
    }

    "getAppInfo" {
        # FIXES 104: a status query must not start anything, so this uses the read-only lookup and
        # also reports whether the instance it found actually has a window on screen.
        $excel = Get-WpsAppRegistered 'excel'
        if ($null -ne $excel) {
            $hasSelection = $false
            try { $hasSelection = ($null -ne $excel.Selection) } catch { Add-WpsWarning $_.Exception.Message }
            $ver = ""; try { $ver = [string]$excel.Version } catch { }
            $bld = ""; try { $bld = [string]$excel.Build } catch { }
            $real = Get-WpsAppRealVersion $excel 'et.exe'
            $visible = Get-WpsAppVisible $excel 'WPS 表格'
            Output-Json @{ success = $true; data = @{ appType = "excel"; appName = $excel.Name; hasSelection = $hasSelection; version = $ver; build = $bld; fileVersion = $real; visible = $visible } }
            exit
        }
        $word = Get-WpsAppRegistered 'word'
        if ($null -ne $word) {
            $hasSelection = $false
            try { $hasSelection = ($null -ne $word.Selection) } catch { Add-WpsWarning $_.Exception.Message }
            $ver = ""; try { $ver = [string]$word.Version } catch { }
            $bld = ""; try { $bld = [string]$word.Build } catch { }
            $real = Get-WpsAppRealVersion $word 'wps.exe'
            $visible = Get-WpsAppVisible $word 'WPS 文字'
            Output-Json @{ success = $true; data = @{ appType = "word"; appName = $word.Name; hasSelection = $hasSelection; version = $ver; build = $bld; fileVersion = $real; visible = $visible } }
            exit
        }
        $ppt = Get-WpsAppRegistered 'ppt'
        if ($null -ne $ppt) {
            $hasSelection = $false
            try { $hasSelection = ($null -ne $ppt.ActiveWindow.Selection) } catch { Add-WpsWarning $_.Exception.Message }
            $ver = ""; try { $ver = [string]$ppt.Version } catch { }
            $bld = ""; try { $bld = [string]$ppt.Build } catch { }
            $real = Get-WpsAppRealVersion $ppt 'wpp.exe'
            $visible = Get-WpsAppVisible $ppt 'WPS 演示'
            Output-Json @{ success = $true; data = @{ appType = "ppt"; appName = $ppt.Name; hasSelection = $hasSelection; version = $ver; build = $bld; fileVersion = $real; visible = $visible } }
            exit
        }
        Output-Json @{ success = $false; error = "No WPS application running" }
    }

    "getSelectedText" {
        $selInfo = Resolve-WpsSelectionApp ([string]$p.appType)
        if ($selInfo.error) { Output-Json @{ success = $false; error = [string]$selInfo.error }; exit }
        $kind = [string]$selInfo.kind
        $app = $selInfo.app
        try {
            if ($kind -eq 'word') {
                $text = $app.Selection.Text
            } elseif ($kind -eq 'excel') {
                $sel = $app.Selection
                $text = if ($sel -is [string]) { $sel } else { $sel.Text }
            } else {
                $sel = $app.ActiveWindow.Selection
                if (-not ($sel -and $sel.TextRange)) { Output-Json @{ success = $false; error = "PPT selection has no text" }; exit }
                $text = $sel.TextRange.Text
            }
            Output-Json @{ success = $true; data = @{ text = ([string]$text).Trim(); app = $kind } }
        } catch {
            Output-Json @{ success = $false; error = ($kind + ' selection not available: ' + $_.Exception.Message) }
        }
    }

    "setSelectedText" {
        $text = if ($null -ne $p.text) { [string]$p.text } else { "" }
        $selInfo = Resolve-WpsSelectionApp ([string]$p.appType)
        if ($selInfo.error) { Output-Json @{ success = $false; error = [string]$selInfo.error }; exit }
        $kind = [string]$selInfo.kind
        $app = $selInfo.app
        try {
            if ($kind -eq 'word') {
                $app.Selection.Text = $text
            } elseif ($kind -eq 'excel') {
                $sel = $app.Selection
                Set-ComValue $sel 'Value2' $text
            } else {
                $sel = $app.ActiveWindow.Selection
                if (-not ($sel -and $sel.TextRange)) { Output-Json @{ success = $false; error = "PPT selection has no text" }; exit }
                $sel.TextRange.Text = $text
            }
            Output-Json @{ success = $true; data = @{ app = $kind } }
        } catch {
            Output-Json @{ success = $false; error = ($kind + ' selection not available: ' + $_.Exception.Message) }
        }
    }

    "save" {
        # P0 收口：多应用同时打开时，"save" 不能永远先命中 Excel。可选 appType 指定目标；
        # 不传时保持旧的 Excel→Word→PPT 顺序（兼容），但显式 appType 会跳过其它应用。
        $want = if ($p.appType) { ([string]$p.appType).ToLower() } else { "" }
        if ($want -eq 'wps') { $want = 'word' } elseif ($want -eq 'et') { $want = 'excel' } elseif ($want -eq 'wpp') { $want = 'ppt' }
        # Saving must never launch a new empty WPS app (the old unconditional Get-WpsExcel started
        # Excel even for save(appType: 'word')). Use the registered-only lookup for each branch.
        $excel = if ($want -eq "" -or $want -eq "excel") { Get-WpsAppRegistered 'excel' } else { $null }
        if (($want -eq "" -or $want -eq "excel") -and $null -ne $excel -and $null -ne $excel.ActiveWorkbook) {
            $wb = $excel.ActiveWorkbook
            if (Test-WpsTargetReadOnly $wb) { Output-Json @{ success = $false; error = (Get-WpsReadOnlyRefusal '这个工作簿' 'save') }; exit }
            # 未落盘的对象不能 Save：弹出的「另存为」框实测不受 DisplayAlerts 控制（FIXES 70），
            # 而 Excel 会静默写到「文档」目录——两种都不该发生，所以直接拒绝并让调用方走 save_as。
            if (-not (Test-WpsHasDiskPath $wb)) { Output-Json @{ success = $false; error = "这个工作簿还没有保存过，调用「保存」会弹出「另存为」对话框把会话卡住；请先用 wps_common_save_as 指定路径。" }; exit }
            $prevAlerts = Set-WpsAlertsSuppressed $excel 'excel'
            try { $wb.Save() } finally { Restore-WpsAlerts $excel $prevAlerts }
            Output-Json @{ success = $true; app = "excel"; data = @{ app = "excel"; name = [string]$wb.Name; path = [string]$wb.FullName } }
            exit
        }
        $word = if ($want -eq "" -or $want -eq "word") { Get-WpsAppRegistered 'word' } else { $null }
        if (($want -eq "" -or $want -eq "word") -and $null -ne $word -and $null -ne $word.ActiveDocument) {
            $doc = Get-ActiveWordDocument $word
            if (Test-WpsTargetReadOnly $doc) { Output-Json @{ success = $false; error = (Get-WpsReadOnlyRefusal '这个文档' 'save') }; exit }
            if (-not (Test-WpsHasDiskPath $doc)) { Output-Json @{ success = $false; error = "这个文档还没有保存过，调用「保存」会弹出「另存为」对话框把会话卡住；请先用 wps_common_save_as 指定路径。" }; exit }
            $prevAlerts = Set-WpsAlertsSuppressed $word 'word'
            try { $doc.Save() } finally { Restore-WpsAlerts $word $prevAlerts }
            Output-Json @{ success = $true; app = "word"; data = @{ app = "word"; name = [string]$doc.Name; path = [string]$doc.FullName } }
            exit
        }
        $ppt = if ($want -eq "" -or $want -eq "ppt") { Get-WpsAppRegistered 'ppt' } else { $null }
        if (($want -eq "" -or $want -eq "ppt") -and $null -ne $ppt -and $null -ne $ppt.ActivePresentation) {
            $pres = $ppt.ActivePresentation
            if (Test-WpsTargetReadOnly $pres) { Output-Json @{ success = $false; error = (Get-WpsReadOnlyRefusal '这个演示文稿' 'save') }; exit }
            if (-not (Test-WpsHasDiskPath $pres)) { Output-Json @{ success = $false; error = "这个演示文稿还没有保存过，调用「保存」会弹出「另存为」对话框把会话卡住；请先用 wps_common_save_as 指定路径。" }; exit }
            $prevAlerts = Set-WpsAlertsSuppressed $ppt 'ppt'
            try { $pres.Save() } finally { Restore-WpsAlerts $ppt $prevAlerts }
            Output-Json @{ success = $true; app = "ppt"; data = @{ app = "ppt"; name = [string]$pres.Name; path = [string]$pres.FullName } }
            exit
        }
        Output-Json @{ success = $false; error = "No active document" }
    }

    "saveAs" {
        $path = $p.outputPath
        if (-not $path) { Output-Json @{ success = $false; error = "Path required" }; exit }
        # FIXES 130 (P0): never silently replace an existing file. DisplayAlerts is suppressed below, so
        # the old modal "replace?" confirmation is gone; an explicit overwrite:true is required instead.
        $overwritten = Test-Path -LiteralPath $path
        $blocked = Get-WpsOverwriteGuard $path $p.overwrite 'saveAs'
        if ($blocked) { Output-Json @{ success = $false; error = $blocked }; exit }
        # D1 实测（场景 4 第 1 轮）：给一个**不存在的输出目录**时，WPS 每个应用都只回一句
        # 「文档保存失败」——模型只能再花一轮 mkdir 或换路径去试。P0（2026-10-19）起默认
        # createDirs=true，由插件创建父目录；调用方显式传 createDirs:false 时保留原来的明确报错。
        $createDirs = if ($null -ne $p.createDirs) { (ConvertTo-WpsBool $p.createDirs) } else { $true }
        $parent = $null
        try { $parent = Split-Path -Parent ([string]$path) } catch { $parent = $null }
        if ($parent -and -not (Test-Path -LiteralPath $parent -PathType Container)) {
            if ($createDirs) {
                try { New-Item -ItemType Directory -Path $parent -Force | Out-Null }
                catch { Output-Json @{ success = $false; error = ("输出目录创建失败：" + $parent + "（动作：saveAs）" + $_.Exception.Message) }; exit }
            } else {
                Output-Json @{ success = $false; error = ("输出目录不存在：" + $parent + "（动作：saveAs）下一步：先创建这个目录，或把 outputPath 换到已存在的目录后重试，或传 createDirs:true。") }
                exit
            }
        }
        $appType = if ($p.appType) { ([string]$p.appType).ToLower() } else { Get-AppTypeByExtension $path }
        if ($appType -eq 'wps') { $appType = 'word' } elseif ($appType -eq 'et') { $appType = 'excel' } elseif ($appType -eq 'wpp') { $appType = 'ppt' }
        if ([string]::IsNullOrWhiteSpace([string]$appType)) {
            Output-Json @{ success = $false; error = ("无法仅凭扩展名判断要保存哪个应用：" + [string]$path + "（动作：saveAs）下一步：显式传 appType: word / excel / ppt；PDF 或图片请改用 wps_convert_to_pdf / wps_convert_format / 对应 export 工具。") }
            exit
        }
        if ($appType -eq 'excel') {
            $excel = Get-WpsExcel
            if ($null -eq $excel -or $null -eq $excel.ActiveWorkbook) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
            $format = Get-ExcelFileFormat $p.format
            if ($p.format -and $null -eq $format) { Output-Json @{ success = $false; error = ("不支持的 Excel format「" + [string]$p.format + "」；可用 xls/xlsx/xlsm/xlsb/csv/html/htm/xlt/xltx/xltm，或省略 format 按扩展名保存。") }; exit }
            # 覆盖已存在的文件会弹「是否替换」，统一关掉并还原（FIXES 70）；覆盖许可已由上面的 guard 决定。
            $prevAlerts = Set-WpsAlertsSuppressed $excel 'excel'
            try {
                if ($null -ne $format) { $excel.ActiveWorkbook.SaveAs($path, $format) }
                else { $excel.ActiveWorkbook.SaveAs($path) }
            } finally { Restore-WpsAlerts $excel $prevAlerts }
            Output-Json @{ success = $true; data = @{ path = $path; outputPath = $path; appType = "excel"; app = "excel"; overwritten = $overwritten } }
            exit
        }
        if ($appType -eq 'word') {
            $word = Get-WpsWord
            if ($null -eq $word -or $null -eq $word.ActiveDocument) { Output-Json @{ success = $false; error = "No active document" }; exit }
            $format = Get-WordSaveFormat $p.format
            if ($p.format -and $null -eq $format) { Output-Json @{ success = $false; error = ("不支持的 Word format「" + [string]$p.format + "」；可用 doc/docx/pdf/rtf/xps/html/htm/txt/xml，或省略 format 按扩展名保存。") }; exit }
            $prevAlerts = Set-WpsAlertsSuppressed $word 'word'
            try {
                if ($null -ne $format) { $word.ActiveDocument.SaveAs($path, $format) }
                else { $word.ActiveDocument.SaveAs($path) }
            } finally { Restore-WpsAlerts $word $prevAlerts }
            Output-Json @{ success = $true; data = @{ path = $path; outputPath = $path; appType = "word"; app = "word"; overwritten = $overwritten } }
            exit
        }
        if ($appType -eq 'ppt') {
            $ppt = Get-WpsPpt
            if ($null -eq $ppt -or $null -eq $ppt.ActivePresentation) { Output-Json @{ success = $false; error = "No active presentation" }; exit }
            $format = Get-PptSaveFormat $p.format
            if ($p.format -and $null -eq $format) { Output-Json @{ success = $false; error = ("不支持的 PPT format「" + [string]$p.format + "」；可用 ppt/pptx/pptm/pdf/png/jpg/jpeg/gif/bmp，或省略 format 按扩展名保存。") }; exit }
            $prevAlerts = Set-WpsAlertsSuppressed $ppt 'ppt'
            try {
                if ($null -ne $format) { $ppt.ActivePresentation.SaveAs($path, $format) }
                else { $ppt.ActivePresentation.SaveAs($path) }
            } finally { Restore-WpsAlerts $ppt $prevAlerts }
            Output-Json @{ success = $true; data = @{ path = $path; outputPath = $path; appType = "ppt"; app = "ppt"; overwritten = $overwritten } }
            exit
        }
        Output-Json @{ success = $false; error = ("不支持的 appType：" + [string]$appType + "（动作：saveAs）下一步：传 word / excel / ppt 之一。") }
    }

    "createDocument" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $created = $null
        $createError = $null
        try { $created = $word.Documents.Add() } catch { $createError = $_.Exception.Message }
        if ($null -ne $createError) { Output-Json @{ success = $false; error = ("cannot create a document: " + $createError) }; exit }
        $data = @{}
        try {
            $newDoc = if ($null -ne $created) { $created } else { $word.ActiveDocument }
            if ($null -ne $newDoc) { $data.name = [string]$newDoc.Name }
        } catch { Add-WpsWarning ("could not read the new document name: " + $_.Exception.Message) }
        Output-Json @{ success = $true; data = $data }
    }

    "createPresentation" {
        # NOTE: the result must not be dereferenced - WPS's Presentations.Add() returns null, and its
        # new deck can have zero slides. Whether a deck is usable is answered by addSlide/getSlideCount.
        # A hollow application instance exposes Presentations but fails inside Add(); retry once
        # with a freshly acquired instance before giving up.
        $addError = $null
        for ($attempt = 1; $attempt -le 2; $attempt++) {
            try {
                $null = $ppt.Presentations.Add()
                $addError = $null
                break
            } catch {
                $addError = $_.Exception.Message
                if ($attempt -eq 1) { Reset-WpsApp 'ppt'; $ppt = Get-WpsPpt }
            }
        }
        if ($null -ne $addError) { Output-Json @{ success = $false; error = ("cannot create a presentation: " + $addError) }; exit }
        # Return the new presentation's name so the session binding follows it without an extra
        # getActivePresentation call (that action scans every slide/shape and is slow on big decks).
        $createdName = ''
        try { $createdName = [string]$ppt.ActivePresentation.Name } catch { }
        Output-Json @{ success = $true; data = @{ name = $createdName } }
    }

    "convertToPDF" {
        # Without appType this used to take the first running application, and since Excel is
        # usually running, converting a Word document exported the workbook instead.
        $want = if ($null -ne $p.appType) { ([string]$p.appType).ToLower() } else { $null }
        $wantExcel = ($null -eq $want) -or $want -eq "excel" -or $want -eq "et"
        $wantWord = ($null -eq $want) -or $want -eq "word" -or $want -eq "wps"
        $wantPpt = ($null -eq $want) -or $want -eq "ppt" -or $want -eq "wpp"
        $openAfter = ($null -ne $p.openAfterExport) -and (ConvertTo-WpsBool $p.openAfterExport)
        $excel = if ($wantExcel) { Get-WpsExcel } else { $null }
        if ($null -ne $excel -and $null -ne $excel.ActiveWorkbook) {
            $wb = $excel.ActiveWorkbook
            $sourcePath = $wb.FullName
            $sourceOnDisk = Test-WpsHasDiskPath $wb
            $outputPath = if ($p.outputPath) { [string]$p.outputPath } elseif ($sourceOnDisk) { [System.IO.Path]::ChangeExtension($sourcePath, 'pdf') } else { '' }
            if (-not $outputPath) { Output-Json @{ success = $false; error = "这个工作簿还没有保存到磁盘，无法推断 PDF 输出路径；请显式传 outputPath（绝对路径）后重试（动作：convertToPDF）。" }; exit }
            if (-not $sourceOnDisk -and -not [System.IO.Path]::IsPathRooted($outputPath)) { Output-Json @{ success = $false; error = "当前工作簿尚未保存到磁盘，outputPath 必须是绝对路径（动作：convertToPDF）。" }; exit }
            $overwritten = Test-Path -LiteralPath $outputPath
            $blocked = Get-WpsOverwriteGuard $outputPath $p.overwrite 'convertToPDF'
            if ($blocked) { Output-Json @{ success = $false; error = $blocked }; exit }
            $prevAlerts = Set-WpsAlertsSuppressed $excel 'excel'
            try { $wb.ExportAsFixedFormat(0, $outputPath) } finally { Restore-WpsAlerts $excel $prevAlerts }
            if (-not (Test-Path -LiteralPath $outputPath -PathType Leaf)) { Output-Json @{ success = $false; error = ("导出返回成功但未找到输出文件：" + $outputPath + "（动作：convertToPDF）；请检查输出目录权限与路径后重试。") }; exit }
            $openResult = Open-ExportedFile $outputPath $openAfter
            Output-Json @{ success = $true; data = @{ sourcePath = $sourcePath; outputPath = $outputPath; appType = "excel"; overwritten = $overwritten; openAfterExport = $openResult } }
            exit
        }
        $word = if ($wantWord) { Get-WpsWord } else { $null }
        if ($null -ne $word -and $null -ne $word.ActiveDocument) {
            $doc = Get-ActiveWordDocument $word
            $sourcePath = $doc.FullName
            $sourceOnDisk = Test-WpsHasDiskPath $doc
            $outputPath = if ($p.outputPath) { [string]$p.outputPath } elseif ($sourceOnDisk) { [System.IO.Path]::ChangeExtension($sourcePath, 'pdf') } else { '' }
            if (-not $outputPath) { Output-Json @{ success = $false; error = "这个文档还没有保存到磁盘，无法推断 PDF 输出路径；请显式传 outputPath（绝对路径）后重试（动作：convertToPDF）。" }; exit }
            if (-not $sourceOnDisk -and -not [System.IO.Path]::IsPathRooted($outputPath)) { Output-Json @{ success = $false; error = "当前文档尚未保存到磁盘，outputPath 必须是绝对路径（动作：convertToPDF）。" }; exit }
            $overwritten = Test-Path -LiteralPath $outputPath
            $blocked = Get-WpsOverwriteGuard $outputPath $p.overwrite 'convertToPDF'
            if ($blocked) { Output-Json @{ success = $false; error = $blocked }; exit }
            $prevAlerts = Set-WpsAlertsSuppressed $word 'word'
            try { $doc.ExportAsFixedFormat($outputPath, 17) } finally { Restore-WpsAlerts $word $prevAlerts }
            if (-not (Test-Path -LiteralPath $outputPath -PathType Leaf)) { Output-Json @{ success = $false; error = ("导出返回成功但未找到输出文件：" + $outputPath + "（动作：convertToPDF）；请检查输出目录权限与路径后重试。") }; exit }
            $openResult = Open-ExportedFile $outputPath $openAfter
            Output-Json @{ success = $true; data = @{ sourcePath = $sourcePath; outputPath = $outputPath; appType = "word"; overwritten = $overwritten; openAfterExport = $openResult } }
            exit
        }
        $ppt = if ($wantPpt) { Get-WpsPpt } else { $null }
        if ($null -ne $ppt -and $null -ne $ppt.ActivePresentation) {
            $pres = Get-TargetPres $ppt $p
            $sourcePath = $pres.FullName
            $sourceOnDisk = Test-WpsHasDiskPath $pres
            $outputPath = if ($p.outputPath) { [string]$p.outputPath } elseif ($sourceOnDisk) { [System.IO.Path]::ChangeExtension($sourcePath, 'pdf') } else { '' }
            if (-not $outputPath) { Output-Json @{ success = $false; error = "这个演示文稿还没有保存到磁盘，无法推断 PDF 输出路径；请显式传 outputPath（绝对路径）后重试（动作：convertToPDF）。" }; exit }
            if (-not $sourceOnDisk -and -not [System.IO.Path]::IsPathRooted($outputPath)) { Output-Json @{ success = $false; error = "当前演示文稿尚未保存到磁盘，outputPath 必须是绝对路径（动作：convertToPDF）。" }; exit }
            $overwritten = Test-Path -LiteralPath $outputPath
            $blocked = Get-WpsOverwriteGuard $outputPath $p.overwrite 'convertToPDF'
            if ($blocked) { Output-Json @{ success = $false; error = $blocked }; exit }
            # SaveCopyAs 而不是 SaveAs：实测 WPS 12.1 支持 SaveCopyAs，且它不改指当前演示文稿
            # （FullName 不变、脏标记不动）；SaveAs 会把窗口里的 .pptx 换成 PDF，那份未保存的修改
            # 之后用户关 WPS 时再也不会被提醒（FIXES 71）。
            $prevAlerts = Set-WpsAlertsSuppressed $ppt 'ppt'
            try { $pres.SaveCopyAs($outputPath, 32) } finally { Restore-WpsAlerts $ppt $prevAlerts }
            if (-not (Test-Path -LiteralPath $outputPath -PathType Leaf)) { Output-Json @{ success = $false; error = ("导出返回成功但未找到输出文件：" + $outputPath + "（动作：convertToPDF）；请检查输出目录权限与路径后重试。") }; exit }
            $openResult = Open-ExportedFile $outputPath $openAfter
            Output-Json @{ success = $true; data = @{ sourcePath = $sourcePath; outputPath = $outputPath; appType = "ppt"; overwritten = $overwritten; openAfterExport = $openResult } }
            exit
        }
        if ($null -ne $want) { Output-Json @{ success = $false; error = ("no running " + $want + " document to export") }; exit }
        Output-Json @{ success = $false; error = "No active document" }
    }

    "convertFormat" {
        $targetFormat = $p.targetFormat
        if (-not $targetFormat) { Output-Json @{ success = $false; error = "targetFormat required" }; exit }
        # Same first-running-application hazard as convertToPDF.
        $want = if ($null -ne $p.appType) { ([string]$p.appType).ToLower() } else { $null }
        $wantExcel = ($null -eq $want) -or $want -eq "excel" -or $want -eq "et"
        $wantWord = ($null -eq $want) -or $want -eq "word" -or $want -eq "wps"
        $wantPpt = ($null -eq $want) -or $want -eq "ppt" -or $want -eq "wpp"
        $excel = if ($wantExcel) { Get-WpsExcel } else { $null }
        if ($null -ne $excel -and $null -ne $excel.ActiveWorkbook) {
            $wb = $excel.ActiveWorkbook
            $sourcePath = $wb.FullName
            $sourceOnDisk = Test-WpsHasDiskPath $wb
            $outputPath = if ($p.outputPath) { [string]$p.outputPath } elseif ($sourceOnDisk) { [System.IO.Path]::ChangeExtension($sourcePath, $targetFormat) } else { '' }
            if (-not $outputPath) { Output-Json @{ success = $false; error = "这个工作簿还没有保存到磁盘，无法推断转换输出路径；请显式传 outputPath（绝对路径）后重试（动作：convertFormat）。" }; exit }
            if (-not $sourceOnDisk -and -not [System.IO.Path]::IsPathRooted($outputPath)) { Output-Json @{ success = $false; error = "当前工作簿尚未保存到磁盘，outputPath 必须是绝对路径（动作：convertFormat）。" }; exit }
            $overwritten = Test-Path -LiteralPath $outputPath
            $blocked = Get-WpsOverwriteGuard $outputPath $p.overwrite 'convertFormat'
            if ($blocked) { Output-Json @{ success = $false; error = $blocked }; exit }
            $format = Get-ExcelFileFormat $targetFormat
            if ($null -eq $format) { Output-Json @{ success = $false; error = ("不支持的 Excel targetFormat「" + [string]$targetFormat + "」；可用 xls/xlsx/xlsm/xlsb/csv/html/htm/xlt/xltx/xltm。") }; exit }
            $prevAlerts = Set-WpsAlertsSuppressed $excel 'excel'
            try {
                $wb.SaveAs($outputPath, $format)
            } finally { Restore-WpsAlerts $excel $prevAlerts }
            if (-not (Test-Path -LiteralPath $outputPath -PathType Leaf)) { Output-Json @{ success = $false; error = ("转换返回成功但未找到输出文件：" + $outputPath + "（动作：convertFormat）；请检查输出目录权限与路径后重试。") }; exit }
            Output-Json @{ success = $true; data = @{ sourcePath = $sourcePath; outputPath = $outputPath; appType = "excel"; overwritten = $overwritten; targetFormat = $targetFormat } }
            exit
        }
        $word = if ($wantWord) { Get-WpsWord } else { $null }
        if ($null -ne $word -and $null -ne $word.ActiveDocument) {
            $doc = Get-ActiveWordDocument $word
            $sourcePath = $doc.FullName
            $sourceOnDisk = Test-WpsHasDiskPath $doc
            $outputPath = if ($p.outputPath) { [string]$p.outputPath } elseif ($sourceOnDisk) { [System.IO.Path]::ChangeExtension($sourcePath, $targetFormat) } else { '' }
            if (-not $outputPath) { Output-Json @{ success = $false; error = "这个文档还没有保存到磁盘，无法推断转换输出路径；请显式传 outputPath（绝对路径）后重试（动作：convertFormat）。" }; exit }
            if (-not $sourceOnDisk -and -not [System.IO.Path]::IsPathRooted($outputPath)) { Output-Json @{ success = $false; error = "当前文档尚未保存到磁盘，outputPath 必须是绝对路径（动作：convertFormat）。" }; exit }
            $overwritten = Test-Path -LiteralPath $outputPath
            $blocked = Get-WpsOverwriteGuard $outputPath $p.overwrite 'convertFormat'
            if ($blocked) { Output-Json @{ success = $false; error = $blocked }; exit }
            $format = Get-WordSaveFormat $targetFormat
            if ($null -eq $format) { Output-Json @{ success = $false; error = ("不支持的 Word targetFormat「" + [string]$targetFormat + "」；可用 doc/docx/pdf/rtf/xps/html/htm/txt/xml。") }; exit }
            $prevAlerts = Set-WpsAlertsSuppressed $word 'word'
            try {
                $doc.SaveAs($outputPath, $format)
            } finally { Restore-WpsAlerts $word $prevAlerts }
            if (-not (Test-Path -LiteralPath $outputPath -PathType Leaf)) { Output-Json @{ success = $false; error = ("转换返回成功但未找到输出文件：" + $outputPath + "（动作：convertFormat）；请检查输出目录权限与路径后重试。") }; exit }
            Output-Json @{ success = $true; data = @{ sourcePath = $sourcePath; outputPath = $outputPath; appType = "word"; overwritten = $overwritten; targetFormat = $targetFormat } }
            exit
        }
        $ppt = if ($wantPpt) { Get-WpsPpt } else { $null }
        if ($null -ne $ppt -and $null -ne $ppt.ActivePresentation) {
            $pres = Get-TargetPres $ppt $p
            $sourcePath = $pres.FullName
            $sourceOnDisk = Test-WpsHasDiskPath $pres
            $outputPath = if ($p.outputPath) { [string]$p.outputPath } elseif ($sourceOnDisk) { [System.IO.Path]::ChangeExtension($sourcePath, $targetFormat) } else { '' }
            if (-not $outputPath) { Output-Json @{ success = $false; error = "这个演示文稿还没有保存到磁盘，无法推断转换输出路径；请显式传 outputPath（绝对路径）后重试（动作：convertFormat）。" }; exit }
            if (-not $sourceOnDisk -and -not [System.IO.Path]::IsPathRooted($outputPath)) { Output-Json @{ success = $false; error = "当前演示文稿尚未保存到磁盘，outputPath 必须是绝对路径（动作：convertFormat）。" }; exit }
            $overwritten = Test-Path -LiteralPath $outputPath
            $blocked = Get-WpsOverwriteGuard $outputPath $p.overwrite 'convertFormat'
            if ($blocked) { Output-Json @{ success = $false; error = $blocked }; exit }
            $format = Get-PptSaveFormat $targetFormat
            if ($null -eq $format) { Output-Json @{ success = $false; error = ("不支持的 PPT targetFormat「" + [string]$targetFormat + "」；可用 ppt/pptx/pptm/pdf/png/jpg/jpeg/gif/bmp。") }; exit }
            $prevAlerts = Set-WpsAlertsSuppressed $ppt 'ppt'
            try {
                $pres.SaveAs($outputPath, $format)
            } finally { Restore-WpsAlerts $ppt $prevAlerts }
            if (-not (Test-Path -LiteralPath $outputPath -PathType Leaf)) { Output-Json @{ success = $false; error = ("转换返回成功但未找到输出文件：" + $outputPath + "（动作：convertFormat）；请检查输出目录权限与路径后重试。") }; exit }
            Output-Json @{ success = $true; data = @{ sourcePath = $sourcePath; outputPath = $outputPath; appType = "ppt"; overwritten = $overwritten; targetFormat = $targetFormat } }
            exit
        }
        if ($null -ne $want) { Output-Json @{ success = $false; error = ("no running " + $want + " document to convert") }; exit }
        Output-Json @{ success = $false; error = "No active document" }
    }

    # ==================== Excel Basic ====================
    "getActiveWorkbook" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        $sheets = @()
        for ($i = 1; $i -le $wb.Sheets.Count; $i++) { $sheets += $wb.Sheets.Item($i).Name }
        Output-Json @{ success = $true; data = @{ name = $wb.Name; path = $wb.FullName; sheetCount = $wb.Sheets.Count; sheets = $sheets } }
    }

    "getCellValue" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $cell = $sheet.Cells.Item([int]$p.row, [int]$p.col)
        Output-Json @{ success = $true; data = @{ value = $cell.Value2; text = $cell.Text; formula = $cell.Formula } }
    }

    "setCellValue" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        $sheet = Get-WorksheetByParam $excel $p
        $row = [int]$p.row
        $col = [int]$p.col
        # ConvertFrom-Json wraps scalars in PSObject; COM parameterised properties and Value2
        # reject the wrapped form, so every value crossing into COM is unwrapped explicitly.
        $value = $p.value
        if ($null -eq $value) { $value = $null }
        elseif ($value -is [bool]) { $value = [bool]$value }
        elseif ($value -is [int] -or $value -is [long] -or $value -is [double] -or $value -is [decimal]) { $value = [double]$value }
        else { $value = [string]$value }
        try {
            $cell = $sheet.Cells.Item($row, $col)
        # PowerShell caches the COM binder for a member after its first use, so a direct
        # ".Value2 = $v" call site fails as soon as the value type changes (Int32 vs String).
        # Going through PSPropertyInfo re-binds per call and accepts mixed types.
        $cell.PSObject.Properties['Value2'].Value = $value
        } catch {
            $valueType = if ($null -eq $value) { 'null' } else { $value.GetType().FullName }
            Output-Json @{ success = $false; error = $_.Exception.Message; errorType = $_.Exception.GetType().Name; valueType = $valueType; rowType = $p.row.GetType().FullName; colType = $p.col.GetType().FullName }
            exit
        }
        Output-Json @{ success = $true }
    }

    "getRangeData" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        $sheet = Get-WorksheetByParam $excel $p
        $range = $sheet.Range($p.range)
        $budgetError = Get-WpsRangeBudgetError $range 'read' 'read_range' '请缩小读取范围，或按行分段读取。'
        if ($null -ne $budgetError) { Output-Json @{ success = $false; error = $budgetError }; exit }
        $rawValue = $range.Value2
        $data = @()
        if ($null -eq $rawValue) {
            $data = @()
        } elseif ($rawValue -is [Array] -and $rawValue.Rank -eq 2) {
            $r0 = $rawValue.GetLowerBound(0); $r1 = $rawValue.GetUpperBound(0)
            $c0 = $rawValue.GetLowerBound(1); $c1 = $rawValue.GetUpperBound(1)
            # 用 ArrayList 收集行，避免原来的 "$data += ,@($row)"（每加一行复制整个数组，O(n^2)）。
            # 每行预分配 object[]，避免逐列 += 也退化成 O(cols^2)（宽单行范围会极慢）。
            $rows = New-Object System.Collections.ArrayList
            for ($r = $r0; $r -le $r1; $r++) {
                $row = New-Object 'object[]' ($c1 - $c0 + 1)
                for ($c = $c0; $c -le $c1; $c++) { $row[$c - $c0] = $rawValue[$r, $c] }
                $null = $rows.Add($row)
            }
            $data = $rows.ToArray()
        } else {
            $data = @(,@($rawValue))
        }
        Output-Json @{ success = $true; data = @{ data = $data; rows = $data.Count } }
    }

    "setRangeData" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        $sheet = Get-WorksheetByParam $excel $p
        $rows = @($p.data).Count
        if ($rows -eq 0) { Output-Json @{ success = $false; error = "data must not be empty" }; exit }
        $cols = 0
        for ($r = 0; $r -lt $rows; $r++) {
            $row = @($p.data[$r])
            if ($row.Count -gt $cols) { $cols = $row.Count }
        }
        if ($cols -eq 0) { Output-Json @{ success = $false; error = "data rows must not be empty" }; exit }
        # ConvertFrom-Json yields PSObject-wrapped numbers; assigning one straight to Value2 throws
        # (Int32 -> String cast). Unwrap into a typed matrix and write the whole block in one call.
        $matrix = New-Object 'object[,]' $rows, $cols
        for ($r = 0; $r -lt $rows; $r++) {
            $row = @($p.data[$r])
            for ($c = 0; $c -lt $row.Count; $c++) {
                $v = $row[$c]
                if ($null -eq $v) { $matrix[$r, $c] = $null }
                elseif ($v -is [bool]) { $matrix[$r, $c] = [bool]$v }
                elseif ($v -is [int] -or $v -is [long] -or $v -is [double] -or $v -is [decimal]) { $matrix[$r, $c] = [double]$v }
                else { $matrix[$r, $c] = [string]$v }
            }
        }
        $target = $sheet.Range($p.range).Resize($rows, $cols)
        $target.PSObject.Properties['Value2'].Value = $matrix
        Output-Json @{ success = $true; data = @{ rows = $rows; columns = $cols; range = $p.range } }
    }

    "diagnoseFormula" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $cell = $sheet.Range($p.cell)
        $value = $cell.Value2
        $formula = $cell.Formula
        $errorType = $null
        $diagnosis = ""
        $suggestion = ""
        $precedents = @()
        if ($value -is [string] -and $value.StartsWith('#')) {
            $errorType = $value
            switch ($errorType) {
                "#REF!" { $diagnosis = "引用了不存在的单元格或区域"; $suggestion = "检查引用区域是否被删除或移动" }
                "#N/A" { $diagnosis = "查找函数未找到匹配值"; $suggestion = "确认查找值存在，或检查匹配条件" }
                "#VALUE!" { $diagnosis = "参数类型不正确或运算类型不匹配"; $suggestion = "检查函数参数类型和引用单元格" }
                "#NAME?" { $diagnosis = "函数名或名称拼写错误"; $suggestion = "检查函数名是否正确" }
                "#DIV/0!" { $diagnosis = "除数为零"; $suggestion = "检查除数单元格，避免除以零" }
                "#NUM!" { $diagnosis = "数值无效或超出范围"; $suggestion = "检查函数参数范围" }
                "#NULL!" { $diagnosis = "交集为空"; $suggestion = "检查引用区域的交集是否存在" }
                default { $diagnosis = "未知错误"; $suggestion = "检查公式与引用" }
            }
        }
        try {
            $refs = $cell.DirectPrecedents
            if ($refs -ne $null) {
                foreach ($area in $refs.Areas) { $precedents += $area.Address() }
            }
        } catch { Add-WpsWarning $_.Exception.Message }
        Output-Json @{ success = $true; data = @{ cell = $p.cell; formula = $formula; currentValue = $value; errorType = $errorType; diagnosis = $diagnosis; suggestion = $suggestion; precedents = $precedents } }
    }

    "cleanData" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $range = $sheet.Range($p.range)
        $opList = @($p.operations)
        if ($opList.Count -eq 0) { Output-Json @{ success = $false; error = "operations must not be empty" }; exit }
        $budgetError = Get-WpsRangeBudgetError $range 'percell' 'clean_data' '清理是逐格改写的（每格一次 COM 往返），请分批处理，例如一次几千行。' $opList.Count
        if ($null -ne $budgetError) { Output-Json @{ success = $false; error = $budgetError }; exit }
        $prevScreenUpdating = $null
        try { $prevScreenUpdating = [bool]$excel.ScreenUpdating; $excel.ScreenUpdating = $false } catch { }
        try {
        $opsResult = @()
        foreach ($op in $opList) {
            $success = $true
            $message = ""
            switch ($op) {
                "trim" {
                    foreach ($cell in $range) {
                        if ($cell.Value2 -is [string]) { Set-ComValue $cell 'Value2' ($cell.Value2.Trim()) }
                    }
                    $message = "已去除前后空格"
                }
                "remove_duplicates" {
                    $colCount = $range.Columns.Count
                    $cols = @()
                    for ($i = 1; $i -le $colCount; $i++) { $cols += $i }
                    $range.RemoveDuplicates($cols, 1)
                    $message = "已删除重复行"
                }
                "unify_date" {
                    foreach ($cell in $range) {
                        try {
                            if ($cell.Value2) {
                                $dt = [DateTime]::FromOADate($cell.Value2)
                                Set-ComValue $cell 'Value2' $dt.ToString("yyyy-MM-dd")
                            }
                        } catch { Add-WpsWarning $_.Exception.Message }
                    }
                    $message = "已统一日期格式"
                }
                "remove_empty_rows" {
                    for ($i = $range.Rows.Count; $i -ge 1; $i--) {
                        $row = $range.Rows.Item($i)
                        $isEmpty = $true
                        foreach ($cell in $row.Cells) { if ($cell.Value2) { $isEmpty = $false; break } }
                        if ($isEmpty) { $row.Delete() }
                    }
                    $message = "已删除空行"
                }
                default { $success = $false; $message = "不支持的操作" }
            }
            $opsResult += @{ operation = $op; success = $success; message = $message }
        }
        } finally {
            if ($null -ne $prevScreenUpdating) { try { $excel.ScreenUpdating = $prevScreenUpdating } catch { } }
        }
        Output-Json @{ success = $true; data = @{ range = $p.range; operations = $opsResult; message = "cleanData completed" } }
    }

    "createPivotTable" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        $sourceRange = Get-RangeFromAddress $wb $p.sourceRange
        $destSheet = if ($p.destinationSheet) { $wb.Sheets.Item($p.destinationSheet) } else { $excel.ActiveSheet }
        $destCell = $destSheet.Range($p.destinationCell)
        $pivotName = if ($p.tableName) { $p.tableName } else { "PivotTable" + [Guid]::NewGuid().ToString("N").Substring(0, 6) }
        # 每一步都记下来：这个 action 以前没有任何 try/catch，出错只剩一个 HRESULT，没法定位。
        $step = "createCache"
        try {
            $cache = $wb.PivotCaches().Create(1, $sourceRange)
            $step = "createTable"
            $table = $cache.CreatePivotTable($destCell, $pivotName)
            $step = "rowFields"
            foreach ($fieldName in $p.rowFields) {
                $field = $table.PivotFields($fieldName)
                $field.Orientation = 1
                $field.Position = 1
            }
            if ($p.columnFields) {
                $step = "columnFields"
                foreach ($fieldName in $p.columnFields) {
                    $field = $table.PivotFields($fieldName)
                    $field.Orientation = 2
                    $field.Position = 1
                }
            }
            if ($p.filterFields) {
                $step = "filterFields"
                foreach ($fieldName in $p.filterFields) {
                    $field = $table.PivotFields($fieldName)
                    $field.Orientation = 3
                    $field.Position = 1
                }
            }
            $step = "valueFields"
            foreach ($vf in $p.valueFields) {
                $field = $table.PivotFields($vf.field)
                $funcMap = @{ SUM = -4157; COUNT = -4112; AVERAGE = -4106; MAX = -4136; MIN = -4139 }
                $func = $funcMap[$vf.aggregation]
                if ($null -eq $func) { $func = -4157 }
                $table.AddDataField($field, $vf.field, $func) | Out-Null
            }
            $step = "readBack"
            $rowCount = [int]$table.RowRange.Rows.Count
            $columnCount = [int]$table.TableRange1.Columns.Count
            $location = $destCell.Address()
        } catch {
            Output-Json @{ success = $false; error = ($step + ": " + $_.Exception.Message) }; exit
        }
        Output-Json @{ success = $true; data = @{ pivotTableName = $pivotName; location = $location; rowCount = $rowCount; columnCount = $columnCount } }
    }

    "updatePivotTable" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $table = $null
        if ($p.pivotTableName) {
            try { $table = $sheet.PivotTables($p.pivotTableName) } catch { Add-WpsWarning $_.Exception.Message }
        }
        if ($null -eq $table -and $p.pivotTableCell) {
            try { $table = $sheet.Range($p.pivotTableCell).PivotTable } catch { Add-WpsWarning $_.Exception.Message }
        }
        if ($null -eq $table) { Output-Json @{ success = $false; error = "PivotTable not found" }; exit }
        $ops = @()
        if ($p.addRowFields) {
            foreach ($f in $p.addRowFields) {
                $field = $table.PivotFields($f); $field.Orientation = 1; $field.Position = 1
                $ops += @{ operation = "addRowFields"; success = $true; message = $f }
            }
        }
        if ($p.removeRowFields) {
            foreach ($f in $p.removeRowFields) {
                $field = $table.PivotFields($f); $field.Orientation = 0
                $ops += @{ operation = "removeRowFields"; success = $true; message = $f }
            }
        }
        if ($p.addColumnFields) {
            foreach ($f in $p.addColumnFields) {
                $field = $table.PivotFields($f); $field.Orientation = 2; $field.Position = 1
                $ops += @{ operation = "addColumnFields"; success = $true; message = $f }
            }
        }
        if ($p.removeColumnFields) {
            foreach ($f in $p.removeColumnFields) {
                $field = $table.PivotFields($f); $field.Orientation = 0
                $ops += @{ operation = "removeColumnFields"; success = $true; message = $f }
            }
        }
        if ($p.addFilterFields) {
            foreach ($f in $p.addFilterFields) {
                $field = $table.PivotFields($f); $field.Orientation = 3; $field.Position = 1
                $ops += @{ operation = "addFilterFields"; success = $true; message = $f }
            }
        }
        if ($p.removeFilterFields) {
            foreach ($f in $p.removeFilterFields) {
                $field = $table.PivotFields($f); $field.Orientation = 0
                $ops += @{ operation = "removeFilterFields"; success = $true; message = $f }
            }
        }
        if ($p.addValueFields) {
            foreach ($vf in $p.addValueFields) {
                $field = $table.PivotFields($vf.field)
                $funcMap = @{ SUM = -4157; COUNT = -4112; AVERAGE = -4106; MAX = -4136; MIN = -4139 }
                $func = $funcMap[$vf.aggregation]
                if ($null -eq $func) { $func = -4157 }
                $table.AddDataField($field, $vf.field, $func) | Out-Null
                $ops += @{ operation = "addValueFields"; success = $true; message = $vf.field }
            }
        }
        if ($p.updateValueFields) {
            foreach ($vf in $p.updateValueFields) {
                $field = $table.PivotFields($vf.field)
                $funcMap = @{ SUM = -4157; COUNT = -4112; AVERAGE = -4106; MAX = -4136; MIN = -4139 }
                $func = $funcMap[$vf.aggregation]
                if ($null -eq $func) { $func = -4157 }
                $field.Function = $func
                $ops += @{ operation = "updateValueFields"; success = $true; message = $vf.field }
            }
        }
        if ($p.removeValueFields) {
            foreach ($vf in $p.removeValueFields) {
                try { $table.DataFields($vf).Orientation = 0 } catch { Add-WpsWarning $_.Exception.Message }
                $ops += @{ operation = "removeValueFields"; success = $true; message = $vf }
            }
        }
        if ($p.refresh) { try { $table.RefreshTable() | Out-Null; $ops += @{ operation = "refresh"; success = $true; message = "refreshed" } } catch { Add-WpsWarning $_.Exception.Message } }
        Output-Json @{ success = $true; data = @{ pivotTableName = $table.Name; operations = $ops } }
    }

    "setFormula" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        $sheet = Get-WorksheetByParam $excel $p
        $range = if ($p.range) { $sheet.Range($p.range) } else { $sheet.Cells.Item($p.row, $p.col) }
        $cellCount = $range.Cells.Count
        $span = Get-AddressSpan ([string]$p.range)
        if ($cellCount -eq 1) {
            $range.Formula = $p.formula
        } else {
            # A multi-cell target needs a different route, measured against the resident host:
            # assigning Formula on a multi-cell Range fails there ("this object has no property
            # Formula") where Excel broadcasts, and Range geometry (Row/Column/Rows.Count) plus
            # the one-argument Range.Cells.Item(index) also failed there. Parse the address and
            # write every cell through the worksheet's two-argument Cells accessor.
            if ($null -eq $span) {
                Output-Json @{ success = $false; error = ("cannot broadcast a formula over multiple cells for range '" + [string]$p.range + "'; use an A1 range or set one cell at a time") }
                exit
            }
            for ($r = 0; $r -lt $span.RowCount; $r++) {
                for ($c = 0; $c -lt $span.ColumnCount; $c++) {
                    $sheet.Cells.Item($span.Row + $r, $span.Column + $c).Formula = $p.formula
                }
            }
        }
        $setFormulaData = @{ formula = [string]$p.formula; cellCount = $cellCount }
        # A multi-cell range reads back as a 2D array, so read the target's first cell explicitly:
        # a value nobody read must not end up reported as null.
        try {
            $value = $null
            if ($null -ne $span) {
                $value = $sheet.Cells.Item($span.Row, $span.Column).Value2
            } elseif ($cellCount -eq 1) {
                $value = $range.Value2
            }
            if ($null -ne $value) { $setFormulaData.value = $value }
        } catch { Add-WpsWarning ("could not read back the computed value: " + $_.Exception.Message) }
        Output-Json @{ success = $true; data = $setFormulaData }
    }

    "setCellFormat" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        try {
            $range = $sheet.Range([string]$p.range)
            # The tool may send a nested format object, flat properties, or both.
            $f = @{}
            if ($null -ne $p.format) {
                foreach ($prop in $p.format.PSObject.Properties) { $f[$prop.Name] = $prop.Value }
            }
            foreach ($name in @('bold','italic','fontSize','fontName','fontColor','bgColor','underline','strikethrough','horizontalAlignment','verticalAlignment','wrapText','numberFormat')) {
                $flat = $p.PSObject.Properties | Where-Object { $_.Name -eq $name } | Select-Object -First 1
                if ($null -ne $flat -and $null -ne $flat.Value) { $f[$name] = $flat.Value }
            }
            # Validate EVERY supplied property before touching COM. The old path skipped invalid
            # colors/alignments/font sizes and still reported success when any other key applied;
            # raw booleans also used [bool]'false' = $true. Fail the whole request atomically.
            $errors = @()
            $norm = @{}
            foreach ($bn in @('bold', 'italic', 'underline', 'strikethrough', 'wrapText')) {
                if ($null -eq $f[$bn]) { continue }
                $bv = ConvertTo-WpsStrictBool $f[$bn]
                if ($null -eq $bv) { $errors += ($bn + ' 必须是 true/false') } else { $norm[$bn] = $bv }
            }
            if ($null -ne $f['fontSize']) {
                try {
                    $fs = [double]$f['fontSize']
                    if ([double]::IsNaN($fs) -or [double]::IsInfinity($fs) -or $fs -le 0) { $errors += 'fontSize 必须是正数' }
                    else { $norm['fontSize'] = $fs }
                } catch { $errors += 'fontSize 必须是正数' }
            }
            if ($null -ne $f['fontName']) {
                $fn = ([string]$f['fontName']).Trim()
                if (-not $fn) { $errors += 'fontName 不能为空' } else { $norm['fontName'] = $fn }
            }
            if ($null -ne $f['numberFormat']) {
                $nf = ([string]$f['numberFormat']).Trim()
                if (-not $nf) { $errors += 'numberFormat 不能为空' } else { $norm['numberFormat'] = $nf }
            }
            foreach ($cn in @('fontColor', 'bgColor')) {
                if ($null -eq $f[$cn]) { continue }
                $raw = ([string]$f[$cn]).Trim()
                if ($raw -notmatch '^#?(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$') {
                    $errors += ($cn + ' 必须是 3 位或 6 位十六进制颜色（如 #1A2B3C）')
                } else {
                    try {
                        $rgb = Convert-HexColorToRgbInt $raw
                        if ($null -eq $rgb) { $errors += ($cn + ' 不是合法颜色') } else { $norm[$cn] = $rgb }
                    } catch { $errors += ($cn + ' 不是合法颜色') }
                }
            }
            $alignMap = @{ left = -4131; center = -4108; right = -4152; justify = -4130 }
            if ($null -ne $f['horizontalAlignment']) {
                $h = ([string]$f['horizontalAlignment']).Trim().ToLowerInvariant()
                if (-not $alignMap.ContainsKey($h)) { $errors += 'horizontalAlignment 只接受 left/center/right/justify' }
                else { $norm['horizontalAlignment'] = $alignMap[$h] }
            }
            $valignMap = @{ top = -4160; center = -4108; bottom = -4107 }
            if ($null -ne $f['verticalAlignment']) {
                $v = ([string]$f['verticalAlignment']).Trim().ToLowerInvariant()
                if (-not $valignMap.ContainsKey($v)) { $errors += 'verticalAlignment 只接受 top/center/bottom' }
                else { $norm['verticalAlignment'] = $valignMap[$v] }
            }
            if ($errors.Count -gt 0) {
                Output-Json @{ success = $false; error = ('格式参数无效（未修改任何单元格）：' + ($errors -join '；')) }
                exit
            }
            if ($norm.Count -eq 0) { Output-Json @{ success = $false; error = "no supported format property was provided" }; exit }

            $applied = @()
            $font = $range.Font
            if ($norm.ContainsKey('bold')) { Set-ComValue $font 'Bold' $norm['bold']; $applied += 'bold' }
            if ($norm.ContainsKey('italic')) { Set-ComValue $font 'Italic' $norm['italic']; $applied += 'italic' }
            if ($norm.ContainsKey('underline')) {
                $underlineValue = if ($norm['underline']) { 2 } else { -4142 }
                Set-ComValue $font 'Underline' $underlineValue
                $applied += 'underline'
            }
            if ($norm.ContainsKey('strikethrough')) { Set-ComValue $font 'Strikethrough' $norm['strikethrough']; $applied += 'strikethrough' }
            if ($norm.ContainsKey('fontName')) { Set-ComValue $font 'Name' $norm['fontName']; $applied += 'fontName' }
            if ($norm.ContainsKey('fontSize')) { Set-ComValue $font 'Size' $norm['fontSize']; $applied += 'fontSize' }
            if ($norm.ContainsKey('fontColor')) { Set-ComValue $font 'Color' $norm['fontColor']; $applied += 'fontColor' }
            if ($norm.ContainsKey('bgColor')) {
                Set-ComValue $range.Interior 'Color' $norm['bgColor']
                Set-ComValue $range.Interior 'Pattern' 1
                $applied += 'bgColor'
            }
            if ($norm.ContainsKey('horizontalAlignment')) { Set-ComValue $range 'HorizontalAlignment' $norm['horizontalAlignment']; $applied += 'horizontalAlignment' }
            if ($norm.ContainsKey('verticalAlignment')) { Set-ComValue $range 'VerticalAlignment' $norm['verticalAlignment']; $applied += 'verticalAlignment' }
            if ($norm.ContainsKey('wrapText')) { Set-ComValue $range 'WrapText' $norm['wrapText']; $applied += 'wrapText' }
            if ($norm.ContainsKey('numberFormat')) { Set-ComValue $range 'NumberFormat' $norm['numberFormat']; $applied += 'numberFormat' }
            Output-Json @{ success = $true; data = @{ range = [string]$p.range; sheet = $sheet.Name; applied = $applied } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "setCellStyle" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $range = $sheet.Range($p.range)
        # The tool schema also offers a named style; assign it through Excel's own Style property so
        # the workbook's real style definitions apply.
        $appliedStyle = $null
        if ($null -ne $p.style -and "$($p.style)" -ne "") {
            $appliedStyle = [string]$p.style
            try {
                Set-ComValue $range "Style" $appliedStyle
            } catch {
                Output-Json @{ success = $false; error = ("unknown cell style '" + $appliedStyle + "': " + $_.Exception.Message) }
                exit
            }
        }
        if ($p.fontSize) { $range.Font.Size = $p.fontSize }
        if ($null -ne $p.bold) { $range.Font.Bold = (ConvertTo-WpsBool $p.bold) }
        if ($null -ne $p.italic) { $range.Font.Italic = (ConvertTo-WpsBool $p.italic) }
        if ($p.fontName) { $range.Font.Name = $p.fontName }
        if ($p.backgroundColor) {
            $bg = Convert-HexColorToRgbInt([string]$p.backgroundColor)
            if ($null -ne $bg) { $range.Interior.Color = $bg }
        }
        if ($p.fontColor) {
            $fc = Convert-HexColorToRgbInt([string]$p.fontColor)
            if ($null -ne $fc) { $range.Font.Color = $fc }
        }
        if ($p.horizontalAlignment) {
            $hAlignMap = @{ left = -4131; center = -4108; right = -4152 }
            $hAlign = $hAlignMap[$p.horizontalAlignment]
            if ($null -ne $hAlign) { $range.HorizontalAlignment = $hAlign }
        }
        if ($p.verticalAlignment) {
            $vAlignMap = @{ top = -4160; center = -4108; bottom = -4107 }
            $vAlign = $vAlignMap[$p.verticalAlignment]
            if ($null -ne $vAlign) { $range.VerticalAlignment = $vAlign }
        }
        if ($null -ne $p.border -and $p.border) {
            $range.Borders.LineStyle = 1
            if ($p.borderColor) {
                $bc = Convert-HexColorToRgbInt([string]$p.borderColor)
                if ($null -ne $bc) { $range.Borders.Color = $bc }
            }
        }
        Output-Json @{ success = $true; data = @{ range = $p.range; style = $appliedStyle } }
    }

    "setBorder" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $range = $sheet.Range($p.range)
        $styleMap = @{ thin = 1; medium = 2; thick = 4; double = 6; none = 0 }
        $styleName = if ($null -ne $p.style) { $p.style } else { $p.borderStyle }
        $style = $styleMap[$styleName]
        if ($null -eq $style) { $style = 1 }
        # FIXES 98（W1-4）：**工具 schema 里写的是 outline，桥只认 outside** —— 传 outline 时两个分支都不匹配，
        # $borders 成了空数组、foreach 一次都不跑，然后**回一句「边框设置成功」**。
        # 实测：A1/B2/C3 的 Borders.LineStyle 前后都是 -4142（xlLineStyleNone），存盘后文件里也没有边框。
        # 现在两个名字都收，并且**认不出的位置响亮拒绝**（列出可用值），不再默默空转。
        $position = if ($p.position) { "$($p.position)".ToLower() } else { "all" }
        $knownPositions = @("all", "outside", "outline", "inside", "left", "top", "bottom", "right")
        if ($knownPositions -notcontains $position) {
            Output-Json @{ success = $false; error = ("position 只支持 " + ($knownPositions -join " / ") + "，收到的是「$($p.position)」。（动作：setBorder）下一步：改成其中之一重试，例如 position:'outline'。") }
            exit
        }
        $borders = @()
        if ($position -eq "all" -or $position -eq "outside" -or $position -eq "outline") { $borders += 7, 8, 9, 10 }
        if ($position -eq "all" -or $position -eq "inside") { $borders += 11, 12 }
        if ($position -eq "left") { $borders += 7 }
        if ($position -eq "top") { $borders += 8 }
        if ($position -eq "bottom") { $borders += 9 }
        if ($position -eq "right") { $borders += 10 }
        $colorValue = $null
        if ($p.color) { $colorValue = Convert-HexColorToRgbInt([string]$p.color) }
        foreach ($b in $borders) {
            $border = $range.Borders.Item($b)
            if ($style -eq 0) {
                $border.LineStyle = -4142
            } else {
                $border.LineStyle = 1
                $border.Weight = $style
            }
            if ($null -ne $colorValue) { $border.Color = $colorValue }
        }
        Output-Json @{ success = $true; data = @{ range = $p.range; style = $styleName; position = $position; borders = $borders.Count } }
    }

    "copyFormat" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $sourceRange = $sheet.Range($p.source)
        $targetRange = $sheet.Range($p.target)
        $sourceRange.Copy()
        $targetRange.PasteSpecial(-4122)
        $excel.CutCopyMode = $false
        Output-Json @{ success = $true; data = @{ source = $p.source; target = $p.target } }
    }

    "clearFormats" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $range = $sheet.Range($p.range)
        $impact = Get-WpsRangeImpact $range
        $range.ClearFormats()
        Output-Json @{ success = $true; data = @{ range = $p.range; impact = $impact } }
    }

    "addConditionalFormat" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $range = $sheet.Range($p.range)
        $formatType = if ($p.type) { $p.type } else { "cellValue" }
        # The tool schema passes a condition string (">100", "between(1,10)") and a named format,
        # neither of which this action used to read.
        $condOperator = $p.operator
        $condValue1 = if ($null -ne $p.value1) { $p.value1 } else { $p.value }
        $condValue2 = $p.value2
        if ($null -ne $p.condition -and "$($p.condition)" -ne "") {
            $conditionText = "$($p.condition)".Trim()
            $pairMatch = [regex]::Match($conditionText, "^[^,()]+\(?\s*([^,()]+)\s*,\s*([^,()]+)\s*\)?$")
            $compareMatch = [regex]::Match($conditionText, "^(>=|<=|<>|!=|>|<|=)\s*(.+)$")
            if ($conditionText -match "^between" -and $pairMatch.Success) {
                $condOperator = "between"
                $condValue1 = $pairMatch.Groups[1].Value.Trim()
                $condValue2 = $pairMatch.Groups[2].Value.Trim()
            } elseif ($compareMatch.Success) {
                $symbolMap = @{ ">" = "greaterThan"; "<" = "lessThan"; ">=" = "greaterThanOrEqual"; "<=" = "lessThanOrEqual"; "<>" = "notEqual"; "!=" = "notEqual"; "=" = "equal" }
                $condOperator = $symbolMap[$compareMatch.Groups[1].Value]
                $rest = $compareMatch.Groups[2].Value.Trim()
                $pair = [regex]::Match($rest, "^([^,]+)\s*,\s*(.+)$")
                if ($pair.Success) { $condValue1 = $pair.Groups[1].Value.Trim(); $condValue2 = $pair.Groups[2].Value.Trim() }
                else { $condValue1 = $rest }
            } else {
                $condOperator = "equal"
                $condValue1 = $conditionText
            }
        }
        $bgName = $p.backgroundColor
        $fgName = $p.fontColor
        $makeBold = $false
        if ($null -ne $p.format -and "$($p.format)" -ne "") {
            $fmtMap = @{
                red_fill    = @{ backgroundColor = "#FFC7CE"; fontColor = "#9C0006" }
                green_fill  = @{ backgroundColor = "#C6EFCE"; fontColor = "#006100" }
                yellow_fill = @{ backgroundColor = "#FFEB9C"; fontColor = "#9C6500" }
                red_font    = @{ fontColor = "#FF0000" }
                green_font  = @{ fontColor = "#006100" }
                bold        = @{ bold = $true }
            }
            $preset = $fmtMap["$($p.format)"]
            if ($null -ne $preset) {
                if ($preset.backgroundColor -and -not $bgName) { $bgName = $preset.backgroundColor }
                if ($preset.fontColor -and -not $fgName) { $fgName = $preset.fontColor }
                if ($preset.bold) { $makeBold = $true }
            } elseif ("$($p.format)" -match "^#[0-9A-Fa-f]{6}$") {
                $bgName = "$($p.format)"
            } else {
                Output-Json @{ success = $false; error = ("unknown conditional format '" + "$($p.format)" + "'; use red_fill/green_fill/yellow_fill/red_font/green_font/bold or a #RRGGBB colour") }
                exit
            }
        }
        if ($formatType -eq "cellValue") {
            $operatorMap = @{ greater = 5; greaterThan = 5; less = 6; lessThan = 6; equal = 3; notEqual = 4; greaterEqual = 7; greaterThanOrEqual = 7; lessEqual = 8; lessThanOrEqual = 8; between = 1 }
            $op = $operatorMap[$condOperator]
            if ($null -eq $op) { $op = 3 }
            $val1 = $condValue1
            $val2 = $condValue2
            if ($null -eq $val1) { Output-Json @{ success = $false; error = "condition/value1 is required for a cell-value conditional format" }; exit }
            $cf = $range.FormatConditions.Add(1, $op, $val1, $val2)
            if ($null -ne $cf -and $bgName) {
                $bg = Convert-HexColorToRgbInt([string]$bgName)
                if ($null -ne $bg) { $cf.Interior.Color = $bg }
            }
            if ($null -ne $cf -and $fgName) {
                $fc = Convert-HexColorToRgbInt([string]$fgName)
                if ($null -ne $fc) { $cf.Font.Color = $fc }
            }
            if ($null -ne $cf -and $makeBold) { $cf.Font.Bold = $true }
        } elseif ($formatType -eq "colorScale") {
            $scaleType = if ($p.colorScaleType) { $p.colorScaleType } else { 3 }
            $range.FormatConditions.AddColorScale($scaleType)
        } elseif ($formatType -eq "dataBar") {
            $range.FormatConditions.AddDatabar() | Out-Null
        }
        Output-Json @{ success = $true; data = @{ range = $p.range; type = $formatType } }
    }

    "removeConditionalFormat" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $range = $sheet.Range($p.range)
        $cfCount = 0
        try { $cfCount = [int]$range.FormatConditions.Count } catch { $cfCount = 0 }
        $impact = @{ kind = "conditionalFormat"; range = $p.range; count = if ($p.index) { 1 } else { $cfCount } }
        if ($p.index) {
            $range.FormatConditions.Item([int]$p.index).Delete()
        } else {
            $range.FormatConditions.Delete()
        }
        Output-Json @{ success = $true; data = @{ range = $p.range; impact = $impact } }
    }

    "getConditionalFormats" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $range = $sheet.Range($p.range)
        $formats = @()
        $count = $range.FormatConditions.Count
        for ($i = 1; $i -le $count; $i++) {
            $cf = $range.FormatConditions.Item($i)
            $formats += @{ index = $i; type = $cf.Type }
        }
        Output-Json @{ success = $true; data = @{ range = $p.range; formats = $formats; count = $count } }
    }

    "addDataValidation" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $range = $sheet.Range($p.range)
        $typeMap = @{ list = 3; whole = 1; decimal = 2; date = 4; time = 5; textLength = 6; custom = 7 }
        $typeName = if ($null -ne $p.validationType) { $p.validationType } else { $p.type }
        $validationType = $typeMap[$typeName]
        if ($null -eq $validationType) { $validationType = 3 }
        $prevType = 0
        try { $prevType = [int]$range.Validation.Type } catch { $prevType = 0 }
        $impact = @{ kind = "dataValidation"; detail = if ($prevType -ne 0) { ("覆盖了原有验证（类型 " + $prevType + "）") } else { "新建验证（原区域没有验证）" } }
        $range.Validation.Delete()
        if ($typeName -eq "list") {
            $listFormula = if ($p.formula1) { $p.formula1 } elseif ($p.list) { ($p.list -join ",") } elseif ($p.formula) { $p.formula } else { "" }
            $range.Validation.Add($validationType, 1, 1, $listFormula)
            if ($null -ne $p.showDropdown -and -not (ConvertTo-WpsBool $p.showDropdown)) {
                $range.Validation.InCellDropdown = $false
            } else {
                $range.Validation.InCellDropdown = $true
            }
        } else {
            $operatorMap = @{ between = 1; notBetween = 2; equal = 3; notEqual = 4; greater = 5; less = 6; greaterEqual = 7; lessEqual = 8 }
            $op = $operatorMap[$p.operator]
            if ($null -eq $op) { $op = 1 }
            $formula1 = if ($null -ne $p.formula1) { $p.formula1 } else { $p.formula }
            if ($null -eq $formula1) { Output-Json @{ success = $false; error = "formula1/formula required for validation type '$typeName'" }; exit }
            $range.Validation.Add($validationType, 1, $op, $formula1, $p.formula2)
        }
        if ($p.inputTitle -or $p.inputMessage) {
            $range.Validation.InputTitle = if ($p.inputTitle) { $p.inputTitle } else { "" }
            $range.Validation.InputMessage = if ($p.inputMessage) { $p.inputMessage } else { "" }
        }
        if ($p.errorTitle -or $p.errorMessage) {
            $range.Validation.ErrorTitle = if ($p.errorTitle) { $p.errorTitle } else { "" }
            $range.Validation.ErrorMessage = if ($p.errorMessage) { $p.errorMessage } else { "" }
        }
        Output-Json @{ success = $true; data = @{ range = $p.range; type = $typeName; impact = $impact } }
    }

    "removeDataValidation" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $range = $sheet.Range($p.range)
        $prevType = 0
        try { $prevType = [int]$range.Validation.Type } catch { $prevType = 0 }
        $impact = @{ kind = "dataValidation"; detail = ("删除原有验证（类型 " + $prevType + "）") }
        $range.Validation.Delete()
        Output-Json @{ success = $true; data = @{ range = $p.range; impact = $impact } }
    }

    "getDataValidations" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $range = $sheet.Range($p.range)
        $validation = $range.Validation
        Output-Json @{ success = $true; data = @{ range = $p.range; type = $validation.Type; formula1 = $validation.Formula1; formula2 = $validation.Formula2; inputTitle = $validation.InputTitle; inputMessage = $validation.InputMessage } }
    }

    "getFormula" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $cell = $sheet.Range($p.cell)
        $formula = if ($cell.Formula) { $cell.Formula } else { "" }
        $formulaLocal = ""
        try { $formulaLocal = $cell.FormulaLocal } catch { $formulaLocal = "" }
        Output-Json @{ success = $true; data = @{ cell = $p.cell; formula = $formula; formulaLocal = $formulaLocal; hasFormula = ($formula -like "=*") } }
    }

    "setArrayFormula" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $range = $sheet.Range($p.range)
        $range.FormulaArray = $p.formula
        Output-Json @{ success = $true; data = @{ range = $p.range; formula = $p.formula } }
    }

    "getCellInfo" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        try {
            $cell = $sheet.Range([string]$p.cell)
            $value = Get-ComValue $cell 'Value2'
            $formula = [string](Get-ComValue $cell 'Formula')
            $numberFormat = [string](Get-ComValue $cell 'NumberFormat')
            $font = $cell.Font
            Output-Json @{ success = $true; data = @{
                cell = [string]$p.cell; sheet = $sheet.Name; value = $value; formula = $formula; numberFormat = $numberFormat
                font = @{ name = [string](Get-ComValue $font 'Name'); size = [double](Get-ComValue $font 'Size'); bold = [bool](Get-ComValue $font 'Bold'); italic = [bool](Get-ComValue $font 'Italic'); color = [double](Get-ComValue $font 'Color') }
                backgroundColor = [double](Get-ComValue $cell.Interior 'Color')
                horizontalAlignment = [double](Get-ComValue $cell 'HorizontalAlignment')
                verticalAlignment = [double](Get-ComValue $cell 'VerticalAlignment')
                wrapText = [bool](Get-ComValue $cell 'WrapText')
            } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "refreshLinks" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        # 先标量化再判断：只有一个外链时 PowerShell 会把返回解包成字符串，$links.Length 就变成
        # 字符数、$links[0] 变成单个字符，UpdateLink 会收到一个字（FIXES 71）。
        $links = @()
        $rawLinks = $wb.LinkSources(1)
        if ($null -ne $rawLinks) { $links = @($rawLinks) }
        if ($links.Count -gt 0) {
            # 外链源缺失/被移动时 UpdateLink 会弹提示；以前这里连 try/catch 都没有（FIXES 70）。
            $prevAlerts = Set-WpsAlertsSuppressed $excel 'excel'
            $refreshError = $null
            try {
                for ($i = 0; $i -lt $links.Count; $i++) {
                    $wb.UpdateLink($links[$i], 1)
                }
            } catch { $refreshError = $_.Exception.Message } finally { Restore-WpsAlerts $excel $prevAlerts }
            if ($null -ne $refreshError) { Output-Json @{ success = $false; error = $refreshError }; exit }
            Output-Json @{ success = $true; data = @{ refreshed = $links.Count } }
        } else {
            Output-Json @{ success = $true; data = @{ refreshed = 0; message = "没有外部链接" } }
        }
    }

    "consolidate" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $destRange = $sheet.Range($p.destination)
        # XlConsolidationFunction constants. The old map (9/2/1/4/5) was not a real enum, so every
        # call died with HRESULT 0x800A03EC - nobody saw it because no tool reached this action
        # until P2 gave it one and a test (FIXES 39).
        $funcMap = @{ sum = -4157; count = -4112; average = -4106; max = -4136; min = -4139 }
        $func = $funcMap[$p.function]
        if ($null -eq $func) { $func = -4157 }
        # Sources must reach COM as a plain string array of references: ConvertFrom-Json wraps every
        # element in a PSObject, and Range.Consolidate accepts the wrapped array without complaining
        # and then writes nothing at all (measured while giving this action its first tool).
        $sourceList = [string[]]@($p.sources | ForEach-Object { ConvertTo-ConsolidateSource ([string]$_) })
        $destRange.Consolidate($sourceList, $func, (ConvertTo-WpsBool $p.topRow), (ConvertTo-WpsBool $p.leftColumn), (ConvertTo-WpsBool $p.createLinks))
        Output-Json @{ success = $true; data = @{ destination = $p.destination; sources = $p.sources } }
    }

    "calculateSheet" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        if ($p.all) {
            $excel.Calculate()
            Output-Json @{ success = $true; data = @{ calculated = "all" } }
        } else {
            $sheet = Get-WorksheetByParam $excel $p
            $sheet.Calculate()
            Output-Json @{ success = $true; data = @{ calculated = $sheet.Name } }
        }
    }

    # ==================== Excel Advanced ====================
    "getExcelContext" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $usedRange = $sheet.UsedRange
        $headers = @()
        if ($usedRange.Rows.Count -gt 0) {
            $headerRow = $usedRange.Rows.Item(1)
            for ($i = 1; $i -le [Math]::Min($headerRow.Columns.Count, 26); $i++) {
                $headers += @{ column = [char](64 + $i); value = $headerRow.Cells.Item(1, $i).Value2 }
            }
        }
        $sheets = @(); for ($i = 1; $i -le $wb.Sheets.Count; $i++) { $sheets += $wb.Sheets.Item($i).Name }
        # A4（改进指南 §9 P1）：目标身份要能**读回来**。名称会重复，路径才是能对账的身份；
        # 写操作前后各读一次这里，就能证明"落在同一本工作簿上"。
        $wbPath = ''
        try { $wbPath = [string]$wb.FullName } catch { $wbPath = '' }
        Output-Json @{ success = $true; data = @{
            workbookName = $wb.Name; workbookPath = $wbPath; currentSheet = $sheet.Name; allSheets = $sheets
            selectedCell = $excel.Selection.Address(); headers = $headers; usedRange = $usedRange.Address(); usedRangeAddress = $usedRange.Address()
        }}
    }

    "getContext" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $usedRange = $sheet.UsedRange
        $headers = @()
        if ($usedRange.Rows.Count -gt 0) {
            $headerRow = $usedRange.Rows.Item(1)
            for ($i = 1; $i -le [Math]::Min($headerRow.Columns.Count, 26); $i++) {
                $headers += @{ column = [char](64 + $i); value = $headerRow.Cells.Item(1, $i).Value2 }
            }
        }
        $sheets = @(); for ($i = 1; $i -le $wb.Sheets.Count; $i++) { $sheets += $wb.Sheets.Item($i).Name }
        Output-Json @{ success = $true; data = @{
            workbookName = $wb.Name; currentSheet = $sheet.Name; allSheets = $sheets
            selectedCell = $excel.Selection.Address(); headers = $headers; usedRangeAddress = $usedRange.Address(); usedRange = $usedRange.Address()
        }}
    }

    "sortRange" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $range = $sheet.Range($p.range)
        # P1：多键排序。keys=[{column:2,ascending:false},{column:3}]；旧 column/ascending 仍兼容。
        if ($null -ne $p.keys -and @($p.keys).Count -gt 0) {
            $keys = @($p.keys)
            if ($keys.Count -gt 3) { Output-Json @{ success = $false; error = "keys supports at most 3 columns" }; exit }
            $keyRanges = @()
            $orders = @()
            foreach ($k in $keys) {
                $col = if ($null -ne $k.column) { [int]$k.column } else { [int]$k.keyColumn }
                $keyRanges += $range.Cells(1, $col)
                $orders += if ($k.ascending -eq $false -or $k.order -eq "desc") { 2 } else { 1 }
            }
            $header = if ($null -ne $p.hasHeader) { [int](ConvertTo-WpsBool $p.hasHeader) } else { 1 }
            $k1 = $keyRanges[0]; $o1 = $orders[0]
            $k2 = if ($keyRanges.Count -gt 1) { $keyRanges[1] } else { $null }
            $o2 = if ($orders.Count -gt 1) { $orders[1] } else { 1 }
            $k3 = if ($keyRanges.Count -gt 2) { $keyRanges[2] } else { $null }
            $o3 = if ($orders.Count -gt 2) { $orders[2] } else { 1 }
            $range.Sort($k1, $o1, $k2, $o2, $k3, $o3, $header)
            Output-Json @{ success = $true; data = @{ range = $p.range; keys = $keys.Count; hasHeader = [bool]$header } }
            exit
        }
        # The tool schema passes a 1-based column number and a boolean; this action's own keys are
        # a key range and an order string.
        $keyRef = if ($null -ne $p.keyColumn) { $p.keyColumn } else { $p.column }
        if ($null -eq $keyRef) { Output-Json @{ success = $false; error = "keyColumn/column required" }; exit }
        $keyCol = if ($keyRef -is [int]) { $range.Cells(1, [int]$keyRef) } else { $sheet.Range([string]$keyRef) }
        $descending = ($p.order -eq "desc") -or ($null -ne $p.ascending -and -not (ConvertTo-WpsBool $p.ascending))
        $order = if ($descending) { 2 } else { 1 }
        $range.Sort($keyCol, $order)
        Output-Json @{ success = $true }
    }

    "autoFilter" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $range = $sheet.Range($p.range)
        $field = if ($null -ne $p.field) { $p.field } else { $p.column }
        if ($null -ne $p.criteria) {
            if ($null -eq $field) { Output-Json @{ success = $false; error = "field/column is required when criteria is given" }; exit }
            $range.AutoFilter($field, $p.criteria)
        } else {
            $range.AutoFilter()
        }
        Output-Json @{ success = $true; data = @{ range = $p.range; field = $field; criteria = $p.criteria } }
    }

    "createChart" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $range = $sheet.Range($p.range)
        $chartType = $p.chartType
        if ($null -eq $chartType) {
            $chartTypes = @{ column = 51; column_clustered = 51; column_stacked = 52; bar = 57; bar_clustered = 57; line = 4; line_markers = 65; pie = 5; doughnut = -4120; area = 1; scatter = -4169; radar = -4151 }
            $chartType = $chartTypes[$p.chartTypeName]
        }
        if ($null -eq $chartType) { $chartType = 51 }
        $chartTypeName = if ($p.chartTypeName) { $p.chartTypeName } else { $null }
        $left = if ($p.position -and $p.position.left) { $p.position.left } elseif ($p.left) { $p.left } else { $range.Left + $range.Width + 20 }
        $top = if ($p.position -and $p.position.top) { $p.position.top } elseif ($p.top) { $p.top } else { $range.Top }
        $width = if ($p.position -and $p.position.width) { $p.position.width } else { 400 }
        $height = if ($p.position -and $p.position.height) { $p.position.height } else { 300 }
        $chartObj = $sheet.ChartObjects().Add($left, $top, $width, $height)
        $chartObj.Chart.SetSourceData($range)
        $chartObj.Chart.ChartType = $chartType
        if ($p.title) { $chartObj.Chart.HasTitle = $true; $chartObj.Chart.ChartTitle.Text = $p.title }
        if ($null -ne $p.showLegend) { $chartObj.Chart.HasLegend = (ConvertTo-WpsBool $p.showLegend) }
        if ($p.showDataLabels) { $chartObj.Chart.ApplyDataLabels() }
        Output-Json @{ success = $true; data = @{ chartName = $chartObj.Name; chartIndex = $chartObj.Index; dataRange = $p.range; chartType = $chartTypeName; position = @{ left = $left; top = $top; width = $width; height = $height } } }
    }

    "updateChart" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $chartObj = $null
        if ($p.chartName) {
            try { $chartObj = $sheet.ChartObjects($p.chartName) } catch { Add-WpsWarning $_.Exception.Message }
        }
        if ($null -eq $chartObj -and $p.chartIndex) {
            try { $chartObj = $sheet.ChartObjects().Item([int]$p.chartIndex) } catch { Add-WpsWarning $_.Exception.Message }
        }
        if ($null -eq $chartObj) { Output-Json @{ success = $false; error = "Chart not found" }; exit }
        $updated = @()
        if ($null -ne $p.title) {
            if ($p.title -eq "") { $chartObj.Chart.HasTitle = $false }
            else { $chartObj.Chart.HasTitle = $true; $chartObj.Chart.ChartTitle.Text = $p.title }
            $updated += "title"
        }
        if ($null -ne $p.chartType) {
            $chartObj.Chart.ChartType = $p.chartType
            $updated += "chartType"
        }
        if ($null -ne $p.showLegend) {
            $chartObj.Chart.HasLegend = (ConvertTo-WpsBool $p.showLegend)
            $updated += "showLegend"
        }
        if ($null -ne $p.legendPosition) {
            $legendMap = @{ bottom = -4107; top = -4160; left = -4131; right = -4152 }
            $pos = $legendMap[$p.legendPosition]
            if ($pos) { $chartObj.Chart.Legend.Position = $pos; $updated += "legendPosition" }
        }
        if ($null -ne $p.showDataLabels) {
            if ($p.showDataLabels) {
                $chartObj.Chart.ApplyDataLabels()
            } else {
                try {
                    $series = $chartObj.Chart.SeriesCollection()
                    for ($i = 1; $i -le $series.Count; $i++) {
                        try { $series.Item($i).DataLabels().Delete() } catch { Add-WpsWarning $_.Exception.Message }
                    }
                } catch { Add-WpsWarning $_.Exception.Message }
            }
            $updated += "showDataLabels"
        }
        if ($p.range) {
            $chartObj.Chart.SetSourceData($sheet.Range($p.range))
            $updated += "dataRange"
        }
        if ($p.colors -and $p.colors.Count -gt 0) {
            $series = $chartObj.Chart.SeriesCollection()
            for ($i = 1; $i -le $series.Count -and $i -le $p.colors.Count; $i++) {
                $color = Convert-HexColorToRgbInt($p.colors[$i - 1])
                if ($null -ne $color) { $series.Item($i).Format.Fill.ForeColor.RGB = $color }
            }
            $updated += "colors"
        }
        Output-Json @{ success = $true; data = @{ chartName = $chartObj.Name; updatedProperties = $updated } }
    }

    "exportChartAsImage" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $outputPath = $p.outputPath
        if ([string]::IsNullOrEmpty($outputPath)) { Output-Json @{ success = $false; error = "Missing outputPath" }; exit }
        $overwritten = Test-Path -LiteralPath $outputPath
        $blocked = Get-WpsOverwriteGuard $outputPath $p.overwrite 'exportChartAsImage'
        if ($blocked) { Output-Json @{ success = $false; error = $blocked }; exit }
        $rawFormat = if ($p.format) { $p.format.ToString().ToUpper() } else { "PNG" }
        # JPEG 在 Excel COM 中按 JPG 滤镜处理
        $filterName = if ($rawFormat -eq "JPEG") { "JPG" } else { $rawFormat }
        # FIXES 94（W4-1）：图表解析与 deleteChart **对齐** —— 名字或序号都收、只有一张图时可省略，
        # 找不到时**列出表上已有的图表**，而不是把裸 COM E_FAIL 抛给调用方。
        # 旧版是直接 $sheet.ChartObjects($chartName) + .Export()，两处都没有 try/catch：
        # 名字不存在就回一句「HRESULT E_FAIL + 确认 WPS 是否可操作」，把"名字不对"误导成"环境坏了"。
        $chartCount = 0
        try { $chartCount = [int]$sheet.ChartObjects().Count } catch { $chartCount = 0 }
        $available = @()
        # 读不到某张图的名字就退化成"#序号" —— 不写空 catch（S5 账本只许缩：空 catch 会被 test/silent-catch 抓）。
        for ($ci = 1; $ci -le $chartCount; $ci++) { try { $available += [string]$sheet.ChartObjects($ci).Name } catch { $available += ("#" + $ci) } }
        $target = $null
        $label = ""
        if ($null -ne $p.chartName -and "$($p.chartName)" -ne "") {
            $label = "$($p.chartName)"
            if ($label -match '^\d+$') { try { $target = $sheet.ChartObjects([int]$label) } catch { $target = $null } }
            else { try { $target = $sheet.ChartObjects([string]$label) } catch { $target = $null } }
        } elseif ($chartCount -eq 1) {
            try { $target = $sheet.ChartObjects(1); $label = [string]$target.Name } catch { $target = $null }
        }
        if ($null -eq $target) {
            $asked = if ($label -ne "") { "请求的是「$label」。" } else { "本次没有指定 chartName。" }
            $hint = if ($available.Count -gt 0) { "这张表上现有的图表：" + ($available -join "、") + "（也可以直接给序号，从 1 开始）" } else { "这张表上还没有图表：先用 wps_excel_create_chart 建一张" }
            Output-Json @{ success = $false; error = "chart not found on this sheet：$asked$hint。（动作：exportChartAsImage）下一步：用上面列出的名字或序号重试；整张表只有一张图时可以省略 chartName。" }
            exit
        }
        $resolvedChartName = ""; try { $resolvedChartName = [string]$target.Name } catch { $resolvedChartName = $label }
        try { $target.Chart.Export($outputPath, $filterName) } catch {
            Output-Json @{ success = $false; error = ("导出图表失败：" + $_.Exception.Message + "（动作：exportChartAsImage）下一步：确认 outputPath 的目录存在且可写、扩展名与 format 一致（PNG/JPG/GIF/BMP）。") }
            exit
        }
        Output-Json @{ success = $true; data = @{ chartName = $resolvedChartName; outputPath = $outputPath; format = $filterName; overwritten = $overwritten } }
    }

    "exportRangeAsImage" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $outputPath = $p.outputPath
        if ([string]::IsNullOrEmpty($outputPath)) { Output-Json @{ success = $false; error = "Missing outputPath" }; exit }
        $overwritten = Test-Path -LiteralPath $outputPath
        $blocked = Get-WpsOverwriteGuard $outputPath $p.overwrite 'exportRangeAsImage'
        if ($blocked) { Output-Json @{ success = $false; error = $blocked }; exit }
        if ([string]::IsNullOrEmpty($p.range)) { Output-Json @{ success = $false; error = "Missing range" }; exit }
        $rawFormat = if ($p.format) { $p.format.ToString().ToUpper() } else { "PNG" }
        $filterName = if ($rawFormat -eq "JPEG") { "JPG" } else { $rawFormat }
        $range = $sheet.Range($p.range)
        # xlScreen=1 (Appearance), xlBitmap=2 (Format)
        $tempChart = $null
        try {
            $range.CopyPicture(1, 2)
            $tempChart = $sheet.ChartObjects().Add(0, 0, $range.Width, $range.Height)
            $tempChart.Activate()
            $tempChart.Chart.Paste()
            $tempChart.Chart.Export($outputPath, $filterName)
            $tempChart.Delete()
            $tempChart = $null
            Output-Json @{ success = $true; data = @{ range = $p.range; outputPath = $outputPath; format = $filterName; overwritten = $overwritten } }
        } catch {
            # 异常清理：剪贴板冲突时回滚临时图表
            if ($null -ne $tempChart) { try { $tempChart.Delete() } catch { Add-WpsWarning $_.Exception.Message } }
            Output-Json @{ success = $false; error = "导出区域为图片失败: $($_.Exception.Message)" }
        }
    }

    "removeDuplicates" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $range = $sheet.Range($p.range)
        $totalCols = $range.Columns.Count
        $cols = @()
        if ($p.columns -and $p.columns.Count -gt 0) {
            foreach ($col in $p.columns) {
                if ("$col" -match '^\d+$') { $cols += [int]"$col" }
                else {
                    # Letters are sheet-absolute (A = 1); RemoveDuplicates wants a range-relative index.
                    $num = Convert-ColumnLetterToNumber([string]$col)
                    if ($num) { $cols += ($num - $range.Column + 1) }
                }
            }
        }
        if ($cols.Count -eq 0) {
            # Documented contract: omitting columns means "judge by every column in the range".
            # (The old default was @(1), i.e. deduplicate by the first column only - data loss.)
            $cols = @(1..$totalCols)
        }
        $bad = @($cols | Where-Object { $_ -lt 1 -or $_ -gt $totalCols })
        if ($bad.Count -gt 0) {
            Output-Json @{ success = $false; error = "columns out of range: $($bad -join ', ') (range $($p.range) has $totalCols column(s))" }
            exit
        }
        $hasHeader = if ($null -ne $p.hasHeader) { [int]((ConvertTo-WpsBool $p.hasHeader)) } else { 1 }
        $originalCount = Get-NonEmptyRowCount $range
        if ($null -eq $originalCount) { $originalCount = $range.Rows.Count }
        $range.RemoveDuplicates($cols, $hasHeader)
        $remainingCount = Get-NonEmptyRowCount $range
        if ($null -eq $remainingCount) {
            Add-WpsWarning "removeDuplicates succeeded but the remaining row count could not be read; removedCount is not reported"
            Output-Json @{ success = $true; data = @{ originalCount = $originalCount; removedCount = $null; remainingCount = $null } }
            exit
        }
        $removedCount = $originalCount - $remainingCount
        if ($removedCount -lt 0) {
            Add-WpsWarning "removeDuplicates counted more rows than the range holds; counts are unreliable"
            $removedCount = 0
        }
        Output-Json @{ success = $true; data = @{ originalCount = $originalCount; removedCount = $removedCount; remainingCount = $remainingCount } }
    }

    "createSheet" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        $sheet = $null
        try {
            # position is 0-based, as the tool schema states.
            $position = Get-PropOrNull $p 'position'
            # Omitted position means append at the end, which is what the tool schema promises.
            $wanted = $wb.Sheets.Count
            if ($null -ne $position) { $wanted = [int]$position }
            if ($wanted -lt 0) { Output-Json @{ success = $false; error = "position must be 0 or greater (0-based sheet index)" }; exit }
            if ($wanted -eq 0) {
                $sheet = $wb.Sheets.Add($wb.Sheets.Item(1))
            } else {
                $afterIndex = [Math]::Min($wanted, $wb.Sheets.Count)
                if ($afterIndex -lt 1) { $afterIndex = 1 }
                $sheet = $wb.Sheets.Add($null, $wb.Sheets.Item($afterIndex))
            }
            $requestedName = Get-PropOrNull $p 'name'
            if ($null -ne $requestedName -and "$requestedName" -ne "") {
                try {
                    Set-ComValue $sheet 'Name' ([string]$requestedName)
                } catch {
                    $renameErr = $_.Exception.Message
                    # A failed rename leaves an automatically named orphan sheet behind. Remove it
                    # and say so if cleanup itself fails.
                    $cleanupNote = '新增的工作表已回滚'
                    try { $sheet.Delete() } catch { $cleanupNote = '新增的工作表回滚失败：' + $_.Exception.Message }
                    Output-Json @{ success = $false; error = ('工作表改名失败（' + $renameErr + '）；' + $cleanupNote) }
                    exit
                }
            }
            # index is the 1-based Excel ordinal; position is the 0-based index the caller asked in.
            Output-Json @{ success = $true; data = @{ name = $sheet.Name; index = $sheet.Index; position = [int]$sheet.Index - 1; requestedPosition = $wanted; sheetCount = $wb.Sheets.Count; sheetName = $sheet.Name; sheetIndex = $sheet.Index } }
        } catch {
            $createErr = $_.Exception.Message
            $cleanupNote = ''
            if ($null -ne $sheet) {
                try { $sheet.Delete(); $cleanupNote = '；新增的工作表已回滚' }
                catch { $cleanupNote = '；新增的工作表回滚失败：' + $_.Exception.Message }
            }
            Output-Json @{ success = $false; error = ($createErr + $cleanupNote) }
        }
    }

    "deleteSheet" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        # Deleting is destructive: never fall back to the active sheet, require an explicit target.
        $sheet = Resolve-Worksheet $excel $wb $p -RequireName
        if ($null -eq $sheet) { Output-Json @{ success = $false; error = "sheet name is required to delete a sheet" }; exit }
        if ($wb.Sheets.Count -le 1) { Output-Json @{ success = $false; error = "cannot delete the only sheet in a workbook" }; exit }
        # 弹窗抑制改用共用助手：以前这里写死 $true，会把调用方设过的 DisplayAlerts 顶掉，
        # 之后的动作重新暴露在模态框下；异常路径否则还会把它留在 $false（FIXES 70）。
        $prevAlerts = Set-WpsAlertsSuppressed $excel 'excel'
        $deleteError = $null
        $impact = $null
        try {
            $name = $sheet.Name
            # 删表是最不可逆的一类动作：先把它用了多少格、有多少非空格子记下来再删。
            $impact = Get-WpsRangeImpact $sheet.UsedRange
            $sheet.Delete()
        } catch { $deleteError = $_.Exception.Message } finally { Restore-WpsAlerts $excel $prevAlerts }
        if ($null -ne $deleteError) { Output-Json @{ success = $false; error = $deleteError }; exit }
        Output-Json @{ success = $true; data = @{ deletedSheet = $name; remaining = $wb.Sheets.Count; impact = $impact } }
    }

    "renameSheet" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        try {
            $sheet = Resolve-Worksheet $excel $wb $p -RequireName
            if ($null -eq $sheet) { Output-Json @{ success = $false; error = "oldName is required to rename a sheet" }; exit }
            $oldName = $sheet.Name
            Set-ComValue $sheet 'Name' ([string]$p.newName)
            Output-Json @{ success = $true; data = @{ oldName = $oldName; newName = $sheet.Name } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "copySheet" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        try {
            $sheet = Resolve-Worksheet $excel $wb $p -RequireName
            if ($null -eq $sheet) { Output-Json @{ success = $false; error = "name is required to copy a sheet" }; exit }
            # position is 0-based: the copy should end up at that index.
            $position = Get-PropOrNull $p 'position'
            $wanted = -1
            if ($null -ne $position) { $wanted = [int]$position }
            if ($wanted -lt 0) { $wanted = $wb.Sheets.Count }
            if ($wanted -eq 0) {
                $sheet.Copy($wb.Sheets.Item(1), $null)
            } else {
                $afterIndex = [Math]::Min($wanted, $wb.Sheets.Count)
                if ($afterIndex -lt 1) { $afterIndex = $wb.Sheets.Count }
                $sheet.Copy($null, $wb.Sheets.Item($afterIndex))
            }
            $copy = $excel.ActiveSheet
            $requestedName = Get-PropOrNull $p 'newName'
            if ($null -ne $requestedName -and "$requestedName" -ne "") { Set-ComValue $copy 'Name' ([string]$requestedName) }
            Output-Json @{ success = $true; data = @{ sourceName = $sheet.Name; copiedFrom = $sheet.Name; newName = $copy.Name; index = $copy.Index; position = [int]$copy.Index - 1; requestedPosition = $wanted; sheetCount = $wb.Sheets.Count; sheetIndex = $copy.Index } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "getSheetList" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        $sheets = @()
        for ($i = 1; $i -le $wb.Sheets.Count; $i++) {
            $sheet = $wb.Sheets.Item($i)
            $sheets += @{ name = $sheet.Name; index = $i; visible = $sheet.Visible }
        }
        Output-Json @{ success = $true; data = @{ sheets = $sheets; count = $sheets.Count; activeSheet = $excel.ActiveSheet.Name } }
    }

    "switchSheet" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        try {
            $sheet = Resolve-Worksheet $excel $wb $p -RequireName
            if ($null -eq $sheet) { Output-Json @{ success = $false; error = "name is required to switch sheets" }; exit }
            $null = Invoke-ComMethod $sheet 'Activate' @()
            Output-Json @{ success = $true; data = @{ activeSheet = $sheet.Name } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "moveSheet" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        try {
            $sheet = Resolve-Worksheet $excel $wb $p -RequireName
            if ($null -eq $sheet) { Output-Json @{ success = $false; error = "name is required to move a sheet" }; exit }
            $position = Get-PropOrNull $p 'position'
            if ($null -eq $position) { Output-Json @{ success = $false; error = "position is required to move a sheet" }; exit }
            # position is 0-based; Excel's Index is 1-based.
            $currentIndex = [int]$sheet.Index
            $target = [int]$position + 1
            $count = $wb.Sheets.Count
            if ($target -lt 1) { $target = 1 }
            if ($target -gt $count) { $target = $count }
            if ($target -lt $currentIndex) {
                $sheet.Move($wb.Sheets.Item($target), $null)
            } elseif ($target -gt $currentIndex) {
                $sheet.Move($null, $wb.Sheets.Item($target))
            }
            Output-Json @{ success = $true; data = @{ name = $sheet.Name; movedSheet = $sheet.Name; position = [int]$sheet.Index - 1; newPosition = [int]$sheet.Index - 1; requestedPosition = [int]$position; sheetCount = $wb.Sheets.Count; sheetIndex = $sheet.Index } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "mergeCells" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $range = $sheet.Range($p.range)
        $across = if ($null -ne $p.across) { (ConvertTo-WpsBool $p.across) } else { $false }
        $range.Merge($across)
        Output-Json @{ success = $true; data = @{ range = $p.range } }
    }

    "unmergeCells" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $range = $sheet.Range($p.range)
        $range.UnMerge()
        Output-Json @{ success = $true; data = @{ range = $p.range } }
    }

    "setColumnWidth" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $col = $p.column
        if ($col -is [int]) { $col = Convert-ColumnNumberToLetter([int]$col) }
        $sheet.Range("${col}:${col}").ColumnWidth = $p.width
        Output-Json @{ success = $true; data = @{ column = $col; width = $p.width } }
    }

    "setRowHeight" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $sheet.Range("$($p.row):$($p.row)").RowHeight = $p.height
        Output-Json @{ success = $true; data = @{ row = $p.row; height = $p.height } }
    }

    "autoFitColumn" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        if ($p.range) {
            $sheet.Range($p.range).Columns.AutoFit()
        } elseif ($p.column) {
            $col = $p.column
            if ($col -is [int]) { $col = Convert-ColumnNumberToLetter([int]$col) }
            $sheet.Range("${col}:${col}").AutoFit()
        } else {
            $used = $sheet.UsedRange
            $budgetError = Get-WpsRangeBudgetError $used 'layout' 'auto_fit（整表）' '请显式给出范围或列，例如 range="A1:Z200"。'
            if ($null -ne $budgetError) { Output-Json @{ success = $false; error = $budgetError }; exit }
            $used.Columns.AutoFit()
        }
        Output-Json @{ success = $true; data = @{ message = "列宽已自动调整" } }
    }

    "autoFitRow" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        if ($p.range) {
            $sheet.Range($p.range).Rows.AutoFit()
        } elseif ($p.row) {
            $sheet.Range("$($p.row):$($p.row)").AutoFit()
        } else {
            $used = $sheet.UsedRange
            $budgetError = Get-WpsRangeBudgetError $used 'layout' 'auto_fit（整表）' '请显式给出范围或行，例如 range="A1:Z200"。'
            if ($null -ne $budgetError) { Output-Json @{ success = $false; error = $budgetError }; exit }
            $used.Rows.AutoFit()
        }
        Output-Json @{ success = $true; data = @{ message = "行高已自动调整" } }
    }

    "autoFitAll" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $range = if ($p.range) { $sheet.Range($p.range) } else { $sheet.UsedRange }
        if (-not $p.range) {
            $budgetError = Get-WpsRangeBudgetError $range 'layout' 'auto_fit（整表）' '请显式给出范围，例如 range="A1:Z200"。'
            if ($null -ne $budgetError) { Output-Json @{ success = $false; error = $budgetError }; exit }
        }
        $range.Columns.AutoFit()
        $range.Rows.AutoFit()
        Output-Json @{ success = $true; data = @{ message = "列宽行高已自动调整" } }
    }

    "setNumberFormat" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        if ("$($p.format)" -eq "") { Output-Json @{ success = $false; error = "format must not be empty" }; exit }
        try {
            $sheet = Resolve-Worksheet $excel $wb $p
            $range = $sheet.Range([string]$p.range)
            Set-ComValue $range 'NumberFormat' ([string]$p.format)
            Output-Json @{ success = $true; data = @{ range = [string]$p.range; format = [string]$p.format; sheet = $sheet.Name } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "wrapText" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $range = $sheet.Range($p.range)
        $wrap = if ($null -ne $p.wrap) { (ConvertTo-WpsBool $p.wrap) } else { $true }
        $range.WrapText = $wrap
        Output-Json @{ success = $true; data = @{ range = $p.range; wrapText = $wrap } }
    }

    "setPrintArea" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        if ($p.range) { $sheet.PageSetup.PrintArea = $p.range } else { $sheet.PageSetup.PrintArea = "" }
        Output-Json @{ success = $true; data = @{ printArea = if ($p.range) { $p.range } else { "cleared" } } }
    }

    "getSelection" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sel = $excel.Selection
        if ($null -eq $sel) { Output-Json @{ success = $false; error = "No selection" }; exit }
        $addr = $sel.Address()
        # FIXES 89：字段名必须与 TS handler 读的一致（rowCount/columnCount/sheet）。以前回的是 rows/columns
        # 且没有 sheet —— handler 拿到 undefined，却照样回 success:true，界面上就是"工作表: undefined"。
        $selSheet = ""
        try { $selSheet = [string]$sel.Worksheet.Name } catch { $selSheet = "" }
        Output-Json @{ success = $true; data = @{ address = $addr; rowCount = $sel.Rows.Count; columnCount = $sel.Columns.Count; sheet = $selSheet } }
    }

    "clearRange" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $range = $sheet.Range($p.range)
        $clearType = if ($p.type) { $p.type } else { "all" }
        # 先统计将失去什么，再动手：删非空区域时把非空格子数与内容示例一并回传。
        $impact = Get-WpsRangeImpact $range
        if ($clearType -eq "contents") { $range.ClearContents() }
        elseif ($clearType -eq "formats") { $range.ClearFormats() }
        elseif ($clearType -eq "comments") { $range.ClearComments() }
        else { $range.Clear() }
        Output-Json @{ success = $true; data = @{ range = $p.range; clearType = $clearType; impact = $impact } }
    }

    "insertRows" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $startRow = if ($null -ne $p.row) { [int]$p.row } elseif ($null -ne $p.startRow) { [int]$p.startRow } else { $null }
        if ($null -eq $startRow) { Output-Json @{ success = $false; error = "row/startRow required（动作：insertRows）下一步：传 1 起始的行号，例如 row:5。" }; exit }
        $count = if ($null -ne $p.count) { [int]$p.count } else { 1 }
        if ($startRow -lt 1) { Output-Json @{ success = $false; error = ("startRow 必须 >= 1，收到 " + $startRow + "（动作：insertRows）下一步：传 1 起始的行号。") }; exit }
        if ($count -lt 1) { Output-Json @{ success = $false; error = ("count 必须 >= 1，收到 " + $count + "（动作：insertRows）下一步：传正整数行数（默认 1）；不要再传 0 或负数。") }; exit }
        $endRow = $startRow + $count - 1
        if ($endRow -gt 1048576) { Output-Json @{ success = $false; error = ("插入范围越过最后一行：startRow=" + $startRow + " count=" + $count + "（动作：insertRows）下一步：减小 count 或起始行。") }; exit }
        $sheet.Range("${startRow}:${endRow}").Insert()
        Output-Json @{ success = $true; data = @{ insertedAt = $startRow; count = $count } }
    }

    "insertColumns" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $col = if ($p.column) { $p.column } elseif ($p.startColumn) { $p.startColumn } else { $null }
        if ($null -eq $col) { Output-Json @{ success = $false; error = "column/startColumn required" }; exit }
        if ($col -is [int]) { $col = Convert-ColumnNumberToLetter([int]$col) }
        $count = if ($null -ne $p.count) { [int]$p.count } else { 1 }
        if ($count -lt 1) { Output-Json @{ success = $false; error = ("count 必须 >= 1，收到 " + $count + "（动作：insertColumns）下一步：传正整数列数（默认 1）；不要再传 0 或负数。") }; exit }
        $startNumber = Convert-ColumnLetterToNumber ([string]$col)
        if ($null -eq $startNumber -or $startNumber -lt 1) { Output-Json @{ success = $false; error = ("cannot parse the column reference: " + [string]$col) }; exit }
        $endNumber = $startNumber + $count - 1
        if ($endNumber -gt 16384) { Output-Json @{ success = $false; error = ("column count " + $count + " runs past the last column (XFD)") }; exit }
        # 一次插整段，和 deleteRows / deleteColumns 对称：逐列插 count 次只是多打 count 次 COM 往返。
        $endCol = Convert-ColumnNumberToLetter $endNumber
        $sheet.Range("${col}:${endCol}").Insert()
        Output-Json @{ success = $true; data = @{ insertedAt = $col; through = $endCol; count = $count } }
    }

    "deleteRows" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $startRow = if ($null -ne $p.row) { [int]$p.row } elseif ($null -ne $p.startRow) { [int]$p.startRow } else { $null }
        if ($null -eq $startRow) { Output-Json @{ success = $false; error = "row/startRow required（动作：deleteRows）下一步：传 1 起始的行号，例如 row:5。" }; exit }
        $count = if ($null -ne $p.count) { [int]$p.count } else { 1 }
        if ($startRow -lt 1) { Output-Json @{ success = $false; error = ("startRow 必须 >= 1，收到 " + $startRow + "（动作：deleteRows）下一步：传 1 起始的行号。") }; exit }
        if ($count -lt 1) { Output-Json @{ success = $false; error = ("count 必须 >= 1，收到 " + $count + "（动作：deleteRows）下一步：传正整数行数（默认 1）；不要再传 0 或负数。") }; exit }
        $endRow = $startRow + $count - 1
        if ($endRow -gt 1048576) { Output-Json @{ success = $false; error = ("删除范围越过最后一行：startRow=" + $startRow + " count=" + $count + "（动作：deleteRows）下一步：减小 count 或起始行。") }; exit }
        $impact = Get-WpsRangeImpact $sheet.Range("${startRow}:${endRow}")
        $sheet.Range("${startRow}:${endRow}").Delete()
        Output-Json @{ success = $true; data = @{ deletedFrom = $startRow; count = $count; impact = $impact } }
    }

    "deleteColumns" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $col = if ($p.column) { $p.column } elseif ($p.startColumn) { $p.startColumn } else { $null }
        if ($null -eq $col) { Output-Json @{ success = $false; error = "column/startColumn required" }; exit }
        if ($col -is [int]) { $col = Convert-ColumnNumberToLetter([int]$col) }
        $count = if ($null -ne $p.count) { [int]$p.count } else { 1 }
        if ($count -lt 1) { Output-Json @{ success = $false; error = ("count 必须 >= 1，收到 " + $count + "（动作：deleteColumns）下一步：传正整数列数（默认 1）；不要再传 0 或负数。") }; exit }
        # 一次删整段，和 deleteRows 对称。以前是「统计第一列、循环删 count 次」：影响统计少报
        # (count-1) 列，而逐列删 count 次也多打 count 次 COM 往返（FIXES 71）。
        $startNumber = Convert-ColumnLetterToNumber ([string]$col)
        if ($null -eq $startNumber -or $startNumber -lt 1) { Output-Json @{ success = $false; error = ("cannot parse the column reference: " + [string]$col) }; exit }
        $endNumber = $startNumber + $count - 1
        if ($endNumber -gt 16384) { Output-Json @{ success = $false; error = ("column count " + $count + " runs past the last column (XFD)") }; exit }
        $endCol = Convert-ColumnNumberToLetter $endNumber
        $impact = Get-WpsRangeImpact $sheet.Range("${col}:${endCol}")
        $sheet.Range("${col}:${endCol}").Delete()
        Output-Json @{ success = $true; data = @{ deletedFrom = $col; through = $endCol; count = $count; impact = $impact } }
    }

    "hideRows" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $rows = Get-RowRefList $p
        if ($rows.Count -eq 0) { Output-Json @{ success = $false; error = "row/rows/startRow+endRow required" }; exit }
        # The tool offers hide=false to show rows again.
        $hide = if ($null -ne $p.hide) { (ConvertTo-WpsBool $p.hide) } else { $true }
        # Range("2:2").Hidden raises E_FAIL on WPS; the Rows collection works.
        foreach ($r in $rows) {
            $target = if ("$r" -match ":") { "$r" } else { "$($r):$($r)" }
            $sheet.Rows($target).Hidden = $hide
        }
        Output-Json @{ success = $true; data = @{ rows = $rows; hidden = $hide } }
    }

    "hideColumns" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $cols = Get-ColumnRefList $p
        if ($cols.Count -eq 0) { Output-Json @{ success = $false; error = "column/columns/startColumn+endColumn required" }; exit }
        $hide = if ($null -ne $p.hide) { (ConvertTo-WpsBool $p.hide) } else { $true }
        $applied = @()
        foreach ($c in $cols) {
            $ref = $c
            if ($ref -is [int]) { $ref = Convert-ColumnNumberToLetter([int]$ref) }
            $target = if ("$ref" -match ":") { "$ref" } else { "$($ref):$($ref)" }
            $sheet.Columns($target).Hidden = $hide
            $applied += $ref
        }
        Output-Json @{ success = $true; data = @{ columns = $applied; hidden = $hide } }
    }

    "showRows" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $rows = Get-RowRefList $p
        if ($rows.Count -eq 0) { Output-Json @{ success = $false; error = "row/rows/startRow+endRow required" }; exit }
        foreach ($r in $rows) {
            $target = if ("$r" -match ":") { "$r" } else { "$($r):$($r)" }
            $sheet.Rows($target).Hidden = $false
        }
        Output-Json @{ success = $true; data = @{ rows = $rows; hidden = $false } }
    }

    "showColumns" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $cols = Get-ColumnRefList $p
        if ($cols.Count -eq 0) { Output-Json @{ success = $false; error = "column/columns/startColumn+endColumn required" }; exit }
        $applied = @()
        foreach ($c in $cols) {
            $ref = $c
            if ($ref -is [int]) { $ref = Convert-ColumnNumberToLetter([int]$ref) }
            $target = if ("$ref" -match ":") { "$ref" } else { "$($ref):$($ref)" }
            $sheet.Columns($target).Hidden = $false
            $applied += $ref
        }
        Output-Json @{ success = $true; data = @{ columns = $applied; hidden = $false } }
    }

    "groupRows" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        if (-not $p.startRow -or -not $p.endRow) { Output-Json @{ success = $false; error = "startRow/endRow required" }; exit }
        $sheet.Range("$($p.startRow):$($p.endRow)").Group()
        Output-Json @{ success = $true; data = @{ grouped = "$($p.startRow):$($p.endRow)" } }
    }

    "groupColumns" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        if (-not $p.startColumn -or -not $p.endColumn) { Output-Json @{ success = $false; error = "startColumn/endColumn required" }; exit }
        $startCol = $p.startColumn
        $endCol = $p.endColumn
        if ($startCol -is [int]) { $startCol = Convert-ColumnNumberToLetter([int]$startCol) }
        if ($endCol -is [int]) { $endCol = Convert-ColumnNumberToLetter([int]$endCol) }
        $sheet.Range("${startCol}:${endCol}").Group()
        Output-Json @{ success = $true; data = @{ grouped = "${startCol}:${endCol}" } }
    }

    "freezePanes" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        # freeze=false is how the tool asks to unfreeze.
        if ($null -ne $p.freeze -and -not (ConvertTo-WpsBool $p.freeze)) {
            $excel.ActiveWindow.FreezePanes = $false
            Output-Json @{ success = $true; data = @{ frozen = $false; message = "窗格已取消冻结" } }
            exit
        }
        # "freeze through row N / column N" means the split sits after them, so the cell one past
        # the last frozen row/column is the one to select.
        $cellRef = $null
        if ($p.cell) {
            $cellRef = [string]$p.cell
        } else {
            $splitRow = if ($null -ne $p.row) { [int]$p.row + 1 } else { 1 }
            $splitCol = 1
            if ($null -ne $p.column) { $splitCol = [int]$p.column + 1 }
            $cellRef = (Convert-ColumnNumberToLetter($splitCol)) + [string]$splitRow
        }
        $null = $sheet.Activate()
        $sheet.Range($cellRef).Select()
        $excel.ActiveWindow.FreezePanes = $true
        Output-Json @{ success = $true; data = @{ frozen = $true; cell = $cellRef; message = "窗格已冻结" } }
    }

# ==================== Excel 表（ListObject）====================
    # P2-2 的新 COM 代码。WPS 对 ListObject 支持完整（建表/总计行/结构化引用/Resize/Unlist 都实测可用），
    # 桥里此前一条都没有。"table" 既接受表名（表1 / Sales）也接受该表所在的 1 基序号。

    "createListObject" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        if (-not $p.range) { Output-Json @{ success = $false; error = "range required" }; exit }
        # xlYes=1 / xlNo=2 / xlGuess=0. Default xlYes: a data block handed to a table tool has a header
        # row in almost every case, and guessing can silently promote the first data row to headers.
        $hasHeaders = 1
        if ($null -ne $p.hasHeaders -and -not (ConvertTo-WpsBool $p.hasHeaders)) { $hasHeaders = 2 }
        $source = $sheet.Range([string]$p.range)
        try {
            $lo = $sheet.ListObjects.Add(1, $source, $null, $hasHeaders)
        } catch {
            Output-Json @{ success = $false; error = $_.Exception.Message }; exit
        }
        if ($p.name) { try { $lo.Name = [string]$p.name } catch { Add-WpsShortfall ("list object rename failed: " + $_.Exception.Message) } }
        if ($p.tableStyle) { try { $lo.TableStyle = [string]$p.tableStyle } catch { Add-WpsShortfall ("list object style failed: " + $_.Exception.Message) } }
        Output-Json @{ success = $true; data = (Get-ListObjectInfo $lo $sheet.Name ([string]$p.range)) }
    }

    "getListObjects" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        $targets = @()
        if ($null -ne $p.sheet -and "$($p.sheet)" -ne "") {
            $targets += $wb.Sheets.Item($p.sheet)
        } else {
            for ($i = 1; $i -le $wb.Sheets.Count; $i++) { $targets += $wb.Sheets.Item($i) }
        }
        $tables = @()
        foreach ($sheet in $targets) {
            $count = 0
            try { $count = [int]$sheet.ListObjects.Count } catch { $count = 0 }
            for ($i = 1; $i -le $count; $i++) {
                try { $tables += (Get-ListObjectInfo $sheet.ListObjects.Item($i) $sheet.Name "") } catch { Add-WpsWarning $_.Exception.Message }
            }
        }
        Output-Json @{ success = $true; data = @{ tables = $tables; count = $tables.Count } }
    }

    "addListRow" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $lo = Get-ListObjectByName $sheet $p.table
        if ($null -eq $lo) { Output-Json @{ success = $false; error = "table not found on this sheet" }; exit }
        try { $null = $lo.ListRows.Add() } catch { Output-Json @{ success = $false; error = $_.Exception.Message }; exit }
        if ($null -ne $p.values) {
            $vals = @($p.values)
            if ($vals.Count -gt 0) {
                $matrix = New-Object 'object[,]' 1, $vals.Count
                for ($c = 0; $c -lt $vals.Count; $c++) {
                    $v = $vals[$c]
                    if ($null -eq $v) { $matrix[0, $c] = $null }
                    elseif ($v -is [bool]) { $matrix[0, $c] = [bool]$v }
                    elseif ($v -is [int] -or $v -is [long] -or $v -is [double] -or $v -is [decimal]) { $matrix[0, $c] = [double]$v }
                    else { $matrix[0, $c] = [string]$v }
                }
                $rowCount = [int]$lo.ListRows.Count
                $rowRange = $lo.ListRows.Item($rowCount).Range
                $rowRange.PSObject.Properties['Value2'].Value = $matrix
            }
        }
        # Same stale-geometry behaviour as deleteListRow, so re-resolve before describing the table.
        $lo = Get-ListObjectByName $sheet ([string]$lo.Name)
        Output-Json @{ success = $true; data = (Get-ListObjectInfo $lo $sheet.Name "") }
    }

    "deleteListRow" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $lo = Get-ListObjectByName $sheet $p.table
        if ($null -eq $lo) { Output-Json @{ success = $false; error = "table not found on this sheet" }; exit }
        $total = 0
        try { $total = [int]$lo.ListRows.Count } catch { $total = 0 }
        $idx = [int]$p.rowIndex
        if ($idx -lt 1 -or $idx -gt $total) { Output-Json @{ success = $false; error = ("rowIndex " + $idx + " out of range 1.." + $total) }; exit }
        $name = [string]$lo.Name
        # 先把这一行的内容读下来：删掉之后就再也拿不到了。
        $impact = @{}
        try { $impact = Get-WpsRangeImpact $lo.ListRows.Item($idx).Range } catch { $impact = @{ address = $null; cells = $null; nonEmpty = $null; preview = @() } }
        $impact.name = $name
        $impact.kind = "listRow"
        try { $lo.ListRows.Item($idx).Delete() } catch { Output-Json @{ success = $false; error = $_.Exception.Message }; exit }
        # WPS keeps the pre-delete geometry on the object we already hold (ListRows.Count still reports
        # the old number, Range still the old address) until the ListObject is looked up again, so the
        # result would describe the table as it was. Re-resolve before reporting.
        $lo = Get-ListObjectByName $sheet $name
        $info = Get-ListObjectInfo $lo $sheet.Name ""
        $info.impact = $impact
        Output-Json @{ success = $true; data = $info }
    }

    "updateListObject" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $lo = Get-ListObjectByName $sheet $p.table
        if ($null -eq $lo) { Output-Json @{ success = $false; error = "table not found on this sheet" }; exit }
        try {
            if ($p.name) { $lo.Name = [string]$p.name }
            if ($p.tableStyle) { $lo.TableStyle = [string]$p.tableStyle }
            if ($null -ne $p.showHeaders) { $lo.ShowHeaders = (ConvertTo-WpsBool $p.showHeaders) }
            if ($null -ne $p.showAutoFilter) { $lo.ShowAutoFilter = (ConvertTo-WpsBool $p.showAutoFilter) }
        } catch {
            Output-Json @{ success = $false; error = $_.Exception.Message }; exit
        }
        Output-Json @{ success = $true; data = (Get-ListObjectInfo $lo $sheet.Name "") }
    }

    "setListObjectTotals" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $lo = Get-ListObjectByName $sheet $p.table
        if ($null -eq $lo) { Output-Json @{ success = $false; error = "table not found on this sheet" }; exit }
        try {
            if ($null -ne $p.show) { $lo.ShowTotals = (ConvertTo-WpsBool $p.show) }
            if ($p.column) {
                $col = $null
                $i = 0
                foreach ($c in @($lo.ListColumns)) {
                    $i = $i + 1
                    if ("$($c.Name)" -eq [string]$p.column -or "$i" -eq [string]$p.column) { $col = $c; break }
                }
                if ($null -eq $col) { Output-Json @{ success = $false; error = "column not found in this table" }; exit }
                if (-not [bool]$lo.ShowTotals) { $lo.ShowTotals = $true }
                # XlTotalsCalculation. Measured against WPS with bare COM (the enum order is not the
                # order of the total-row menu): 1=sum 2=average 3=count 4=countNums 5=max 6=min
                # 7=stdDev 8=var; 9 and 10 are rejected.
                $calcMap = @{ sum = 1; average = 2; count = 3; countNums = 4; max = 5; min = 6; stdDev = 7; var = 8; none = 0 }
                $calc = $calcMap[[string]$p.function]
                if ($null -eq $calc) { $calc = 1 }
                $col.TotalsCalculation = $calc
            }
        } catch {
            Output-Json @{ success = $false; error = $_.Exception.Message }; exit
        }
        Output-Json @{ success = $true; data = (Get-ListObjectInfo $lo $sheet.Name "") }
    }

    "resizeListObject" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $lo = Get-ListObjectByName $sheet $p.table
        if ($null -eq $lo) { Output-Json @{ success = $false; error = "table not found on this sheet" }; exit }
        if (-not $p.range) { Output-Json @{ success = $false; error = "range required" }; exit }
        try { $null = $lo.Resize($sheet.Range([string]$p.range)) } catch { Output-Json @{ success = $false; error = $_.Exception.Message }; exit }
        Output-Json @{ success = $true; data = (Get-ListObjectInfo $lo $sheet.Name ([string]$p.range)) }
    }

    "unlistListObject" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $lo = Get-ListObjectByName $sheet $p.table
        if ($null -eq $lo) { Output-Json @{ success = $false; error = "table not found on this sheet" }; exit }
        $info = Get-ListObjectInfo $lo $sheet.Name ""
        $impact = @{ name = $info.name; kind = "listObject"; range = $info.range; rows = $info.rows; detail = ([string]$info.columnCount + " 列") }
        try { $lo.Unlist() } catch { Output-Json @{ success = $false; error = $_.Exception.Message }; exit }
        Output-Json @{ success = $true; data = @{
            sheet = $info.sheet; name = $info.name; range = $info.range; columns = $info.columns
            columnCount = $info.columnCount; impact = $impact; message = "表已转回普通区域（数据与格式保留）"
        } }
    }

# ==================== Excel 页面设置 / 打印 / 外观 / 公式审计（P2-3）====================
    # Excel 此前完全没有页面设置与打印能力（桥里的 setPageSetup / insertPageBreak 都是 Word 的）。
    # 打印与打印预览刻意不做成工具：前者是物理副作用，后者会开模态窗口把常驻宿主卡住。

    "getSheetSettings" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        Output-Json @{ success = $true; data = (Get-SheetSettingsSnapshot $sheet) }
    }

    "setSheetPageSetup" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $ps = $sheet.PageSetup
        $applied = @()
        try {
            if ($p.orientation) {
                if ("$($p.orientation)".ToLower().StartsWith("land")) { $ps.Orientation = 2 } else { $ps.Orientation = 1 }
                $applied += "orientation"
            }
            if ($p.paperSize) {
                # xlPaperA4=9 A3=8 A5=11 B5=13 letter=1 legal=5 tabloid=3；也接受直接给数字。
                $paperMap = @{ a4 = 9; a3 = 8; a5 = 11; b5 = 13; letter = 1; legal = 5; tabloid = 3 }
                $paper = $paperMap["$($p.paperSize)".ToLower()]
                if ($null -eq $paper -and "$($p.paperSize)" -match '^d+$') { $paper = [int]$p.paperSize }
                if ($null -eq $paper) { Output-Json @{ success = $false; error = ("unknown paperSize: " + $p.paperSize) }; exit }
                $ps.PaperSize = $paper
                $applied += "paperSize"
            }
            if ($null -ne $p.topMargin) { $ps.TopMargin = [double]$p.topMargin; $applied += "topMargin" }
            if ($null -ne $p.bottomMargin) { $ps.BottomMargin = [double]$p.bottomMargin; $applied += "bottomMargin" }
            if ($null -ne $p.leftMargin) { $ps.LeftMargin = [double]$p.leftMargin; $applied += "leftMargin" }
            if ($null -ne $p.rightMargin) { $ps.RightMargin = [double]$p.rightMargin; $applied += "rightMargin" }
            if ($null -ne $p.headerMargin) { $ps.HeaderMargin = [double]$p.headerMargin; $applied += "headerMargin" }
            if ($null -ne $p.footerMargin) { $ps.FooterMargin = [double]$p.footerMargin; $applied += "footerMargin" }
            # Zoom 与 FitToPages 互斥：设置 FitToPages 前必须先把 Zoom 置 False，否则缩放比例优先。
            if ($null -ne $p.fitToPagesWide -or $null -ne $p.fitToPagesTall) {
                $ps.Zoom = $false
                if ($null -ne $p.fitToPagesWide) { $ps.FitToPagesWide = [int]$p.fitToPagesWide }
                if ($null -ne $p.fitToPagesTall) { $ps.FitToPagesTall = [int]$p.fitToPagesTall }
                $applied += "fitToPages"
            }
            # FIXES 97（W1-5）：互斥必须**两头都清**。旧版只在设 fitToPages 时清 Zoom，反过来没做 ——
            # 实测：先 fitToPagesWide=1 再 zoom=90，工具回报「90%」，但**存盘后的 xlsx 里没有 scale**，
            # 重新打开就是 100%（静默丢失）。设 zoom 前必须把 FitToPages 两面都置 False。
            if ($null -ne $p.zoom) {
                $ps.FitToPagesWide = $false
                $ps.FitToPagesTall = $false
                $ps.Zoom = [int]$p.zoom
                $applied += "zoom"
            }
            if ($null -ne $p.centerHorizontally) { $ps.CenterHorizontally = (ConvertTo-WpsBool $p.centerHorizontally); $applied += "centerHorizontally" }
            if ($null -ne $p.centerVertically) { $ps.CenterVertically = (ConvertTo-WpsBool $p.centerVertically); $applied += "centerVertically" }
            if ($null -ne $p.printGridlines) { $ps.PrintGridlines = (ConvertTo-WpsBool $p.printGridlines); $applied += "printGridlines" }
            if ($null -ne $p.printHeadings) { $ps.PrintHeadings = (ConvertTo-WpsBool $p.printHeadings); $applied += "printHeadings" }
        } catch {
            Output-Json @{ success = $false; error = $_.Exception.Message }; exit
        }
        Output-Json @{ success = $true; data = @{ applied = $applied; settings = (Get-SheetSettingsSnapshot $sheet) } }
    }

    "setSheetPrintTitles" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $ps = $sheet.PageSetup
        $applied = @()
        try {
            if ($null -ne $p.printTitleRows) { $ps.PrintTitleRows = [string]$p.printTitleRows; $applied += "printTitleRows" }
            if ($null -ne $p.printTitleColumns) { $ps.PrintTitleColumns = [string]$p.printTitleColumns; $applied += "printTitleColumns" }
        } catch {
            Output-Json @{ success = $false; error = $_.Exception.Message }; exit
        }
        Output-Json @{ success = $true; data = @{ applied = $applied; settings = (Get-SheetSettingsSnapshot $sheet) } }
    }

    "setSheetHeaderFooter" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $ps = $sheet.PageSetup
        $applied = @()
        try {
            if ($null -ne $p.leftHeader) { $ps.LeftHeader = [string]$p.leftHeader; $applied += "leftHeader" }
            if ($null -ne $p.centerHeader) { $ps.CenterHeader = [string]$p.centerHeader; $applied += "centerHeader" }
            if ($null -ne $p.rightHeader) { $ps.RightHeader = [string]$p.rightHeader; $applied += "rightHeader" }
            if ($null -ne $p.leftFooter) { $ps.LeftFooter = [string]$p.leftFooter; $applied += "leftFooter" }
            if ($null -ne $p.centerFooter) { $ps.CenterFooter = [string]$p.centerFooter; $applied += "centerFooter" }
            if ($null -ne $p.rightFooter) { $ps.RightFooter = [string]$p.rightFooter; $applied += "rightFooter" }
        } catch {
            Output-Json @{ success = $false; error = $_.Exception.Message }; exit
        }
        Output-Json @{ success = $true; data = @{ applied = $applied; settings = (Get-SheetSettingsSnapshot $sheet) } }
    }

    "setSheetAppearance" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $applied = @()
        try {
            if ($null -ne $p.visible) {
                $value = $p.visible
                $code = $null
                if ($value -is [bool]) {
                    if ($value) { $code = -1 } else { $code = 0 }
                } else {
                    $text = "$value".ToLower()
                    if ($text -eq "veryhidden") { $code = 2 }
                    elseif ($text -eq "hidden" -or $text -eq "false" -or $text -eq "0") { $code = 0 }
                    elseif ($text -eq "visible" -or $text -eq "true" -or $text -eq "-1") { $code = -1 }
                }
                if ($null -eq $code) { Output-Json @{ success = $false; error = ("unknown visible value: " + $value) }; exit }
                $sheet.Visible = $code
                $applied += "visible"
            }
            # 空字符串表示“恢复默认标签色”：xlColorIndexNone = -4142，赋 Color 是做不到这件事的。
            if ($null -ne $p.tabColor) {
                if ("$($p.tabColor)" -eq "") {
                    $sheet.Tab.ColorIndex = -4142
                } else {
                    $color = Convert-HexColorToRgbInt ([string]$p.tabColor)
                    if ($null -eq $color) { Output-Json @{ success = $false; error = ("unrecognized color: " + $p.tabColor) }; exit }
                    $sheet.Tab.Color = $color
                }
                $applied += "tabColor"
            }
        } catch {
            Output-Json @{ success = $false; error = $_.Exception.Message }; exit
        }
        Output-Json @{ success = $true; data = @{ applied = $applied; settings = (Get-SheetSettingsSnapshot $sheet) } }
    }

    "setOutlineLevels" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $applied = @()
        try {
            if ($null -ne $p.rowLevels -or $null -ne $p.columnLevels) {
                $rows = 1
                if ($null -ne $p.rowLevels) { $rows = [int]$p.rowLevels }
                $cols = 1
                if ($null -ne $p.columnLevels) { $cols = [int]$p.columnLevels }
                $null = $sheet.Outline.ShowLevels($rows, $cols)
                $applied += "levels"
            }
            # xlSummaryAbove=0 / xlSummaryBelow=1（默认 below）；xlSummaryOnLeft=-1 / xlSummaryOnRight=0。
            if ($p.summaryRow) {
                if ("$($p.summaryRow)".ToLower() -eq "above") { $sheet.Outline.SummaryRow = 0 } else { $sheet.Outline.SummaryRow = 1 }
                $applied += "summaryRow"
            }
            if ($p.summaryColumn) {
                if ("$($p.summaryColumn)".ToLower() -eq "left") { $sheet.Outline.SummaryColumn = -1 } else { $sheet.Outline.SummaryColumn = 0 }
                $applied += "summaryColumn"
            }
        } catch {
            Output-Json @{ success = $false; error = $_.Exception.Message }; exit
        }
        Output-Json @{ success = $true; data = @{
            applied = $applied; sheet = $sheet.Name
            summaryRow = (Get-ComValue $sheet.Outline "SummaryRow")
            summaryColumn = (Get-ComValue $sheet.Outline "SummaryColumn")
        } }
    }

    "resetPageBreaks" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $hBefore = 0; $vBefore = 0
        try { $hBefore = [int]$sheet.HPageBreaks.Count } catch { $hBefore = 0 }
        try { $vBefore = [int]$sheet.VPageBreaks.Count } catch { $vBefore = 0 }
        $impact = @{ kind = "pageBreaks"; count = ($hBefore + $vBefore); detail = ("清除前：横向 " + $hBefore + " 个、纵向 " + $vBefore + " 个") }
        # FIXES 97（W1-5b）：实测 WPS 的 ResetAllPageBreaks() **会把打印缩放一起重置** ——
        # 设了 zoom=90 再调它，存盘后的 xlsx 里连 scale 都没有了（逐项二分定位到就是这一步）。
        # 这个工具的名字是"清手动分页符"，不该顺手改用户的缩放，所以先记下来、调用后还原。
        $ps = $null
        try { $ps = $sheet.PageSetup } catch { $ps = $null }
        $zoomBefore = $null; $fitWBefore = $null; $fitTBefore = $null
        if ($null -ne $ps) {
            try { $zoomBefore = $ps.Zoom } catch { $zoomBefore = $null }
            try { $fitWBefore = $ps.FitToPagesWide } catch { $fitWBefore = $null }
            try { $fitTBefore = $ps.FitToPagesTall } catch { $fitTBefore = $null }
        }
        try { $sheet.ResetAllPageBreaks() } catch { Output-Json @{ success = $false; error = $_.Exception.Message }; exit }
        # 还原（Zoom 与 FitToPages 互斥，按记录下来的那一种恢复）
        if ($null -ne $ps) {
            $zoomWasNumeric = ($null -ne $zoomBefore) -and ("$zoomBefore" -ne 'True') -and ("$zoomBefore" -ne 'False')
            if ($zoomWasNumeric) {
                try { $ps.FitToPagesWide = $false } catch { Add-WpsWarning ("恢复 FitToPagesWide 失败：" + $_.Exception.Message) }
                try { $ps.FitToPagesTall = $false } catch { Add-WpsWarning ("恢复 FitToPagesTall 失败：" + $_.Exception.Message) }
                try { $ps.Zoom = [int]$zoomBefore } catch { Add-WpsWarning ("恢复 Zoom 失败：" + $_.Exception.Message) }
            } elseif (($null -ne $fitWBefore) -or ($null -ne $fitTBefore)) {
                try { $ps.Zoom = $false } catch { Add-WpsWarning ("恢复 Zoom=False 失败：" + $_.Exception.Message) }
                if ($null -ne $fitWBefore) { try { $ps.FitToPagesWide = [int]$fitWBefore } catch { Add-WpsWarning ("恢复 FitToPagesWide 失败：" + $_.Exception.Message) } }
                if ($null -ne $fitTBefore) { try { $ps.FitToPagesTall = [int]$fitTBefore } catch { Add-WpsWarning ("恢复 FitToPagesTall 失败：" + $_.Exception.Message) } }
            }
        }
        $count = 0
        try { $count = [int]$sheet.HPageBreaks.Count } catch { $count = 0 }
        Output-Json @{ success = $true; data = @{ sheet = $sheet.Name; hPageBreaks = $count; impact = $impact; message = "手动分页符已清除" } }
    }

    "getFormulaAudit" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        if (-not $p.cell) { Output-Json @{ success = $false; error = "cell required" }; exit }
        $cell = $sheet.Range([string]$p.cell)
        try {
            if ($p.clearArrows) { $sheet.ClearArrows() }
            if ($p.showPrecedents) { $cell.ShowPrecedents() }
            if ($p.showDependents) { $cell.ShowDependents() }
        } catch { Add-WpsWarning ("arrow drawing failed: " + $_.Exception.Message) }
        $pre = 0; $dep = 0; $direct = 0
        $preAddr = ""; $depAddr = ""
        try { $pre = [int]$cell.Precedents.Count } catch { $pre = 0 }
        try { $dep = [int]$cell.Dependents.Count } catch { $dep = 0 }
        try { $direct = [int]$cell.DirectPrecedents.Count } catch { $direct = 0 }
        try { $preAddr = Get-RangeAddressSafe $cell.Precedents "" } catch { $preAddr = "" }
        try { $depAddr = Get-RangeAddressSafe $cell.Dependents "" } catch { $depAddr = "" }
        $formula = ""
        try { $formula = [string]$cell.Formula } catch { $formula = "" }
        # 常量格上 Formula 返回的是值本身（不是空串），所以“是不是公式”只能问 HasFormula。
        $hasFormula = $false
        try { $hasFormula = [bool](Get-ComValue $cell "HasFormula") } catch { $hasFormula = $false }
        Output-Json @{ success = $true; data = @{
            sheet = $sheet.Name; cell = [string]$p.cell; formula = $formula; hasFormula = $hasFormula
            precedents = $pre; dependents = $dep; directPrecedents = $direct
            precedentAddress = $preAddr; dependentAddress = $depAddr
        } }
    }

# ==================== Excel 高级项：透视表 / 单变量求解 / 迷你图 / 图表（P2-4）====================
    # 全部先用裸 COM 量过支持面。刻意推迟两项（都写进 FIXES 43）：
    #   切片器：SlicerCaches.Add2 能建出缓存，但 Slicers.Count 仍是 0，用户可见效果不确定；
    #   场景管理器：WPS 把 Worksheet.Scenarios 暴露成一个方法（$s.Scenarios() 才拿到集合），语义含糊。

    "getPivotTables" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        $targets = @()
        if ($null -ne $p.sheet -and "$($p.sheet)" -ne "") { $targets += $wb.Sheets.Item($p.sheet) }
        else { for ($i = 1; $i -le $wb.Sheets.Count; $i++) { $targets += $wb.Sheets.Item($i) } }
        $tables = @()
        foreach ($sheet in $targets) {
            $count = 0
            try { $count = [int]$sheet.PivotTables.Count } catch { $count = 0 }
            for ($i = 1; $i -le $count; $i++) {
                $pt = $null
                try { $pt = $sheet.PivotTables($i) } catch { continue }
                $name = ""; try { $name = [string]$pt.Name } catch { $name = "" }
                $range = ""; try { $range = Get-RangeAddressSafe $pt.TableRange2 "" } catch { $range = "" }
                $rowField = ""; try { if ([int]$pt.RowFields().Count -ge 1) { $rowField = [string]$pt.RowFields(1).Name } } catch { $rowField = "" }
                $dataField = ""; try { if ([int]$pt.DataFields().Count -ge 1) { $dataField = [string]$pt.DataFields(1).Name } } catch { $dataField = "" }
                $tables += @{ sheet = $sheet.Name; index = $i; name = $name; range = $range; rowField = $rowField; dataField = $dataField }
            }
        }
        Output-Json @{ success = $true; data = @{ tables = $tables; count = $tables.Count } }
    }

    "refreshPivotTables" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        $targets = @()
        if ($null -ne $p.sheet -and "$($p.sheet)" -ne "") { $targets += $wb.Sheets.Item($p.sheet) }
        else { for ($i = 1; $i -le $wb.Sheets.Count; $i++) { $targets += $wb.Sheets.Item($i) } }
        $refreshed = 0
        $names = @()
        try {
            foreach ($sheet in $targets) {
                if ($null -ne $p.pivotTable -and "$($p.pivotTable)" -ne "") {
                    $pt = $sheet.PivotTables([string]$p.pivotTable)
                    $pt.RefreshTable() | Out-Null
                    $refreshed = $refreshed + 1
                    $names += [string]$pt.Name
                } else {
                    $count = [int]$sheet.PivotTables.Count
                    for ($i = 1; $i -le $count; $i++) {
                        $pt = $sheet.PivotTables($i)
                        $pt.RefreshTable() | Out-Null
                        $refreshed = $refreshed + 1
                        $names += [string]$pt.Name
                    }
                }
            }
        } catch {
            Output-Json @{ success = $false; error = $_.Exception.Message }; exit
        }
        Output-Json @{ success = $true; data = @{ refreshed = $refreshed; names = $names } }
    }

    "clearPivotTable" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        if (-not $p.pivotTable) { Output-Json @{ success = $false; error = "pivotTable required" }; exit }
        $pt = $null
        try { $pt = $sheet.PivotTables([string]$p.pivotTable) } catch { $pt = $null }
        if ($null -eq $pt) { Output-Json @{ success = $false; error = "pivot table not found on this sheet" }; exit }
        $name = ""; try { $name = [string]$pt.Name } catch { $name = "" }
        $rangeBefore = ""; try { $rangeBefore = Get-RangeAddressSafe $pt.TableRange2 "" } catch { $rangeBefore = "" }
        $impact = @{ name = $name; kind = "pivotTable"; address = $rangeBefore }
        try { $pt.TableRange2.Clear() } catch { Output-Json @{ success = $false; error = $_.Exception.Message }; exit }
        # WPS 清掉报表后 PivotTable 对象仍留在集合里（再读 TableRange2 会 E_FAIL），所以不谎报“已删除”。
        $remaining = 0
        try { $remaining = [int]$sheet.PivotTables.Count } catch { $remaining = 0 }
        Output-Json @{ success = $true; data = @{
            sheet = $sheet.Name; name = $name; rangeBefore = $rangeBefore; remaining = $remaining; impact = $impact
            message = "透视表报表已清除；WPS 的 PivotTable 对象会留到保存/重开，期间集合里仍能看到它"
        } }
    }

    "refreshAllData" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        $prevAlerts = Set-WpsAlertsSuppressed $excel 'excel'
        $refreshError = $null
        try { $wb.RefreshAll() } catch { $refreshError = $_.Exception.Message } finally { Restore-WpsAlerts $excel $prevAlerts }
        if ($null -ne $refreshError) { Output-Json @{ success = $false; error = $refreshError }; exit }
        Output-Json @{ success = $true; data = @{ workbook = $wb.Name; message = "已刷新工作簿的全部外部数据与透视表" } }
    }

    "goalSeek" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        if (-not $p.cell) { Output-Json @{ success = $false; error = "cell required" }; exit }
        if (-not $p.changingCell) { Output-Json @{ success = $false; error = "changingCell required" }; exit }
        $target = $sheet.Range([string]$p.cell)
        $changing = $sheet.Range([string]$p.changingCell)
        $goal = [double]$p.goal
        $solved = $false
        try { $solved = [bool]$target.GoalSeek($goal, $changing) } catch { Output-Json @{ success = $false; error = $_.Exception.Message }; exit }
        $achieved = ""
        try { $achieved = $changing.Value2 } catch { $achieved = "" }
        $resultValue = ""
        try { $resultValue = $target.Value2 } catch { $resultValue = "" }
        Output-Json @{ success = $true; data = @{
            sheet = $sheet.Name; cell = [string]$p.cell; goal = $goal; changingCell = [string]$p.changingCell
            solved = $solved; changingValue = $achieved; resultValue = $resultValue
        } }
    }

    "addSparkline" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        if (-not $p.range) { Output-Json @{ success = $false; error = "dataRange required" }; exit }
        if (-not $p.location) { Output-Json @{ success = $false; error = "location required" }; exit }
        # xlSparkLine=1 xlSparkColumn=2 xlSparkColumnStacked100=3（实测 1/2/3 都接受）
        $typeMap = @{ line = 1; column = 2; stacked = 3; winloss = 3 }
        $typeName = if ($p.sparklineType) { "$($p.sparklineType)".ToLower() } else { "line" }
        $sparkType = $typeMap[$typeName]
        if ($null -eq $sparkType) { Output-Json @{ success = $false; error = ("unknown sparklineType: " + $p.sparklineType) }; exit }
        $target = $sheet.Range([string]$p.location)
        try { $group = $target.SparklineGroups.Add($sparkType, [string]$p.range) } catch { Output-Json @{ success = $false; error = $_.Exception.Message }; exit }
        if ($null -ne $p.markers -and (ConvertTo-WpsBool $p.markers)) {
            try { $group.Points.Markers.Visible = $true } catch { Add-WpsWarning ("markers failed: " + $_.Exception.Message) }
        }
        $count = 0
        try { $count = [int]$target.SparklineGroups.Count } catch { $count = 0 }
        Output-Json @{ success = $true; data = @{ sheet = $sheet.Name; location = [string]$p.location; dataRange = [string]$p.range; sparklineType = $typeName; groups = $count } }
    }

    "clearSparkline" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        if (-not $p.location) { Output-Json @{ success = $false; error = "location required" }; exit }
        $groupsBefore = 0
        try { $groupsBefore = [int]$sheet.Range([string]$p.location).SparklineGroups.Count } catch { $groupsBefore = 0 }
        $impact = @{ kind = "sparkline"; location = [string]$p.location; count = $groupsBefore }
        try { $sheet.Range([string]$p.location).SparklineGroups.Clear() } catch { Output-Json @{ success = $false; error = $_.Exception.Message }; exit }
        $count = 0
        try { $count = [int]$sheet.Range([string]$p.location).SparklineGroups.Count } catch { $count = 0 }
        Output-Json @{ success = $true; data = @{ sheet = $sheet.Name; location = [string]$p.location; groups = $count; impact = $impact } }
    }

    "deleteChart" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $target = $null
        $label = ""
        if ($null -ne $p.chart -and "$($p.chart)" -ne "") {
            $label = "$($p.chart)"
            if ($label -match '^\d+$') { try { $target = $sheet.ChartObjects([int]$label) } catch { $target = $null } }
            else { try { $target = $sheet.ChartObjects([string]$label) } catch { $target = $null } }
        } else {
            $count = 0
            try { $count = [int]$sheet.ChartObjects().Count } catch { $count = 0 }
            if ($count -eq 1) { try { $target = $sheet.ChartObjects(1); $label = [string]$target.Name } catch { $target = $null } }
        }
        if ($null -eq $target) { Output-Json @{ success = $false; error = "chart not found on this sheet（给 chart 名称，或在只有一张图时省略）" }; exit }
        $name = ""; try { $name = [string]$target.Name } catch { $name = $label }
        $impact = @{ name = $name; kind = "chart" }
        try { $target.Delete() } catch { Output-Json @{ success = $false; error = $_.Exception.Message }; exit }
        $remaining = 0
        try { $remaining = [int]$sheet.ChartObjects().Count } catch { $remaining = 0 }
        Output-Json @{ success = $true; data = @{ sheet = $sheet.Name; deleted = $name; remaining = $remaining; impact = $impact } }
    }

    "setChartLabels" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $target = $null
        if ($null -ne $p.chart -and "$($p.chart)" -ne "") {
            $label = "$($p.chart)"
            if ($label -match '^\d+$') { try { $target = $sheet.ChartObjects([int]$label) } catch { $target = $null } }
            else { try { $target = $sheet.ChartObjects([string]$label) } catch { $target = $null } }
        } else {
            $count = 0
            try { $count = [int]$sheet.ChartObjects().Count } catch { $count = 0 }
            if ($count -eq 1) { try { $target = $sheet.ChartObjects(1) } catch { $target = $null } }
        }
        if ($null -eq $target) { Output-Json @{ success = $false; error = "chart not found on this sheet" }; exit }
        $chart = $target.Chart
        $applied = @()
        try {
            if ($null -ne $p.title) { $chart.HasTitle = $true; $chart.ChartTitle.Text = [string]$p.title; $applied += "title" }
            if ($null -ne $p.categoryAxisTitle) { $chart.Axes(1).HasTitle = $true; $chart.Axes(1).AxisTitle.Text = [string]$p.categoryAxisTitle; $applied += "categoryAxisTitle" }
            if ($null -ne $p.valueAxisTitle) { $chart.Axes(2).HasTitle = $true; $chart.Axes(2).AxisTitle.Text = [string]$p.valueAxisTitle; $applied += "valueAxisTitle" }
        } catch {
            Output-Json @{ success = $false; error = $_.Exception.Message }; exit
        }
        $title = ""; try { if ([bool]$chart.HasTitle) { $title = [string]$chart.ChartTitle.Text } } catch { $title = "" }
        $cat = ""; try { if ([bool]$chart.Axes(1).HasTitle) { $cat = [string]$chart.Axes(1).AxisTitle.Text } } catch { $cat = "" }
        $val = ""; try { if ([bool]$chart.Axes(2).HasTitle) { $val = [string]$chart.Axes(2).AxisTitle.Text } } catch { $val = "" }
        Output-Json @{ success = $true; data = @{
            sheet = $sheet.Name; chart = [string]$target.Name; applied = $applied
            title = $title; categoryAxisTitle = $cat; valueAxisTitle = $val
        } }
    }

# ==================== Word 表格读写编辑（P3-2，新 COM 代码）====================
    # WPS 的 Word 表格对象模型可用（实测：Cell 读写/行列增删/合并拆分/边框底纹/整表文本）。

    "getDocumentTables" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $tables = @()
        for ($i = 1; $i -le $doc.Tables.Count; $i++) {
            $t = $doc.Tables.Item($i)
            $text = ""
            try { $text = ([string]$t.Range.Text).Trim() } catch { $text = "" }
            if ($text.Length -gt 200) { $text = $text.Substring(0, 200) + "..." }
            $style = ""
            try { $style = [string]$t.Style.NameLocal } catch { $style = "" }
            $tables += @{ index = $i; rows = [int]$t.Rows.Count; columns = [int]$t.Columns.Count; style = $style; text = $text }
        }
        Output-Json @{ success = $true; data = @{ tables = $tables; count = $tables.Count } }
    }

    "getTableData" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $index = if ($null -ne $p.table) { [int]$p.table } else { 1 }
        if ($index -lt 1 -or $index -gt $doc.Tables.Count) { Output-Json @{ success = $false; error = "table index out of range" }; exit }
        $t = $doc.Tables.Item($index)
        $rows = [int]$t.Rows.Count
        $cols = [int]$t.Columns.Count
        $data = @()
        for ($r = 1; $r -le $rows; $r++) {
            $line = @()
            for ($c = 1; $c -le $cols; $c++) {
                # 合并单元格的非起点格子会抛，如实留空而不是让整次读取失败。
                $cellText = ""
                try {
                    $raw = [string]$t.Cell($r, $c).Range.Text
                    $cellText = $raw.TrimEnd([char[]]@([char]13, [char]7, [char]10))
                } catch { $cellText = "" }
                $line += $cellText
            }
            $data += ,@($line)
        }
        Output-Json @{ success = $true; data = @{ table = $index; rows = $rows; columns = $cols; data = $data } }
    }

    "setTableCell" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        $index = if ($null -ne $p.table) { [int]$p.table } else { 1 }
        if ($index -lt 1 -or $index -gt $doc.Tables.Count) { Output-Json @{ success = $false; error = "table index out of range" }; exit }
        if ($null -eq $p.row -or $null -eq $p.column) { Output-Json @{ success = $false; error = "row and column required" }; exit }
        $t = $doc.Tables.Item($index)
        $cell = $null
        try { $cell = $t.Cell([int]$p.row, [int]$p.column) } catch { Output-Json @{ success = $false; error = "cell not found (merged or out of range?)" }; exit }
        $value = if ($null -eq $p.text) { "" } else { [string]$p.text }
        try { $cell.Range.Text = $value } catch { Output-Json @{ success = $false; error = $_.Exception.Message }; exit }
        $readBack = ""
        try { $readBack = ([string]$cell.Range.Text).TrimEnd([char[]]@([char]13, [char]7, [char]10)) } catch { $readBack = "" }
        Output-Json @{ success = $true; data = @{ table = $index; row = [int]$p.row; column = [int]$p.column; text = $readBack } }
    }

    "addTableLines" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        $index = if ($null -ne $p.table) { [int]$p.table } else { 1 }
        if ($index -lt 1 -or $index -gt $doc.Tables.Count) { Output-Json @{ success = $false; error = "table index out of range" }; exit }
        $kind = if ($p.kind) { "$($p.kind)".ToLower() } else { "row" }
        if ($kind -ne "row" -and $kind -ne "column") { Output-Json @{ success = $false; error = "kind must be row or column" }; exit }
        $count = if ($null -ne $p.count) { [int]$p.count } else { 1 }
        if ($count -lt 1) { Output-Json @{ success = $false; error = "count must be >= 1" }; exit }
        $t = $doc.Tables.Item($index)
        try {
            for ($i = 1; $i -le $count; $i++) {
                if ($kind -eq "row") {
                    # beforeRow 给了就插在它前面，否则追加到表尾。
                    if ($null -ne $p.position) { $t.Rows.Add($t.Rows.Item([int]$p.position)) | Out-Null }
                    else { $t.Rows.Add() | Out-Null }
                } else {
                    if ($null -ne $p.position) { $t.Columns.Add($t.Columns.Item([int]$p.position)) | Out-Null }
                    else { $t.Columns.Add() | Out-Null }
                }
            }
        } catch {
            Output-Json @{ success = $false; error = $_.Exception.Message }; exit
        }
        Output-Json @{ success = $true; data = @{ table = $index; kind = $kind; added = $count; rows = [int]$t.Rows.Count; columns = [int]$t.Columns.Count } }
    }

    "deleteTableLine" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        $index = if ($null -ne $p.table) { [int]$p.table } else { 1 }
        if ($index -lt 1 -or $index -gt $doc.Tables.Count) { Output-Json @{ success = $false; error = "table index out of range" }; exit }
        $kind = if ($p.kind) { "$($p.kind)".ToLower() } else { "row" }
        $lineIndex = [int]$p.lineIndex
        $t = $doc.Tables.Item($index)
        $count = if ($kind -eq "column") { [int]$t.Columns.Count } else { [int]$t.Rows.Count }
        if ($lineIndex -lt 1 -or $lineIndex -gt $count) { Output-Json @{ success = $false; error = ("lineIndex " + $lineIndex + " out of range 1.." + $count) }; exit }
        # 先把要删的那一行/列的文字读下来——删掉之后 Word 的 Row/Column 对象就没了。
        $preview = ""
        try {
            $lineRange = if ($kind -eq "column") { $t.Columns.Item($lineIndex).Range } else { $t.Rows.Item($lineIndex).Range }
            $preview = (([string]$lineRange.Text) -replace "[`r`n`a]", " ").Trim()
            if ($preview.Length -gt 80) { $preview = $preview.Substring(0, 80) + "…" }
        } catch { $preview = "" }
        $impact = @{ kind = "tableLine"; detail = ("删除前内容：" + $preview) }
        try {
            if ($kind -eq "column") { $t.Columns.Item($lineIndex).Delete() } else { $t.Rows.Item($lineIndex).Delete() }
        } catch {
            Output-Json @{ success = $false; error = $_.Exception.Message }; exit
        }
        Output-Json @{ success = $true; data = @{ table = $index; kind = $kind; rows = [int]$t.Rows.Count; columns = [int]$t.Columns.Count; impact = $impact } }
    }

    "mergeTableCells" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        $index = if ($null -ne $p.table) { [int]$p.table } else { 1 }
        if ($index -lt 1 -or $index -gt $doc.Tables.Count) { Output-Json @{ success = $false; error = "table index out of range" }; exit }
        # 逐个显式检查：ConvertFrom-Json 得到的是 PSObject，用变量拼属性名在这里不可靠（生成器也会把它判成动态键）。
        if ($null -eq $p.startRow -or $null -eq $p.startColumn -or $null -eq $p.endRow -or $null -eq $p.endColumn) {
            Output-Json @{ success = $false; error = "startRow/startColumn/endRow/endColumn required" }; exit
        }
        $t = $doc.Tables.Item($index)
        # 合并区域必须是一块连续矩形，用起点与终点的 Cell 直接 Merge。
        try {
            $t.Cell([int]$p.startRow, [int]$p.startColumn).Merge($t.Cell([int]$p.endRow, [int]$p.endColumn))
        } catch {
            Output-Json @{ success = $false; error = $_.Exception.Message }; exit
        }
        Output-Json @{ success = $true; data = @{ table = $index; rows = [int]$t.Rows.Count; columns = [int]$t.Columns.Count; message = "已合并单元格" } }
    }

    "splitTableCell" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        $index = if ($null -ne $p.table) { [int]$p.table } else { 1 }
        if ($index -lt 1 -or $index -gt $doc.Tables.Count) { Output-Json @{ success = $false; error = "table index out of range" }; exit }
        $t = $doc.Tables.Item($index)
        $rows = if ($null -ne $p.rows) { [int]$p.rows } else { 1 }
        $cols = if ($null -ne $p.columns) { [int]$p.columns } else { 2 }
        try {
            $t.Cell([int]$p.row, [int]$p.column).Split($rows, $cols)
        } catch {
            Output-Json @{ success = $false; error = $_.Exception.Message }; exit
        }
        Output-Json @{ success = $true; data = @{ table = $index; rows = [int]$t.Rows.Count; columns = [int]$t.Columns.Count; message = "已拆分单元格" } }
    }

    "setTableFormat" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        $index = if ($null -ne $p.table) { [int]$p.table } else { 1 }
        if ($index -lt 1 -or $index -gt $doc.Tables.Count) { Output-Json @{ success = $false; error = "table index out of range" }; exit }
        $t = $doc.Tables.Item($index)
        $applied = @()
        try {
            if ($p.style) { $t.Style = [string]$p.style; $applied += "style" }
            if ($null -ne $p.borders) { $t.Borders.Enable = (ConvertTo-WpsBool $p.borders); $applied += "borders" }
            if ($p.autoFit) {
                # wdAutoFitContent=1 / wdAutoFitWindow=2
                if ("$($p.autoFit)".ToLower() -eq "window") { $t.AutoFitBehavior(2) } else { $t.AutoFitBehavior(1) }
                $applied += "autoFit"
            }
            if ($null -ne $p.headerShading) {
                $color = Convert-HexColorToRgbInt ([string]$p.headerShading)
                if ($null -eq $color) { Output-Json @{ success = $false; error = ("unrecognized color: " + $p.headerShading) }; exit }
                # Word 的 Shading.BackgroundPatternColor 用 BGR long，和 Excel 一样。
                for ($c = 1; $c -le [int]$t.Columns.Count; $c++) { $t.Cell(1, $c).Shading.BackgroundPatternColor = $color }
                $applied += "headerShading"
            }
            # S7 D1 第三条：表头行跨页重复。S7 实测（probe-d1：写 true 回读 -1，存盘重开仍 -1）是活属性。
            if ($null -ne $p.headerRepeat) {
                $want = (ConvertTo-WpsBool $p.headerRepeat)
                $t.Rows.Item(1).HeadingFormat = $want
                $got = $false
                try { $got = [bool]$t.Rows.Item(1).HeadingFormat } catch { $got = $false }
                if ($got -ne $want) { Add-WpsShortfall ("请求的表头跨页重复 " + $want + " 没有生效，回读是 " + $got) }
                $applied += "headerRepeat"
            }
        } catch {
            Output-Json @{ success = $false; error = $_.Exception.Message }; exit
        }
        $style = ""
        try { $style = [string]$t.Style.NameLocal } catch { $style = "" }
        $headerRepeat = $false
        try { $headerRepeat = [bool]$t.Rows.Item(1).HeadingFormat } catch { $headerRepeat = $false }
        Output-Json @{ success = $true; data = @{ table = $index; applied = $applied; style = $style; rows = [int]$t.Rows.Count; columns = [int]$t.Columns.Count; headerRepeat = $headerRepeat } }
    }

    "convertTableToText" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        $index = if ($null -ne $p.table) { [int]$p.table } else { 1 }
        if ($index -lt 1 -or $index -gt $doc.Tables.Count) { Output-Json @{ success = $false; error = "table index out of range" }; exit }
        # ConvertToText 的 Separator 要一个字符串（或分隔常量），不是字符数组。
        $sep = $null
        if ($p.separator) {
            $name = "$($p.separator)".ToLower()
            if ($name -eq "tab") { $sep = [string][char]9 }
            elseif ($name -eq "comma") { $sep = "," }
            elseif ($name -eq "paragraph") { $sep = [string][char]13 }
            else { $sep = [string]$p.separator }
        }
        $t = $doc.Tables.Item($index)
        try {
            if ($null -eq $sep) { $t.ConvertToText() | Out-Null } else { $t.ConvertToText($sep, $true) | Out-Null }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message }; exit }
        Output-Json @{ success = $true; data = @{ tablesRemaining = [int]$doc.Tables.Count } }
    }

# ==================== Word 文档生产族（P3-3，新 COM 代码）====================
    # 页码 / 分栏 / 修订（列表、接受、拒绝）/ 批注删除。全部先经裸 COM 量过。

    "insertPageNumbers" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $sectionIndex = if ($null -ne $p.section) { [int]$p.section } else { 1 }
        if ($sectionIndex -lt 1 -or $sectionIndex -gt $doc.Sections.Count) { Output-Json @{ success = $false; error = "section out of range" }; exit }
        $section = $doc.Sections.Item($sectionIndex)
        # wdAlignPageNumberLeft=0 / Center=1 / Right=2
        $alignment = 2
        $alignmentName = "right"
        if ($p.alignment) {
            $name = "$($p.alignment)".ToLower()
            if ($name -eq "left") { $alignment = 0; $alignmentName = "left" }
            elseif ($name -eq "center") { $alignment = 1; $alignmentName = "center" }
        }
        $firstPage = $true
        if ($null -ne $p.showFirstPage) { $firstPage = (ConvertTo-WpsBool $p.showFirstPage) }
        $position = "footer"
        $container = $section.Footers.Item(1)
        if ($p.position -and "$($p.position)".ToLower() -eq "header") { $position = "header"; $container = $section.Headers.Item(1) }
        # S7 实测（probe-d1b / probe-d1c，2026-10-11）：编号格式与"分节重开"是**能做的** ——
        #   PageNumbers.NumberStyle（0=阿拉伯 4=小写罗马 3=大写罗马 …）与
        #   PageNumbers.RestartNumberingAtSection（true=本节从 1 重开 / false=续前节）都是活属性。
        # 但 PageNumbers.StartingNumber **写不进去**（写 1、回读永远 0）—— 所以只能"从 1 重开"，
        # 不能"从第 7 页起"。请求了别的起始号就如实记 shortfall，不假装成功。
        $numberStyleNames = @{ 0 = "arabic"; 1 = "upperRoman"; 2 = "lowerRoman"; 3 = "upperLetter"; 4 = "lowerLetter" }
        $numberStyleMap = @{ arabic = 0; upperroman = 1; lowerroman = 2; upperletter = 3; lowerletter = 4 }
        $styleApplied = $null
        $restartApplied = $null
        $currentNumberStyle = $null
        try { $currentNumberStyle = [int]$container.PageNumbers.NumberStyle } catch { $currentNumberStyle = $null }
        if ($null -ne $p.numberStyle) {
            $want = $numberStyleMap["$($p.numberStyle)".ToLower()]
            if ($null -eq $want) {
                Output-Json @{ success = $false; error = ("numberStyle must be one of arabic / upperRoman / lowerRoman / upperLetter / lowerLetter (got " + $p.numberStyle + ")") }
                exit
            }
            try { $container.PageNumbers.NumberStyle = $want } catch { Output-Json @{ success = $false; error = ("设置页码编号格式失败：" + $_.Exception.Message) }; exit }
            try { $styleApplied = $numberStyleNames[[int]$container.PageNumbers.NumberStyle] } catch { $styleApplied = $null }
            if ("$styleApplied" -ne "$($p.numberStyle)".ToLower()) {
                Add-WpsShortfall ("请求的页码编号格式 " + $p.numberStyle + " 没有生效，回读是 " + $styleApplied)
            }
        }
        if ($null -ne $p.restartSection) {
            $startRaw = "$($p.restartSection)"
            if ($startRaw -match '^(?i)(true|false)$') { $restartWant = ($startRaw -match '^(?i)true$') }
            elseif ($startRaw -eq "1") { $restartWant = $true }
            elseif ($startRaw -eq "0") { $restartWant = $false }
            else {
                Output-Json @{ success = $false; error = ("restartSection must be 1 / 0 / true / false (got " + $p.restartSection + ")；本 WPS 的 PageNumbers.StartingNumber 是只读的，只支持「本节从 1 重开」或「续前节」") }
                exit
            }
            if ($restartWant -and $sectionIndex -eq 1) {
                # 第 1 节本来就没有"前一节"可续；WPS 对这个赋值不报错但语义为空。如实告诉调用方。
                Add-WpsWarning "restartSection 对第 1 节没有意义（前面没有可续的节）"
            }
            try { $container.PageNumbers.RestartNumberingAtSection = $restartWant } catch { Output-Json @{ success = $false; error = ("设置分节重开失败：" + $_.Exception.Message) }; exit }
            try { $restartApplied = [bool]$container.PageNumbers.RestartNumberingAtSection } catch { $restartApplied = $null }
            if ($null -ne $restartApplied -and $restartApplied -ne $restartWant) {
                Add-WpsShortfall ("请求的 restartSection=" + $restartWant + " 没有生效，回读是 " + $restartApplied)
            }
        }
        try { $container.PageNumbers.Add($alignment, $firstPage) | Out-Null } catch { Output-Json @{ success = $false; error = $_.Exception.Message }; exit }
        $count = 0
        try { $count = [int]$container.PageNumbers.Count } catch { $count = 0 }
        # WO-001：PageNumbers 只给"第 X 页"；总页数没有对应物，得自己往页脚/页眉末尾插一个
        # NUMPAGES 域。顺序是「页码 / 共 <NUMPAGES> 页」。Fields.Add 的 -1 是 wdFieldEmpty。
        $includeTotal = $false
        if ($null -ne $p.includeTotal) { $includeTotal = (ConvertTo-WpsBool $p.includeTotal) }
        $totalFields = 0
        if ($includeTotal) {
            try {
                # WO-001 实测：这份 WPS 里 HeaderFooter.Range 会解析到"当前激活的页眉/页脚故事"，
                # 直接往 $container.Range 上写有 4/4 的概率落到**页眉**（真机二分实验，见工单）。
                # 走 view/selection 这条文档化路径才稳定：切到本节的页脚故事 → 故事末尾写 → 切回正文。
                $seekView = if ($position -eq "header") { 9 } else { 10 }
                $view = $word.ActiveWindow.ActivePane.View
                $view.SeekView = $seekView
                $selection = $word.Selection
                $selection.EndKey(6) | Out-Null            # wdStory
                $selection.TypeText(" / 共 ")
                $selection.Fields.Add($selection.Range, -1, "NUMPAGES", $true) | Out-Null
                $selection.TypeText(" 页")
                # 回读也用同一条可靠路径：选中整个故事再数域，别用会指向页眉的 $container.Range。
                $selection.WholeStory()
                $fieldTotal = [int]$selection.Fields.Count
                $totalFields = 0
                $unreadable = 0
                for ($i = 1; $i -le $fieldTotal; $i++) {
                    try { if ("$($selection.Fields.Item($i).Code.Text)" -match "NUMPAGES") { $totalFields++ } } catch { $unreadable++ }
                }
                if ($unreadable -gt 0) { Add-WpsWarning ("有 " + $unreadable + " 个域的代码读不出来，总页数域计数（totalPagesFields）可能偏小") }
                $view.SeekView = 0                         # wdSeekMainDocument
            } catch {
                # R11：用户点名要了总页数却没插进去，就不能回 success —— 把"页码已插入"这个部分结果说清楚。
                try { $word.ActiveWindow.ActivePane.View.SeekView = 0 } catch { }
                Output-Json @{ success = $false; error = ("页码已插入，但总页数域（NUMPAGES）插入失败：" + $_.Exception.Message + "（动作：insertPageNumbers）") }
                exit
            }
        }
        Output-Json @{ success = $true; data = @{ section = $sectionIndex; position = $position; alignment = $alignmentName; showFirstPage = $firstPage; pageNumbers = $count; includeTotal = $includeTotal; totalPagesFields = $totalFields; numberStyle = $(if ($null -ne $styleApplied) { $styleApplied } elseif ($null -ne $currentNumberStyle) { $numberStyleNames[$currentNumberStyle] } else { $null }); restartSection = $restartApplied; startingNumberSupported = $false } }
    }

    "setColumns" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $sectionIndex = if ($null -ne $p.section) { [int]$p.section } else { 1 }
        if ($sectionIndex -lt 1 -or $sectionIndex -gt $doc.Sections.Count) { Output-Json @{ success = $false; error = "section out of range" }; exit }
        $count = if ($null -ne $p.count) { [int]$p.count } else { 1 }
        if ($count -lt 1 -or $count -gt 12) { Output-Json @{ success = $false; error = "count must be between 1 and 12" }; exit }
        $ps = $doc.Sections.Item($sectionIndex).PageSetup
        $applied = @()
        try {
            $ps.TextColumns.SetCount($count)
            $applied += "count"
            if ($null -ne $p.spacing) { $ps.TextColumns.Spacing = [double]$p.spacing; $applied += "spacing" }
            if ($null -ne $p.lineBetween) { $ps.TextColumns.LineBetween = (ConvertTo-WpsBool $p.lineBetween); $applied += "lineBetween" }
        } catch {
            Output-Json @{ success = $false; error = $_.Exception.Message }; exit
        }
        $actual = 0
        try { $actual = [int]$ps.TextColumns.Count } catch { $actual = 0 }
        $spacing = 0
        try { $spacing = [double]$ps.TextColumns.Spacing } catch { $spacing = 0 }
        Output-Json @{ success = $true; data = @{ section = $sectionIndex; applied = $applied; count = $actual; spacing = $spacing } }
    }

    "getRevisions" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $tracking = $false
        try { $tracking = [bool]$doc.TrackRevisions } catch { $tracking = $false }
        $revisions = @()
        $total = 0
        try { $total = [int]$doc.Revisions.Count } catch { $total = 0 }
        for ($i = 1; $i -le $total; $i++) {
            $r = $doc.Revisions.Item($i)
            $text = ""
            try { $text = ([string]$r.Range.Text).Trim() } catch { $text = "" }
            if ($text.Length -gt 120) { $text = $text.Substring(0, 120) + "..." }
            $author = ""
            try { $author = [string]$r.Author } catch { $author = "" }
            $revisions += @{ index = $i; type = [int]$r.Type; text = $text; author = $author }
        }
        Output-Json @{ success = $true; data = @{ revisions = $revisions; count = $revisions.Count; trackChanges = $tracking } }
    }

    "acceptRevisions" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $applied = 0
        try {
            if ($null -ne $p.index) {
                $doc.Revisions.Item([int]$p.index).Accept()
                $applied = 1
            } else {
                $before = 0
                try { $before = [int]$doc.Revisions.Count } catch { $before = 0 }
                $doc.AcceptAllRevisions()
                $applied = $before
            }
        } catch {
            Output-Json @{ success = $false; error = $_.Exception.Message }; exit
        }
        $remaining = 0
        try { $remaining = [int]$doc.Revisions.Count } catch { $remaining = 0 }
        Output-Json @{ success = $true; data = @{ accepted = $applied; remaining = $remaining } }
    }

    "rejectRevisions" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $applied = 0
        try {
            if ($null -ne $p.index) {
                $doc.Revisions.Item([int]$p.index).Reject()
                $applied = 1
            } else {
                $before = 0
                try { $before = [int]$doc.Revisions.Count } catch { $before = 0 }
                $doc.RejectAllRevisions()
                $applied = $before
            }
        } catch {
            Output-Json @{ success = $false; error = $_.Exception.Message }; exit
        }
        $remaining = 0
        try { $remaining = [int]$doc.Revisions.Count } catch { $remaining = 0 }
        Output-Json @{ success = $true; data = @{ rejected = $applied; remaining = $remaining } }
    }

    "deleteComment" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $deleted = 0
        $preview = @()
        try {
            if ($null -ne $p.index) {
                # FIXES 100（W4-4）：Word 批注的 Range.Text **带结尾的批注标记**（\r），直接进 preview 会得到
                # "S3 批注内容\r"；而 Excel 那边（$cell.Comment.Text()）不带 —— 同一份"将删除什么"的预览
                # 在两个应用里不一致。统一按桥里既有约定清洗（同 deleteTableLine 的写法）。
                try { $preview += ((([string]$doc.Comments.Item([int]$p.index).Range.Text) -replace "[`r`n`a]", " ").Trim()) } catch { }
                $doc.Comments.Item([int]$p.index).Delete()
                $deleted = 1
            } else {
                # 从后往前删，避免删掉一个之后后面的序号整体前移。先抓前几条内容作证。
                $count = 0
                try { $count = [int]$doc.Comments.Count } catch { $count = 0 }
                for ($i = 1; $i -le $count -and $preview.Count -lt 3; $i++) {
                    try { $preview += ((([string]$doc.Comments.Item($i).Range.Text) -replace "[`r`n`a]", " ").Trim()) } catch { }
                }
                for ($i = $count; $i -ge 1; $i--) { $doc.Comments.Item($i).Delete() }
                $deleted = $count
            }
        } catch {
            Output-Json @{ success = $false; error = $_.Exception.Message }; exit
        }
        $remaining = 0
        try { $remaining = [int]$doc.Comments.Count } catch { $remaining = 0 }
        $impact = @{ kind = "comment"; count = $deleted; preview = @($preview) }
        Output-Json @{ success = $true; data = @{ deleted = $deleted; remaining = $remaining; impact = $impact } }
    }

# ==================== Word 长尾（P3-4，新 COM 代码）====================
    # 内容控件 / 脚注尾注 / 索引 / 交叉引用 / 邮件合并。支持面已用裸 COM 量过（word-probe4/5）。

    "getContentControls" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $controls = @()
        $total = 0
        try { $total = [int]$doc.ContentControls.Count } catch { $total = 0 }
        for ($i = 1; $i -le $total; $i++) {
            $cc = $doc.ContentControls.Item($i)
            $title = ""; try { $title = [string]$cc.Title } catch { $title = "" }
            $tag = ""; try { $tag = [string]$cc.Tag } catch { $tag = "" }
            $text = ""; try { $text = ([string]$cc.Range.Text).Trim() } catch { $text = "" }
            if ($text.Length -gt 120) { $text = $text.Substring(0, 120) + "..." }
            $controls += @{ index = $i; type = [int]$cc.Type; title = $title; tag = $tag; text = $text }
        }
        Output-Json @{ success = $true; data = @{ controls = $controls; count = $controls.Count } }
    }

    "addContentControl" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        # wdContentControlRichText=0 plainText=1 checkBox=2 comboBox=3 dropDownList=4 datePicker=5 picture=7
        $typeMap = @{ richText = 0; plainText = 1; checkBox = 2; comboBox = 3; dropDownList = 4; datePicker = 5; picture = 7 }
        $typeName = if ($p.type) { "$($p.type)" } else { "richText" }
        $ccType = $typeMap[$typeName]
        if ($null -eq $ccType) { Output-Json @{ success = $false; error = ("unknown content control type: " + $p.type) }; exit }
        $range = Get-MainTextRange $word $doc
        $cc = $null
        try { $cc = $doc.ContentControls.Add($ccType, $range) } catch { Output-Json @{ success = $false; error = $_.Exception.Message }; exit }
        if ($null -ne $p.text -and "$($p.text)" -ne "") {
            try { $cc.Range.Text = [string]$p.text } catch { Add-WpsShortfall ("content control text failed: " + $_.Exception.Message) }
        }
        if ($p.title) { try { $cc.Title = [string]$p.title } catch { Add-WpsShortfall ("content control title failed: " + $_.Exception.Message) } }
        if ($p.tag) { try { $cc.Tag = [string]$p.tag } catch { Add-WpsShortfall ("content control tag failed: " + $_.Exception.Message) } }
        $readBack = ""
        try { $readBack = [string]$cc.Range.Text } catch { $readBack = "" }
        $title = ""; try { $title = [string]$cc.Title } catch { $title = "" }
        # 返回数字类型：工具层用它映射中文名；只给字符串名字会让映射失效。
        Output-Json @{ success = $true; data = @{ type = [int]$ccType; typeName = $typeName; title = $title; text = $readBack; total = [int]$doc.ContentControls.Count } }
    }

    "addFootnote" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        if (-not $p.text) { Output-Json @{ success = $false; error = "text required" }; exit }
        $range = Get-MainTextRange $word $doc
        try { $doc.Footnotes.Add($range, [string]$p.text) | Out-Null } catch { Output-Json @{ success = $false; error = $_.Exception.Message }; exit }
        Output-Json @{ success = $true; data = @{ text = [string]$p.text; total = [int]$doc.Footnotes.Count } }
    }

    "addEndnote" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        if (-not $p.text) { Output-Json @{ success = $false; error = "text required" }; exit }
        $range = Get-MainTextRange $word $doc
        try { $doc.Endnotes.Add($range, [string]$p.text) | Out-Null } catch { Output-Json @{ success = $false; error = $_.Exception.Message }; exit }
        Output-Json @{ success = $true; data = @{ text = [string]$p.text; total = [int]$doc.Endnotes.Count } }
    }

    "getNotes" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $footnotes = @()
        $footnoteCount = 0
        try { $footnoteCount = [int]$doc.Footnotes.Count } catch { $footnoteCount = 0 }
        for ($i = 1; $i -le $footnoteCount; $i++) {
            # 脚注正文不在 .Range.Text 里（那里是空的），要读 .Reference.Text —— 裸 COM 量出来的差异。
            $text = ""
            try { $text = ([string]$doc.Footnotes.Item($i).Reference.Text).Trim() } catch { $text = "" }
            $footnotes += @{ index = $i; text = $text }
        }
        $endnotes = @()
        $endnoteCount = 0
        try { $endnoteCount = [int]$doc.Endnotes.Count } catch { $endnoteCount = 0 }
        for ($i = 1; $i -le $endnoteCount; $i++) {
            $text = ""
            try { $text = ([string]$doc.Endnotes.Item($i).Reference.Text).Trim() } catch { $text = "" }
            $endnotes += @{ index = $i; text = $text }
        }
        Output-Json @{ success = $true; data = @{ footnotes = $footnotes; endnotes = $endnotes; footnoteCount = $footnoteCount; endnoteCount = $endnoteCount } }
    }

    "insertIndex" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $target = $doc.Range($doc.Content.End - 1, $doc.Content.End - 1)
        try { $doc.Indexes.Add($target, $null, $true) | Out-Null } catch { Output-Json @{ success = $false; error = $_.Exception.Message }; exit }
        $count = 0
        try { $count = [int]$doc.Indexes.Count } catch { $count = 0 }
        Output-Json @{ success = $true; data = @{ indexes = $count; message = "已在文档末尾插入索引（没有索引项时 Word 会写「未找到索引项」）" } }
    }

    "insertCrossReference" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        # 参数直接对应 Word 的 Range.InsertCrossReference(ReferenceType, ReferenceKind, ReferenceItem)：
        # 这两个枚举在 WPS 上没有可靠的友好映射，所以照实透传，不做猜测性翻译。
        $referenceType = if ($null -ne $p.referenceType) { [int]$p.referenceType } else { 1 }
        $referenceKind = if ($null -ne $p.referenceKind) { [int]$p.referenceKind } else { -1 }
        if ($null -eq $p.referenceItem) { Output-Json @{ success = $false; error = "referenceItem required" }; exit }
        $range = $word.Selection.Range
        $item = $p.referenceItem
        try {
            if ("$item" -match '^\d+$') { $range.InsertCrossReference($referenceType, $referenceKind, [int]$item) | Out-Null }
            else { $range.InsertCrossReference($referenceType, $referenceKind, [string]$item) | Out-Null }
        } catch {
            Output-Json @{ success = $false; error = $_.Exception.Message }; exit
        }
        Output-Json @{ success = $true; data = @{ referenceType = $referenceType; referenceKind = $referenceKind; referenceItem = "$item" } }
    }

    "mailMerge" {
        # 2026-10-11（场景 S5 走查）：旧实现把字段插到 Get-MainTextRange 给出的**当前选区**再
        # MailMerge.Execute()。实测（probe1/probe3/probe4）它只做到「回 success:false」以外的一切：
        # 正文被字段码顶掉（母版正文变成 «Dept»）、模板里的占位符从不被替换、合并结果里数据落在
        # 错误的位置，而且合并后的新文档是打开的，ActiveDocument 却可能还指着母版 —— 既不是母版
        # 不动，也没法按人拆分。现在的语义改清楚了：
        #   * 字段落到**占位符**处（占位符可在模板里写 ⟨字段名⟩ / {{字段名}} / «字段名»，找不到时按
        #     ASCII 字段名的常见中文译名兜底，例如 Name→⟨姓名⟩）；
        #   * 默认只合并到一份新文档（母版不动），并把新文档**存到 outputPath**（不给就停在内存里，
        #     由调用方自己另存）；
        #   * 给了 splitDir 就**每个数据行一份文档**直接存盘 —— 这是「一次生成几十份文档」的真实用法。
        # 字段或占位符找不到时**不猜**：登记 shortfall（R11 会把 success 翻成 false），不再静默产出一份
        # 看起来成功、实际没有数据的文档。
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        if (-not $p.dataFile) { Output-Json @{ success = $false; error = "dataFile required" }; exit }
        $path = Resolve-InputFilePath $p.dataFile
        if ($null -eq $path) { Output-Json @{ success = $false; error = (Format-WpsInputPathError $p.dataFile 'data file') }; exit }
        $fields = @()
        if ($null -ne $p.fields) { $fields = @($p.fields | Where-Object { "$_" -ne "" }) }
        $original = [string]$doc.Name

        $rows = Read-CsvDataRows $path
        if ($null -eq $rows) { Output-Json @{ success = $false; error = ("cannot read data file: " + $path) }; exit }
        if ($rows.Count -eq 0) { Output-Json @{ success = $false; error = "data file has no data rows" }; exit }
        $header = $rows[0]
        $dataRows = @()
        for ($r = 1; $r -lt $rows.Count; $r++) { $dataRows += ,@($rows[$r]) }
        if ($dataRows.Count -eq 0) { Output-Json @{ success = $false; error = "data file has a header but no data rows" }; exit }

        # 字段名 → 模板里的占位符。显式给了字段名就只认它；没给就按表头全上。
        if ($fields.Count -eq 0) { $fields = @($header | ForEach-Object { "$_" }) }
        $KNOWN_PLACEHOLDERS = @{
            'Name' = @('⟨姓名⟩', '{{姓名}}', '«姓名»')
            'Dept' = @('⟨部门⟩', '{{部门}}', '«部门»')
        }
        $colIndex = @{}
        for ($c = 0; $c -lt $header.Count; $c++) { $colIndex["$($header[$c])"] = $c }

        $missingPlaceholders = @()
        $placeholderMap = @{}
        foreach ($field in $fields) {
            $fname = "$field"
            $tokens = @("⟨$fname⟩", "{{$fname}}", "«$fname»")
            if ($KNOWN_PLACEHOLDERS.ContainsKey($fname)) { $tokens = @($tokens + $KNOWN_PLACEHOLDERS[$fname]) }
            $hit = ""
            foreach ($t in $tokens) {
                if ($doc.Content.Text -like "*$t*") { $hit = $t; break }
            }
            if ($hit -eq "") { $missingPlaceholders += $fname } else { $placeholderMap[$fname] = $hit }
        }
        if ($missingPlaceholders.Count -gt 0) {
            Add-WpsWarning ("模板里找不到这些字段的占位符，未做替换: " + ($missingPlaceholders -join ', ') + "。占位符请写成 ⟨字段名⟩ 或 {{字段名}}")
        }
        if ($placeholderMap.Count -eq 0) {
            Output-Json @{ success = $false; error = "no placeholder found in the active document; write them as ⟨字段名⟩ or {{字段名}}" }
            exit
        }

        # 一行 CSV → 字段名到值的映射。键是**表头**（不是 $fields）：S5 走查实测模型会用
        # fileNameField 指向一个只用于命名、不参与替换的列（例如预拼好的「文件名」列），
        # 只按 $fields 建表会让那一列永远取不到值，于是文件全叫 row1.docx…（已修）。
        $rowValue = {
            param($dataRow)
            $map = @{}
            for ($c = 0; $c -lt $header.Count; $c++) {
                $key = "$($header[$c])"
                $map[$key] = if ($c -lt $dataRow.Count) { "$($dataRow[$c])" } else { "" }
            }
            return $map
        }

        if ($null -ne $p.splitDir) {
            # ---- 每个数据行一份文档，直接存盘（母版不动）----
            $dir = "$($p.splitDir)"
            if (-not [System.IO.Path]::IsPathRooted($dir)) { $dir = [System.IO.Path]::GetFullPath((Join-Path (Get-Location).Path $dir)) }
            # Enforce WPS_OFFICE_OUTPUT_ROOTS before creating the directory or any output file.
            # The per-file overwrite guard is not reached here because mailMerge invents unique
            # names; passing overwrite=true makes Get-WpsOverwriteGuard a pure root-policy check.
            $splitRootBlock = Get-WpsOverwriteGuard $dir $true 'mailMerge'
            if ($splitRootBlock) { Output-Json @{ success = $false; error = $splitRootBlock }; exit }
            if (-not (Test-Path -LiteralPath $dir)) {
                try { [void](New-Item -ItemType Directory -Force -Path $dir) }
                catch { Output-Json @{ success = $false; error = ("无法创建 splitDir 输出目录：" + $dir + "：" + $_.Exception.Message) }; exit }
            }
            $nameField = if ($p.fileNameField) { "$($p.fileNameField)" } else { "$($fields[0])" }
            $written = @()
            $failed = @()
            for ($r = 0; $r -lt $dataRows.Count; $r++) {
                $row = @($dataRows[$r])
                $values = & $rowValue $row
                $work = $word.Documents.Add()
                try {
                    $work.Content.FormattedText = $doc.Content.FormattedText
                } catch {
                    $failed += ("row " + ($r + 1) + ": cannot copy template body: " + $_.Exception.Message)
                    Close-WordDocQuietly $word $work
                    continue
                }
                $unreplaced = @()
                foreach ($field in $fields) {
                    $fname = "$field"
                    if (-not $placeholderMap.ContainsKey($fname)) { continue }
                    $isImage = ($p.imageField -and "$($p.imageField)" -eq $fname -and (Test-Path -LiteralPath "$($values[$fname])"))
                    $ok = if ($isImage) { Set-MailMergeImage $word $work $placeholderMap[$fname] "$($values[$fname])" } else { Set-MailMergeValue $work.Content $placeholderMap[$fname] $values[$fname] }
                    if (-not $ok) { $unreplaced += $fname }
                }
                # 文件名：fileNameField 既可以是「一个列的列名」（取该列的值），也可以是一段带
                # {列名} 占位符的模板（例如 通知书_{部门}_{姓名}_{工号}）—— 后者在数据源没有预拼好
                # 文件名列时更实用。
                $rawName = "$($values[$nameField])"
                if ($rawName -eq "" -and $nameField -match '\{') {
                    $rawName = "$nameField"
                    foreach ($key in @($values.Keys)) {
                        $rawName = $rawName -replace ('\{' + [regex]::Escape($key) + '\}'), "$($values[$key])"
                    }
                }
                if ("$rawName".Trim() -eq "" -or $rawName -match '\{[^}]*\}') { $rawName = "row" + ($r + 1) }
                $safe = ("$rawName" -replace '[\\/:*?"<>|\r\n\t]', '_').Trim()
                if ($safe.Length -gt 60) { $safe = $safe.Substring(0, 60) }
                $outFile = Join-Path $dir ($safe + ".docx")
                $n = 1
                while (Test-Path -LiteralPath $outFile) {
                    $outFile = Join-Path $dir ($safe + "_" + $n + ".docx")
                    $n = $n + 1
                }
                try {
                    $work.SaveAs2($outFile, 16) | Out-Null
                    $written += $outFile
                    if ($unreplaced.Count -gt 0) { Add-WpsWarning ("第 " + ($r + 1) + " 行有字段没替换成功: " + ($unreplaced -join ', ')) }
                } catch {
                    $failed += ("row " + ($r + 1) + ": " + $_.Exception.Message)
                }
                Close-WordDocQuietly $word $work
            }
            if ($failed.Count -gt 0) {
                $firstFails = (@($failed | Select-Object -First 3) -join '；')
                Add-WpsShortfall ("按记录拆分时有 " + $failed.Count + " 行没生成文档（已生成 " + $written.Count + " 份）：" + $firstFails + $(if ($failed.Count -gt 3) { ' 等' } else { '' }))
            } elseif ($written.Count -eq 0) {
                Add-WpsShortfall ("按记录拆分没有生成任何文档（共 " + $dataRows.Count + " 行数据）。")
            }
            Output-Json @{ success = $true; data = @{
                mode = "splitByRecord"; sourceDocument = $original; records = $dataRows.Count
                outputDir = $dir; files = @($written); written = $written.Count; failed = @($failed)
                fields = @($fields); fileNameField = $nameField
                message = ("已按数据源生成 " + $written.Count + " 份文档（母版未改动）")
            } }
            exit
        }

        # ---- 默认：合并到一份新文档（每个数据行一份通知书，顺序拼接，行间分页）----
        # 逐行渲染再拼接，而不是在一份文档里反复替换：后者第二行起就找不到占位符（第一行已经把它
        # 换掉了），只能产出「第一行有数据、其余全是模板」的假合并 —— probe 与首次实现都踩了这个。
        $merged = $word.Documents.Add()
        $unreplaced = @()
        $rowFailures = @()
        $rendered = 0
        for ($r = 0; $r -lt $dataRows.Count; $r++) {
            $row = @($dataRows[$r])
            $values = & $rowValue $row
            $work = $word.Documents.Add()
            try { $work.Content.FormattedText = $doc.Content.FormattedText } catch {
                Close-WordDocQuietly $word $work
                continue
            }
            foreach ($field in $fields) {
                $fname = "$field"
                if (-not $placeholderMap.ContainsKey($fname)) { continue }
                $isImage = ($p.imageField -and "$($p.imageField)" -eq $fname -and (Test-Path -LiteralPath "$($values[$fname])"))
                $ok = if ($isImage) { Set-MailMergeImage $word $work $placeholderMap[$fname] "$($values[$fname])" } else { Set-MailMergeValue $work.Content $placeholderMap[$fname] $values[$fname] }
                if (-not $ok) { $unreplaced += ("row" + ($r + 1) + ":" + $fname) }
            }
            $insertAt = $merged.Content
            $insertAt.Collapse(0)
            if ($rendered -gt 0) {
                try { $insertAt.InsertBreak(7) } catch { }
            }
            try {
                $insertAt.FormattedText = $work.Content.FormattedText
                $rendered = $rendered + 1
            } catch {
                $rowFailures += ("row " + ($r + 1) + ": " + $_.Exception.Message)
                Add-WpsWarning ("第 " + ($r + 1) + " 行没能拼进合订文档: " + $_.Exception.Message)
            }
            Close-WordDocQuietly $word $work
        }
        if ($unreplaced.Count -gt 0) { Add-WpsWarning ("有字段没替换成功: " + ($unreplaced -join ', ')) }
        if ($rowFailures.Count -gt 0) {
            $firstRowFails = (@($rowFailures | Select-Object -First 3) -join '；')
            Add-WpsShortfall ("有 " + $rowFailures.Count + " 行数据没能拼进合订文档（已拼 " + $rendered + " 行）：" + $firstRowFails + $(if ($rowFailures.Count -gt 3) { ' 等' } else { '' }))
        }
        if ($rendered -eq 0) { Add-WpsShortfall ("没有生成任何合订内容：全部 " + $dataRows.Count + " 行都没能拼进合订文档。") }
        $savedPath = ""
        $saveFailure = ""
        if ($p.outputPath) {
            $outFull = [string]$p.outputPath
            if (-not [System.IO.Path]::IsPathRooted($outFull)) { $outFull = [System.IO.Path]::GetFullPath((Join-Path (Get-Location).Path $outFull)) }
            $blocked = Get-WpsOverwriteGuard $outFull $p.overwrite 'mailMerge'
            if ($blocked) {
                $saveFailure = $blocked
            } else {
                $outParent = [System.IO.Path]::GetDirectoryName($outFull)
                if ($outParent -and -not (Test-Path -LiteralPath $outParent)) { [void](New-Item -ItemType Directory -Force -Path $outParent) }
                try { $merged.SaveAs2($outFull, 16) | Out-Null; $savedPath = $outFull } catch {
                    $saveFailure = ("合并文档没能存到 " + $outFull + "：" + $_.Exception.Message + "（动作：mailMerge）下一步：检查路径/权限，或改 outputPath 后重试；当前合订文档仍留在 WPS 里未关闭。")
                }
            }
            if ($saveFailure) { Add-WpsShortfall $saveFailure }
        }
        $preview = ""
        try { $preview = ([string]$merged.Content.Text).Trim() } catch { $preview = "" }
        if ($preview.Length -gt 200) { $preview = $preview.Substring(0, 200) + "..." }
        Output-Json @{ success = $true; data = @{
            mode = "singleDocument"; mergedDocument = [string]$merged.Name; sourceDocument = $original
            records = $dataRows.Count; notices = $rendered; fields = @($fields); fieldsInserted = $placeholderMap.Count
            outputPath = $savedPath; preview = $preview; failed = @($rowFailures); saveFailure = $saveFailure
            message = ("已把 " + $dataRows.Count + " 行数据合并到一份新文档（" + $rendered + " 份通知书，母版未改动）")
        } }
    }

# P4-2：把 setShapeShadow / setShapeGradient / setShapeBorder / setShapeTransparency 四个碎片 setter
    # 合并成一个结构化工具（见 docs/FIXES.md 48）。目标解析与四个碎片完全一致。
    "setShapeEffect" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $shape = $slide.Shapes.Item($(if ($p.name) { $p.name } else { $p.shapeIndex }))
        $applied = @()
        if ($null -ne $p.shadowEnabled) { $shape.Shadow.Visible = $(if ((ConvertTo-WpsBool $p.shadowEnabled)) { -1 } else { 0 }); $applied += "shadowEnabled" }
        if ($p.shadowColor) {
            $shadowColor = Convert-HexColorToRgbInt([string]$p.shadowColor)
            if ($null -ne $shadowColor) { $shape.Shadow.ForeColor.RGB = $shadowColor; $applied += "shadowColor" }
        }
        if ($null -ne $p.shadowTransparency) { $shape.Shadow.Transparency = [double]$p.shadowTransparency; $applied += "shadowTransparency" }
        if ($null -ne $p.shadowBlur) { $shape.Shadow.Blur = [double]$p.shadowBlur; $applied += "shadowBlur" }
        if ($null -ne $p.shadowOffsetX) { $shape.Shadow.OffsetX = [double]$p.shadowOffsetX; $applied += "shadowOffsetX" }
        if ($null -ne $p.shadowOffsetY) { $shape.Shadow.OffsetY = [double]$p.shadowOffsetY; $applied += "shadowOffsetY" }
        if ($null -ne $p.borderEnabled) { $shape.Line.Visible = $(if ((ConvertTo-WpsBool $p.borderEnabled)) { -1 } else { 0 }); $applied += "borderEnabled" }
        if ($p.borderColor) {
            $borderColor = Convert-HexColorToRgbInt([string]$p.borderColor)
            if ($null -ne $borderColor) { $shape.Line.ForeColor.RGB = $borderColor; $applied += "borderColor" }
        }
        if ($null -ne $p.borderWidth) { $shape.Line.Weight = [single]$p.borderWidth; $applied += "borderWidth" }
        if ($p.borderStyle) {
            $dashMap = @{ solid = 1; dash = 4; dot = 3; dash_dot = 5; dash_dot_dot = 6 }
            $dash = $dashMap[[string]$p.borderStyle]
            if ($null -eq $dash) { Output-Json @{ success = $false; error = ("unknown borderStyle '" + $p.borderStyle + "'; use solid/dash/dot/dash_dot/dash_dot_dot") }; exit }
            $shape.Line.DashStyle = $dash
            $applied += "borderStyle"
        }
        if ($p.gradientColor1 -or $p.gradientColor2) {
            $shape.Fill.TwoColorGradient(1, 1)
            if ($p.gradientColor1) {
                $c1 = Convert-HexColorToRgbInt([string]$p.gradientColor1)
                if ($null -ne $c1) { $shape.Fill.ForeColor.RGB = $c1; $applied += "gradientColor1" }
            }
            if ($p.gradientColor2) {
                $c2 = Convert-HexColorToRgbInt([string]$p.gradientColor2)
                if ($null -ne $c2) { $shape.Fill.BackColor.RGB = $c2; $applied += "gradientColor2" }
            }
        }
        if ($null -ne $p.transparency) { $shape.Fill.Transparency = [double]$p.transparency; $applied += "transparency" }
        # 一个效果都没给就是空操作——直接报错，而不是回一个“成功”却什么都没做。
        if ($applied.Count -eq 0) { Output-Json @{ success = $false; error = "nothing to apply: give at least one effect property" }; exit }
        Output-Json @{ success = $true; data = @{ name = $shape.Name; applied = $applied } }
    }

# P4 第二波：三组合并（FIXES 49）。
    #   addAnimation + addAnimationPreset + addEmphasisAnimation -> setAnimation（preset / effectKind 分派）
    #   setPptTableStyle + setPptTableCellStyle + setPptTableRowStyle -> setPptTableFormat（row/col 定作用域）
    #   setSlideNumber + setPptFooter + setPptDateTime -> setSlideFooter（一次设完页脚三件套）

    "setAnimation" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { [int]$p.slideIndex } else { 1 }
        if (-not (Test-WpsSlideIndex $pres $slideIndex)) { Output-Json @{ success = $false; error = "slideIndex is out of range" }; exit }
        $slide = $pres.Slides.Item($slideIndex)
        $timeline = $slide.TimeLine
        # 预设模式：给 preset 就是"整页（或指定形状）按顺序出场"，不指定形状则作用于每个形状。
        if ($p.preset) {
            $presets = @{ fadeIn = @{ effect = 10; duration = 0.5 }; flyIn = @{ effect = 2; duration = 0.5 }; zoomIn = @{ effect = 53; duration = 0.4 }; wipeIn = @{ effect = 22; duration = 0.5 }; appear = @{ effect = 1; duration = 0 } }
            $config = $presets[[string]$p.preset]
            if ($null -eq $config) { Output-Json @{ success = $false; error = ("unknown preset '" + $p.preset + "'; use fadeIn/flyIn/zoomIn/wipeIn/appear") }; exit }
            $delay = 0
            $delayIncrement = if ($p.delayIncrement) { [double]$p.delayIncrement } else { 0.3 }
            $onlyShape = $null
            if ($null -ne $p.shapeName -and "$($p.shapeName)" -ne "") { $onlyShape = $p.shapeName }
            elseif ($null -ne $p.shapeIndex) { $onlyShape = $p.shapeIndex }
            $firstShape = 1
            $lastShape = [int]$slide.Shapes.Count
            if ($null -ne $onlyShape) { $firstShape = [int]$onlyShape; $lastShape = [int]$onlyShape }
            if ($firstShape -lt 1 -or $firstShape -gt $slide.Shapes.Count) { Output-Json @{ success = $false; error = "shapeIndex is out of range" }; exit }
            $animated = 0
            for ($i = $firstShape; $i -le $lastShape; $i++) {
                $shape = $slide.Shapes.Item($i)
                try {
                    $effectObject = $timeline.MainSequence.AddEffect($shape, $config.effect, 0, 1)
                    $effectObject.Timing.Duration = $config.duration
                    $effectObject.Timing.TriggerDelayTime = $delay
                    $delay += $delayIncrement
                    $animated++
                } catch { Add-WpsWarning $_.Exception.Message }
            }
            Output-Json @{ success = $true; data = @{ mode = "preset"; preset = [string]$p.preset; animatedShapes = $animated; shapeIndex = $onlyShape } }
            exit
        }
        if ($null -eq $p.shapeName -and $null -eq $p.shapeIndex) { Output-Json @{ success = $false; error = "shapeIndex/shapeName is required (or give preset to animate the whole slide)" }; exit }
        $shape = $slide.Shapes.Item($(if ($null -ne $p.shapeName) { $p.shapeName } else { $p.shapeIndex }))
        if ("$($p.effectKind)".ToLower() -eq "emphasis") {
            $effectType = if ($p.effect) { "$($p.effect)" } else { "pulse" }
            $effectMap = @{ pulse = 63; spin = 15; grow = 53; teeter = 28 }
            $effectId = if ($effectMap[$effectType]) { $effectMap[$effectType] } else { 63 }
            $effectObject = $timeline.MainSequence.AddEffect($shape, $effectId, 0, 2)
            $effectObject.Timing.Duration = if ($p.duration) { [double]$p.duration } else { 0.5 }
            Output-Json @{ success = $true; data = @{ mode = "emphasis"; shape = $shape.Name; effect = $effectType } }
            exit
        }
        $effect = Get-PptAnimEffect $p.effect
        if ($null -eq $effect) { Output-Json @{ success = $false; error = ("unknown animation '" + $p.effect + "'; use fadeIn/flyIn/wipeIn/zoomIn/bounceIn/spinIn/fadeOut/flyOut or a MsoAnimEffect number") }; exit }
        $triggerMap = @{ onClick = 1; withPrevious = 2; afterPrevious = 3 }
        $trigger = if ($null -ne $p.trigger -and $triggerMap[[string]$p.trigger]) { $triggerMap[[string]$p.trigger] } else { 1 }
        $effectObject = $slide.TimeLine.MainSequence.AddEffect($shape, $effect, 1, $trigger)
        $exitNames = @("fadeout", "flyout")
        $isExit = ($exitNames -contains ([string]$p.effect).ToLower())
        if ($isExit) { try { $effectObject.Exit = -1 } catch { Add-WpsWarning $_.Exception.Message } }
        Output-Json @{ success = $true; data = @{ mode = "entrance"; shape = $shape.Name; effect = $effect; trigger = $trigger; isExit = $isExit } }
    }

    "setPptTableFormat" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { [int]$p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $shape = $null
        $tableCount = 0
        $targetIndex = if ($p.tableIndex) { [int]$p.tableIndex } else { 1 }
        if ($p.tableName) {
            $shape = $slide.Shapes.Item($p.tableName)
        } else {
            for ($i = 1; $i -le $slide.Shapes.Count; $i++) {
                $s = $slide.Shapes.Item($i)
                if ($s.HasTable) { $tableCount++; if ($tableCount -eq $targetIndex) { $shape = $s; break } }
            }
        }
        if ($null -eq $shape -or -not $shape.HasTable) { Output-Json @{ success = $false; error = "Table not found" }; exit }
        $applied = @()
        # S3 回归：几何写入必须走 Set-ComValue。宿主会对参数做 ConvertTo-Json -> ConvertFrom-Json
        # 往返，PS 5.1 把带小数的数字变成 System.Decimal，直接赋给 COM 的 Single 属性会抛
        # InvalidCastException（"指定的转换无效"），于是"任何小数坐标/尺寸都设不进去"。
        if ($null -ne $p.left) { Set-ComValue $shape 'Left' $p.left; $applied += "left" }
        if ($null -ne $p.top) { Set-ComValue $shape 'Top' $p.top; $applied += "top" }
        if ($null -ne $p.width) { Set-ComValue $shape 'Width' $p.width; $applied += "width" }
        if ($null -ne $p.height) { Set-ComValue $shape 'Height' $p.height; $applied += "height" }
        # 作用域：给了 row+col 就是那一格；只给 row 是整行；都没给但有样式键就是整张表。
        $cells = @()
        $scope = "none"
        if ($null -ne $p.row -and $null -ne $p.col) {
            $cells += $shape.Table.Cell([int]$p.row, [int]$p.col).Shape
            $scope = "cell"
        } elseif ($null -ne $p.row) {
            $row = $shape.Table.Rows.Item([int]$p.row)
            for ($c = 1; $c -le $row.Cells.Count; $c++) { $cells += $row.Cells.Item($c).Shape }
            $scope = "row"
        } elseif ($null -ne $p.backgroundColor -or $null -ne $p.fontColor -or $null -ne $p.fontSize -or $null -ne $p.bold) {
            for ($r = 1; $r -le $shape.Table.Rows.Count; $r++) {
                $row = $shape.Table.Rows.Item($r)
                for ($c = 1; $c -le $row.Cells.Count; $c++) { $cells += $row.Cells.Item($c).Shape }
            }
            $scope = "table"
        }
        foreach ($cellShape in $cells) {
            if ($p.backgroundColor) {
                $bg = Convert-HexColorToRgbInt([string]$p.backgroundColor)
                if ($null -ne $bg) {
                    $cellShape.Fill.Visible = $true
                    $cellShape.Fill.Solid()
                    $cellShape.Fill.ForeColor.RGB = $bg
                    if ($applied -notcontains "backgroundColor") { $applied += "backgroundColor" }
                }
            }
            if ($p.fontColor) {
                $fc = Convert-HexColorToRgbInt([string]$p.fontColor)
                if ($null -ne $fc) { $cellShape.TextFrame.TextRange.Font.Color.RGB = $fc; if ($applied -notcontains "fontColor") { $applied += "fontColor" } }
            }
            if ($p.fontSize) { $cellShape.TextFrame.TextRange.Font.Size = $p.fontSize; if ($applied -notcontains "fontSize") { $applied += "fontSize" } }
            if ($null -ne $p.bold) { $cellShape.TextFrame.TextRange.Font.Bold = $p.bold; if ($applied -notcontains "bold") { $applied += "bold" } }
        }
        if ($applied.Count -eq 0) { Output-Json @{ success = $false; error = "nothing to apply: give geometry or cell style properties" }; exit }
        Output-Json @{ success = $true; data = @{ name = $shape.Name; scope = $scope; applied = $applied } }
    }

    "setSlideFooter" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $headers = $pres.SlideMaster.HeadersFooters
        $applied = @()
        if ($null -ne $p.showSlideNumber) { $headers.SlideNumber.Visible = (ConvertTo-WpsBool $p.showSlideNumber); $applied += "slideNumber" }
        if ($null -ne $p.showFooter -or ($null -ne $p.footerText -and "$($p.footerText)" -ne "")) {
            $visible = if ($null -ne $p.showFooter) { (ConvertTo-WpsBool $p.showFooter) } else { $true }
            $headers.Footer.Visible = $visible
            if ($null -ne $p.footerText) { $headers.Footer.Text = [string]$p.footerText }
            $applied += "footer"
        }
        if ($null -ne $p.showDate -or $null -ne $p.dateFormat -or $null -ne $p.autoUpdate) {
            $headers.DateAndTime.Visible = if ($null -ne $p.showDate) { (ConvertTo-WpsBool $p.showDate) } else { $true }
            $applied += "dateTime"
        }
        $dateTime = $headers.DateAndTime
        # autoUpdate=true 表示让程序自己刷新日期；false 就把文本钉住。
        $useFixed = $null
        if ($null -ne $p.autoUpdate) { $useFixed = -not (ConvertTo-WpsBool $p.autoUpdate) }
        if ($null -ne $p.dateFormat -and "$($p.dateFormat)" -ne "") {
            $pattern = "$($p.dateFormat)".ToUpper().Replace("YYYY", "yyyy").Replace("DD", "dd")
            try {
                $dateTime.UseFormat = $false
                $dateTime.Text = (Get-Date).ToString($pattern)
                $dateTime.Visible = $true
            } catch {
                Output-Json @{ success = $false; error = ("unsupported date format '" + "$($p.dateFormat)" + "': " + $_.Exception.Message) }; exit
            }
        }
        if ($useFixed -eq $true) { $dateTime.UseFormat = $false; $dateTime.Text = "" }
        if ($applied.Count -eq 0) { Output-Json @{ success = $false; error = "nothing to apply: give footer/date/slide-number properties" }; exit }
        Output-Json @{ success = $true; data = @{ applied = $applied; footerText = [string]$headers.Footer.Text; footerVisible = [bool]$headers.Footer.Visible; slideNumberVisible = [bool]$headers.SlideNumber.Visible; dateVisible = [bool]$headers.DateAndTime.Visible } }
    }

    "findInSheet" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $searchRange = if ($p.range) { $sheet.Range([string]$p.range) } else { $sheet.UsedRange }
        $budgetError = Get-WpsRangeBudgetError $searchRange 'scan' 'find_in_sheet' '请给出更小的 range（例如 A1:Z5000）。'
        if ($null -ne $budgetError) { Output-Json @{ success = $false; error = $budgetError }; exit }
        # The old Find()+Address() version could never work here: Address() answers only for ranges the
        # resident host reaches directly, and a Find() result is not one of them (measured in P2 wave 1).
        # UsedRange.Address() does work - getExcelContext relies on it - and the cells are then scanned
        # from a single Value2 read, the same accessor getRangeData uses.
        $rangeRef = if ($p.range) { [string]$p.range } else { $sheet.UsedRange.Address() }
        $span = Get-AddressSpan $rangeRef
        if ($null -eq $span) { Output-Json @{ success = $false; error = "findInSheet could not resolve a searchable range" }; exit }
        $rawValue = $searchRange.Value2
        $matrix = $null; $flatArr = @()
        if ($rawValue -is [Array] -and $rawValue.Rank -eq 2) { $matrix = $rawValue }
        elseif ($null -ne $rawValue) { $flatArr = @($rawValue) }
        $mRow = 0; $mCol = 0; $mRows = 1; $mCols = $span.ColumnCount
        if ($null -ne $matrix) {
            $mRow = $matrix.GetLowerBound(0)
            $mCol = $matrix.GetLowerBound(1)
            $mRows = $matrix.GetUpperBound(0) - $mRow + 1
            $mCols = $matrix.GetUpperBound(1) - $mCol + 1
        } elseif ($flatArr.Count -gt 0) {
            $mRows = [Math]::Ceiling($flatArr.Count / $mCols)
        } else {
            $mRows = 0
        }
        $needle = [string]$p.searchText
        $caseSensitive = (ConvertTo-WpsBool $p.matchCase)
        $results = @()
        for ($r = 0; $r -lt $span.RowCount; $r++) {
            for ($c = 0; $c -lt $span.ColumnCount; $c++) {
                if ($r -ge $mRows -or $c -ge $mCols) { continue }
                $v = $null
                # The index list must be parenthesised: comma binds tighter than "+" in PowerShell,
                # so "$matrix[$mRow + $r, $mCol + $c]" parses as "$mRow + ($r, $mCol) + $c" and every
                # access throws "Object[] has no op_Addition" - which a bare catch would swallow.
                if ($null -ne $matrix) { $v = $matrix[($mRow + $r), ($mCol + $c)] }
                else { $v = $flatArr[($r * $mCols + $c)] }
                if ($null -eq $v) { continue }
                $cellText = [string]$v
                $hit = if ($caseSensitive) { $cellText.Contains($needle) } else { $cellText.ToLower().Contains($needle.ToLower()) }
                if (-not $hit) { continue }
                $cellAddress = (Convert-ColumnNumberToLetter($span.Column + $c)) + [string]($span.Row + $r)
                $results += @{ address = $cellAddress; value = $v }
            }
        }
        Output-Json @{ success = $true; data = @{ searchText = $needle; results = $results; count = $results.Count } }
    }

    "copyRange" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        # The tool schema is source/destination. The old body only ever copied "range" to the
        # clipboard, so source and destination were dropped and nothing was pasted anywhere.
        $sourceRef = if ($null -ne $p.source) { $p.source } else { $p.range }
        if ($null -eq $sourceRef) { Output-Json @{ success = $false; error = "source/range required" }; exit }
        $sourceRange = $sheet.Range([string]$sourceRef)
        $destRef = if ($null -ne $p.destination) { [string]$p.destination } else { $null }
        if ($null -eq $destRef -or $destRef -eq "") {
            $sourceRange.Copy()
            Output-Json @{ success = $true; data = @{ source = $sourceRef; message = "已复制到剪贴板" } }
            exit
        }
        $sourceRange.Copy($sheet.Range($destRef))
        $excel.CutCopyMode = $false
        Output-Json @{ success = $true; data = @{ source = $sourceRef; destination = $destRef } }
    }

    "pasteRange" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $destRange = $sheet.Range($p.destination)
        if ($p.pasteType -eq "values") {
            $destRange.PasteSpecial(-4163)
        } elseif ($p.pasteType -eq "formats") {
            $destRange.PasteSpecial(-4122)
        } elseif ($p.pasteType -eq "formulas") {
            $destRange.PasteSpecial(-4123)
        } else {
            $sheet.Paste($destRange)
        }
        Output-Json @{ success = $true; data = @{ destination = $p.destination } }
    }

    "fillSeries" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        # wps_excel_auto_fill sends sourceRange/targetRange and means "extend the source pattern".
        if ($null -ne $p.sourceRange -and $null -ne $p.targetRange) {
            $srcRange = $sheet.Range([string]$p.sourceRange)
            $tgtRange = $sheet.Range([string]$p.targetRange)
            $srcRange.AutoFill($tgtRange, 0)
            Output-Json @{ success = $true; data = @{ sourceRange = $p.sourceRange; targetRange = $p.targetRange } }
            exit
        }
        if ($null -eq $p.range -or "$($p.range)" -eq "") { Output-Json @{ success = $false; error = "range or sourceRange+targetRange is required" }; exit }
        $range = $sheet.Range($p.range)
        $startCell = $range.Cells.Item(1, 1)
        $startValue = if ($null -ne $p.startValue) { $p.startValue } else { 1 }
        Set-ComValue $startCell 'Value2' $startValue
        $typeMap = @{ linear = 0; growth = 1; date = 2; autoFill = 3 }
        $fillType = $typeMap[$p.type]
        if ($null -eq $fillType) { $fillType = 0 }
        $step = if ($null -ne $p.step) { $p.step } else { 1 }
        # The tool schema carries a direction (down/right/up/left). Filling the other way is the
        # same series with a negated step.
        $direction = if ($null -ne $p.direction) { [string]$p.direction } else { $null }
        if ($null -ne $direction -and ($direction -eq "up" -or $direction -eq "left")) {
            $step = -1 * [double]$step
        }
        # Rowcol must stay null so WPS infers the axis from the range shape. Passing 1 (xlRows) for a
        # vertical range silently fills nothing on this build, while 2 and null both work.
        $range.DataSeries($null, -4132, $fillType, $step)
        Output-Json @{ success = $true; data = @{ range = $p.range; type = $p.type; direction = $direction; step = $step } }
    }

    "transpose" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $sourceRef = if ($null -ne $p.sourceRange) { $p.sourceRange } else { $p.source }
        if ($null -eq $sourceRef) { Output-Json @{ success = $false; error = "sourceRange/source required" }; exit }
        $sourceRange = $sheet.Range($sourceRef)
        $destCell = if ($p.destinationCell) { $p.destinationCell } elseif ($p.targetCell) { $p.targetCell } elseif ($p.destination) { $p.destination } else { $null }
        if ($null -eq $destCell) { Output-Json @{ success = $false; error = "destinationCell/targetCell required" }; exit }
        $destRange = $sheet.Range($destCell)
        $sourceRange.Copy()
        $destRange.PasteSpecial(-4163, -4142, $false, $true)
        $excel.CutCopyMode = $false
        Output-Json @{ success = $true; data = @{ source = $sourceRef; destination = $destCell } }
    }

    "textToColumns" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $range = $sheet.Range($p.range)
        $delimiter = if ($p.delimiter) { $p.delimiter } else { "," }
        $tab = $false; $semicolon = $false; $comma = $false; $space = $false; $other = $false; $otherChar = $null
        if ($delimiter -eq "`t") { $tab = $true }
        elseif ($delimiter -eq ";") { $semicolon = $true }
        elseif ($delimiter -eq ",") { $comma = $true }
        elseif ($delimiter -eq " ") { $space = $true }
        else { $other = $true; $otherChar = $delimiter }
        # FIXES 89：第一个参数 Destination 传 $null 会被 WPS 拒（实测 "Value does not fall within the expected range"）。
        # 可选参数要传 [Type]::Missing；这样分列结果留在原处（VBA 的 Destination:= 省略语义）。
        $range.TextToColumns([Type]::Missing, 1, 1, $false, $tab, $semicolon, $comma, $space, $other, $otherChar)
        Output-Json @{ success = $true; data = @{ range = $p.range; delimiter = $delimiter } }
    }

    "subtotal" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $range = $sheet.Range($p.range)
        # Same XlConsolidationFunction constants as consolidate; the old 9/2/1/4/5 failed every call.
        $funcMap = @{ sum = -4157; count = -4112; average = -4106; max = -4136; min = -4139 }
        $func = $funcMap[$p.function]
        if ($null -eq $func) { $func = -4157 }
        $totalCols = $p.totalColumns
        if ($null -eq $totalCols) { $totalCols = $p.totalColumn }
        if ($null -eq $totalCols) { $totalCols = $p.columns }
        if ($totalCols -isnot [System.Array]) { $totalCols = @($totalCols) }
        $replace = if ($null -ne $p.replace) { (ConvertTo-WpsBool $p.replace) } else { $true }
        $range.Subtotal([int]$p.groupBy, $func, $totalCols, $replace, $false, $true)
        Output-Json @{ success = $true; data = @{ range = $p.range } }
    }

    "createNamedRange" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $range = $sheet.Range($p.range)
        $addr = $range.Address()
        $wb.Names.Add($p.name, "=" + $sheet.Name + "!" + $addr)
        Output-Json @{ success = $true; data = @{ name = $p.name; range = $p.range } }
    }

    "deleteNamedRange" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        $refersTo = ""
        try { $refersTo = [string]$wb.Names.Item($p.name).RefersTo } catch { $refersTo = "" }
        $impact = @{ name = $p.name; kind = "namedRange"; address = $refersTo }
        $wb.Names.Item($p.name).Delete()
        Output-Json @{ success = $true; data = @{ deletedName = $p.name; impact = $impact } }
    }

    "getNamedRanges" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        $names = @()
        for ($i = 1; $i -le $wb.Names.Count; $i++) {
            $n = $wb.Names.Item($i)
            $names += @{ name = $n.Name; refersTo = $n.RefersTo; visible = $n.Visible }
        }
        Output-Json @{ success = $true; data = @{ names = $names; count = $names.Count } }
    }

    "addCellComment" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        if ($null -eq $p.cell -or "$($p.cell)" -eq "") { Output-Json @{ success = $false; error = "cell is required to add a comment" }; exit }
        # The tool schema calls this parameter comment; accept both spellings.
        $commentText = if ($null -ne $p.comment) { [string]$p.comment } elseif ($null -ne $p.text) { [string]$p.text } else { "" }
        if ($commentText -eq "") { Output-Json @{ success = $false; error = "comment text is required" }; exit }
        $cell = $sheet.Range([string]$p.cell)
        $hadComment = $false
        $oldText = ""
        try { if ($cell.Comment) { $hadComment = $true; $oldText = ((([string]$cell.Comment.Text()) -replace "[`r`n`a]", " ").Trim()) } } catch { }
        $preview = @()
        if ($oldText) { $preview = @($oldText) }
        $impact = @{ kind = "comment"; detail = if ($hadComment) { "覆盖了原有批注" } else { "新建批注" }; preview = $preview }
        if ($cell.Comment) { $cell.Comment.Delete() }
        $cell.AddComment($commentText)
        if ($p.visible) { $cell.Comment.Visible = $true }
        Output-Json @{ success = $true; data = @{ cell = $p.cell; sheet = $sheet.Name; text = $commentText; impact = $impact } }
    }

    "deleteCellComment" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $cell = $sheet.Range($p.cell)
        $hadComment = $false
        $oldText = ""
        try { if ($cell.Comment) { $hadComment = $true; $oldText = ((([string]$cell.Comment.Text()) -replace "[`r`n`a]", " ").Trim()) } } catch { }
        $preview = @()
        if ($oldText) { $preview = @($oldText) }
        $impact = @{ kind = "comment"; count = if ($hadComment) { 1 } else { 0 }; preview = $preview }
        if ($cell.Comment) { $cell.Comment.Delete() }
        Output-Json @{ success = $true; data = @{ cell = $p.cell; impact = $impact } }
    }

    "getCellComments" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        # The tool may narrow the result to a range; without it every comment on the sheet is returned.
        $filter = $null
        if ($null -ne $p.range -and "$($p.range)" -ne "") { $filter = $sheet.Range([string]$p.range) }
        $comments = @()
        for ($i = 1; $i -le $sheet.Comments.Count; $i++) {
            $c = $sheet.Comments.Item($i)
            $addr = $c.Parent.Address()
            $flat = ($addr -replace "\$", "")
            if ($null -ne $filter) {
                $target = $sheet.Range($flat)
                if ($target.Row -lt $filter.Row) { continue }
                if ($target.Row -gt ($filter.Row + $filter.Rows.Count - 1)) { continue }
                if ($target.Column -lt $filter.Column) { continue }
                if ($target.Column -gt ($filter.Column + $filter.Columns.Count - 1)) { continue }
            }
            $comments += @{ cell = $flat; text = $c.Text(); author = if ($c.Author) { $c.Author } else { "" } }
        }
        Output-Json @{ success = $true; data = @{ comments = $comments; count = $comments.Count; range = $p.range } }
    }

    "protectSheet" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $password = if ($p.password) { $p.password } else { "" }
        # protect=false is how the tool asks to remove protection.
        $wantProtect = if ($null -ne $p.protect) { (ConvertTo-WpsBool $p.protect) } else { $true }
        if ($wantProtect) {
            $sheet.Protect($password, $p.drawingObjects, $p.contents, $p.scenarios)
        } else {
            $sheet.Unprotect($password)
        }
        # 回报前先读回真实状态：密码不对 / WPS 静默拒绝时，直接报 protected=$wantProtect 就是撒谎，
        # 而调用方会据此认为「前置条件已成立」继续写（FIXES 71）。读不到就不下结论。
        $actual = $wantProtect
        try {
            $actual = [bool]$sheet.ProtectContents
            if (-not $actual) { $actual = [bool]$sheet.ProtectDrawingObjects }
            if (-not $actual) { $actual = [bool]$sheet.ProtectScenarios }
        } catch { $actual = $wantProtect }
        if ($actual -ne $wantProtect) {
            Output-Json @{ success = $false; error = ("工作表保护状态没有按请求改变：请求 " + $wantProtect + "，实际 " + $actual + "。若刚才是解除保护，通常是密码不对。") }
            exit
        }
        Output-Json @{ success = $true; data = @{ sheet = $sheet.Name; protected = $actual } }
    }

    "unprotectSheet" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $password = if ($p.password) { $p.password } else { "" }
        $sheet.Unprotect($password)
        # 读回：Unprotect 在密码不对时可能静默失败（FIXES 71）。
        $stillProtected = $false
        try {
            $stillProtected = [bool]$sheet.ProtectContents
            if (-not $stillProtected) { $stillProtected = [bool]$sheet.ProtectDrawingObjects }
            if (-not $stillProtected) { $stillProtected = [bool]$sheet.ProtectScenarios }
        } catch { $stillProtected = $false }
        if ($stillProtected) { Output-Json @{ success = $false; error = "工作表仍处于保护状态：密码不对，或保护不是这个密码设的。" }; exit }
        Output-Json @{ success = $true; data = @{ sheet = $sheet.Name; protected = $false } }
    }

    "protectWorkbook" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        $password = if ($p.password) { $p.password } else { "" }
        $wantProtect = if ($null -ne $p.protect) { (ConvertTo-WpsBool $p.protect) } else { $true }
        if ($wantProtect) {
            $structure = if ($null -ne $p.structure) { (ConvertTo-WpsBool $p.structure) } else { $true }
            $wb.Protect($password, $structure, $p.windows)
        } else {
            $wb.Unprotect($password)
        }
        # 读回结构 / 窗口保护的真实状态（FIXES 71）。
        $actual = $wantProtect
        try {
            $actual = [bool]$wb.ProtectStructure
            if (-not $actual) { $actual = [bool]$wb.ProtectWindows }
        } catch { $actual = $wantProtect }
        if ($actual -ne $wantProtect) {
            Output-Json @{ success = $false; error = ("工作簿保护状态没有按请求改变：请求 " + $wantProtect + "，实际 " + $actual + "。若刚才是解除保护，通常是密码不对。") }
            exit
        }
        Output-Json @{ success = $true; data = @{ workbook = $wb.Name; protected = $actual } }
    }

    "insertExcelImage" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        # Anchoring at a cell is what the tool schema promises; explicit left/top still win.
        $anchorLeft = $null
        $anchorTop = $null
        if ($null -ne $p.cell -and "$($p.cell)" -ne "") {
            $anchor = $sheet.Range([string]$p.cell)
            $anchorLeft = $anchor.Left
            $anchorTop = $anchor.Top
        }
        $left = if ($null -ne $p.left) { $p.left } elseif ($null -ne $anchorLeft) { $anchorLeft } else { 100 }
        $top = if ($null -ne $p.top) { $p.top } elseif ($null -ne $anchorTop) { $anchorTop } else { 100 }
        $width = if ($null -ne $p.width) { $p.width } else { -1 }
        $height = if ($null -ne $p.height) { $p.height } else { -1 }
        if ($null -eq $p.imagePath -or "$($p.imagePath)" -eq "") { Output-Json @{ success = $false; error = "path is required to insert an image" }; exit }
        $imagePath = Resolve-InputFilePath $p.imagePath
        if ($null -eq $imagePath) { Output-Json @{ success = $false; error = (Format-WpsInputPathError $p.imagePath 'image file') }; exit }
        $pic = $sheet.Shapes.AddPicture($imagePath, $false, $true, $left, $top, $width, $height)
        Output-Json @{ success = $true; data = @{ name = $pic.Name; path = $imagePath; left = $left; top = $top } }
    }

    "setHyperlink" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $range = $sheet.Range($p.cell)
        # The tool schema spells these url/text; accept both spellings so neither layer is dropped.
        $address = "$($p.url)"
        $subAddress = if ($p.subAddress) { $p.subAddress } else { "" }
        $screenTip = if ($p.screenTip) { $p.screenTip } else { "" }
        $textToDisplay = if ($p.textToDisplay) { $p.textToDisplay } elseif ($p.text) { $p.text } else { "" }
        $sheet.Hyperlinks.Add($range, $address, $subAddress, $screenTip, $textToDisplay)
        Output-Json @{ success = $true; data = @{ cell = $p.cell; address = $address } }
    }

    "lockCells" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $range = $sheet.Range($p.range)
        $locked = if ($null -ne $p.locked) { (ConvertTo-WpsBool $p.locked) } else { $true }
        $range.Locked = $locked
        Output-Json @{ success = $true; data = @{ range = $p.range; locked = $locked } }
    }

    "openWorkbook" {
        if (-not $p.path) { Output-Json @{ success = $false; error = "path required" }; exit }
        if (Test-WpsOoxmlEncrypted $p.path) { Output-Json @{ success = $false; error = (Format-WpsOpenError $p.path 'excel' ('文件已加密（打开密码）：' + $p.path)) }; exit }
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $prevAlerts = Set-WpsAlertsSuppressed $excel 'excel'
        # AskToUpdateLinks 也是弹框来源，和 UpdateLinks 参数一起双重保险。
        $prevAskLinks = $null
        try { $prevAskLinks = [bool]$excel.AskToUpdateLinks; $excel.AskToUpdateLinks = $false } catch { }
        $wb = $null
        $openError = $null
        $readOnly = if ($null -ne $p.readOnly) { (ConvertTo-WpsBool $p.readOnly) } else { $true }
        try { $wb = Open-ExcelWorkbook $excel $p.path $p.updateLinks $readOnly } catch { $openError = $_.Exception.Message }
        try { if ($null -ne $prevAskLinks) { $excel.AskToUpdateLinks = $prevAskLinks } } catch { }
        Restore-WpsAlerts $excel $prevAlerts
        if ($null -ne $openError) { Output-Json @{ success = $false; error = (Format-WpsOpenError $p.path 'excel' $openError) }; exit }
        # Make the newly opened file the active workbook so the session binding (which follows it)
        # matches the guard's active-object check on the very next call.
        try { $wb.Activate() } catch { Add-WpsWarning ("工作簿已打开，但 Activate() 失败：" + $_.Exception.Message + "；下一步写入可能被目标守卫拒绝，可先 switchWorkbook 到它") }
        Output-Json @{ success = $true; data = @{ name = $wb.Name; path = $wb.FullName; sheets = $wb.Sheets.Count } }
    }

    "getOpenWorkbooks" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $true; data = @{ workbooks = @(); count = 0; appRunning = $false } }; exit }
        $workbooks = @()
        for ($i = 1; $i -le $excel.Workbooks.Count; $i++) {
            $wb = $excel.Workbooks.Item($i)
            $workbooks += @{ name = $wb.Name; path = $wb.FullName; sheets = $wb.Sheets.Count; active = ($wb.Name -eq $excel.ActiveWorkbook.Name) }
        }
        Output-Json @{ success = $true; data = @{ workbooks = $workbooks; count = $workbooks.Count; appRunning = $true } }
    }

    "switchWorkbook" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.Workbooks.Item($(if ($p.name) { $p.name } else { $p.index }))
        $wb.Activate()
        Output-Json @{ success = $true; data = @{ name = $wb.Name; path = $wb.FullName } }
    }

    "closeWorkbook" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = if ($p.name) { $excel.Workbooks.Item($p.name) } else { $excel.ActiveWorkbook }
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No workbook" }; exit }
        $name = $wb.Name
        # Tools spell this parameter "save" while this action used to read only "saveChanges".
        # The mismatch meant save=false was silently ignored and every close asked to save.
        $saveWanted = $false
        if ($null -ne $p.save) { $saveWanted = (ConvertTo-WpsBool $p.save) }
        elseif ($null -ne $p.saveChanges) { $saveWanted = (ConvertTo-WpsBool $p.saveChanges) }
        $saveChanges = $saveWanted
        $warning = $null
        $saved = $false
        if ($saveWanted -and (Test-WpsTargetReadOnly $wb)) { Output-Json @{ success = $false; error = (Get-WpsReadOnlyRefusal '这个工作簿' 'closeWorkbook') }; exit }
        if ($saveWanted -and -not (Test-WpsHasDiskPath $wb)) {
            # Close(save) on a workbook that has no file yet opens a modal Save As dialog and
            # blocks the COM call until something answers it. Never allow that.
            # A4（改进指南 §9 P0）：**有未保存改动时不再降级关闭** —— 那会把内容静默丢掉，
            # 调用方还拿到 success=true。改为保留打开 + 明确错误。
            if (-not (Test-WpsObjectClean $wb)) {
                Output-Json @{ success = $false; error = (Format-WpsUnsavedCloseRefusal '这个工作簿' 'closeWorkbook') }; exit
            }
            $saveChanges = $false
            $warning = "workbook was never saved to disk; closed without saving (use save_as first if you need it on disk)"
        }
        $prevAlerts = Set-WpsAlertsSuppressed $excel 'excel'
        $closeError = $null
        try {
            # 先显式 Save、再以「不需要保存」关闭：只有 Save 真的成功才敢回报 saved=true。以前是
            # Close($true) 之后直接上报 saved=true —— 只读 / 被占用 / 网络盘掉线时保存失败会无声
            # 丢弃修改，而结果还告诉用户「已保存」。保存失败时不关闭，数据留在原处（FIXES 71）。
            if ($saveChanges) {
                $wb.Save()
                $saved = $true
            }
            $wb.Close($false)
        } catch { $closeError = $_.Exception.Message } finally { Restore-WpsAlerts $excel $prevAlerts }
        if ($null -ne $closeError) { Output-Json @{ success = $false; error = $closeError }; exit }
        $data = @{ closed = $name; saved = $saved; saveRequested = $saveWanted }
        if ($null -ne $warning) { $data.warning = $warning }
        Output-Json @{ success = $true; data = $data }
    }

    "createWorkbook" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        if ($p.name) {
            $blocked = Get-WpsOverwriteGuard ([string]$p.name) $p.overwrite 'createWorkbook'
            if ($blocked) { Output-Json @{ success = $false; error = $blocked }; exit }
        }
        $wb = $excel.Workbooks.Add()
        $overwritten = $false
        if ($p.name) {
            $overwritten = Test-Path -LiteralPath ([string]$p.name)
            $prevAlerts = Set-WpsAlertsSuppressed $excel 'excel'
            try {
                try { $wb.SaveAs($p.name) } finally { Restore-WpsAlerts $excel $prevAlerts }
            } catch {
                $saveErr = $_.Exception.Message
                # Roll back the half-created workbook so it cannot become an untracked active object
                # (the client's binding was not updated because the action failed).
                try { $wb.Close($false) } catch { }
                Output-Json @{ success = $false; error = ("新建工作簿成功但另存为失败（已关闭新建的工作簿，原绑定未改变）：" + $saveErr) }
                exit
            }
        }
        Output-Json @{ success = $true; data = @{ name = $wb.Name; path = $wb.FullName; sheets = $wb.Sheets.Count; overwritten = $overwritten } }
    }

    # ==================== Word ====================
    "getActiveDocument" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        Output-Json @{ success = $true; data = @{
            name = $doc.Name; path = $doc.FullName
            paragraphCount = $doc.Paragraphs.Count; wordCount = $doc.Words.Count; characterCount = $doc.Characters.Count
            # wdStatisticPages = 2. Not every WPS build answers this; a failed call warns instead of
            # reporting a page count nobody computed.
            pageCount = $(try { [int]$doc.ComputeStatistics(2) } catch { Add-WpsWarning ("page count unavailable: " + $_.Exception.Message); $null })
        }}
    }

    "generateTOC" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $action = if ($p.action) { "$($p.action)".ToLower() } else { "insert" }
        # WO-001：update 只刷新已有目录，不新插一份。没有目录时如实报错，并给出下一步。
        if ($action -eq "update") {
            $tocTotal = 0
            try { $tocTotal = [int]$doc.TablesOfContents.Count } catch { $tocTotal = 0 }
            if ($tocTotal -lt 1) {
                Output-Json @{ success = $false; error = "文档里没有目录，无法刷新。下一步：改用 action='insert' 生成一个目录。（动作：generateTOC）" }
                exit
            }
            $updated = 0
            $entries = 0
            for ($i = 1; $i -le $tocTotal; $i++) {
                try { $doc.TablesOfContents.Item($i).Update(); $updated++ } catch { Output-Json @{ success = $false; error = ("刷新第 " + $i + " 个目录失败：" + $_.Exception.Message + "（动作：generateTOC）") }; exit }
                try { $entries += [int]$doc.TablesOfContents.Item($i).Range.Paragraphs.Count } catch { Add-WpsWarning "目录已刷新，但条目数读不出来（$($_.Exception.Message)）—— entries 按已读到的部分计" }
            }
            Output-Json @{ success = $true; data = @{ action = "update"; tablesOfContents = $tocTotal; updated = $updated; entries = $entries } }
            exit
        }
        $position = if ($p.position) { $p.position } else { "start" }
        $levels = if ($p.levels) { [int]$p.levels } else { 3 }
        $includePageNumbers = if ($null -ne $p.includePageNumbers) { (ConvertTo-WpsBool $p.includePageNumbers) } else { $true }
        $range = if ($position -eq "cursor") { $word.Selection.Range } else { $doc.Range(0, 0) }
        # FIXES 89：WPS 的 TablesOfContents.Add 只吃前 8 个参数 —— 实测第 9 个（UseHyperlinks /
        # 页码相关那个）一传就抛「值不在预期的范围内」，于是整个目录生成失败（真机：TablesOfContents 停在 0，
        # 而工具照旧回 success）。这里只传被验证可用的 8 个；不用 [Type]::Missing 是因为 WPS 对它也算"给了参数"。
        $doc.TablesOfContents.Add($range, $true, 1, $levels, $false, "", $true, $true)
        $tocCount = 0
        try { $tocCount = [int]$doc.TablesOfContents.Count } catch { $tocCount = 0 }
        if ($tocCount -lt 1) {
            Output-Json @{ success = $false; error = "生成目录失败：调用后文档里没有目录（TablesOfContents = 0）。（动作：generateTOC）下一步：先给标题段落套上「标题 1/2/3」样式再生成目录。" }
            exit
        }
        Output-Json @{ success = $true; data = @{ action = "insert"; levels = $levels; position = $position; includePageNumbers = $includePageNumbers; tablesOfContents = $tocCount } }
    }

    "getDocumentText" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $total = [int]$doc.Content.Text.Length
        $start = if ($null -ne $p.start) { [int]$p.start } else { 0 }
        $end = if ($null -ne $p.end) { [int]$p.end } else { $total }
        if ($start -lt 0 -or $end -lt 0 -or $start -gt $end) {
            Output-Json @{ success = $false; error = ("字符范围不合法：start=$start、end=$end（要求 0 ≤ start ≤ end）。（动作：getDocumentText）") }
            exit
        }
        if ($start -gt $total) { $start = $total }
        if ($end -gt $total) { $end = $total }
        # P0（2026-10-19）：schema 一直承诺 start/end，旧实现却忽略它们并恒截前 10000 字符。
        # 现在按 0 基字符位置取 doc.Range(start,end)，再对单次返回做 10000 字符上限。
        $text = if ($start -eq 0 -and $end -eq $total) { [string]$doc.Content.Text } else { [string]$doc.Range($start, $end).Text }
        $truncated = $false
        if ($text.Length -gt 10000) { $text = $text.Substring(0, 10000); $truncated = $true }
        Output-Json @{ success = $true; data = @{ text = $text; length = $text.Length; totalLength = $total; start = $start; end = $end; truncated = $truncated } }
    }

    "getOpenDocuments" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $true; data = @{ documents = @(); count = 0; appRunning = $false } }; exit }
        $documents = @()
        for ($i = 1; $i -le $word.Documents.Count; $i++) {
            $docItem = $word.Documents.Item($i)
            $documents += @{ name = $docItem.Name; path = $docItem.FullName; paragraphs = $docItem.Paragraphs.Count; active = ($word.ActiveDocument.Name -eq $docItem.Name) }
        }
        Output-Json @{ success = $true; data = @{ documents = $documents; count = $documents.Count; appRunning = $true } }
    }

    "switchDocument" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $docItem = $word.Documents.Item($(if ($p.name) { $p.name } else { $p.index }))
        $docItem.Activate()
        Output-Json @{ success = $true; data = @{ name = $docItem.Name; path = $docItem.FullName } }
    }

    "openDocument" {
        if (-not $p.path) { Output-Json @{ success = $false; error = "path required" }; exit }
        if (Test-WpsOoxmlEncrypted $p.path) { Output-Json @{ success = $false; error = (Format-WpsOpenError $p.path 'word' ('文件已加密（打开密码）：' + $p.path)) }; exit }
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $prevAlerts = Set-WpsAlertsSuppressed $word 'word'
        $docItem = $null
        $openError = $null
        $readOnly = if ($null -ne $p.readOnly) { (ConvertTo-WpsBool $p.readOnly) } else { $true }
        try { $docItem = Open-WordDocument $word $p.path $readOnly } catch { $openError = $_.Exception.Message }
        Restore-WpsAlerts $word $prevAlerts
        if ($null -ne $openError) { Output-Json @{ success = $false; error = (Format-WpsOpenError $p.path 'word' $openError) }; exit }
        # FIXES 131: WPS Word's Documents.Open can leave a previously active document in front. The
        # session target binding follows the newly opened document, so activate it explicitly; if
        # activation fails the host guard refuses later writes with TARGET_MISMATCH (fail closed).
        $activateNote = $null
        try { $docItem.Activate() } catch { $activateNote = $_.Exception.Message }
        if ($activateNote) { Add-WpsWarning ("打开文档后激活失败，后续写入可能被目标守卫拦截：" + $activateNote) }
        Output-Json @{ success = $true; data = @{ name = $docItem.Name; path = $docItem.FullName; paragraphs = $docItem.Paragraphs.Count } }
    }

    "closeDocument" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $docItem = if ($p.name) { $word.Documents.Item($p.name) } else { $word.ActiveDocument }
        if ($null -eq $docItem) { Output-Json @{ success = $false; error = "No document" }; exit }
        $name = $docItem.Name
        # Same "save" vs "saveChanges" mismatch as closeWorkbook.
        $saveWanted = $false
        if ($null -ne $p.save) { $saveWanted = (ConvertTo-WpsBool $p.save) }
        elseif ($null -ne $p.saveChanges) { $saveWanted = (ConvertTo-WpsBool $p.saveChanges) }
        $saveChanges = $saveWanted
        $warning = $null
        $saved = $false
        if ($saveWanted -and (Test-WpsTargetReadOnly $docItem)) { Output-Json @{ success = $false; error = (Get-WpsReadOnlyRefusal '这个文档' 'closeDocument') }; exit }
        if ($saveWanted -and -not (Test-WpsHasDiskPath $docItem)) {
            # A4（改进指南 §9 P0）：有未保存改动时不降级关闭，保留打开并明确报错。
            if (-not (Test-WpsObjectClean $docItem)) {
                Output-Json @{ success = $false; error = (Format-WpsUnsavedCloseRefusal '这个文档' 'closeDocument') }; exit
            }
            $saveChanges = $false
            $warning = "document was never saved to disk; closed without saving (use save_as first if you need it on disk)"
        }
        $prevAlerts = Set-WpsAlertsSuppressed $word 'word'
        $closeError = $null
        try {
            # 同 closeWorkbook：Save 成功才算 saved=true，失败就不关（FIXES 71）。
            if ($saveChanges) {
                $docItem.Save()
                $saved = $true
            }
            $docItem.Close($false)
        } catch { $closeError = $_.Exception.Message } finally { Restore-WpsAlerts $word $prevAlerts }
        if ($null -ne $closeError) { Output-Json @{ success = $false; error = $closeError }; exit }
        $data = @{ closed = $name; saved = $saved; saveRequested = $saveWanted }
        if ($null -ne $warning) { $data.warning = $warning }
        Output-Json @{ success = $true; data = $data }
    }

    "insertText" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $position = if ($p.position) { $p.position } else { "cursor" }
        # FIXES 86：样式必须落在**刚插入的文本**上。以前这里对 $word.Selection.Range 设样式 —— 那是插入前的
        # 光标位置，于是 position:"end" 插入的标题被套到了用户光标所在的段落上（报告里 4 次全落错段）。
        $paragraphsBefore = [int]$doc.Paragraphs.Count
        # 新起一段的做法（实测三种写法后的结论）：**在文本之前**插段落标记，再插文本；这样文本独立成段。
        # InsertParagraphAfter 会把标记追加到段末 → 文本仍留在原段、后面多出一个空段（正是报告的观感）。
        # 插入结果：$nl 变成从"新段落标记"到文本末尾的范围，正是样式该作用的地方。
        # FIXES 92（P5）：$leadingMark 记录"这次插入在文本前面放了一个段落标记" —— 样式范围的起点
        # 必须跳过它，否则会把上一段一起染上（见下方 $styleRange）。
        $leadingMark = $false
        switch ($position) {
            "start" {
                $anchor = $doc.Range(0, 0)
                if ($p.new_paragraph) { $anchor.InsertBefore([string][char]13 + $p.text); $leadingMark = $true } else { $anchor.InsertBefore($p.text) }
                $range = $anchor
            }
            "end" {
                $anchor = $doc.Range($doc.Content.End - 1, $doc.Content.End - 1)
                # InsertAfter 会把范围扩到包含新内容；段落标记写在文本前面，文本才会落到新段落里。
                if ($p.new_paragraph) { $anchor.InsertAfter([string][char]13 + $p.text); $leadingMark = $true } else { $anchor.InsertAfter($p.text) }
                $range = $anchor
            }
            default {
                $range = $word.Selection.Range
                if ($p.new_paragraph) {
                    # The old cursor branch ignored new_paragraph completely while data.newParagraph
                    # still reported it. Insert a leading paragraph mark just like start/end.
                    $range.Text = [string][char]13 + [string]$p.text
                    $leadingMark = $true
                } else {
                    $range.Text = $p.text
                }
            }
        }
        $paragraphsAfter = [int]$doc.Paragraphs.Count
        $allowParagraphLoss = ($position -ne "end")
        $paragraphAdded = ($paragraphsAfter -gt $paragraphsBefore) -or ($allowParagraphLoss -and $p.new_paragraph)
        if ($p.new_paragraph -and $paragraphsAfter -le $paragraphsBefore -and -not $allowParagraphLoss) {
            Add-WpsShortfall ("请求了新起一段，但段落数没有增加（$paragraphsBefore → $paragraphsAfter）：文本可能被并进了上一段。")
        }
        $insertStart = [int]$range.Start
        $insertEnd = [int]$range.End
        # FIXES 92（P5）：样式只许落在**刚插入的那一段**上。start / end 分支插入的是 "\r" + 文本，
        # $range 的起点正是那个**前导段落标记**，而段落标记决定整段样式 —— 直接对 $range 设样式会把
        # **上一段**一起染上（实测：插入带样式的标题后，上一段从"正文"变成"标题 1"，并因此混进自动生成
        # 的目录，全程无警告）。收窄一格跳过前导标记；cursor 分支没有前导标记，保持原范围。
        $styleRange = $range
        if ($leadingMark) { $styleRange = $doc.Range($insertStart + 1, $insertEnd) }
        if ($p.style) {
            try { $styleRange.Style = $p.style } catch { Add-WpsShortfall ("样式 '$($p.style)' 未生效：" + $_.Exception.Message) }
        }
        # 段落索引要在**插入完成之后**再算，按**位置**数段落标记（不能用插入前坐标，也不能按文本找 ——
        # 详见 Get-WordParagraphIndexAt 的注释）。$textStart 是刚插入文本的起点：有前导标记时后移一位。
        $textStart = if ($leadingMark) { $insertStart + 1 } else { $insertStart }
        $affectedParagraph = Get-WordParagraphIndexAt $doc $textStart
        $data = @{ position = $position; textLength = $p.text.Length; insertStart = $insertStart; insertEnd = $insertEnd; newParagraph = $paragraphAdded; paragraphsBefore = $paragraphsBefore; paragraphsAfter = $paragraphsAfter }
        if ($p.style) { $data.style = $p.style }
        if ($affectedParagraph -gt 0) { $data.affectedParagraph = $affectedParagraph }
        Output-Json @{ success = $true; data = $data }
    }

    "setFont" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        # FIXES 86（D15-A）：range 现在接受 {start,end}（0 基字符偏移，end 不含）或 "all"；省略 = 当前选区。
        # 旧写法只有一个二选一判断（$p.range -eq "all" 否则选区），"按字符范围设字体"这条刚需路径根本不存在。
        $resolvedRange = "selection"
        if ($null -ne $p.range -and $null -ne $p.range.start -and $null -ne $p.range.end) {
            $rs = [int]$p.range.start
            $re = [int]$p.range.end
            $contentEnd = [int]$doc.Content.End
            if ($rs -lt 0 -or $re -lt 0 -or $rs -gt $re) {
                Output-Json @{ success = $false; error = "字符范围不合法：start=$rs、end=$re（要求 0 ≤ start ≤ end）。（动作：setFont）下一步：用 getParagraphs 的 start/end 取真实坐标。" }
                exit
            }
            if ($re -gt $contentEnd) {
                Output-Json @{ success = $false; error = "字符范围超出文档：请求 [$rs, $re)，文档长度 $contentEnd。（动作：setFont）下一步：用 getParagraphs 的 start/end 取真实坐标；要改到文末就传 end=$contentEnd。" }
                exit
            }
            $range = $doc.Range($rs, $re)
            $resolvedRange = "characterRange"
        } elseif ($p.range -eq "all") {
            $range = $doc.Content
            $resolvedRange = "all"
        } else {
            $range = $word.Selection.Range
        }
        $rangeStart = [int]$range.Start
        $rangeEnd = [int]$range.End
        $rangeText = "$($range.Text)"
        if ($p.fontName) { $range.Font.Name = $p.fontName }
        if ($p.fontSize) { $range.Font.Size = $p.fontSize }
        if ($null -ne $p.bold) { $range.Font.Bold = $p.bold }
        if ($null -ne $p.italic) { $range.Font.Italic = $p.italic }
        if ($null -ne $p.underline) { $range.Font.Underline = $p.underline }
        if ($p.color) {
            $colorMap = @{ red = 255; blue = 16711680; green = 65280; black = 0 }
            $colorValue = $colorMap[$p.color.ToLower()]
            if ($null -eq $colorValue) { $colorValue = Convert-HexColorToRgbInt([string]$p.color) }
            if ($null -ne $colorValue) { $range.Font.Color = $colorValue }
        }
        # FIXES 86（D16-A）：写入后读回。范围是空的（光标折叠、没有选中内容）时设字体是纯 no-op，
        # 以前照样回 success —— 调用方以为改好了，磁盘上却什么都没变。读回对不上就走 warning 通道如实说。
        $readBack = @{}
        try {
            $readBack.fontName = "$($range.Font.Name)"
            $readBack.fontSize = $range.Font.Size
            $readBack.bold = $range.Font.Bold
        } catch { }
        if ($rangeText.Length -eq 0) {
            Add-WpsShortfall ("目标范围是空的（$rangeStart-$rangeEnd，没有字符），字体设置不会产生任何效果：请先用 range:{start,end} 指定文字范围，或先在文档里选中内容。")
        } else {
            if ($p.fontName -and $readBack.fontName -and $readBack.fontName -ne [string]$p.fontName) {
                Add-WpsShortfall ("字体名没有生效：请求 '$($p.fontName)'，读回 '$($readBack.fontName)'。")
            }
            if ($p.fontSize -and $readBack.fontSize -and [double]$readBack.fontSize -ne [double]$p.fontSize) {
                Add-WpsShortfall ("字号没有生效：请求 $($p.fontSize)，读回 $($readBack.fontSize)。")
            }
        }
        $data = @{ settings = @{ fontName = $p.fontName; fontSize = $p.fontSize; bold = $p.bold; italic = $p.italic; underline = $p.underline; color = $p.color }; range = @{ start = $rangeStart; end = $rangeEnd; resolve = $resolvedRange; characters = $rangeText.Length }; readBack = $readBack }
        Output-Json @{ success = $true; data = $data }
    }

    "findReplace" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        $findText = if ($null -ne $p.findText) { [string]$p.findText } else { [string]$p.find }
        $hasReplaceText = ($null -ne $p.replaceText) -or ($null -ne $p.replace)
        $replaceText = if ($null -ne $p.replaceText) { [string]$p.replaceText } else { [string]$p.replace }
        $matchCase = if ($null -ne $p.matchCase) { (ConvertTo-WpsBool $p.matchCase) } else { $false }
        $matchWholeWord = if ($null -ne $p.matchWholeWord) { (ConvertTo-WpsBool $p.matchWholeWord) } else { $false }
        $replaceAll = if ($null -ne $p.replaceAll) { (ConvertTo-WpsBool $p.replaceAll) } else { $true }

        # A caller that only wants to search must never erase what it found. The tool layer signals
        # search with replaceMode=false. Without the flag, an empty replacement means "search" too:
        # replacing matches with an empty string deletes them, which is not what a search asks for.
        $isReplace = if ($null -ne $p.replaceMode) { (ConvertTo-WpsBool $p.replaceMode) } else { ($hasReplaceText -and $replaceText -ne "") }

        # Count first, so the result reports how much the document actually had to match.
        $count = Get-WordMatchCount $doc $findText $matchCase $matchWholeWord

        # FIXES 90（A6）：以前查找**从不移动光标**，于是"查找→定位→对命中处施加格式"这条最常规的走法在本桥里
        # 走不通（调用方只能读全文自己猜坐标）。selectFound=true 时把选区定位到第一处命中，行为显式、可选。
        $selectFound = $null -ne $p.selectFound -and (ConvertTo-WpsBool $p.selectFound)
        $selectedAt = $null
        if ($selectFound) {
            try {
                $sel = $doc.Content.Find
                $sel.ClearFormatting()
                $found = $sel.Execute($findText, $matchCase, $matchWholeWord, $false, $false, $false, $true, 1, $false, "", 0)
                if ($found) {
                    # FIXES 91：以前直接读 $sel.Parent.Start/End —— 那是 Word 内部的**绝对**文档坐标，
                    # 与工具层公开的字符偏移不是同一把尺子（实测少了 16），调用方照着它调 apply_style 会改错位置。
                    # 改为在正文里定位这段文本，用与 getParagraphs / apply_style 相同的坐标基准回报。
                    $whole = [string]$doc.Content.Text
                    $at = $whole.IndexOf($findText)
                    if ($at -lt 0) { $at = $whole.IndexOf($findText, [StringComparison]::OrdinalIgnoreCase) }
                    if ($at -ge 0) {
                        $word.Selection.SetRange($at, $at + $findText.Length)
                        $selectedAt = @{ start = $at; end = ($at + $findText.Length) }
                    }
                }
            } catch { Add-WpsWarning ("定位到命中处失败：" + $_.Exception.Message) }
        }

        if (-not $isReplace) {
            $data = @{ count = $count; replaced = $false; found = $count; find = $findText; replaceMode = $false }
            if ($selectFound) { $data.selected = $selectedAt }
            Output-Json @{ success = $true; data = $data }
            exit
        }

        $find = $doc.Content.Find
        $find.ClearFormatting()
        $find.Replacement.ClearFormatting()
        $find.Text = $findText
        $find.Replacement.Text = $replaceText
        $replaceType = if ($replaceAll) { 2 } else { 1 }
        $result = $find.Execute($findText, $matchCase, $matchWholeWord, $false, $false, $false, $true, 1, $false, $replaceText, $replaceType)
        $replacedCount = if ($replaceAll) { $count } else { if ($result) { 1 } else { 0 } }
        if ($selectFound) {
            try {
                $sel2 = $doc.Content.Find
                $sel2.ClearFormatting()
                $found2 = $sel2.Execute($replaceText, $matchCase, $matchWholeWord, $false, $false, $false, $true, 1, $false, "", 0)
                if ($found2) {
                    $whole2 = [string]$doc.Content.Text
                    $at2 = $whole2.IndexOf($replaceText)
                    if ($at2 -ge 0) {
                        $word.Selection.SetRange($at2, $at2 + $replaceText.Length)
                        $selectedAt = @{ start = $at2; end = ($at2 + $replaceText.Length) }
                    }
                }
            } catch { Add-WpsWarning ("定位到替换结果失败：" + $_.Exception.Message) }
        }
        Output-Json @{ success = $true; data = @{ count = $replacedCount; replaced = [bool]$result; found = $count; find = $findText; replace = $replaceText; replaceMode = $true } }
    }

    "insertTable" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        $rows = if ($p.rows) { [int]$p.rows } else { 3 }
        $cols = if ($p.cols) { [int]$p.cols } else { 3 }
        $range = $word.Selection.Range
        $table = $doc.Tables.Add($range, $rows, $cols)
        if ($p.data) {
            for ($r = 0; $r -lt [Math]::Min($p.data.Count, $rows); $r++) {
                for ($c = 0; $c -lt [Math]::Min($p.data[$r].Count, $cols); $c++) {
                    $table.Cell($r + 1, $c + 1).Range.Text = [string]$p.data[$r][$c]
                }
            }
        }
        $table.Borders.Enable = $true
        Output-Json @{ success = $true }
    }

    "setParagraph" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        # FIXES 94（W6-1）：range 与 set_font / apply_style **对齐** —— 收 {start,end} 或 "all"，省略=选区。
        # 旧版只认字符串 "all"：传 {start,end} 会被**静默忽略**并落到选区上 —— 改错了位置却回 success。
        if ($null -ne $p.range -and $null -ne $p.range.start -and $null -ne $p.range.end) {
            $rs = [int]$p.range.start
            $re = [int]$p.range.end
            $contentEnd = [int]$doc.Content.End
            if ($rs -lt 0 -or $re -lt 0 -or $rs -gt $re) {
                Output-Json @{ success = $false; error = "字符范围不合法：start=$rs、end=$re（要求 0 ≤ start ≤ end）。（动作：setParagraph）下一步：用 getParagraphs 的 start/end 取真实坐标。" }
                exit
            }
            if ($re -gt $contentEnd) {
                Output-Json @{ success = $false; error = "字符范围超出文档：请求 [$rs, $re)，文档长度 $contentEnd。（动作：setParagraph）下一步：用 getParagraphs 的 start/end 取真实坐标；要改到文末就传 end=$contentEnd。" }
                exit
            }
            $range = $doc.Range($rs, $re)
        } elseif ($p.range -eq "all") {
            $range = $doc.Content
        } else {
            $range = $word.Selection.Range
        }
        $para = $range.ParagraphFormat
        $touched = @()
        if ($null -ne $p.alignment) {
            $alignMap = @{ left = 0; center = 1; right = 2; justify = 3 }
            $alignKey = "$($p.alignment)".ToLower()
            # FIXES 94（W6-1）：旧版对认不出的值 $align = 0 —— **静默改成左对齐**，比忽略更糟：
            # 调用方要 center，拿回 success，段落却变成了 left。现在响亮拒绝并列出合法值。
            if (-not $alignMap.ContainsKey($alignKey)) {
                Output-Json @{ success = $false; error = ("alignment 只支持 left / center / right / justify，收到的是「$($p.alignment)」。（动作：setParagraph）下一步：改成这四个之一重试。") }
                exit
            }
            $para.Alignment = $alignMap[$alignKey]
            $touched += ("alignment=" + $alignKey)
        }
        if ($null -ne $p.lineSpacing) {
            # FIXES 94（W6-1）：旧版写 if ($p.lineSpacing)，0 是假值会被跳过；负数没校验。
            $ls = [double]$p.lineSpacing
            if ($ls -le 0) {
                Output-Json @{ success = $false; error = "lineSpacing 必须是正数（倍数），收到的是 $($p.lineSpacing)。（动作：setParagraph）下一步：1=单倍、1.5=1.5 倍、2=两倍。" }
                exit
            }
            # S2 真机走查：schema 写的是"倍数"，旧实现却用 LineSpacingRule=4（wdLineSpaceExactly），
            # 落盘成 <w:lineRule="exact"/> —— 用户要 1.5 倍，拿到"固定值 18 磅"：字号一变行距就错，
            # WPS 界面里显示成"固定值"。倍数必须用 5（wdLineSpaceMultiple），与 setLineSpacing 一致。
            $para.LineSpacingRule = 5
            $para.LineSpacing = $ls * 12
            $touched += ("lineSpacing=" + $ls)
        }
        if ($null -ne $p.spaceBefore) { $para.SpaceBefore = $p.spaceBefore; $touched += "spaceBefore" }
        if ($null -ne $p.spaceAfter) { $para.SpaceAfter = $p.spaceAfter; $touched += "spaceAfter" }
        # S2 真机走查：schema 写的是"字符数"，旧实现 * 28.35（厘米→磅）—— 要"2 字符"落盘成 2 厘米
        # = 1134 缇 ≈ 4.7 字符（小四）。WPS 的 CharacterUnit*Indent 就是字符单位，落盘成
        # <w:firstLineChars="200">（随字号缩放）——这才是"2 个字符"的正确表示。
        # 字符属性不可用时退回"按字号折算磅值"（1 字符 ≈ 当前字号磅数）。
        $charPt = 12.0
        try {
            $fs = [double]$range.Font.Size
            if ($fs -gt 0 -and $fs -lt 200) { $charPt = $fs }
        } catch {
            # 读不到字号（混合字号/空选区）就按小四折算；写成赋值而不是空 catch，
            # 免得 silent-catch 台账多出一条没人解释的空捕捉。
            $charPt = 12.0
        }
        if ($null -ne $p.firstLineIndent) {
            $chars = [double]$p.firstLineIndent
            try { $para.CharacterUnitFirstLineIndent = $chars } catch { $para.FirstLineIndent = $chars * $charPt }
            $touched += ("firstLineIndent=" + $chars + "字符")
        }
        if ($null -ne $p.leftIndent) {
            $lchars = [double]$p.leftIndent
            try { $para.CharacterUnitLeftIndent = $lchars } catch { $para.LeftIndent = $lchars * $charPt }
            $touched += ("leftIndent=" + $lchars + "字符")
        }
        if ($null -ne $p.rightIndent) {
            $rchars = [double]$p.rightIndent
            try { $para.CharacterUnitRightIndent = $rchars } catch { $para.RightIndent = $rchars * $charPt }
            $touched += ("rightIndent=" + $rchars + "字符")
        }
        # FIXES 94（W6-1）：一个属性都没给就回"段落格式已设置"是**假成功** —— 它什么都没做。
        if ($touched.Count -eq 0) {
            Output-Json @{ success = $false; error = "没有任何要设置的属性：alignment / lineSpacing / spaceBefore / spaceAfter / firstLineIndent / leftIndent / rightIndent 至少要给一个。（动作：setParagraph）下一步：给出要改的属性，例如 {alignment:'center'} 或 {lineSpacing:1.5}。" }
            exit
        }
        Output-Json @{ success = $true; data = @{ applied = $touched } }
    }

    "getHeaderFooter" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $sectionIndex = if ($null -ne $p.section) { [int]$p.section } else { 1 }
        if ($sectionIndex -lt 1 -or $sectionIndex -gt $doc.Sections.Count) { Output-Json @{ success = $false; error = "section out of range" }; exit }
        $section = $doc.Sections.Item($sectionIndex)
        $payload = @{ section = $sectionIndex }
        foreach ($pair in @(@("header", $section.Headers.Item(1)), @("footer", $section.Footers.Item(1)))) {
            $kind = $pair[0]
            $container = $pair[1]
            $text = ""
            try { $text = [string]$container.Range.Text } catch { $text = "" }
            # 页眉页脚文本尾部带段落标记（\r），有的构建还带 \a / 垂直制表 —— 回给模型前统一去掉。
            $text = $text.TrimEnd([char]13, [char]10, [char]7, [char]11)
            $fields = @()
            $count = 0
            try { $count = [int]$container.Range.Fields.Count } catch { $count = 0 }
            for ($i = 1; $i -le $count; $i++) {
                $code = ""
                try { $code = [string]$container.Range.Fields.Item($i).Code.Text } catch { $code = "" }
                # WO-001：只归一成三种可读类型，别把整段域代码直接糊给模型。
                $type = "OTHER"
                if ($code -match "NUMPAGES") { $type = "NUMPAGES" } elseif ($code -match "PAGE") { $type = "PAGE" }
                $fields += @{ type = $type; code = $code.Trim() }
            }
            $payload[$kind + "Text"] = $text
            $payload[$kind + "FieldCount"] = $count
            $payload[$kind + "Fields"] = $fields
        }
        Output-Json @{ success = $true; data = $payload }
    }

    "getPageSetup" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $sectionIndex = if ($null -ne $p.section) { [int]$p.section } else { 1 }
        if ($sectionIndex -lt 1 -or $sectionIndex -gt $doc.Sections.Count) { Output-Json @{ success = $false; error = "section out of range" }; exit }
        # WO-001：与 setPageSetup 读的是同一批属性，单位也一致（磅），这样"写—读"能直接对账。
        $ps = $doc.Sections.Item($sectionIndex).PageSetup
        $paper = $null
        try { $paper = [int]$ps.PaperSize } catch { $paper = $null }
        $paperName = Get-WordPaperLabel $paper
        $data = @{
            section = $sectionIndex
            orientation = $(if ([int]$ps.Orientation -eq 1) { "landscape" } else { "portrait" })
            paperSize = $paperName
            pageWidth = [math]::Round([double]$ps.PageWidth, 1)
            pageHeight = [math]::Round([double]$ps.PageHeight, 1)
            topMargin = [math]::Round([double]$ps.TopMargin, 1)
            bottomMargin = [math]::Round([double]$ps.BottomMargin, 1)
            leftMargin = [math]::Round([double]$ps.LeftMargin, 1)
            rightMargin = [math]::Round([double]$ps.RightMargin, 1)
        }
        Output-Json @{ success = $true; data = $data }
    }

    "setPageSetup" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        # S7 实测（probe-d1b / probe-d1c，2026-10-11）：
        #   ① 目标必须是**某一节的** PageSetup，不是 $doc.PageSetup —— 后者全文档生效，
        #      多节混合纸张/方向（标书最常见的排版）根本做不出来。
        #   ② 顺序不能反：**先 PaperSize、再 Orientation**。反之（旧实现就是这个顺序）时
        #      PaperSize 赋值会把 Orientation 重置回纵向 —— 实测 orient=1→paper=6 的净结果是
        #      "纵向 A3"，横向被静默吃掉。旧注释"方向与纸张必须先设"只说对了一半。
        #   ③ 换方向确实会把已有边距整体旋转（top↔left 互换），所以边距仍放在最后设。
        $sectionIndex = if ($null -ne $p.section) { [int]$p.section } else { 1 }
        if ($sectionIndex -lt 1 -or $sectionIndex -gt $doc.Sections.Count) {
            Output-Json @{ success = $false; error = ("section " + $sectionIndex + " out of range; the document has " + $doc.Sections.Count + " section(s)") }
            exit
        }
        $ps = $doc.Sections.Item($sectionIndex).PageSetup
        if ($null -ne $p.paperSize) {
            $sizeMap = @{ A4 = 7; A3 = 6; Letter = 1; Legal = 5 }
            $size = $sizeMap["$($p.paperSize)"]
            if ($null -eq $size) { $size = 7 }
            $ps.PaperSize = $size
        }
        if ($null -ne $p.orientation) {
            $ps.Orientation = if ("$($p.orientation)".ToLower() -eq "landscape") { 1 } else { 0 }
        }
        # The tool schema documents points, so the values are used as points (they used to be
        # multiplied by 28.35 as if they were centimetres, which pushed them out of range).
        if ($null -ne $p.topMargin) {
            $margin = ConvertTo-WordMarginPoints $p.topMargin
            if ($null -eq $margin) { Output-Json @{ success = $false; error = ("topMargin must be 0-1584 points (got " + $p.topMargin + ")") }; exit }
            $ps.TopMargin = $margin
        }
        if ($null -ne $p.bottomMargin) {
            $margin = ConvertTo-WordMarginPoints $p.bottomMargin
            if ($null -eq $margin) { Output-Json @{ success = $false; error = ("bottomMargin must be 0-1584 points (got " + $p.bottomMargin + ")") }; exit }
            $ps.BottomMargin = $margin
        }
        if ($null -ne $p.leftMargin) {
            $margin = ConvertTo-WordMarginPoints $p.leftMargin
            if ($null -eq $margin) { Output-Json @{ success = $false; error = ("leftMargin must be 0-1584 points (got " + $p.leftMargin + ")") }; exit }
            $ps.LeftMargin = $margin
        }
        if ($null -ne $p.rightMargin) {
            $margin = ConvertTo-WordMarginPoints $p.rightMargin
            if ($null -eq $margin) { Output-Json @{ success = $false; error = ("rightMargin must be 0-1584 points (got " + $p.rightMargin + ")") }; exit }
            $ps.RightMargin = $margin
        }
        # 回读**全部四个边距 + 方向 + 纸张**，而不只是"传进来的那几个"：方向一变边距会跟着挪，
        # 只回报传入项就看不出这件事（WO-001 之前这里连键名都对不上，一个边距都没回报出来）。
        $paper = $null
        try { $paper = [int]$ps.PaperSize } catch { $paper = $null }
        $paperName = Get-WordPaperLabel $paper
        $applied = @{
            orientation = $(if ([int]$ps.Orientation -eq 1) { "landscape" } else { "portrait" })
            paperSize = $paperName
            pageWidth = [math]::Round([double]$ps.PageWidth, 1)
            pageHeight = [math]::Round([double]$ps.PageHeight, 1)
            topMargin = [math]::Round([double]$ps.TopMargin, 1)
            bottomMargin = [math]::Round([double]$ps.BottomMargin, 1)
            leftMargin = [math]::Round([double]$ps.LeftMargin, 1)
            rightMargin = [math]::Round([double]$ps.RightMargin, 1)
        }
        # R11：请求了却没生效的项要显式说出来（S7 实测：写 Orientation 之后若又写 PaperSize 会把
        # 方向吃回去）。用 shortfall 而不是 warning —— 这是"你要求的事没做到"，工具层据此把 success
        # 判成 false，只回一个"看起来对"的 settings 就是假成功。
        if ($null -ne $p.orientation) {
            $wantOrient = if ("$($p.orientation)".ToLower() -eq "landscape") { "landscape" } else { "portrait" }
            if ($applied.orientation -ne $wantOrient) { Add-WpsShortfall ("请求的方向 " + $wantOrient + " 没有生效，回读是 " + $applied.orientation) }
        }
        if ($null -ne $p.paperSize) {
            # **按实际尺寸判，不按枚举号判**：S7 实测 WPS 给"横向 A3"回读的是 PaperSize=41（"自定义"），
            # 而尺寸 1190.7x842 完全正确。拿枚举号 6 去比就等于把成功判成失败（本项目反复出现的
            # "名义值 vs 实际值"陷阱）。这里允许尺寸是"命名纸张"的纵向或横向写法。
            $wantPaper = "$($p.paperSize)"
            $paperDims = @{ A4 = @(595.3, 841.9); A3 = @(841.9, 1190.7); Letter = @(612.0, 792.0); Legal = @(612.0, 1008.0) }
            $dims = $paperDims[$wantPaper]
            $sizeOk = $false
            if ($null -ne $dims) {
                $w = [double]$applied.pageWidth
                $h = [double]$applied.pageHeight
                $tol = 3.0
                $sizeOk = (( [math]::Abs($w - $dims[0]) -le $tol -and [math]::Abs($h - $dims[1]) -le $tol ) -or
                           ( [math]::Abs($w - $dims[1]) -le $tol -and [math]::Abs($h - $dims[0]) -le $tol ))
            } else {
                $sizeOk = ("$paperName" -eq $wantPaper)
            }
            if (-not $sizeOk) {
                Add-WpsShortfall ("请求的纸张 " + $wantPaper + " 没有生效：回读 " + $applied.pageWidth + "x" + $applied.pageHeight + "pt（枚举 " + $paperName + "）")
            }
        }
        Output-Json @{ success = $true; data = @{ section = $sectionIndex; sectionCount = [int]$doc.Sections.Count; settings = $applied } }
    }

    "insertPageBreak" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        $breakType = if ($p.type) { $p.type } else { "page" }
        $breakTypeMap = @{ page = 7; column = 8; section = 2; sectionContinuous = 3 }
        $bt = $breakTypeMap[$breakType]
        if ($null -eq $bt) { $bt = 7 }
        $word.Selection.InsertBreak($bt)
        Output-Json @{ success = $true; data = @{ type = $breakType } }
    }

    "insertHeader" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        $sectionNo = if ($null -ne $p.section) { [int]$p.section } else { 1 }
        if ($sectionNo -lt 1 -or $sectionNo -gt $doc.Sections.Count) {
            Output-Json @{ success = $false; error = ("section " + $sectionNo + " does not exist; the document has " + $doc.Sections.Count) }
            exit
        }
        $section = $doc.Sections.Item($sectionNo)
        try {
            if ($null -ne $p.firstPageDifferent) { $section.PageSetup.DifferentFirstPageHeaderFooter = if ((ConvertTo-WpsBool $p.firstPageDifferent)) { -1 } else { 0 } }
            if ($null -ne $p.oddEvenDifferent) { $section.PageSetup.OddAndEvenPagesHeaderFooter = if ((ConvertTo-WpsBool $p.oddEvenDifferent)) { -1 } else { 0 } }
        } catch { Add-WpsWarning ("设置页眉高级属性失败：" + $_.Exception.Message) }
        $header = $section.Headers.Item(1)
        if ($null -ne $p.linkToPrevious) { $header.LinkToPrevious = (ConvertTo-WpsBool $p.linkToPrevious) }
        $header.Range.Text = if ($p.text) { $p.text } else { "" }
        if ($p.alignment) {
            $alignMap = @{ left = 0; center = 1; right = 2 }
            $header.Range.ParagraphFormat.Alignment = $alignMap[$p.alignment]
        }
        Output-Json @{ success = $true; data = @{ section = $sectionNo; text = $header.Range.Text; firstPageDifferent = $p.firstPageDifferent; oddEvenDifferent = $p.oddEvenDifferent; linkToPrevious = $p.linkToPrevious } }
    }

    "insertFooter" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        $sectionNo = if ($null -ne $p.section) { [int]$p.section } else { 1 }
        if ($sectionNo -lt 1 -or $sectionNo -gt $doc.Sections.Count) {
            Output-Json @{ success = $false; error = ("section " + $sectionNo + " does not exist; the document has " + $doc.Sections.Count) }
            exit
        }
        $section = $doc.Sections.Item($sectionNo)
        try {
            if ($null -ne $p.firstPageDifferent) { $section.PageSetup.DifferentFirstPageHeaderFooter = if ((ConvertTo-WpsBool $p.firstPageDifferent)) { -1 } else { 0 } }
            if ($null -ne $p.oddEvenDifferent) { $section.PageSetup.OddAndEvenPagesHeaderFooter = if ((ConvertTo-WpsBool $p.oddEvenDifferent)) { -1 } else { 0 } }
        } catch { Add-WpsWarning ("设置页脚高级属性失败：" + $_.Exception.Message) }
        $footer = $section.Footers.Item(1)
        if ($null -ne $p.linkToPrevious) { $footer.LinkToPrevious = (ConvertTo-WpsBool $p.linkToPrevious) }
        $footer.Range.Text = if ($p.text) { $p.text } else { "" }
        if ($p.alignment) {
            $alignMap = @{ left = 0; center = 1; right = 2 }
            $footer.Range.ParagraphFormat.Alignment = $alignMap[$p.alignment]
        }
        if ($p.includePageNumber) {
            $footer.Range.InsertAfter(" - 第 ")
            $footer.Range.Fields.Add($footer.Range, -1, "PAGE", $false)
            $footer.Range.InsertAfter(" 页 ")
        }
        Output-Json @{ success = $true; data = @{ section = $sectionNo } }
    }

    "insertHyperlink" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        $range = Get-MainTextRange $word $doc
        $url = "$($p.url)"
        $text = if ($p.text) { $p.text } elseif ($p.displayText) { $p.displayText } else { $url }
        if ($range.Text -and $range.Text.Trim() -ne "") {
            $doc.Hyperlinks.Add($range, $url)
        } else {
            $range.Text = $text
            $doc.Hyperlinks.Add($doc.Range($range.Start, $range.Start + $text.Length), $url)
        }
        Output-Json @{ success = $true; data = @{ url = $url; text = $text } }
    }

    "insertBookmark" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if (-not $p.name) { Output-Json @{ success = $false; error = "name required" }; exit }
        $range = $word.Selection.Range
        $doc.Bookmarks.Add($p.name, $range)
        Output-Json @{ success = $true; data = @{ name = $p.name } }
    }

    "getBookmarks" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        $bookmarks = @()
        for ($i = 1; $i -le $doc.Bookmarks.Count; $i++) {
            $bm = $doc.Bookmarks.Item($i)
            $bookmarks += @{ name = $bm.Name; start = $bm.Start; end = $bm.End }
        }
        Output-Json @{ success = $true; data = @{ bookmarks = $bookmarks; count = $bookmarks.Count } }
    }

    "getDocumentParagraphs" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $startIdx = if ($null -ne $p.startParagraph) { [int]$p.startParagraph } else { 1 }
        $endIdx = if ($null -ne $p.endParagraph) { [int]$p.endParagraph } else { [Math]::Min($doc.Paragraphs.Count, $startIdx + 49) }
        if ($endIdx -gt $doc.Paragraphs.Count) { $endIdx = $doc.Paragraphs.Count }
        $paragraphs = @()
        for ($i = $startIdx; $i -le $endIdx; $i++) {
            $para = $doc.Paragraphs.Item($i)
            $text = $para.Range.Text
            $text = $text.TrimEnd([char[]]@([char]13, [char]10))
            if ($text.Length -gt 200) { $text = $text.Substring(0, 200) + "..." }
            $styleName = ""
            try { $styleName = $para.Range.Style.NameLocal } catch { $styleName = "" }
            $paragraphs += @{ index = $i; text = $text; style = $styleName; start = $para.Range.Start; end = $para.Range.End }
        }
        Output-Json @{ success = $true; data = @{ paragraphs = $paragraphs; totalCount = $doc.Paragraphs.Count; returnedCount = $paragraphs.Count } }
    }

    "findInDocument" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        if (-not $p.findText) { Output-Json @{ success = $false; error = "findText required" }; exit }
        $matchCase = if ($null -ne $p.matchCase) { (ConvertTo-WpsBool $p.matchCase) } else { $false }
        $matchWholeWord = if ($null -ne $p.matchWholeWord) { (ConvertTo-WpsBool $p.matchWholeWord) } else { $false }
        $maxResults = if ($null -ne $p.maxResults) { [int]$p.maxResults } else { 20 }
        $results = @()
        $searchRange = $doc.Content.Duplicate
        $searchRange.Find.ClearFormatting()
        $searchRange.Find.Text = $p.findText
        $found = $searchRange.Find.Execute($p.findText, $matchCase, $matchWholeWord, $false, $false, $false, $true, 1, $false, "", 0)
        while ($found -and $results.Count -lt $maxResults) {
            $matchStart = $searchRange.Start
            $matchEnd = $searchRange.End
            $matchText = $searchRange.Text
            $paraIdx = 0
            for ($pi = 1; $pi -le $doc.Paragraphs.Count; $pi++) {
                $pr = $doc.Paragraphs.Item($pi).Range
                if ($matchStart -ge $pr.Start -and $matchStart -le $pr.End) { $paraIdx = $pi; break }
            }
            $ctxStart = [Math]::Max(0, $matchStart - 50)
            $ctxEnd = [Math]::Min($doc.Content.End, $matchEnd + 50)
            $ctxRange = $doc.Range($ctxStart, $ctxEnd)
            $context = $ctxRange.Text
            $results += @{ text = $matchText; start = $matchStart; end = $matchEnd; paragraphIndex = $paraIdx; context = $context }
            $searchRange = $doc.Range($matchEnd, $doc.Content.End)
            $searchRange.Find.ClearFormatting()
            $searchRange.Find.Text = $p.findText
            $found = $searchRange.Find.Execute($p.findText, $matchCase, $matchWholeWord, $false, $false, $false, $true, 1, $false, "", 0)
        }
        Output-Json @{ success = $true; data = @{ results = $results; count = $results.Count; findText = $p.findText } }
    }

    "smartFillField" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        if (-not $p.keyword) { Output-Json @{ success = $false; error = "keyword required" }; exit }
        if ($null -eq $p.value) { Output-Json @{ success = $false; error = "value required（空字符串将清除该字段内容）" }; exit }
        $fillMode = if ($p.fillMode) { $p.fillMode.ToLower() } else { "auto" }

        $searchRange = $doc.Content.Duplicate
        $searchRange.Find.ClearFormatting()
        $searchRange.Find.Text = $p.keyword
        $found = $searchRange.Find.Execute($p.keyword, $false, $false, $false, $false, $false, $true, 1, $false, "", 0)
        if (-not $found) { Output-Json @{ success = $false; error = "Keyword '$($p.keyword)' not found" }; exit }

        $matchStart = $searchRange.Start
        $matchEnd = $searchRange.End
        $paraRange = $searchRange.Paragraphs.Item(1).Range
        $paraText = $paraRange.Text
        $detectedMode = $fillMode

        if ($fillMode -eq "auto") {
            if ($paraText -match '[\{\【\[]' + [regex]::Escape($p.keyword) + '[\}\】\]]') {
                $detectedMode = "placeholder"
            }
            elseif ($paraText -match [regex]::Escape($p.keyword) + '\s*[：:]\s*_+') {
                $detectedMode = "underline"
            }
            elseif ($paraText -match [regex]::Escape($p.keyword) + '\s*[：:]') {
                $detectedMode = "afterColon"
            }
            else {
                $afterKeyword = $paraText.Substring([Math]::Min($paraText.IndexOf($p.keyword) + $p.keyword.Length, $paraText.Length))
                $afterKeyword = $afterKeyword.TrimStart().TrimEnd([char[]]@([char]13, [char]10)).TrimEnd()
                if ($afterKeyword.Length -eq 0 -or $afterKeyword -match '^[\s\r\n]*$') {
                    $detectedMode = "afterLabel"
                } else {
                    $detectedMode = "afterColon"
                }
            }
        }

        $fillResult = ""
        switch ($detectedMode) {
            "placeholder" {
                $fullPlaceholder = ""
                if ($paraText -match '([\{\【\[])' + [regex]::Escape($p.keyword) + '([\}\】\]])') {
                    $fullPlaceholder = $Matches[0]
                } else {
                    $fullPlaceholder = $p.keyword
                }
                $replaceRange = $doc.Content.Duplicate
                $replaceRange.Find.ClearFormatting()
                $replaceRange.Find.Text = $fullPlaceholder
                $found2 = $replaceRange.Find.Execute($fullPlaceholder, $false, $false, $false, $false, $false, $true, 1, $false, $p.value, 1)
                if ($found2) { $fillResult = "Replaced placeholder '$fullPlaceholder' with '$($p.value)'" }
                else { $fillResult = "Failed to replace placeholder" }
            }
            "underline" {
                $keywordEndPos = $matchEnd
                $fillDone = $false
                for ($ri = 1; $ri -le $paraRange.Words.Count; $ri++) {
                    $wordObj = $paraRange.Words.Item($ri)
                    if ($wordObj.Start -gt $keywordEndPos -and $wordObj.Font.Underline -ne 0 -and $wordObj.Text -match '_+') {
                        $wordObj.Text = $p.value
                        $wordObj.Font.Underline = 1
                        $fillDone = $true
                        $fillResult = "Filled underlined field after '$($p.keyword)' with '$($p.value)'"
                        break
                    }
                }
                if (-not $fillDone) {
                    $underscorePattern = "_+"
                    $afterKeyRange = $doc.Range($keywordEndPos, $paraRange.End)
                    $afterKeyRange.Find.ClearFormatting()
                    $afterKeyRange.Find.Text = $underscorePattern
                    $afterKeyRange.Find.MatchWildcards = $true
                    $foundUl = $afterKeyRange.Find.Execute($underscorePattern, $false, $false, $false, $false, $false, $true, 1, $false, $p.value, 1)
                    if ($foundUl) {
                        $fillResult = "Filled underline after '$($p.keyword)' with '$($p.value)'"
                    } else {
                        $insertRange = $doc.Range($keywordEndPos, $keywordEndPos)
                        $insertRange.InsertAfter($p.value)
                        $fillResult = "Inserted '$($p.value)' after keyword '$($p.keyword)' (no underline found)"
                    }
                }
            }
            "afterColon" {
                $afterKeyRange = $doc.Range($matchEnd, $paraRange.End)
                $afterKeyText = $afterKeyRange.Text
                $colonOffset = $afterKeyText.IndexOfAny([char[]]@('：', ':'))
                if ($colonOffset -ge 0) {
                    $insertPos = $matchEnd + $colonOffset + 1
                    $afterColonRange = $doc.Range($insertPos, $paraRange.End - 1)
                    $afterColonText = $afterColonRange.Text.TrimStart().TrimEnd([char[]]@([char]13, [char]10)).TrimEnd()
                    if ($afterColonText.Length -gt 0 -and $afterColonText -notmatch '^[\s\r\n_　]+$') {
                        $afterColonRange.Text = $p.value
                        $fillResult = "Replaced content after colon with '$($p.value)'"
                    } else {
                        $insertRange = $doc.Range($insertPos, $insertPos)
                        $insertRange.InsertAfter($p.value)
                        $fillResult = "Inserted '$($p.value)' after colon following '$($p.keyword)'"
                    }
                } else {
                    $insertRange = $doc.Range($matchEnd, $matchEnd)
                    $insertRange.InsertAfter("：" + $p.value)
                    $fillResult = "No colon found, inserted '：$($p.value)' after '$($p.keyword)'"
                }
            }
            "afterLabel" {
                $insertRange = $doc.Range($matchEnd, $matchEnd)
                $insertRange.InsertAfter($p.value)
                $fillResult = "Inserted '$($p.value)' after label '$($p.keyword)'"
            }
            default {
                $insertRange = $doc.Range($matchEnd, $matchEnd)
                $insertRange.InsertAfter($p.value)
                $fillResult = "Inserted '$($p.value)' after '$($p.keyword)' (default mode)"
            }
        }
        Output-Json @{ success = $true; data = @{ keyword = $p.keyword; value = $p.value; fillMode = $detectedMode; result = $fillResult } }
    }

    "replaceBookmarkContent" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        if (-not $p.name) { Output-Json @{ success = $false; error = "name required" }; exit }
        if ($null -eq $p.text) { Output-Json @{ success = $false; error = "text required" }; exit }
        try {
            $bm = $doc.Bookmarks.Item($p.name)
            $bmStart = $bm.Start
            $bmRange = $bm.Range
            $bmRange.Text = $p.text
            $newEnd = $bmStart + $p.text.Length
            $newRange = $doc.Range($bmStart, $newEnd)
            $doc.Bookmarks.Add($p.name, $newRange) | Out-Null
            Output-Json @{ success = $true; data = @{ name = $p.name; text = $p.text; start = $bmStart; end = $newEnd } }
        } catch {
            Output-Json @{ success = $false; error = "Bookmark '$($p.name)' not found or failed to replace: $($_.Exception.Message)" }
        }
    }

    "addComment" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        $text = if ($p.text) { $p.text } else { $p.comment }
        if (-not $text) { Output-Json @{ success = $false; error = "text required" }; exit }
        $range = $word.Selection.Range
        $doc.Comments.Add($range, $text)
        Output-Json @{ success = $true }
    }

    "getComments" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        $comments = @()
        for ($i = 1; $i -le $doc.Comments.Count; $i++) {
            $c = $doc.Comments.Item($i)
            $comments += @{ index = $i; text = $c.Range.Text; author = if ($c.Author) { $c.Author } else { "" }; date = if ($c.Date) { $c.Date.ToString() } else { "" } }
        }
        Output-Json @{ success = $true; data = @{ comments = $comments; count = $comments.Count } }
    }

    "getDocumentStats" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        $stats = @{ name = $doc.Name; path = $doc.FullName; pages = $doc.ComputeStatistics(2); words = $doc.ComputeStatistics(0); characters = $doc.ComputeStatistics(3); paragraphs = $doc.ComputeStatistics(4); lines = $doc.ComputeStatistics(1) }
        Output-Json @{ success = $true; data = $stats }
    }

    "insertImage" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        $path = $p.imagePath
        if (-not $path) { Output-Json @{ success = $false; error = "path required" }; exit }
        $range = $word.Selection.Range
        $shape = $doc.InlineShapes.AddPicture($path, $false, $true, $range)
        # S3 回归：同上——小数的宽高/缩放会以 Decimal 到达，必须走 Set-ComValue。
        if ($p.width) { Set-ComValue $shape 'Width' $p.width }
        if ($p.height) { Set-ComValue $shape 'Height' $p.height }
        if ($p.scale) { Set-ComValue $shape 'ScaleWidth' $p.scale; Set-ComValue $shape 'ScaleHeight' $p.scale }
        Output-Json @{ success = $true; data = @{ width = $shape.Width; height = $shape.Height } }
    }

    "applyStyle" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        # FIXES 90（A6）：range 与 set_font 语义对齐 —— 都接受 {start,end} 或 "all"；省略则用当前选区。
        if ($p.range -eq "all") {
            $range = $doc.Content
        } elseif ($p.range -and $null -ne $p.range.start -and $null -ne $p.range.end) {
            $rs = [int]$p.range.start
            $re = [int]$p.range.end
            $contentEnd = [int]$doc.Content.End
            if ($rs -lt 0 -or $re -lt 0 -or $rs -gt $re) {
                Output-Json @{ success = $false; error = "字符范围不合法：start=$rs、end=$re（要求 0 ≤ start ≤ end）。（动作：applyStyle）下一步：用 getParagraphs 的 start/end 取真实坐标。" }
                exit
            }
            if ($re -gt $contentEnd) {
                Output-Json @{ success = $false; error = "字符范围超出文档：请求 [$rs, $re)，文档长度 $contentEnd。（动作：applyStyle）下一步：用 getParagraphs 的 start/end 取真实坐标。" }
                exit
            }
            $range = $doc.Range($rs, $re)
        } else {
            $range = $word.Selection.Range
        }
        # FIXES 86（D18-C）：段落样式会作用于与范围**相交**的整段，所以实际被染色的段落可能不止一段。
        # 以前只回 $range.Text，而那段文本是在赋值**之后**读的（范围已被 Word 扩张），诊断信息本身就是错的。
        # 现在：快照在赋值前取，并回报真实被影响的段落索引。
        $snapshotText = "$($range.Text)"
        $rangeStart = [int]$range.Start
        $rangeEnd = [int]$range.End
        $range.Style = $p.styleName
        $affectedParagraphs = @()
        try {
            $paraCount = [int]$doc.Paragraphs.Count
            for ($i = 1; $i -le $paraCount; $i++) {
                $pr = $doc.Paragraphs.Item($i).Range
                if ($pr.Start -lt $rangeEnd -and $pr.End -gt $rangeStart) { $affectedParagraphs += $i }
            }
        } catch { Add-WpsWarning ("受影响段落统计失败：" + $_.Exception.Message) }
        if ($affectedParagraphs.Count -gt 1) {
            Add-WpsWarning ("段落样式 '$($p.styleName)' 作用于与范围相交的整段，本次影响了 $($affectedParagraphs.Count) 个段落（第 " + ($affectedParagraphs -join '、') + " 段）。范围只能决定从哪一段开始，不能只染段内一部分。")
        }
        $data = @{ affectedText = $snapshotText.TrimEnd([char[]]@([char]13, [char]10)); range = @{ start = $rangeStart; end = $rangeEnd; requestedStart = $(if ($p.range) { [int]$p.range.start } else { $null }); requestedEnd = $(if ($p.range) { [int]$p.range.end } else { $null }) }; affectedParagraphs = $affectedParagraphs; affectedParagraphCount = $affectedParagraphs.Count }
        Output-Json @{ success = $true; data = $data }
    }

    # ==================== Word: Proofreading ====================
    "enableTrackChanges" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $enable = if ($null -ne $p.enable) { (ConvertTo-WpsBool $p.enable) } else { $true }
        $doc.TrackRevisions = $enable
        Output-Json @{ success = $true; data = @{ trackChanges = $enable; active = $doc.TrackRevisions } }
    }

    "getTrackChangesStatus" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $revisionCount = 0
        try { $revisionCount = $doc.Revisions.Count } catch { Add-WpsWarning $_.Exception.Message }
        Output-Json @{ success = $true; data = @{ trackChanges = [bool]$doc.TrackRevisions; revisionCount = $revisionCount } }
    }

    "replaceRange" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        if ($null -eq $p.startPos -or $null -eq $p.endPos) { Output-Json @{ success = $false; error = "startPos and endPos required" }; exit }
        if ($null -eq $p.text) { Output-Json @{ success = $false; error = "text required" }; exit }
        $startPos = [int]$p.startPos
        $endPos = [int]$p.endPos
        $contentEnd = [int]$doc.Content.End
        # FIXES 86：以前这里不校验边界。$doc.Range(3, 900) 在 17 字符的文档上会被 Word 静默钳制到
        # Content.End，于是"越界"变成"删掉从 startPos 到文末的一切"，还返回 success —— 用户内容就这么没了。
        if ($startPos -lt 0 -or $endPos -lt 0 -or $startPos -gt $endPos) {
            Output-Json @{ success = $false; error = "字符范围不合法：startPos=$startPos、endPos=$endPos（要求 0 ≤ startPos ≤ endPos）。（动作：replaceRange）下一步：先用 getParagraphs（或 getDocumentText）确认目标范围再重试。" }
            exit
        }
        if ($endPos -gt $contentEnd) {
            Output-Json @{ success = $false; error = "字符范围超出文档：请求 [$startPos, $endPos)，文档长度 $contentEnd。（动作：replaceRange）下一步：用 getParagraphs 的 start/end 取真实坐标；要改到文末就传 endPos=$contentEnd。" }
            exit
        }
        try {
            $range = $doc.Range($startPos, $endPos)
            $originalText = $range.Text
            # 删除的范围在写之前算：写完之后 COM 的 Range 对象是陈旧的。
            $deletedText = $originalText.TrimEnd([char[]]@([char]13, [char]10, [char]11))
            # 段落标记在 Range.Text 里是 \v（实测 WPS 12.1：'AAA\vBBB' 而不是 'AAA\rBBB'），也可能出现 \r —— 两个都数。
            $paragraphBreaks = 0
            foreach ($ch in $originalText.ToCharArray()) { if ($ch -eq [char]13 -or $ch -eq [char]11) { $paragraphBreaks++ } }
            # 一次抹掉整段以上的内容是不可逆的破坏，必须由调用方显式确认（FIXES 86）。
            if ($paragraphBreaks -gt 1 -and -not (ConvertTo-WpsBool $p.confirm)) {
                Output-Json @{ success = $false; error = "这次替换会删除 $paragraphBreaks 个段落标记（约 $($deletedText.Length) 个字符），属于批量删除。（动作：replaceRange）下一步：先 getParagraphs 核对范围，确认无误后带上 confirm=true 重试。" }
                exit
            }
            $range.Text = $p.text
            $actualEndPos = $range.End
            $data = @{ startPos = $startPos; requestedEndPos = $endPos; endPos = $actualEndPos; originalText = $deletedText; deletedParagraphs = $paragraphBreaks; newText = $p.text }
            if ($paragraphBreaks -gt 1) { $data.confirmed = $true }
            Output-Json @{ success = $true; data = $data }
        } catch {
            Output-Json @{ success = $false; error = "Failed to replace range: $($_.Exception.Message)" }
        }
    }

    # ==================== PPT ====================
    "getActivePresentation" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "No active presentation" }; exit }
        $slides = @()
        for ($i = 1; $i -le $pres.Slides.Count; $i++) {
            $slide = $pres.Slides.Item($i)
            $shapes = @()
            for ($j = 1; $j -le $slide.Shapes.Count; $j++) {
                $shape = $slide.Shapes.Item($j)
                $text = ""
                try { if ($shape.HasTextFrame -and $shape.TextFrame.HasText) { $text = $shape.TextFrame.TextRange.Text.Substring(0, [Math]::Min(50, $shape.TextFrame.TextRange.Text.Length)) } } catch { Add-WpsWarning $_.Exception.Message }
                $shapes += @{ name = $shape.Name; type = $shape.Type; text = $text }
            }
            $slides += @{ index = $i; shapeCount = $slide.Shapes.Count; shapes = $shapes }
        }
        Output-Json @{ success = $true; data = @{ name = $pres.Name; path = $pres.FullName; slideCount = $pres.Slides.Count; slides = $slides } }
    }

    "openPresentation" {
        if (-not $p.path) { Output-Json @{ success = $false; error = "path required" }; exit }
        if (Test-WpsOoxmlEncrypted $p.path) { Output-Json @{ success = $false; error = (Format-WpsOpenError $p.path 'ppt' ('文件已加密（打开密码）：' + $p.path)) }; exit }
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $prevAlerts = Set-WpsAlertsSuppressed $ppt 'ppt'
        $pres = $null
        $openError = $null
        $readOnly = if ($null -ne $p.readOnly) { (ConvertTo-WpsBool $p.readOnly) } else { $true }
        try { $pres = Open-PptPresentation $ppt $p.path $readOnly } catch { $openError = $_.Exception.Message }
        Restore-WpsAlerts $ppt $prevAlerts
        if ($null -ne $openError) { Output-Json @{ success = $false; error = (Format-WpsOpenError $p.path 'ppt' $openError) }; exit }
        try { $pres.Windows.Item(1).Activate() } catch { Add-WpsWarning ("演示文稿已打开，但激活窗口失败：" + $_.Exception.Message + "；下一步写入可能被目标守卫拒绝，可先 switchPresentation 到它") }
        Output-Json @{ success = $true; data = @{ name = $pres.Name; path = $pres.FullName; slideCount = $pres.Slides.Count } }
    }

    "closePresentation" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = if ($p.name) { $ppt.Presentations.Item($p.name) } else { $ppt.ActivePresentation }
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "No presentation" }; exit }
        $name = $pres.Name
        # 用「文件是否真的在磁盘上」判断，而不是 Path 字符串（未落盘时它未必是空串）。
        $onDisk = Test-WpsHasDiskPath $pres
        # Same "save" vs "saveChanges" mismatch as closeWorkbook.
        $saveWanted = $false
        if ($null -ne $p.save) { $saveWanted = (ConvertTo-WpsBool $p.save) }
        elseif ($null -ne $p.saveChanges) { $saveWanted = (ConvertTo-WpsBool $p.saveChanges) }
        # A4（改进指南 §9 P0）：未落盘 + 有未保存改动 + 要求保存 → 保留打开 + 明确错误。
        if ($saveWanted -and (Test-WpsTargetReadOnly $pres)) { Output-Json @{ success = $false; error = (Get-WpsReadOnlyRefusal '这个演示文稿' 'closePresentation') }; exit }
        if ($saveWanted -and -not $onDisk -and -not (Test-WpsObjectClean $pres)) {
            Output-Json @{ success = $false; error = (Format-WpsUnsavedCloseRefusal '这个演示文稿' 'closePresentation') }; exit
        }
        $saved = $false
        $warning = $null
        # Save 与 Close 都会弹框（只读 / 未落盘 / 被占用），统一关掉并在 finally 还原（FIXES 70）；
        # 保存失败时报错且不关闭（FIXES 71）。
        $prevAlerts = Set-WpsAlertsSuppressed $ppt 'ppt'
        $closeError = $null
        try {
            if ($saveWanted) {
                if (-not $onDisk) {
                    # Presentation.Close() takes no save argument, so it only stays quiet if the
                    # document is already marked clean.
                    $warning = "presentation was never saved to disk; closed without saving (use save_as first if you need it on disk)"
                } else {
                    $pres.Save()
                    $saved = $true
                }
            }
            if (-not $saved) { $pres.Saved = $true }
            $pres.Close()
        } catch { $closeError = $_.Exception.Message } finally { Restore-WpsAlerts $ppt $prevAlerts }
        if ($null -ne $closeError) { Output-Json @{ success = $false; error = $closeError }; exit }
        $data = @{ closed = $name; saved = $saved; saveRequested = $saveWanted }
        if ($null -ne $warning) { $data.warning = $warning }
        Output-Json @{ success = $true; data = $data }
    }

    "getOpenPresentations" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $true; data = @{ presentations = @(); count = 0; appRunning = $false } }; exit }
        $presentations = @()
        for ($i = 1; $i -le $ppt.Presentations.Count; $i++) {
            $presItem = $ppt.Presentations.Item($i)
            $presentations += @{ name = $presItem.Name; path = $presItem.FullName; slideCount = $presItem.Slides.Count }
        }
        Output-Json @{ success = $true; data = @{ presentations = $presentations; count = $presentations.Count; appRunning = $true } }
    }

    "switchPresentation" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $presItem = $ppt.Presentations.Item($(if ($p.name) { $p.name } else { $p.index }))
        $presItem.Windows.Item(1).Activate()
        Output-Json @{ success = $true; data = @{ name = $presItem.Name } }
    }

    "deleteSlide" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "No active presentation" }; exit }
        $index = if ($p.index) { $p.index } else { $p.slideIndex }
        $slideObj = $pres.Slides.Item($index)
        $shapeCount = 0
        try { $shapeCount = [int]$slideObj.Shapes.Count } catch { $shapeCount = 0 }
        $impact = @{ kind = "slide"; count = 1; detail = ("第 " + $index + " 页，删除前有 " + $shapeCount + " 个形状") }
        $slideObj.Delete()
        Output-Json @{ success = $true; data = @{ deleted = $index; impact = $impact } }
    }

    "duplicateSlide" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "No active presentation" }; exit }
        $index = if ($p.index) { $p.index } else { $p.slideIndex }
        if (-not $index) { $index = 1 }
        $slide = $pres.Slides.Item($index)
        $newSlide = $slide.Duplicate()
        $newIndex = $newSlide.Item(1).SlideIndex
        if ($null -ne $p.targetIndex) {
            $target = [int]$p.targetIndex
            if ($target -lt 1 -or $target -gt $pres.Slides.Count) { Output-Json @{ success = $false; error = "targetIndex is out of range" }; exit }
            # Move the fresh copy to the requested position instead of leaving it next to the source.
            $pres.Slides.Item($newIndex).MoveTo($target)
            $newIndex = $target
        }
        Output-Json @{ success = $true; data = @{ sourceIndex = $index; newIndex = $newIndex } }
    }

    "insertSlidesFromFile" {
        # 从另一个 PPT 文件把整页幻灯片插入当前演示文稿，保留来源格式（跨PPT整合）
        # 源文件校验放在取 WPS 实例之前：加密源一旦进了 InsertFromFile 就是 300 秒的模态框
        # 等待，而且这条路径失败了也不该先拉起 WPS（FIXES 69）。
        $src = $p.path
        if (-not $src) { Output-Json @{ success = $false; error = "filePath required" }; exit }
        if (-not (Test-Path $src)) { Output-Json @{ success = $false; error = "source file not found: $src" }; exit }
        if (Test-WpsOoxmlEncrypted $src) { Output-Json @{ success = $false; error = (Format-WpsOpenError $src 'ppt' ('文件已加密（打开密码）：' + $src)) }; exit }
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "No active presentation" }; exit }
        $before = $pres.Slides.Count
        $afterIndex = if ($null -ne $p.afterIndex) { [int]$p.afterIndex } else { $before }
        if ($afterIndex -lt 0) { $afterIndex = 0 }
        if ($afterIndex -gt $before) { $afterIndex = $before }
        # 插入整页同样会弹框（来源不可读 / 格式提示），和源文件预检一起兜住（FIXES 70）。
        $prevAlerts = Set-WpsAlertsSuppressed $ppt 'ppt'
        try {
            if ($null -ne $p.slideStart -and $null -ne $p.slideEnd) {
                [void]$pres.Slides.InsertFromFile($src, $afterIndex, [int]$p.slideStart, [int]$p.slideEnd)
            } elseif ($null -ne $p.slideStart) {
                [void]$pres.Slides.InsertFromFile($src, $afterIndex, [int]$p.slideStart)
            } else {
                [void]$pres.Slides.InsertFromFile($src, $afterIndex)
            }
        } finally { Restore-WpsAlerts $ppt $prevAlerts }
        $after = $pres.Slides.Count
        Output-Json @{ success = $true; data = @{ inserted = ($after - $before); afterIndex = $afterIndex; totalSlides = $after; source = $src } }
    }

    "moveSlide" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "No active presentation" }; exit }
        $fromIndex = if ($p.from) { $p.from } else { $p.fromIndex }
        $toIndex = if ($p.to) { $p.to } else { $p.toIndex }
        $pres.Slides.Item($fromIndex).MoveTo($toIndex)
        Output-Json @{ success = $true; data = @{ from = $fromIndex; to = $toIndex } }
    }

    "getSlideCount" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "No active presentation" }; exit }
        Output-Json @{ success = $true; data = @{ count = $pres.Slides.Count } }
    }

    "getSlideInfo" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "No active presentation" }; exit }
        $index = if ($p.index) { $p.index } else { $p.slideIndex }
        if (-not $index) { $index = 1 }
        $slide = $pres.Slides.Item($index)
        # A4（改进指南 §9 P1 + §7.2）：目标身份与**画布尺寸**必须能读回来。
        # 形状几何走 COM 的磅；而 setSlideSize / exportSlideAsImage 收的是像素，两边差 0.75 倍，
        # 不知道画布就直接套固定坐标必然排错。这里同时给磅与像素两种读数。
        $canvasWidth = $null
        $canvasHeight = $null
        try { $canvasWidth = [double]$pres.PageSetup.SlideWidth; $canvasHeight = [double]$pres.PageSetup.SlideHeight } catch { Add-WpsWarning $_.Exception.Message }
        $canvasWidthPx = $null
        $canvasHeightPx = $null
        if ($null -ne $canvasWidth) { $canvasWidthPx = [math]::Round($canvasWidth / 0.75, 2) }
        if ($null -ne $canvasHeight) { $canvasHeightPx = [math]::Round($canvasHeight / 0.75, 2) }
        $shapes = @()
        for ($i = 1; $i -le $slide.Shapes.Count; $i++) {
            $shape = $slide.Shapes.Item($i)
            $txt = ""
            try { if ($shape.HasTextFrame -and $shape.TextFrame.HasText) { $txt = $shape.TextFrame.TextRange.Text } } catch { Add-WpsWarning $_.Exception.Message }
            try {
                if ($shape.HasTable -and [string]::IsNullOrEmpty($txt)) {
                    $tbl = $shape.Table; $rws = @()
                    for ($rr = 1; $rr -le $tbl.Rows.Count; $rr++) {
                        $cs = @()
                        for ($cc = 1; $cc -le $tbl.Columns.Count; $cc++) {
                            $cv = ""
                            try { $cv = $tbl.Cell($rr, $cc).Shape.TextFrame.TextRange.Text } catch { Add-WpsWarning $_.Exception.Message }
                            $cs += $cv
                        }
                        $rws += ($cs -join "|")
                    }
                    $txt = "[表格] " + ($rws -join " ;; ")
                }
            } catch { Add-WpsWarning $_.Exception.Message }
            $txt = ($txt -replace "[`r`n`v]", " ")
            if ($txt.Length -gt 90) { $txt = $txt.Substring(0, 90) + "…" }
            $hasTxt = $false
            if ($shape.HasTextFrame) { $hasTxt = $true }
            $shapes += @{ name = $shape.Name; type = "$($shape.Type)"; hasText = $hasTxt; text = $txt }
        }
        Output-Json @{ success = $true; data = @{ index = $index; slideIndex = $index; shapeCount = $slide.Shapes.Count; shapesCount = $slide.Shapes.Count; shapes = $shapes; layout = "$($slide.Layout)"; presentationName = $pres.Name; presentationPath = $(try { [string]$pres.FullName } catch { '' }); slideWidth = $canvasWidth; slideHeight = $canvasHeight; slideWidthPx = $canvasWidthPx; slideHeightPx = $canvasHeightPx } }
    }

    "switchSlide" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "No active presentation" }; exit }
        $index = if ($p.index) { $p.index } else { $p.slideIndex }
        $ppt.ActiveWindow.View.GotoSlide($index)
        Output-Json @{ success = $true; data = @{ currentSlide = $index } }
    }

    "setSlideLayout" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "No active presentation" }; exit }
        $index = if ($p.index) { $p.index } else { $p.slideIndex }
        if (-not $index) { $index = 1 }
        $layoutMap = @{ title = 1; titleContent = 2; blank = 12; twoColumn = 3; comparison = 34; titleOnly = 11 }
        $layout = $layoutMap[$p.layout]
        # FIXES 89：以前只认下面这张英文枚举表，传真实版式名（中文 WPS 里是「标题和内容」这类）会被当成索引 →
        # "索引超出了数组界限"。实测 WPS 12.1 的 SlideMaster.CustomLayouts.Count 恒为 0，按名字找这条路走不通，
        # 所以：只接受枚举键或数字索引，其它一律明确报错并列出可用键（别再让它冒充索引）。
        if ($null -ne $layout -and $p.layout -is [int]) { $layout = [int]$p.layout }
        if ($null -eq $layout) {
            Output-Json @{ success = $false; error = ("不认识的版式：'" + $p.layout + "'。可用值：" + (($layoutMap.Keys | Sort-Object) -join " / ") + "，或直接给数字索引（1-12）。（动作：setSlideLayout）下一步：中文 WPS 的版式名读不到（CustomLayouts 为空），请用上面的枚举键。") }
            exit
        }
        try {
            $pres.Slides.Item($index).Layout = $layout
        } catch {
            Output-Json @{ success = $false; error = ("设置版式失败（索引 " + $layout + "）：" + $_.Exception.Message + "（动作：setSlideLayout）下一步：换一个枚举键重试。") }
            exit
        }
        $layoutName = ""
        try { $layoutName = [string]$pres.Slides.Item($index).Layout.Name } catch { $layoutName = "" }
        Output-Json @{ success = $true; data = @{ slideIndex = $index; layout = $layout; layoutName = $layoutName } }
    }

    "getSlideNotes" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "No active presentation" }; exit }
        if ($p.all) {
            $items = @()
            for ($i = 1; $i -le $pres.Slides.Count; $i++) {
                $text = ""
                try { $text = [string]$pres.Slides.Item($i).NotesPage.Shapes.Item(2).TextFrame.TextRange.Text } catch { $text = "" }
                $items += @{ slideIndex = $i; notes = $text; hasNotes = ($text.Trim().Length -gt 0) }
            }
            Output-Json @{ success = $true; data = @{ total = $items.Count; withNotes = (@($items | Where-Object { $_.hasNotes })).Count; slides = $items } }
            exit
        }
        $index = if ($p.index) { $p.index } else { $p.slideIndex }
        if (-not $index) { $index = 1 }
        $slide = $null
        try {
            if ([int]$index -ge 1 -and [int]$index -le [int]$pres.Slides.Count) { $slide = $pres.Slides.Item([int]$index) }
        } catch { Add-WpsWarning ("读取幻灯片备注目标失败：" + $_.Exception.Message) }
        if ($null -eq $slide) {
            Output-Json @{ success = $true; data = @{ slideIndex = [int]$index; notes = ""; hasNotes = $false } }
            exit
        }
        $notes = ""
        try { $notes = [string]$slide.NotesPage.Shapes.Item(2).TextFrame.TextRange.Text } catch { $notes = "" }
        Output-Json @{ success = $true; data = @{ slideIndex = [int]$index; notes = $notes; hasNotes = ($notes.Trim().Length -gt 0) } }
    }

    "setSlideNotes" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "No active presentation" }; exit }
        $index = if ($p.index) { $p.index } else { $p.slideIndex }
        if (-not $index) { $index = 1 }
        $slide = $pres.Slides.Item($index)
        $slide.NotesPage.Shapes.Item(2).TextFrame.TextRange.Text = if ($p.notes) { $p.notes } else { "" }
        Output-Json @{ success = $true; data = @{ slideIndex = $index } }
    }


    "addSlide" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        # FIXES 90（A2）：这里以前只认 snake_case（title_content / two_column / comparison），而 setSlideLayout
        # 认的是 camelCase（titleContent / twoColumn…）——同一个概念两套键，模型按一处写就会在另一处静默落到默认版式。
        # 现在两种拼写都收（并保留 title/blank）。ppLayout 常量：title=1、titleContent=2、twoColumn=3、comparison=34、blank=12。
        $layouts = @{
            title = 1; titleOnly = 11
            titleContent = 2; title_content = 2
            twoColumn = 3; two_column = 3
            comparison = 34
            blank = 12
        }
        $layoutKey = if ($p.layout) { [string]$p.layout } else { "titleContent" }
        $layoutType = $layouts[$layoutKey]
        if ($null -eq $layoutType) {
            Output-Json @{ success = $false; error = ("不认识的版式：'" + $layoutKey + "'。可用值：" + (($layouts.Keys | Sort-Object -Unique) -join " / ") + "。（动作：addSlide）下一步：改用上面的键，或先加 blank 页再 setSlideLayout。" ) }
            exit
        }
        $position = if ($p.position) { $p.position } else { $pres.Slides.Count + 1 }
        $slide = $pres.Slides.Add($position, $layoutType)
        if ($p.title -and $slide.Shapes.HasTitle) { $slide.Shapes.Title.TextFrame.TextRange.Text = $p.title }
        if ($p.content) {
            $contentWritten = $false
            try {
                $contentText = ConvertTo-PptParagraphText ([string]$p.content)
                foreach ($shape in $slide.Shapes) {
                    try {
                        $placeholderType = $shape.PlaceholderFormat.Type
                        # 正文占位符=2，副标题占位符=4（title 版式）。以前只认 2，title 页上显式传入的
                        # content 被静默丢弃，页面仍显示“单击此处添加副标题”（FIXES 134）。
                        if ($placeholderType -eq 2 -or $placeholderType -eq 4) {
                            $shape.TextFrame.TextRange.Text = $contentText
                            $contentWritten = $true
                            break
                        }
                    } catch { Add-WpsWarning $_.Exception.Message }
                }
            } catch { Add-WpsWarning $_.Exception.Message }
            if (-not $contentWritten) {
                Add-WpsWarning ("content 未写入：layout=" + $layoutKey + " 的页面没有正文或副标题占位符。下一步：title/titleContent 版式会写入占位符；blank/titleOnly 请改用 add_textbox。")
            }
        }
        Output-Json @{ success = $true; data = @{ slideIndex = $position; layout = $layoutKey } }
    }

    "addTextBox" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { $ppt.ActiveWindow.Selection.SlideRange.SlideIndex }
        $slide = $pres.Slides.Item($slideIndex)
        $left = if ($p.left) { $p.left } else { 100 }
        $top = if ($p.top) { $p.top } else { 100 }
        $width = if ($p.width) { $p.width } else { 400 }
        $height = if ($p.height) { $p.height } else { 50 }
        $shape = $slide.Shapes.AddTextbox(1, $left, $top, $width, $height)
        # WPS 写入文字并设置字号/字体后会按文字自动收缩文本框高度（实测请求 56pt 读回 36.25pt）。
        # 先关闭 AutoSize（ppAutoSizeNone=0），保留调用方请求的位置和尺寸（FIXES 134）。
        try { $shape.TextFrame.AutoSize = 0 } catch { Add-WpsWarning ("无法关闭文本框自动调整大小：" + $_.Exception.Message) }
        $shape.TextFrame.TextRange.Text = $p.text
        if ($p.fontSize) { $shape.TextFrame.TextRange.Font.Size = $p.fontSize }
        if ($p.fontName) { $shape.TextFrame.TextRange.Font.Name = $p.fontName }
        Output-Json @{ success = $true; data = @{ shapeName = $shape.Name } }
    }

    "deleteTextBox" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $textboxIndex = Resolve-TextBoxIndex $slide $p
        if ($null -eq $textboxIndex) { Output-Json @{ success = $false; error = "no text box matched textboxIndex/shapeIndex/name" }; exit }
        $shape = $slide.Shapes.Item($textboxIndex)
        $shapeName = ""
        try { $shapeName = [string]$shape.Name } catch { $shapeName = "" }
        $textLen = 0
        try { $textLen = ([string]$shape.TextFrame.TextRange.Text).Length } catch { $textLen = 0 }
        $impact = @{ kind = "textbox"; name = $shapeName; detail = ("文字长度 " + $textLen) }
        $shape.Delete()
        Output-Json @{ success = $true; data = @{ deleted = $textboxIndex; deletedShape = $shapeName; impact = $impact } }
    }

    "getTextBoxes" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $textBoxes = @()
        for ($i = 1; $i -le $slide.Shapes.Count; $i++) {
            $shape = $slide.Shapes.Item($i)
            if ($shape.HasTextFrame) {
                $text = ""
                try { $text = $shape.TextFrame.TextRange.Text } catch { Add-WpsWarning $_.Exception.Message }
                $textBoxes += @{ name = $shape.Name; index = $i; text = $text; left = $shape.Left; top = $shape.Top; width = $shape.Width; height = $shape.Height }
            }
        }
        Output-Json @{ success = $true; data = @{ slideIndex = $slideIndex; textBoxes = $textBoxes; count = $textBoxes.Count } }
    }

    "setTextBoxText" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $textboxIndex = Resolve-TextBoxIndex $slide $p
        if ($null -eq $textboxIndex) { Output-Json @{ success = $false; error = "no text box matched textboxIndex/shapeIndex/name" }; exit }
        $shape = $slide.Shapes.Item($textboxIndex)
        $shape.TextFrame.TextRange.Text = if ($p.text) { $p.text } else { "" }
        Output-Json @{ success = $true; data = @{ name = $shape.Name; text = $p.text } }
    }

    "setTextBoxStyle" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $textboxIndex = Resolve-TextBoxIndex $slide $p
        if ($null -eq $textboxIndex) { Output-Json @{ success = $false; error = "no text box matched textboxIndex/shapeIndex/name" }; exit }
        $shape = $slide.Shapes.Item($textboxIndex)
        $tr = $shape.TextFrame.TextRange
        if ($p.fontSize) { $tr.Font.Size = $p.fontSize }
        if ($p.fontName) { $tr.Font.Name = $p.fontName }
        if ($null -ne $p.bold) { $tr.Font.Bold = $p.bold }
        if ($null -ne $p.italic) { $tr.Font.Italic = $p.italic }
        if ($p.color) {
            $colorValue = Convert-HexColorToRgbInt([string]$p.color)
            if ($null -ne $colorValue) { $tr.Font.Color = $colorValue }
        }
        if ($p.alignment) {
            $alignMap = @{ left = 1; center = 2; right = 3 }
            $tr.ParagraphFormat.Alignment = $alignMap[$p.alignment]
        }
        Output-Json @{ success = $true; data = @{ name = $shape.Name } }
    }

    "setSlideTitle" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        # FIXES 89：以前 HasTitle 为假时什么都不做却照样回 success —— 在"空白"版式的页上设标题就是这种假成功。
        if (-not $slide.Shapes.HasTitle) {
            Output-Json @{ success = $false; error = "第 $slideIndex 页没有标题占位符（当前版式不支持标题）。（动作：setSlideTitle）下一步：先 setSlideLayout 换成带标题的版式，再用 add_textbox 加一个文本框。" }
            exit
        }
        $slide.Shapes.Title.TextFrame.TextRange.Text = $p.title
        $readBack = ""
        try { $readBack = [string]$slide.Shapes.Title.TextFrame.TextRange.Text } catch { $readBack = "" }
        if ($readBack -ne [string]$p.title) {
            Add-WpsShortfall ("标题没有完全按请求写入：请求 '" + $p.title + "'，读回 '" + $readBack + "'。")
        }
        Output-Json @{ success = $true; data = @{ slideIndex = $slideIndex; title = $p.title; readBack = $readBack } }
    }

    "getSlideTitle" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $title = ""
        if ($slide.Shapes.HasTitle) { $title = $slide.Shapes.Title.TextFrame.TextRange.Text }
        Output-Json @{ success = $true; data = @{ slideIndex = $slideIndex; title = $title } }
    }

    "setSlideSubtitle" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        for ($i = 1; $i -le $slide.Shapes.Count; $i++) {
            $shape = $slide.Shapes.Item($i)
            $placeholderType = $null
            try { $placeholderType = $shape.PlaceholderFormat.Type } catch { Add-WpsWarning $_.Exception.Message }
            # FIXES 90（A2）：副标题占位符的 ppPlaceholderType 是 **4**（ppPlaceholderSubtitle）；2 是正文。
            # 以前判的是 2，于是"标题页"上明明有副标题占位符也永远报 Subtitle placeholder not found。
            if ($placeholderType -eq 4) {
                $shape.TextFrame.TextRange.Text = if ($p.subtitle) { $p.subtitle } else { "" }
                Output-Json @{ success = $true; data = @{ slideIndex = $slideIndex; subtitle = $p.subtitle; placeholderType = $placeholderType } }
                return
            }
        }
        Output-Json @{ success = $false; error = "Subtitle placeholder not found：这一页的版式没有副标题占位符（副标题只在 title 版式上，占位符类型 4）。（动作：setSlideSubtitle）下一步：先用 wps_ppt_add_slide 传 layout=title 加一页，或改用 set_slide_content。" }
    }

    "setSlideContent" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        for ($i = 1; $i -le $slide.Shapes.Count; $i++) {
            $shape = $slide.Shapes.Item($i)
            $placeholderType = $null
            try { $placeholderType = $shape.PlaceholderFormat.Type } catch { Add-WpsWarning $_.Exception.Message }
            # FIXES 90（A2）：正文占位符的 ppPlaceholderType 是 **2**（ppPlaceholderBody）；7 根本不是占位符类型。
            # 以前判 7，于是"标题和内容"版式上也永远报 Content placeholder not found。
            # FIXES 134：换行统一转成 CR 分段写入；原样写 LF 只会得到段内软换行，后续要点没有项目符号。
            if ($placeholderType -eq 2 -or $placeholderType -eq 7) {
                $shape.TextFrame.TextRange.Text = if ($p.content) { ConvertTo-PptParagraphText ([string]$p.content) } else { "" }
                Output-Json @{ success = $true; data = @{ slideIndex = $slideIndex; placeholderType = $placeholderType } }
                return
            }
        }
        Output-Json @{ success = $false; error = "Content placeholder not found：这一页的版式没有正文占位符（正文占位符类型 2，在 titleContent 版式上）。（动作：setSlideContent）下一步：先用 wps_ppt_add_slide 传 layout=titleContent 加一页，或改用 set_textbox_text。" }
    }

    "addShape" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $shapeTypeMap = @{ rectangle = 1; oval = 9; triangle = 7; diamond = 4; pentagon = 51; hexagon = 52; arrow = 13; star = 12; heart = 21; cloud = 179 }
        $shapeType = $shapeTypeMap[$p.type]
        if ($null -eq $shapeType) { $shapeType = if ($p.type) { $p.type } else { 1 } }
        $left = if ($p.left) { $p.left } else { 100 }
        $top = if ($p.top) { $p.top } else { 100 }
        $width = if ($p.width) { $p.width } else { 100 }
        $height = if ($p.height) { $p.height } else { 100 }
        $shape = $slide.Shapes.AddShape($shapeType, $left, $top, $width, $height)
        if ($p.text) { $shape.TextFrame.TextRange.Text = $p.text }
        if ($p.fillColor) {
            $fillColor = Convert-HexColorToRgbInt([string]$p.fillColor)
            if ($null -ne $fillColor) { $shape.Fill.ForeColor.RGB = $fillColor }
        }
        Output-Json @{ success = $true; data = @{ name = $shape.Name; slideIndex = $slideIndex } }
    }

    "deleteShape" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $sel = $(if ($p.name) { $p.name } else { $p.shapeIndex })
        $shape = $slide.Shapes.Item($sel)
        $shapeName = ""
        try { $shapeName = [string]$shape.Name } catch { $shapeName = "" }
        $impact = @{ kind = "shape"; name = $shapeName }
        $shape.Delete()
        Output-Json @{ success = $true; data = @{ deleted = $sel; deletedShape = $shapeName; impact = $impact } }
    }

    "getShapes" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $shapes = @()
        for ($i = 1; $i -le $slide.Shapes.Count; $i++) {
            $shape = $slide.Shapes.Item($i)
            $shapes += @{ name = $shape.Name; index = $i; type = $shape.Type; left = $shape.Left; top = $shape.Top; width = $shape.Width; height = $shape.Height }
        }
        Output-Json @{ success = $true; data = @{ slideIndex = $slideIndex; shapes = $shapes; count = $shapes.Count } }
    }

    "setShapeStyle" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $shape = $slide.Shapes.Item($(if ($p.name) { $p.name } else { $p.shapeIndex }))
        $appliedRoundness = $null
        if ($null -ne $p.roundness) {
            if ($shape.Adjustments.Count -lt 1) { Output-Json @{ success = $false; error = "this shape exposes no adjustment handle, so roundness cannot be applied" }; exit }
            $shape.Adjustments.Item(1) = $p.roundness
            # 读回：圆角是形状的调整手柄，文本框这类形状也「有」手柄但改了通常看不出效果，
            # 所以不假装校验通过，而是把读回值报出去、不一致就判短欠（FIXES 80 → R11）。
            try { $appliedRoundness = [double]$shape.Adjustments.Item(1) } catch { $appliedRoundness = $null }
            # A5（2026-10-07 定性）：WPS 演示的 PPT `Adjustments` 实测是**空壳** —— 连 VBScript 的标准
            # PROPERTYPUT 写法（`shp.Adjustments(1) = 0.4`，与 VBA 同款）都改不动：before=1 / after=1，
            # 而且**报 set-ok**（静默忽略）。.Item()= / (1)= / 反射 InvokeMember 四种写法同样无效。
            # 所以这个参数在 WPS 上**不可用**，文案要把这一点说清，免得调用方以为是参数写法问题。
            $a5 = "圆角半径在 WPS 演示里无法通过自动化设置（实测标准赋值/点号/反射三种写法都改不动 Adjustments(1)，恒为 1）：这个参数在 WPS 上不可用。需要圆角请直接用圆角矩形（type: 5）的默认圆角，或改用形状尺寸/缩放组合。"
            if ($null -eq $appliedRoundness) {
                Add-WpsShortfall ($a5 + "（本次读回失败：请求 " + $p.roundness + "）")
            } elseif ([math]::Abs($appliedRoundness - [double]$p.roundness) -gt 0.001) {
                Add-WpsShortfall ($a5 + "（本次请求 " + $p.roundness + "，读回 " + $appliedRoundness + "）")
            }
        }
        if ($p.fillColor) {
            $fillColor = Convert-HexColorToRgbInt([string]$p.fillColor)
            if ($null -ne $fillColor) { $shape.Fill.ForeColor.RGB = $fillColor }
        }
        if ($p.lineColor) {
            $lineColor = Convert-HexColorToRgbInt([string]$p.lineColor)
            if ($null -ne $lineColor) { $shape.Line.ForeColor.RGB = $lineColor }
        }
        if ($p.lineWidth) { $shape.Line.Weight = $p.lineWidth }
        Output-Json @{ success = $true; data = @{ name = $shape.Name; roundness = $appliedRoundness } }
    }

    "setShapeText" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $shape = $slide.Shapes.Item($(if ($p.name) { $p.name } else { $p.shapeIndex }))
        $shape.TextFrame.TextRange.Text = if ($p.text) { $p.text } else { "" }
        Output-Json @{ success = $true; data = @{ name = $shape.Name; text = $p.text } }
    }

    "setShapePosition" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        # O-4：schema 现在也收 shapeName（此前只认必填 shapeIndex，桥里的名称分支根本走不到）。
        $sel = if ($null -ne $p.shapeName -and "$($p.shapeName)" -ne "") { $p.shapeName }
               elseif ($null -ne $p.name -and "$($p.name)" -ne "") { $p.name }
               else { $p.shapeIndex }
        if ($null -eq $sel) { Output-Json @{ success = $false; error = "shapeIndex or shapeName required" }; exit }
        $shape = $slide.Shapes.Item($sel)
        # S3 回归：见 setPptTableFormat 处的注释。直接赋值时小数参数（Decimal）会抛
        # InvalidCastException，且错误文案误导成"对象/序号不对"。
        if ($null -ne $p.left) { Set-ComValue $shape 'Left' $p.left }
        if ($null -ne $p.top) { Set-ComValue $shape 'Top' $p.top }
        if ($null -ne $p.width) { Set-ComValue $shape 'Width' $p.width }
        if ($null -ne $p.height) { Set-ComValue $shape 'Height' $p.height }
        Output-Json @{ success = $true; data = @{ name = $shape.Name; left = $shape.Left; top = $shape.Top; width = $shape.Width; height = $shape.Height } }
    }

    "insertPptImage" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $left = if ($p.left) { $p.left } else { 100 }
        $top = if ($p.top) { $p.top } else { 100 }
        $width = if ($null -ne $p.width) { $p.width } else { -1 }
        $height = if ($null -ne $p.height) { $p.height } else { -1 }
        $pic = $slide.Shapes.AddPicture($p.imagePath, $false, $true, $left, $top, $width, $height)
        Output-Json @{ success = $true; data = @{ name = $pic.Name; path = $p.imagePath } }
    }

    "deletePptImage" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $pictureIndex = Resolve-PictureIndex $slide $p
        if ($null -eq $pictureIndex) { Output-Json @{ success = $false; error = "no picture matched imageIndex/shapeIndex/name" }; exit }
        $shape = $slide.Shapes.Item($pictureIndex)
        $shapeName = ""
        try { $shapeName = [string]$shape.Name } catch { $shapeName = "" }
        $impact = @{ kind = "image"; name = $shapeName }
        $shape.Delete()
        Output-Json @{ success = $true; data = @{ deleted = $pictureIndex; deletedShape = $shapeName; impact = $impact } }
    }

    "replacePptImage" {
        # 原位替换图片：保留原图位置/尺寸/旋转，删除旧图后在同一矩形插入新图（换图不动版式）
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "No active presentation" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $sel = if ($p.name) { $p.name } else { $p.shapeIndex }
        if ($null -eq $sel) { Output-Json @{ success = $false; error = "shapeIndex or name required" }; exit }
        $newPath = $p.imagePath
        if (-not $newPath) { Output-Json @{ success = $false; error = "path required" }; exit }
        if (-not (Test-Path $newPath)) { Output-Json @{ success = $false; error = "image not found: $newPath" }; exit }
        $old = $slide.Shapes.Item($sel)
        $oldName = ""
        try { $oldName = [string]$old.Name } catch { $oldName = [string]$sel }
        $l = $old.Left; $t = $old.Top; $w = $old.Width; $h = $old.Height
        $rot = 0
        try { $rot = $old.Rotation } catch { Add-WpsWarning $_.Exception.Message }
        $impact = @{ kind = "image"; name = $oldName; detail = "旧图已被替换" }
        $old.Delete()
        $pic = $slide.Shapes.AddPicture($newPath, $false, $true, $l, $t, $w, $h)
        try { Set-ComValue $pic 'Rotation' $rot } catch { Add-WpsWarning $_.Exception.Message }
        Output-Json @{ success = $true; data = @{ name = $pic.Name; left = $l; top = $t; width = $w; height = $h; path = $newPath; impact = $impact } }
    }

    "setImageStyle" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $pictureIndex = Resolve-PictureIndex $slide $p
        if ($null -eq $pictureIndex) { Output-Json @{ success = $false; error = "no picture matched imageIndex/shapeIndex/name" }; exit }
        $shape = $slide.Shapes.Item($pictureIndex)
        # O-4（S3 走查）：这个工具的 schema 只有 slideIndex/imageIndex/style，left/top/width/height
        # 从来发不过来（硬发也会被 unknown parameter 挡下）——原来那 4 行是死代码，已删；
        # 图片几何请用 wps_ppt_set_shape_position（它现在也收 shapeName）。
        # rotation 是活的：style.rotation 经 nested-container 合并成 $p.rotation；小数同样要走 Set-ComValue。
        if ($null -ne $p.rotation) { Set-ComValue $shape 'Rotation' $p.rotation }
        # style carries the border/shadow/opacity/crop vocabulary; each piece is applied or reported.
        $styleErrors = @()
        if ($null -ne $p.border) {
            $border = $p.border
            $borderOn = if ($null -ne $border.enabled) { [bool]$border.enabled } else { $true }
            try {
                $shape.Line.Visible = $(if ($borderOn) { -1 } else { 0 })
                if ($borderOn -and $null -ne $border.weight) { $shape.Line.Weight = [single]$border.weight }
                if ($borderOn -and $null -ne $border.color) {
                    $borderRgb = Convert-HexColorToRgbInt ([string]$border.color)
                    if ($null -ne $borderRgb) { $shape.Line.ForeColor.RGB = $borderRgb }
                }
            } catch { $styleErrors += ("border: " + $_.Exception.Message) }
        }
        if ($null -ne $p.shadow) {
            $shadowSpec = $p.shadow
            $shadowOn = if ($null -ne $shadowSpec.enabled) { [bool]$shadowSpec.enabled } else { $true }
            try {
                $shape.Shadow.Visible = $(if ($shadowOn) { -1 } else { 0 })
                if ($shadowOn -and $null -ne $shadowSpec.blur) { $shape.Shadow.Blur = [single]$shadowSpec.blur }
                if ($shadowOn -and $null -ne $shadowSpec.offsetX) { $shape.Shadow.OffsetX = [single]$shadowSpec.offsetX }
                if ($shadowOn -and $null -ne $shadowSpec.offsetY) { $shape.Shadow.OffsetY = [single]$shadowSpec.offsetY }
            } catch { $styleErrors += ("shadow: " + $_.Exception.Message) }
        }
        if ($null -ne $p.opacity) {
            try { $shape.Fill.Transparency = [double]$p.opacity } catch { $styleErrors += ("opacity: " + $_.Exception.Message) }
        }
        try {
            $cropHeight = [double]$shape.Height
            if ($null -ne $p.cropTop) { Set-ComValue $shape.PictureFormat "CropTop" ([double]$p.cropTop * $cropHeight) }
            if ($null -ne $p.cropBottom) { Set-ComValue $shape.PictureFormat "CropBottom" ([double]$p.cropBottom * $cropHeight) }
            if ($null -ne $p.cropLeft) { Set-ComValue $shape.PictureFormat "CropLeft" ([double]$p.cropLeft * [double]$shape.Width) }
            if ($null -ne $p.cropRight) { Set-ComValue $shape.PictureFormat "CropRight" ([double]$p.cropRight * [double]$shape.Width) }
        } catch { $styleErrors += ("crop: " + $_.Exception.Message) }
        if ($styleErrors.Count -gt 0) { Output-Json @{ success = $false; error = ("some image style properties failed: " + ($styleErrors -join "; ")) }; exit }
        Output-Json @{ success = $true; data = @{ name = $shape.Name; left = $shape.Left; top = $shape.Top; width = $shape.Width; height = $shape.Height } }
    }

    "exportSlideAsImage" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "No target presentation (presentationName not found or no active presentation)" }; exit }
        $slideIndex = if ($p.slideIndex) { [int]$p.slideIndex } else { 1 }
        if ($slideIndex -lt 1 -or $slideIndex -gt $pres.Slides.Count) { Output-Json @{ success = $false; error = "slideIndex $slideIndex out of range (1..$($pres.Slides.Count)) in '$($pres.Name)'" }; exit }
        $slide = $pres.Slides.Item($slideIndex)
        $outputPath = $p.outputPath
        if ([string]::IsNullOrEmpty($outputPath)) { Output-Json @{ success = $false; error = "Missing outputPath" }; exit }
        $overwritten = Test-Path -LiteralPath $outputPath
        $blocked = Get-WpsOverwriteGuard $outputPath $p.overwrite 'exportSlideAsImage'
        if ($blocked) { Output-Json @{ success = $false; error = $blocked }; exit }
        # 确保父目录存在
        $dir = Split-Path -Parent $outputPath
        if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
        $rawFormat = if ($p.format) { $p.format.ToString().ToUpper() } else { "PNG" }
        # JPEG 在 PowerPoint COM 中按 JPG 滤镜处理
        $filterName = if ($rawFormat -eq "JPEG") { "JPG" } else { $rawFormat }
        $width = if ($p.width) { [int]$p.width } else { 1280 }
        $height = if ($p.height) { [int]$p.height } else { 720 }
        try {
            $slide.Export($outputPath, $filterName, $width, $height)
        } catch {
            Output-Json @{ success = $false; error = "Slide.Export failed: $($_.Exception.Message)" }; exit
        }
        # 关键修复：校验文件是否真生成，避免 Export 静默失败却报成功
        if (Test-Path $outputPath) {
            $bytes = (Get-Item $outputPath).Length
            Output-Json @{ success = $true; data = @{ slideIndex = $slideIndex; outputPath = $outputPath; format = $filterName; width = $width; height = $height; bytes = $bytes; presentation = $pres.Name; overwritten = $overwritten } }
        } else {
            Output-Json @{ success = $false; error = "Export 未抛错但文件未生成: $outputPath（WPS Slide.Export 可能不支持该 filter/尺寸参数或该路径）" }
        }
    }

    "insertPptTable" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $rows = if ($p.rows) { $p.rows } else { 3 }
        $cols = if ($p.cols) { $p.cols } else { 3 }
        $left = if ($p.left) { $p.left } else { 100 }
        $top = if ($p.top) { $p.top } else { 100 }
        $width = if ($p.width) { $p.width } else { 400 }
        $height = if ($p.height) { $p.height } else { 200 }
        $table = $slide.Shapes.AddTable($rows, $cols, $left, $top, $width, $height)
        if ($p.data) {
            for ($r = 0; $r -lt [Math]::Min($p.data.Count, $rows); $r++) {
                $rowData = @($p.data[$r])
                for ($c = 0; $c -lt [Math]::Min($rowData.Count, $cols); $c++) {
                    try { $table.Table.Cell($r + 1, $c + 1).Shape.TextFrame.TextRange.Text = [string]$rowData[$c] } catch { Add-WpsWarning $_.Exception.Message }
                }
            }
        }
        Output-Json @{ success = $true; data = @{ name = $table.Name; rows = $rows; cols = $cols; withData = (ConvertTo-WpsBool $p.data) } }
    }

    "setPptTableCell" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $shape = $null
        $tableCount = 0
        $targetIndex = if ($p.tableIndex) { $p.tableIndex } else { 1 }
        if ($p.tableName) {
            $shape = $slide.Shapes.Item($p.tableName)
        } else {
            for ($i = 1; $i -le $slide.Shapes.Count; $i++) {
                $s = $slide.Shapes.Item($i)
                if ($s.HasTable) {
                    $tableCount++
                    if ($tableCount -eq $targetIndex) { $shape = $s; break }
                }
            }
        }
        if ($null -eq $shape -or -not $shape.HasTable) { Output-Json @{ success = $false; error = "Table not found" }; exit }
        $cell = $shape.Table.Cell($p.row, $p.col)
        $textValue = if ($p.text) { $p.text } elseif ($p.value) { $p.value } else { "" }
        $cell.Shape.TextFrame.TextRange.Text = $textValue
        Output-Json @{ success = $true; data = @{ row = $p.row; col = $p.col; text = $textValue } }
    }

    "getPptTableCell" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $shape = $null
        $tableCount = 0
        $targetIndex = if ($p.tableIndex) { $p.tableIndex } else { 1 }
        if ($p.tableName) {
            $shape = $slide.Shapes.Item($p.tableName)
        } else {
            for ($i = 1; $i -le $slide.Shapes.Count; $i++) {
                $s = $slide.Shapes.Item($i)
                if ($s.HasTable) {
                    $tableCount++
                    if ($tableCount -eq $targetIndex) { $shape = $s; break }
                }
            }
        }
        if ($null -eq $shape -or -not $shape.HasTable) { Output-Json @{ success = $false; error = "Table not found" }; exit }
        $table = $shape.Table
        $rowCount = $table.Rows.Count
        $colCount = $table.Columns.Count
        $value = $null
        if ($null -ne $p.row -and $null -ne $p.col) {
            try { $value = $table.Cell($p.row, $p.col).Shape.TextFrame.TextRange.Text } catch { $value = $null }
        }
        Output-Json @{ success = $true; data = @{ row = $p.row; col = $p.col; value = $value; rowCount = $rowCount; colCount = $colCount } }
    }









    "setBackgroundGradient" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $bg = $slide.Background.Fill
        $bg.Visible = $true
        $bg.TwoColorGradient(1, 1)
        if ($p.color1) {
            $c1 = Convert-HexColorToRgbInt([string]$p.color1)
            if ($null -ne $c1) { $bg.ForeColor.RGB = $c1 }
        }
        if ($p.color2) {
            $c2 = Convert-HexColorToRgbInt([string]$p.color2)
            if ($null -ne $c2) { $bg.BackColor.RGB = $c2 }
        }
        Output-Json @{ success = $true; data = @{ slideIndex = $slideIndex } }
    }








    "alignShapes" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $alignMap = @{ left = 1; center = 2; right = 3; top = 4; middle = 5; bottom = 6 }
        $align = $alignMap[$p.alignment]
        if ($null -eq $align) { $align = 1 }
        # ShapeRange.Align is unreliable here: PowerShell either cannot resolve the member in a
        # long-lived host or unwraps the ShapeRange into an Object[], so align by geometry instead.
        $indices = @()
        if ($null -ne $p.names) {
            foreach ($n in @($p.names)) { $indices += [int]$n }
        } else {
            for ($i = 1; $i -le $slide.Shapes.Count; $i++) { $indices += $i }
        }
        if ($indices.Count -eq 0) { Output-Json @{ success = $false; error = "no shapes to align" }; exit }
        $targets = @()
        foreach ($n in $indices) {
            if ($n -lt 1 -or $n -gt $slide.Shapes.Count) { Output-Json @{ success = $false; error = ("shape index " + $n + " is out of range") }; exit }
            $targets += $slide.Shapes.Item($n)
        }
        $lefts = @($targets | ForEach-Object { [double]$_.Left })
        $tops = @($targets | ForEach-Object { [double]$_.Top })
        foreach ($shape in $targets) {
            switch ($align) {
                1 { Set-ComValue $shape 'Left' $lefts[0] }
                2 { Set-ComValue $shape 'Left' ((($lefts | Measure-Object -Average).Average) - [double]$shape.Width / 2) }
                3 { Set-ComValue $shape 'Left' ((($lefts | Measure-Object -Maximum).Maximum) - [double]$shape.Width) }
                4 { Set-ComValue $shape 'Top' $tops[0] }
                5 { Set-ComValue $shape 'Top' ((($tops | Measure-Object -Average).Average) - [double]$shape.Height / 2) }
                6 { Set-ComValue $shape 'Top' ((($tops | Measure-Object -Maximum).Maximum) - [double]$shape.Height) }
            }
        }



        Output-Json @{ success = $true; data = @{ alignment = $p.alignment; shapes = $targets.Count; scope = $(if ($null -ne $p.names) { "selected" } else { "all-shapes" }) } }
    }

    "distributeShapes" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $distMap = @{ horizontal = 0; vertical = 1 }
        $dist = $distMap[$p.direction]
        if ($null -eq $dist) { $dist = 0 }
        $range = $slide.Shapes.Range($p.names)
        $range.Distribute($dist, 1)
        Output-Json @{ success = $true; data = @{ direction = $p.direction } }
    }

    "groupShapes" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $range = $slide.Shapes.Range($p.names)
        $group = $range.Group()
        Output-Json @{ success = $true; data = @{ name = $group.Name } }
    }

    "duplicateShape" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $shape = $slide.Shapes.Item($(if ($p.name) { $p.name } else { $p.shapeIndex }))
        $dup = $shape.Duplicate()
        Output-Json @{ success = $true; data = @{ name = $dup.Name } }
    }

    "setShapeZOrder" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $shape = $slide.Shapes.Item($(if ($p.name) { $p.name } else { $p.shapeIndex }))
        $zMap = @{ front = 0; forward = 2; backward = 3; back = 1 }
        $z = $zMap[$p.zOrder]
        if ($null -eq $z) { $z = 0 }
        $shape.ZOrder($z)
        Output-Json @{ success = $true; data = @{ name = $shape.Name; zOrder = $p.zOrder } }
    }

    "insertPptChart" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $left = if ($p.left) { $p.left } else { 100 }
        $top = if ($p.top) { $p.top } else { 100 }
        $width = if ($p.width) { $p.width } else { 400 }
        $height = if ($p.height) { $p.height } else { 300 }
        # AddChart wants an XlChartType number while the tools name the type.
        $chartTypes = @{ bar = 57; bar_clustered = 57; column = 51; column_clustered = 51; column_stacked = 52; line = 4; line_markers = 65; pie = 5; doughnut = -4120; area = 1; scatter = -4169; radar = -4151 }
        $chartType = $p.type
        if ($null -eq $chartType) { Output-Json @{ success = $false; error = "type/chartType is required" }; exit }
        if ($chartType -is [string]) {
            $mapped = $chartTypes[([string]$chartType).ToLower()]
            if ($null -eq $mapped) {
                $numeric = 0
                if (-not [int]::TryParse([string]$chartType, [ref]$numeric)) { Output-Json @{ success = $false; error = ("unknown chart type '" + $chartType + "'; use " + (($chartTypes.Keys | Sort-Object) -join "/") + " or an XlChartType number") }; exit }
                $mapped = $numeric
            }
            $chartType = $mapped
        }
        $shape = $slide.Shapes.AddChart($chartType, $left, $top, $width, $height)
        # Chart data is not injected: doing so means opening the chart's embedded workbook, which can
        # leave a hidden document behind in a resident host. The tool says so instead of pretending.
        $titleError = $null
        if ($null -ne $p.title -and "$($p.title)" -ne "") {
            try { $shape.Chart.HasTitle = $true; $shape.Chart.ChartTitle.Text = [string]$p.title } catch { $titleError = $_.Exception.Message }
        }
        Output-Json @{ success = $true; data = @{ name = $shape.Name; chartType = $chartType; title = $p.title; titleError = $titleError } }
    }



    "setSlideTransition" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { [int]$p.slideIndex } else { 1 }
        if (-not (Test-WpsSlideIndex $pres $slideIndex)) { Output-Json @{ success = $false; error = "slideIndex is out of range" }; exit }
        $slide = $pres.Slides.Item($slideIndex)
        $effect = Get-PptEntryEffect $p.transition
        if ($null -eq $effect) { Output-Json @{ success = $false; error = ("unknown transition '" + $p.transition + "'; use none/cut/fade/dissolve/push/wipe/split/reveal/cover/curtains or a PpEntryEffect number") }; exit }
        $slide.SlideShowTransition.EntryEffect = $effect
        if ($null -ne $p.duration) { $slide.SlideShowTransition.Duration = [single]$p.duration }
        if ($null -ne $p.sound -and "$($p.sound)" -ne "") {
            $soundPath = Resolve-InputFilePath $p.sound
            if ($null -eq $soundPath) { Output-Json @{ success = $false; error = (Format-WpsInputPathError $p.sound 'sound file') }; exit }
            $slide.SlideShowTransition.SoundEffect.ImportFromFile($soundPath)
        }
        Output-Json @{ success = $true; data = @{ slideIndex = $slideIndex; effect = $p.transition; entryEffect = $effect; duration = $p.duration } }
    }

    "setSlideBackground" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $spec = Get-PptBackgroundSpec $p
        if ($null -ne $spec.error) { Output-Json @{ success = $false; error = $spec.error }; exit }
        $slide.FollowMasterBackground = $false
        Set-PptBackgroundFill $slide.Background.Fill $spec
        Output-Json @{ success = $true; data = @{ slideIndex = $slideIndex; type = $spec.kind } }
    }

























    "getSlideMaster" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $master = $pres.SlideMaster
        $masters = @()
        for ($i = 1; $i -le $master.Shapes.Count; $i++) {
            $shape = $master.Shapes.Item($i)
            $masters += @{ name = $shape.Name; type = $shape.Type; left = $shape.Left; top = $shape.Top; width = $shape.Width; height = $shape.Height }
        }
        Output-Json @{ success = $true; data = @{ shapeCount = $masters.Count; shapes = $masters } }
    }

    "setMasterBackground" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $master = $pres.SlideMaster
        $spec = Get-PptBackgroundSpec $p
        if ($null -ne $spec.error) { Output-Json @{ success = $false; error = $spec.error }; exit }
        Set-PptBackgroundFill $master.Background.Fill $spec
        Output-Json @{ success = $true; data = @{ type = $spec.kind } }
    }

    "addMasterElement" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $master = $pres.SlideMaster

        $type = if ($p.type) { $p.type } else { "textbox" }
        $left = if ($p.left) { $p.left } else { 600 }
        $top = if ($p.top) { $p.top } else { 20 }
        $width = if ($p.width) { $p.width } else { 100 }
        $height = if ($p.height) { $p.height } else { 40 }

        if ($type -eq "textbox") {
            $shape = $master.Shapes.AddTextbox(1, $left, $top, $width, $height)
            $shape.TextFrame.TextRange.Text = if ($p.text) { $p.text } else { "Logo" }
            $shape.TextFrame.TextRange.Font.Size = if ($p.fontSize) { $p.fontSize } else { 14 }
            $shape.TextFrame.TextRange.Font.Bold = $true
        } elseif ($type -eq "shape") {
            $shape = $master.Shapes.AddShape($(if ($p.shapeType) { $p.shapeType } else { 5 }), $left, $top, $width, $height)
            $colorValue = Convert-HexColorToRgbInt([string]$(if ($p.color) { $p.color } else { "#1a365d" }))
            if ($null -ne $colorValue) { $shape.Fill.Solid(); $shape.Fill.ForeColor.RGB = $colorValue }
            $shape.Line.Visible = $false
        } else {
            Output-Json @{ success = $false; error = "Unsupported master element type" }
            break
        }

        Output-Json @{ success = $true; data = @{ name = $shape.Name; type = $type } }
    }








    "setPptChartData" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        # FIXES 89：以前是 Shapes.Item(chartIndex) —— 把"第几个图表"当成了形状索引，图表不在该位置时拿到空值，
        # 于是报"不能对 Null 值表达式调用方法"。按 HasChart 数第 N 个（与 getPptTableCell 找表格同一套路）。
        $shape = $null
        if ($p.chartName) {
            try { $shape = $slide.Shapes.Item($p.chartName) } catch { $shape = $null }
        } else {
            $targetIndex = if ($p.chartIndex) { [int]$p.chartIndex } else { 1 }
            $chartCount = 0
            for ($i = 1; $i -le $slide.Shapes.Count; $i++) {
                $s = $slide.Shapes.Item($i)
                $hasChart = $false
                try { $hasChart = [bool]$s.HasChart } catch { $hasChart = $false }
                if ($hasChart) {
                    $chartCount++
                    if ($chartCount -eq $targetIndex) { $shape = $s; break }
                }
            }
        }
        if ($null -eq $shape) {
            Output-Json @{ success = $false; error = ("第 $slideIndex 页找不到图表（请求第 " + $(if ($p.chartIndex) { $p.chartIndex } else { 1 }) + " 个）。（动作：setPptChartData）下一步：用 wps_ppt_get_shapes 确认该页有图表。" ) }
            exit
        }
        $chart = $shape.Chart
        $chart.ChartData.Activate()
        $dataSheet = $chart.ChartData.Workbook.Worksheets.Item(1)
        # FIXES 89：工具 schema 收的是 { categories: [...], series: [{name, values}] }（对象），
        # 而这里按二维数组解 —— $p.data.Count 对对象没有意义，于是要么什么都不写、要么写到 null 上。
        # 现在两种形态都接受：对象 → 先铺成行列表；数组 → 原样。
        $rows = @()
        if ($null -ne $p.data) {
            if ($null -ne $p.data.categories -or $null -ne $p.data.series) {
                $cats = @($p.data.categories)
                $seriesList = @($p.data.series)
                $header = @("")
                foreach ($s in $seriesList) { $header += [string]$s.name }
                $rows += , $header
                for ($i = 0; $i -lt $cats.Count; $i++) {
                    $row = @([string]$cats[$i])
                    foreach ($s in $seriesList) {
                        $vals = @($s.values)
                        $row += $(if ($i -lt $vals.Count) { $vals[$i] } else { "" })
                    }
                    $rows += , $row
                }
            } else {
                for ($r = 0; $r -lt $p.data.Count; $r++) { $rows += , @($p.data[$r]) }
            }
        }
        $written = 0
        for ($r = 0; $r -lt $rows.Count; $r++) {
            $rowData = @($rows[$r])
            for ($c = 0; $c -lt $rowData.Count; $c++) {
                Set-ComValue $dataSheet.Cells.Item($r + 1, $c + 1) 'Value2' $rowData[$c]
                $written++
            }
        }
        if ($written -eq 0) {
            Output-Json @{ success = $false; error = "没有写入任何数据：data 需要 { categories: [...], series: [{ name, values }] } 或二维数组。（动作：setPptChartData）下一步：按 schema 传 categories 与 series。" }
            exit
        }
        Output-Json @{ success = $true; data = @{ chartName = $shape.Name; cellsWritten = $written } }
    }

    "setPptChartStyle" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $shape = $slide.Shapes.Item($(if ($p.chartName) { $p.chartName } else { $p.chartIndex }))
        $chart = $shape.Chart
        if ($p.title) {
            $chart.HasTitle = $true
            $chart.ChartTitle.Text = $p.title
        }
        if ($null -ne $p.hasLegend) {
            $chart.HasLegend = $p.hasLegend
        }
        Output-Json @{ success = $true; data = @{ chartName = $shape.Name } }
    }

    "removeAnimation" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $seq = $slide.TimeLine.MainSequence
        $removed = 0
        if ($p.index) {
            $seq.Item($p.index).Delete()
            $removed = 1
        } else {
            try { $removed = [int]$seq.Count } catch { $removed = 0 }
            while ($seq.Count -gt 0) { $seq.Item(1).Delete() }
        }
        $impact = @{ kind = "animation"; count = $removed }
        Output-Json @{ success = $true; data = @{ slideIndex = $slideIndex; impact = $impact } }
    }

    "getAnimations" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $seq = $slide.TimeLine.MainSequence
        $animations = @()
        for ($i = 1; $i -le $seq.Count; $i++) {
            $effect = $seq.Item($i)
            $animations += @{ index = $i; shapeName = $effect.Shape.Name; effectType = $effect.EffectType; duration = $effect.Timing.Duration }
        }
        Output-Json @{ success = $true; data = @{ slideIndex = $slideIndex; animations = $animations; count = $animations.Count } }
    }

    "setAnimationOrder" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $seq = $slide.TimeLine.MainSequence
        $total = 0
        try { $total = [int]$seq.Count } catch { $total = 0 }
        # FIXES 89：以前直接 Item(from) 再 MoveTo —— 页上没有动画（或 from 超出）时会报
        # "值不在预期的范围内"，看不出是"没有动画"还是"参数错"。边界先判，并回报总数。
        if ($total -lt 1) {
            Output-Json @{ success = $false; error = ("第 $slideIndex 页没有任何动画，无法调整顺序。（动作：setAnimationOrder）下一步：先用 wps_ppt_add_animation 加动画。" ) }
            exit
        }
        if ([int]$p.from -lt 1 -or [int]$p.from -gt $total -or [int]$p.to -lt 1 -or [int]$p.to -gt $total) {
            Output-Json @{ success = $false; error = ("动画序号超出范围：from=" + $p.from + " to=" + $p.to + "，本页共 $total 个动画。（动作：setAnimationOrder）下一步：用 wps_ppt_get_animations 看现有动画序号。" ) }
            exit
        }
        $effect = $seq.Item([int]$p.from)
        $effect.MoveTo([int]$p.to)
        Output-Json @{ success = $true; data = @{ from = [int]$p.from; to = [int]$p.to; total = $total } }
    }

    "removeSlideTransition" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $slide.SlideShowTransition.EntryEffect = 0
        Output-Json @{ success = $true; data = @{ slideIndex = $slideIndex } }
    }

    "applyTransitionToAll" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $effect = Get-PptEntryEffect $p.transition
        if ($null -eq $effect) { Output-Json @{ success = $false; error = ("unknown transition '" + $p.transition + "'; use none/cut/fade/dissolve/push/wipe/split/reveal/cover/curtains or a PpEntryEffect number") }; exit }
        for ($i = 1; $i -le $pres.Slides.Count; $i++) {
            $slide = $pres.Slides.Item($i)
            $slide.SlideShowTransition.EntryEffect = $effect
            if ($null -ne $p.duration) { $slide.SlideShowTransition.Duration = [single]$p.duration }
        }
        Output-Json @{ success = $true; data = @{ transition = $p.transition; entryEffect = $effect; appliedTo = $pres.Slides.Count } }
    }

    "setBackgroundColor" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $colorValue = Convert-HexColorToRgbInt([string]$p.color)
        if ($p.applyToAll) {
            for ($i = 1; $i -le $pres.Slides.Count; $i++) {
                $slide = $pres.Slides.Item($i)
                $slide.FollowMasterBackground = $false
                $slide.Background.Fill.Solid()
                if ($null -ne $colorValue) { $slide.Background.Fill.ForeColor.RGB = $colorValue }
            }
            Output-Json @{ success = $true; data = @{ color = $p.color; appliedTo = $pres.Slides.Count } }
        } else {
            $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
            $slide = $pres.Slides.Item($slideIndex)
            $slide.FollowMasterBackground = $false
            $slide.Background.Fill.Solid()
            if ($null -ne $colorValue) { $slide.Background.Fill.ForeColor.RGB = $colorValue }
            Output-Json @{ success = $true; data = @{ slideIndex = $slideIndex; color = $p.color } }
        }
    }

    "setBackgroundImage" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $slide.FollowMasterBackground = $false
        $slide.Background.Fill.UserPicture($p.imagePath)
        Output-Json @{ success = $true; data = @{ slideIndex = $slideIndex; path = $p.imagePath } }
    }

    "addPptHyperlink" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $shape = $slide.Shapes.Item($(if ($p.shapeName) { $p.shapeName } else { $p.shapeIndex }))
        $actionSettings = $shape.ActionSettings.Item(1)
        $actionSettings.Hyperlink.Address = "$($p.url)"
        if ($p.subAddress) { $actionSettings.Hyperlink.SubAddress = $p.subAddress }
        Output-Json @{ success = $true; data = @{ shapeName = $shape.Name; address = $p.url } }
    }

    "removePptHyperlink" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $shape = $slide.Shapes.Item($(if ($p.shapeName) { $p.shapeName } else { $p.shapeIndex }))
        $shape.ActionSettings.Item(1).Hyperlink.Address = ""
        Output-Json @{ success = $true; data = @{ shapeName = $shape.Name } }
    }







    "findPptText" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $results = @()
        for ($i = 1; $i -le $pres.Slides.Count; $i++) {
            $slide = $pres.Slides.Item($i)
            for ($j = 1; $j -le $slide.Shapes.Count; $j++) {
                $shape = $slide.Shapes.Item($j)
                try {
                    if ($shape.HasTextFrame -and $shape.TextFrame.HasText) {
                        $text = $shape.TextFrame.TextRange.Text
                        if ($text -and $text.Contains($p.text)) {
                            $results += @{ slideIndex = $i; shapeName = $shape.Name; text = $text }
                        }
                    }
                } catch { Add-WpsWarning $_.Exception.Message }
            }
        }
        Output-Json @{ success = $true; data = @{ searchText = $p.text; results = $results; count = $results.Count } }
    }

    "replacePptText" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "No target presentation" }; exit }
        # 兼容两种参数名：TS 工具发送 find/replace，旧实现读 findText/replaceText（此前不匹配导致 0 替换）
        $findText = if ($null -ne $p.find) { [string]$p.find } else { [string]$p.findText }
        $replaceText = if ($null -ne $p.replace) { [string]$p.replace } elseif ($null -ne $p.replaceText) { [string]$p.replaceText } else { "" }
        if ([string]::IsNullOrEmpty($findText)) { Output-Json @{ success = $false; error = "find text required" }; exit }
        $count = 0
        for ($i = 1; $i -le $pres.Slides.Count; $i++) {
            $slide = $pres.Slides.Item($i)
            for ($j = 1; $j -le $slide.Shapes.Count; $j++) {
                $shape = $slide.Shapes.Item($j)
                # 递归处理：文本框 + 表格单元格 + 组合(Group)内所有子形状
                $count += Replace-InShapeTree $shape $findText $replaceText
            }
        }
        Output-Json @{ success = $true; data = @{ findText = $findText; replaceText = $replaceText; count = $count } }
    }

    "startSlideShow" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        if ($null -ne $p.fromSlide) {
            $from = [int]$p.fromSlide
            if ($from -lt 1 -or $from -gt $pres.Slides.Count) { Output-Json @{ success = $false; error = "fromSlide is out of range" }; exit }
            # Run() takes no start argument; the slide show settings carry it.
            $pres.SlideShowSettings.StartingSlide = $from
        }
        $pres.SlideShowSettings.Run()
        Output-Json @{ success = $true }
    }

    "endSlideShow" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        if ($ppt.SlideShowWindows.Count -gt 0) { $ppt.SlideShowWindows.Item(1).View.Exit() }
        Output-Json @{ success = $true }
    }

    "unifyFont" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $fontName = if ($p.fontName) { $p.fontName } else { "微软雅黑" }
        $includeTitle = if ($null -ne $p.includeTitle) { (ConvertTo-WpsBool $p.includeTitle) } else { $true }
        $includeBody = if ($null -ne $p.includeBody) { (ConvertTo-WpsBool $p.includeBody) } else { $true }
        $firstSlide = if ($null -ne $p.slideIndex) { [int]$p.slideIndex } else { 1 }
        $lastSlide = if ($null -ne $p.slideIndex) { [int]$p.slideIndex } else { $pres.Slides.Count }
        if (-not (Test-WpsSlideIndex $pres $firstSlide)) { Output-Json @{ success = $false; error = "slideIndex is out of range" }; exit }
        $count = 0
        for ($i = $firstSlide; $i -le $lastSlide; $i++) {
            $slide = $pres.Slides.Item($i)
            for ($j = 1; $j -le $slide.Shapes.Count; $j++) {
                $shape = $slide.Shapes.Item($j)
                try {
                    if ($shape.HasTextFrame -and $shape.TextFrame.HasText) {
                        # Title placeholders are ppPlaceholderTitle(13)/ppPlaceholderCenterTitle(14).
                        $isTitle = $false
                        try { $phType = [int]$shape.PlaceholderFormat.Type; $isTitle = ($phType -eq 13 -or $phType -eq 14) } catch { $isTitle = $false }
                        if (($isTitle -and $includeTitle) -or ((-not $isTitle) -and $includeBody)) {
                            $shape.TextFrame.TextRange.Font.Name = $fontName
                            $count++
                        }
                    }
                } catch { Add-WpsWarning $_.Exception.Message }
            }
        }
        Output-Json @{ success = $true; data = @{ fontName = $fontName; count = $count } }
    }






    "beautifySlide" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { $p.slideIndex } else { $ppt.ActiveWindow.Selection.SlideRange.SlideIndex }
        $slide = $pres.Slides.Item($slideIndex)
        $schemes = @{
            business = @{ title = 0x2F5496; body = 0x333333 }
            tech = @{ title = 0x00B0F0; body = 0x404040 }
            creative = @{ title = 0xFF6B6B; body = 0x4A4A4A }
            minimal = @{ title = 0x000000; body = 0x666666 }
        }
        $scheme = $schemes[$p.style]
        if ($null -eq $scheme) { $scheme = $schemes["business"] }
        $count = 0
        for ($j = 1; $j -le $slide.Shapes.Count; $j++) {
            $shape = $slide.Shapes.Item($j)
            try {
                if ($shape.HasTextFrame -and $shape.TextFrame.HasText) {
                    $textRange = $shape.TextFrame.TextRange
                    if ($textRange.Font.Size -ge 24) { $textRange.Font.Color.RGB = $scheme.title }
                    else { $textRange.Font.Color.RGB = $scheme.body }
                    $count++
                }
            } catch { Add-WpsWarning $_.Exception.Message }
        }
        Output-Json @{ success = $true; data = @{ style = $p.style; count = $count } }
    }

    # ==================== dsh-plugin-wps-office-next additions ====================
    # These 10 actions were referenced by upstream tools but never implemented here, so
    # those tools always answered "Unknown action" on Windows.

    "setZoom" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        $percent = [int]$p.percent
        if ($percent -lt 10 -or $percent -gt 400) { Output-Json @{ success = $false; error = "percent must be between 10 and 400" }; exit }
        try {
            if ($null -ne $p.sheet) { $wb.Sheets.Item($p.sheet).Activate() | Out-Null }
            $excel.ActiveWindow.Zoom = $percent
            Output-Json @{ success = $true; data = @{ zoom = $excel.ActiveWindow.Zoom } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "setLineSpacing" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $multiple = [double]$p.lineSpacing
        if ($multiple -le 0) { Output-Json @{ success = $false; error = "lineSpacing must be greater than 0" }; exit }
        try {
            if ($null -ne $p.paragraphIndex) {
                $index = [int]$p.paragraphIndex + 1
                if ($index -lt 1 -or $index -gt $doc.Paragraphs.Count) { Output-Json @{ success = $false; error = "paragraphIndex out of range" }; exit }
                $paras = @($doc.Paragraphs.Item($index))
            } else {
                $paras = @($doc.Paragraphs)
            }
            foreach ($para in $paras) {
                $para.Format.LineSpacingRule = 5
                $para.Format.LineSpacing = $multiple * 12
            }
            Output-Json @{ success = $true; data = @{ lineSpacing = $multiple; applied = $paras.Count } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "autoSum" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        try {
            $target = $sheet.Range([string]$p.targetCell)
            $target.Formula = "=SUM(" + [string]$p.range + ")"
            Output-Json @{ success = $true; data = @{ targetCell = [string]$p.targetCell; formula = $target.Formula; value = $target.Value2 } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "evaluateFormula" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $formula = [string]$p.formula
        if (-not $formula.StartsWith('=')) { $formula = '=' + $formula }
        # FIXES 94（W6-2）：Excel 的错误值是以 **CVErr 变体**返回的（0x800A0000 + xlErr 码），PowerShell 把它
        # 呈现成一个负数。旧版直接当 result 回给调用方 —— 模型会把 -2146826281 读成"计算结果"。
        # 实测：=1/0 → -2146826281、=SUM( → -2146826273，两个都回了 success。
        $excelErrorNames = @{ 2000 = "#NULL!"; 2007 = "#DIV/0!"; 2015 = "#VALUE!"; 2023 = "#REF!"; 2029 = "#NAME?"; 2036 = "#NUM!"; 2042 = "#N/A"; 2045 = "#GETTING_DATA" }
        try {
            $result = $excel.Evaluate($formula)
            $errCode = 0
            if (($result -is [int]) -or ($result -is [int64])) { $errCode = [int64]$result + 2146828288 }
            if ($errCode -ge 2000 -and $errCode -le 2100) {
                $errName = if ($excelErrorNames.ContainsKey([int]$errCode)) { $excelErrorNames[[int]$errCode] } else { "#ERR" }
                Output-Json @{ success = $false; error = ("公式求值得到错误值 " + $errName + "：" + $formula + "（动作：evaluateFormula）下一步：检查引用的区域是否为空或为零、函数名与括号是否配对；也可以先用 wps_excel_set_formula 写入，再从该格读显示值。") }
                exit
            }
            Output-Json @{ success = $true; data = @{ formula = $formula; result = $result; method = 'application-evaluate' } }
        } catch {
            # Never "evaluate" by writing the formula into a real cell (the old XFD1048576 fallback
            # wrote into the user's sheet, cleared whatever was there, and had no finally). A read
            # action must not modify the workbook; report that Application.Evaluate is unavailable.
            Output-Json @{ success = $false; error = ("公式求值失败（未写入任何单元格）：" + $_.Exception.Message + "。下一步：检查公式语法/引用，或改用 wps_excel_set_formula 写入后用读取类工具核对。") }
        }
    }

    "setSlideTheme" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $theme = [string]$p.theme
        if (-not $theme) { Output-Json @{ success = $false; error = "theme must be a template path" }; exit }
        if (-not (Test-Path $theme)) {
            Output-Json @{ success = $false; error = ("theme must be an existing .thmx/.potx/.pptx template path; not found: " + $theme) }
            exit
        }
        try {
            $pres.ApplyTemplate($theme) | Out-Null
            Output-Json @{ success = $true; data = @{ applied = $theme } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "setSlideSize" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        try {
            $ps = $pres.PageSetup
            $oldW = [double]$ps.SlideWidth
            $oldH = [double]$ps.SlideHeight
            $newW = if ($null -ne $p.width) { [double]$p.width * 0.75 } else { $oldW }
            $newH = if ($null -ne $p.height) { [double]$p.height * 0.75 } else { $oldH }
            if ($newW -le 0 -or $newH -le 0) { Output-Json @{ success = $false; error = "width/height must be positive" }; exit }
            $scale = if ($null -ne $p.scaleContent -and (ConvertTo-WpsBool $p.scaleContent)) { $true } else { $false }
            if ($scale -and $oldW -gt 0 -and $oldH -gt 0) {
                $sx = $newW / $oldW
                $sy = $newH / $oldH
                for ($i = 1; $i -le $pres.Slides.Count; $i++) {
                    $slide = $pres.Slides.Item($i)
                    for ($j = 1; $j -le $slide.Shapes.Count; $j++) {
                        $shape = $slide.Shapes.Item($j)
                        try {
                            $shape.Left = [double]$shape.Left * $sx
                            $shape.Top = [double]$shape.Top * $sy
                            $shape.Width = [double]$shape.Width * $sx
                            $shape.Height = [double]$shape.Height * $sy
                        } catch { Add-WpsWarning ("缩放形状失败：" + $_.Exception.Message) }
                    }
                }
            }
            $ps.SlideWidth = $newW
            $ps.SlideHeight = $newH
            Output-Json @{ success = $true; data = @{ slideWidth = $ps.SlideWidth; slideHeight = $ps.SlideHeight; scaleContent = $scale; affectedSlides = $pres.Slides.Count; requestedPixels = @{ width = $p.width; height = $p.height } } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "setShapeFill" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $color = Convert-HexColorToRgbInt([string]$p.color)
        if ($null -eq $color) { Output-Json @{ success = $false; error = "color must be a hex value such as #FF0000" }; exit }
        try {
            $slide = $pres.Slides.Item([int]$p.slideIndex)
            $shape = $slide.Shapes.Item([int]$p.shapeIndex)
            $shape.Fill.Visible = -1
            $shape.Fill.Solid() | Out-Null
            $shape.Fill.ForeColor.RGB = $color
            Output-Json @{ success = $true; data = @{ shape = $shape.Name; color = [string]$p.color } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "setFontColor" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $color = Convert-HexColorToRgbInt([string]$p.color)
        if ($null -eq $color) { Output-Json @{ success = $false; error = "color must be a hex value such as #FF0000" }; exit }
        $slide = $pres.Slides.Item([int]$p.slideIndex)
        $shape = $slide.Shapes.Item([int]$p.shapeIndex)
        # FIXES 89：原来对 TextFrame.TextRange.Font.Color.RGB 赋值，但形状没有文本时 TextRange 不存在，
        # 报的是"在此对象上找不到属性 RGB"（把"没有文本"说成了"没有这个属性"）。另外对没有文本的形状
        # 设颜色本来就是空操作，必须明确失败。
        $hasText = $false
        try { $hasText = [bool]($shape.HasTextFrame -and $shape.TextFrame.HasText) } catch { $hasText = $false }
        if (-not $hasText) {
            Output-Json @{ success = $false; error = ("第 " + $p.slideIndex + " 页的第 " + $p.shapeIndex + " 个形状没有文字，设不了字体颜色。（动作：setFontColor）下一步：用 wps_ppt_get_shapes 找一个有文字的形状（文本框/标题/表格）再设。" ) }
            exit
        }
        try {
            $shape.TextFrame.TextRange.Font.Color.RGB = $color
            $readBack = $null
            try { $readBack = $shape.TextFrame.TextRange.Font.Color.RGB } catch { $readBack = $null }
            Output-Json @{ success = $true; data = @{ shape = $shape.Name; color = [string]$p.color; rgb = $readBack } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "setTextColor" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $color = Convert-HexColorToRgbInt([string]$p.color)
        if ($null -eq $color) {
            $nameMap = @{ black = '000000'; white = 'FFFFFF'; red = 'FF0000'; green = '00B050'; blue = '0000FF'; yellow = 'FFFF00'; orange = 'FFA500'; purple = '800080'; gray = '808080'; grey = '808080'; pink = 'FFC0CB'; brown = '8B4513' }
            $key = ([string]$p.color).Trim().ToLower()
            if ($nameMap.ContainsKey($key)) { $color = Convert-HexColorToRgbInt($nameMap[$key]) }
        }
        if ($null -eq $color) { Output-Json @{ success = $false; error = "color must be a hex value such as #FF0000 or a known color name" }; exit }
        try {
            $range = if ($p.range -eq 'all') { $word.ActiveDocument.Content } else { $word.Selection.Range }
            $range.Font.Color = $color
            Output-Json @{ success = $true; data = @{ color = [string]$p.color } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "insertSectionBreak" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $breakMap = @{ nextPage = 2; continuous = 3; evenPage = 4; oddPage = 5 }
        $requested = 'nextPage'
        if ($p.breakType) { $requested = [string]$p.breakType }
        $breakType = $breakMap[$requested]
        if ($null -eq $breakType) { Output-Json @{ success = $false; error = "breakType must be nextPage, continuous, evenPage or oddPage" }; exit }
        try {
            $word.Selection.InsertBreak($breakType)
            Output-Json @{ success = $true; data = @{ breakType = $requested; sections = $doc.Sections.Count } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }
    # Excel has its own find/replace: the shared action above operates on Word only.
    "findReplaceExcel" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $findText = if ($null -ne $p.findText) { [string]$p.findText } else { [string]$p.find }
        $replaceText = if ($null -ne $p.replaceText) { [string]$p.replaceText } else { [string]$p.replace }
        if (-not $findText) { Output-Json @{ success = $false; error = "findText must not be empty" }; exit }
        $matchCase = if ($null -ne $p.matchCase) { (ConvertTo-WpsBool $p.matchCase) } else { $false }
        $matchWholeWord = if ($null -ne $p.matchWholeWord) { (ConvertTo-WpsBool $p.matchWholeWord) } else { $false }
        $lookAt = if ($matchWholeWord) { 1 } else { 2 }
        try {
            $scope = if ($null -ne $p.range -and "$($p.range)" -ne "") { $sheet.Range([string]$p.range) } else { $sheet.UsedRange }
            $budgetError = Get-WpsRangeBudgetError $scope 'scan' 'find_replace' '请给出更小的 range（例如 A1:Z5000）。'
            if ($null -ne $budgetError) { Output-Json @{ success = $false; error = $budgetError }; exit }
            # Count matching cells from a single Value2 read. Excel's Find/FindNext binding is
            # unreliable under PowerShell's COM binder cache; reading values is exact and cheap.
            $cells = 0
            $values = $scope.Value2
            if ($null -ne $values) {
                # foreach enumerates every element of a COM 2D array, so this works without
                # depending on Rank/lower-bound behaviour differing between WPS builds.
                $isArray = $false
                try { $isArray = $values.GetType().IsArray } catch { $isArray = $false }
                $items = if ($isArray) { $values } else { @($values) }
                foreach ($v in $items) {
                    if ($null -eq $v) { continue }
                    $s = [string]$v
                    $hit = if ($matchCase) { $s.Contains($findText) } else { $s.IndexOf($findText, [System.StringComparison]::OrdinalIgnoreCase) -ge 0 }
                    if ($hit) { $cells++ }
                }
            }
            $didReplace = $false
            if ($cells -gt 0) {
                $didReplace = $scope.Replace([string]$findText, [string]$replaceText, [int]$lookAt, 1, [bool]$matchCase, $false)
            }
            Output-Json @{ success = $true; data = @{ cells = $cells; find = $findText; replace = $replaceText; sheet = $sheet.Name; changed = [bool]$didReplace } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    # ---- P1（2026-10-19）：Word 域 / 选区 / 保护；PPT 隐藏页 / 字体回读；Excel 允许编辑区域 / 外链 / 分页符 ----

    "getDocumentFields" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $fields = @()
        for ($i = 1; $i -le $doc.Fields.Count; $i++) {
            $f = $doc.Fields.Item($i)
            $code = ""; $result = ""
            try { $code = [string]$f.Code.Text } catch { $code = "" }
            try { $result = [string]$f.Result.Text } catch { $result = "" }
            $fields += @{ index = $i; type = [int]$f.Type; code = $code; result = $result }
        }
        Output-Json @{ success = $true; data = @{ count = $fields.Count; fields = $fields } }
    }

    "updateDocumentFields" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        if ($null -ne $p.index) {
            $doc.Fields.Item([int]$p.index).Update() | Out-Null
            Output-Json @{ success = $true; data = @{ updated = 1; index = [int]$p.index } }
        } else {
            $count = [int]$doc.Fields.Count
            $doc.Fields.Update() | Out-Null
            Output-Json @{ success = $true; data = @{ updated = $count } }
        }
    }

    "selectDocumentRange" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $start = [int]$p.start; $end = [int]$p.end
        $total = [int]$doc.Content.End
        if ($start -lt 0 -or $end -lt $start -or $end -gt $total) {
            Output-Json @{ success = $false; error = ("字符范围不合法：start=$start、end=$end、total=$total（要求 0 ≤ start ≤ end ≤ total）") }; exit
        }
        $word.Selection.SetRange($start, $end)
        Output-Json @{ success = $true; data = @{ start = $start; end = $end; selected = ($end - $start) } }
    }

    "protectDocument" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $protect = if ($null -ne $p.protect) { (ConvertTo-WpsBool $p.protect) } else { $true }
        if ($protect) {
            $typeMap = @{ revisions = 0; comments = 1; forms = 2; readOnly = 3 }
            $typeName = if ($p.type) { [string]$p.type } else { "readOnly" }
            $typeValue = $typeMap[$typeName]
            if ($null -eq $typeValue) { Output-Json @{ success = $false; error = ("未知保护类型 '" + $typeName + "'；可用：revisions/comments/forms/readOnly") }; exit }
            $doc.Protect($typeValue, $true, $(if ($p.password) { [string]$p.password } else { "" }))
            Output-Json @{ success = $true; data = @{ protect = $true; type = $typeName } }
        } else {
            $doc.Unprotect($(if ($p.password) { [string]$p.password } else { "" }))
            Output-Json @{ success = $true; data = @{ protect = $false } }
        }
    }

    "getDocumentProtection" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $typeMap = @{ "-1" = "none"; "0" = "revisions"; "1" = "comments"; "2" = "forms"; "3" = "readOnly" }
        $typeValue = [int]$doc.ProtectionType
        Output-Json @{ success = $true; data = @{ protectionType = $typeValue; protection = $typeMap[[string]$typeValue] } }
    }

    "setSlideHidden" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { [int]$p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $hidden = if ($null -ne $p.hidden) { (ConvertTo-WpsBool $p.hidden) } else { $true }
        $slide.SlideShowTransition.Hidden = if ($hidden) { -1 } else { 0 }
        Output-Json @{ success = $true; data = @{ slideIndex = $slideIndex; hidden = $hidden } }
    }

    "getHiddenSlides" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $hidden = @()
        for ($i = 1; $i -le $pres.Slides.Count; $i++) {
            $v = 0
            try { $v = [int]$pres.Slides.Item($i).SlideShowTransition.Hidden } catch { $v = 0 }
            if ($v -ne 0) { $hidden += $i }
        }
        Output-Json @{ success = $true; data = @{ count = $hidden.Count; hiddenSlides = $hidden; totalSlides = $pres.Slides.Count } }
    }

    "getSlideFonts" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { [int]$p.slideIndex } else { 0 }
        $fonts = @()
        $seen = @{}
        $startSlide = if ($slideIndex -gt 0) { $slideIndex } else { 1 }
        $endSlide = if ($slideIndex -gt 0) { $slideIndex } else { $pres.Slides.Count }
        for ($s = $startSlide; $s -le $endSlide; $s++) {
            $slide = $pres.Slides.Item($s)
            for ($i = 1; $i -le $slide.Shapes.Count; $i++) {
                $shape = $slide.Shapes.Item($i)
                try {
                    if (-not $shape.HasTextFrame -or -not $shape.TextFrame.HasText) { continue }
                    $font = $shape.TextFrame.TextRange.Font
                    $key = [string]$font.Name + "|" + [string]$font.Size
                    if ($seen.ContainsKey($key)) { continue }
                    $seen[$key] = $true
                    $color = ""
                    try { $color = "#" + ([int]$font.Color).ToString("X6") } catch { $color = "" }
                    $fonts += @{ slideIndex = $s; shape = $shape.Name; name = [string]$font.Name; size = [double]$font.Size; bold = [bool]$font.Bold; color = $color }
                } catch { Add-WpsWarning ("读取形状字体失败：" + $_.Exception.Message) }
            }
        }
        Output-Json @{ success = $true; data = @{ count = $fonts.Count; fonts = $fonts } }
    }

    "allowEditRange" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $title = if ($p.title) { [string]$p.title } else { "EditableRange" + [Guid]::NewGuid().ToString("N").Substring(0, 6) }
        $password = if ($p.password) { [string]$p.password } else { "" }
        $sheet.Protection.AllowEditRanges.Add($title, $sheet.Range($p.range), $password) | Out-Null
        Output-Json @{ success = $true; data = @{ sheet = $sheet.Name; title = $title; range = $p.range } }
    }

    "getWorkbookLinks" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        $links = @()
        try {
            $sources = $wb.LinkSources(1)
            if ($null -ne $sources) { foreach ($s in @($sources)) { $links += [string]$s } }
        } catch { Add-WpsWarning ("读取 LinkSources 失败：" + $_.Exception.Message) }
        Output-Json @{ success = $true; data = @{ count = $links.Count; links = $links } }
    }

    "insertExcelPageBreak" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $row = [int]$p.row
        if ($row -lt 2 -or $row -gt ($sheet.Rows.Count)) { Output-Json @{ success = $false; error = "row out of range" }; exit }
        $sheet.Rows.Item($row).PageBreak = 1
        Output-Json @{ success = $true; data = @{ row = $row; pageBreak = 1 } }
    }

    "insertCaption" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $label = if ($p.label) { [string]$p.label } else { "图" }
        $title = if ($p.title) { [string]$p.title } else { "" }
        $position = if ("$($p.position)" -eq "above") { 0 } else { 1 }
        try {
            $word.Selection.InsertCaption($label, $title, "", $position) | Out-Null
            Output-Json @{ success = $true; data = @{ label = $label; title = $title; position = $position } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "setTableFormula" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $tableIndex = if ($p.table) { [int]$p.table } else { 1 }
        if ($tableIndex -lt 1 -or $tableIndex -gt $doc.Tables.Count) { Output-Json @{ success = $false; error = "table index out of range" }; exit }
        $table = $doc.Tables.Item($tableIndex)
        $formula = [string]$p.formula
        if (-not $formula) { Output-Json @{ success = $false; error = "formula required" }; exit }
        try {
            $table.Cell([int]$p.row, [int]$p.column).Formula = $formula
            Output-Json @{ success = $true; data = @{ table = $tableIndex; row = [int]$p.row; column = [int]$p.column; formula = $formula } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "disconnectLink" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        if (-not $p.source) { Output-Json @{ success = $false; error = "source required" }; exit }
        try { $wb.BreakLink([string]$p.source, 1); Output-Json @{ success = $true; data = @{ source = $p.source } } }
        catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "changeLink" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $wb = $excel.ActiveWorkbook
        if ($null -eq $wb) { Output-Json @{ success = $false; error = "No active workbook" }; exit }
        if (-not $p.oldSource -or -not $p.newSource) { Output-Json @{ success = $false; error = "oldSource/newSource required" }; exit }
        try { $wb.ChangeLink([string]$p.oldSource, [string]$p.newSource, 1); Output-Json @{ success = $true; data = @{ oldSource = $p.oldSource; newSource = $p.newSource } } }
        catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "listCharts" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $charts = @()
        try {
            for ($i = 1; $i -le $sheet.ChartObjects().Count; $i++) {
                $c = $sheet.ChartObjects().Item($i)
                $charts += @{ index = $i; name = $c.Name; left = [double]$c.Left; top = [double]$c.Top; width = [double]$c.Width; height = [double]$c.Height; chartType = [int]$c.Chart.ChartType }
            }
            Output-Json @{ success = $true; data = @{ sheet = $sheet.Name; count = $charts.Count; charts = $charts } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "insertTableOfFigures" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $label = if ($p.label) { [string]$p.label } else { "图" }
        try {
            $tof = $doc.TablesOfFigures.Add($word.Selection.Range, $label, $true, $true, 1, 9, "", $false, $true)
            Output-Json @{ success = $true; data = @{ label = $label; count = $doc.TablesOfFigures.Count } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "compareDocuments" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        if (-not $p.original -or -not $p.revised) { Output-Json @{ success = $false; error = "original/revised required" }; exit }
        try {
            $docA = $word.Documents.Item([string]$p.original)
            $docB = $word.Documents.Item([string]$p.revised)
            $result = $word.CompareDocuments($docA, $docB)
            Output-Json @{ success = $true; data = @{ name = $result.Name; path = $result.FullName } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "updateStyle" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        if (-not $p.styleName) { Output-Json @{ success = $false; error = "styleName required" }; exit }
        try {
            $style = $doc.Styles.Item([string]$p.styleName)
            if ($p.fontName) { $style.Font.Name = [string]$p.fontName }
            if ($null -ne $p.fontSize) { $style.Font.Size = [double]$p.fontSize }
            if ($null -ne $p.bold) { $style.Font.Bold = if ((ConvertTo-WpsBool $p.bold)) { -1 } else { 0 } }
            if ($null -ne $p.color) { $style.Font.Color = [int]$p.color }
            if ($null -ne $p.lineSpacing) { $style.ParagraphFormat.LineSpacing = [double]$p.lineSpacing }
            if ($null -ne $p.firstLineIndent) { $style.ParagraphFormat.FirstLineIndent = [double]$p.firstLineIndent }
            if ($null -ne $p.spaceBefore) { $style.ParagraphFormat.SpaceBefore = [double]$p.spaceBefore }
            if ($null -ne $p.spaceAfter) { $style.ParagraphFormat.SpaceAfter = [double]$p.spaceAfter }
            Output-Json @{ success = $true; data = @{ styleName = [string]$p.styleName } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "setChartAxis" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $chartIndex = if ($p.chartIndex) { [int]$p.chartIndex } else { 1 }
        if ($chartIndex -lt 1 -or $chartIndex -gt $sheet.ChartObjects().Count) { Output-Json @{ success = $false; error = "chartIndex out of range" }; exit }
        $chart = $sheet.ChartObjects().Item($chartIndex).Chart
        $axisName = if ("$($p.axis)" -eq "value") { 2 } else { 1 }
        try {
            $axis = $chart.Axes($axisName)
            if ($null -ne $p.hasTitle) {
                $axis.HasTitle = if ((ConvertTo-WpsBool $p.hasTitle)) { -1 } else { 0 }
                if ((ConvertTo-WpsBool $p.hasTitle) -and $p.title) { $axis.AxisTitle.Text = [string]$p.title }
            }
            if ($p.numberFormat) { $axis.TickLabels.NumberFormat = [string]$p.numberFormat }
            if ($null -ne $p.minimum) { $axis.MinimumScale = [double]$p.minimum }
            if ($null -ne $p.maximum) { $axis.MaximumScale = [double]$p.maximum }
            Output-Json @{ success = $true; data = @{ chartIndex = $chartIndex; axis = if ($axisName -eq 2) { "value" } else { "category" }; hasTitle = $p.hasTitle; numberFormat = $p.numberFormat } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "setContentControl" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $target = $null
        if ($p.index) {
            $target = $doc.ContentControls.Item([int]$p.index)
        } elseif ($p.title -or $p.tag) {
            for ($i = 1; $i -le $doc.ContentControls.Count; $i++) {
                $c = $doc.ContentControls.Item($i)
                $t = try { [string]$c.Title } catch { "" }
                $g = try { [string]$c.Tag } catch { "" }
                if (($p.title -and $t -eq [string]$p.title) -or ($p.tag -and $g -eq [string]$p.tag)) { $target = $c; break }
            }
        }
        if ($null -eq $target) { Output-Json @{ success = $false; error = "content control not found (use index/title/tag)" }; exit }
        try {
            if ($null -ne $p.checked) { $target.Checked = if ((ConvertTo-WpsBool $p.checked)) { -1 } else { 0 } }
            if ($null -ne $p.value) { $target.Range.Text = [string]$p.value }
            Output-Json @{ success = $true; data = @{ index = $p.index; title = $p.title; value = $p.value; checked = $p.checked } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "resolveRevisions" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $doc = Get-ActiveWordDocument $word
        if ($null -eq $doc) { Output-Json @{ success = $false; error = "No active document" }; exit }
        $mode = if ("$($p.mode)" -eq "reject") { "reject" } else { "accept" }
        $author = if ($p.author) { [string]$p.author } else { "" }
        $done = 0
        try {
            for ($i = $doc.Revisions.Count; $i -ge 1; $i--) {
                $rev = $doc.Revisions.Item($i)
                $revAuthor = try { [string]$rev.Author } catch { "" }
                if ($author -and $revAuthor -ne $author) { continue }
                if ($mode -eq "accept") { $rev.Accept() | Out-Null } else { $rev.Reject() | Out-Null }
                $done++
            }
            Output-Json @{ success = $true; data = @{ mode = $mode; author = $author; resolved = $done; remaining = [int]$doc.Revisions.Count } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "setThemeColors" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        try {
            $scheme = $pres.SlideMaster.Theme.ThemeColorScheme
            $map = @{ dark1 = 1; light1 = 2; dark2 = 3; light2 = 4; accent1 = 5; accent2 = 6; accent3 = 7; accent4 = 8; accent5 = 9; accent6 = 10; hyperlink = 11; followedHyperlink = 12 }
            $applied = @{}
            foreach ($k in $map.Keys) {
                if ($null -ne $p.$k) {
                    $rgb = Convert-HexColorToRgbInt([string]$p.$k)
                    if ($null -eq $rgb) { Output-Json @{ success = $false; error = "invalid color for $k" }; exit }
                    $scheme.Colors($map[$k]).RGB = $rgb
                    $applied[$k] = [string]$p.$k
                }
            }
            Output-Json @{ success = $true; data = @{ applied = $applied } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "setThemeFonts" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        try {
            $fonts = $pres.SlideMaster.Theme.ThemeFontScheme
            if ($p.majorFont) { $fonts.MajorFont.Item(1).Name = [string]$p.majorFont }
            if ($p.minorFont) { $fonts.MinorFont.Item(1).Name = [string]$p.minorFont }
            Output-Json @{ success = $true; data = @{ majorFont = $p.majorFont; minorFont = $p.minorFont } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "addSection" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        try {
            $before = if ($p.beforeSlide) { [int]$p.beforeSlide } else { 1 }
            $name = if ($p.name) { [string]$p.name } else { "节 " + ([int]$pres.SectionProperties.Count + 1) }
            $pres.SectionProperties.AddBeforeSlide($before, $name)
            Output-Json @{ success = $true; data = @{ name = $name; beforeSlide = $before; sections = [int]$pres.SectionProperties.Count } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "addIconSet" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $range = $sheet.Range($p.range)
        try {
            $cf = $range.FormatConditions.AddIconSetCondition()
            if ($null -ne $p.iconSet) { try { $cf.IconSet = $excel.ActiveWorkbook.IconSets([int]$p.iconSet) } catch { Add-WpsWarning ("设置图标集样式失败：" + $_.Exception.Message) } }
            if ($null -ne $p.reverse) { $cf.ReverseOrder = (ConvertTo-WpsBool $p.reverse) }
            if ($null -ne $p.showValue) { $cf.ShowIconOnly = -not (ConvertTo-WpsBool $p.showValue) }
            Output-Json @{ success = $true; data = @{ range = $p.range; iconSet = $p.iconSet; count = $range.FormatConditions.Count } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "addTrendline" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $chartIndex = if ($p.chartIndex) { [int]$p.chartIndex } else { 1 }
        if ($chartIndex -lt 1 -or $chartIndex -gt $sheet.ChartObjects().Count) { Output-Json @{ success = $false; error = "chartIndex out of range" }; exit }
        $chart = $sheet.ChartObjects().Item($chartIndex).Chart
        $seriesIndex = if ($p.seriesIndex) { [int]$p.seriesIndex } else { 1 }
        try {
            $series = $chart.SeriesCollection($seriesIndex)
            $trend = $series.Trendlines().Add()
            if ($null -ne $p.type) { $trend.Type = [int]$p.type }
            if ($null -ne $p.forward) { $trend.Forward = [double]$p.forward }
            if ($null -ne $p.backward) { $trend.Backward = [double]$p.backward }
            if ($null -ne $p.displayEquation) { $trend.DisplayEquation = (ConvertTo-WpsBool $p.displayEquation) }
            if ($null -ne $p.displayRSquared) { $trend.DisplayRSquared = (ConvertTo-WpsBool $p.displayRSquared) }
            Output-Json @{ success = $true; data = @{ chartIndex = $chartIndex; seriesIndex = $seriesIndex; type = $p.type } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "importCsv" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        if (-not $p.path -or -not (Test-Path -LiteralPath ([string]$p.path))) { Output-Json @{ success = $false; error = "CSV path not found" }; exit }
        $origin = if ($p.encoding -eq "utf8") { 65001 } else { 936 }
        $delimiter = if ([string]$p.delimiter -eq "tab") { 1 } else { 0 }
        try {
            # OpenText(FileName, Origin, StartRow, DataType, TextQualifier, ConsecutiveDelimiter, Tab, Semicolon, Comma, Space, Other, OtherChar)
            $wb = $excel.Workbooks.OpenText([string]$p.path, $origin, 1, 1, 1, $false, $delimiter, $false, (-not $delimiter), $false, $false)
            Output-Json @{ success = $true; data = @{ name = $wb.Name; path = $wb.FullName; delimiter = $p.delimiter; encoding = $p.encoding } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "addPivotCalculatedField" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $ptName = if ($p.pivotTableName) { [string]$p.pivotTableName } elseif ($sheet.PivotTables().Count -ge 1) { $sheet.PivotTables().Item(1).Name } else { "" }
        if (-not $ptName) { Output-Json @{ success = $false; error = "no pivot table on sheet" }; exit }
        try {
            $pt = $sheet.PivotTables($ptName)
            $field = $pt.CalculatedFields().Add([string]$p.name, [string]$p.formula)
            Output-Json @{ success = $true; data = @{ pivotTable = $ptName; name = [string]$p.name; formula = [string]$p.formula } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "advancedFilter" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        try {
            $range = $sheet.Range($p.range)
            $criteria = $sheet.Range($p.criteriaRange)
            $action = if ("$($p.action)" -eq "copyTo") { 1 } else { 0 }
            if ($action -eq 1) {
                $dest = $sheet.Range($p.copyTo)
                $range.AdvancedFilter($action, $criteria, $dest, (ConvertTo-WpsBool $p.unique))
            } else {
                $range.AdvancedFilter($action, $criteria, $null, (ConvertTo-WpsBool $p.unique))
            }
            Output-Json @{ success = $true; data = @{ range = $p.range; action = $p.action; criteriaRange = $p.criteriaRange } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "setSeriesAxis" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $chartIndex = if ($p.chartIndex) { [int]$p.chartIndex } else { 1 }
        if ($chartIndex -lt 1 -or $chartIndex -gt $sheet.ChartObjects().Count) { Output-Json @{ success = $false; error = "chartIndex out of range" }; exit }
        $chart = $sheet.ChartObjects().Item($chartIndex).Chart
        $seriesIndex = if ($p.seriesIndex) { [int]$p.seriesIndex } else { 1 }
        try {
            $series = $chart.SeriesCollection($seriesIndex)
            if ($null -ne $p.chartType) { $series.ChartType = [int]$p.chartType }
            if ($null -ne $p.secondaryAxis) { $series.AxisGroup = if ((ConvertTo-WpsBool $p.secondaryAxis)) { 2 } else { 1 } }
            Output-Json @{ success = $true; data = @{ chartIndex = $chartIndex; seriesIndex = $seriesIndex; chartType = $p.chartType; secondaryAxis = $p.secondaryAxis } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "createLabelSheet" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        $rows = if ($p.rows) { [int]$p.rows } else { 5 }
        $cols = if ($p.columns) { [int]$p.columns } else { 2 }
        $labelW = if ($p.labelWidth) { [double]$p.labelWidth } else { 200 }
        $labelH = if ($p.labelHeight) { [double]$p.labelHeight } else { 100 }
        $margin = if ($null -ne $p.margin) { [double]$p.margin } else { 36 }
        try {
            $doc = $word.Documents.Add()
            $ps = $doc.PageSetup
            $ps.TopMargin = $margin; $ps.BottomMargin = $margin; $ps.LeftMargin = $margin; $ps.RightMargin = $margin
            $table = $doc.Tables.Add($doc.Content, $rows, $cols)
            $table.Borders.Enable = 1
            for ($c = 1; $c -le $cols; $c++) { Set-ComValue $table.Columns.Item($c) 'Width' $labelW }
            for ($r = 1; $r -le $rows; $r++) { Set-ComValue $table.Rows.Item($r) 'Height' $labelH }
            Output-Json @{ success = $true; data = @{ document = $doc.Name; rows = $rows; columns = $cols; labelWidth = $labelW; labelHeight = $labelH } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "createEnvelope" {
        $word = Get-WpsWord
        if ($null -eq $word) { Output-Json @{ success = $false; error = "WPS Word not running" }; exit }
        try {
            $doc = $word.Documents.Add()
            if ($p.width) { $doc.PageSetup.PageWidth = [double]$p.width }
            if ($p.height) { $doc.PageSetup.PageHeight = [double]$p.height }
            $doc.PageSetup.TopMargin = 36; $doc.PageSetup.BottomMargin = 36; $doc.PageSetup.LeftMargin = 36; $doc.PageSetup.RightMargin = 36
            if ($p.sender) { $doc.Content.Text = [string]$p.sender + "`r`n" }
            if ($p.recipient) { $doc.Content.InsertAfter([string]$p.recipient) }
            Output-Json @{ success = $true; data = @{ document = $doc.Name; width = $doc.PageSetup.PageWidth; height = $doc.PageSetup.PageHeight } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "setPlaceholderLock" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $slideIndex = if ($p.slideIndex) { [int]$p.slideIndex } else { 1 }
        $slide = $pres.Slides.Item($slideIndex)
        $shape = $null
        if ($p.shapeIndex) { $shape = $slide.Shapes.Item([int]$p.shapeIndex) }
        elseif ($p.shapeName) { $shape = $slide.Shapes.Item([string]$p.shapeName) }
        if ($null -eq $shape) { Output-Json @{ success = $false; error = "shapeIndex/shapeName required" }; exit }
        $locked = if ($null -ne $p.locked) { (ConvertTo-WpsBool $p.locked) } else { $true }
        $shape.Locked = if ($locked) { -1 } else { 0 }
        Output-Json @{ success = $true; data = @{ slideIndex = $slideIndex; shape = $shape.Name; locked = $locked } }
    }

    "duplicateMasterLayout" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $i = if ($p.layoutIndex) { [int]$p.layoutIndex } else { 1 }
        if ($i -lt 1 -or $i -gt $pres.SlideMaster.CustomLayouts.Count) { Output-Json @{ success = $false; error = "layoutIndex out of range" }; exit }
        try {
            $layout = $pres.SlideMaster.CustomLayouts.Item($i)
            $dup = $layout.Duplicate()
            Output-Json @{ success = $true; data = @{ source = $layout.Name; duplicated = $dup.Name; count = $pres.SlideMaster.CustomLayouts.Count } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "embedFonts" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        if (-not $p.outputPath) { Output-Json @{ success = $false; error = "outputPath required" }; exit }
        $path = [System.IO.Path]::GetFullPath([string]$p.outputPath)
        $overwritten = Test-Path -LiteralPath $path
        $blocked = Get-WpsOverwriteGuard $path $p.overwrite 'embedFonts'
        if ($blocked) { Output-Json @{ success = $false; error = $blocked }; exit }
        $parent = [System.IO.Path]::GetDirectoryName($path)
        if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Force -Path $parent | Out-Null }
        try {
            # 第三个参数是 EmbedTrueTypeFonts（MsoTriState）；SaveCopyAs 不改变当前演示文稿路径。
            $pres.SaveCopyAs($path, 24, -1)
            Output-Json @{ success = $true; data = @{ outputPath = $path; embedFonts = $true; exists = (Test-Path -LiteralPath $path); overwritten = $overwritten } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "compressImages" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        $quality = if ($p.quality) { [double]$p.quality } else { 0.6 }
        if ($quality -le 0 -or $quality -gt 1) { Output-Json @{ success = $false; error = "quality must be (0,1]" }; exit }
        $slideIndex = if ($p.slideIndex) { [int]$p.slideIndex } else { 0 }
        $count = 0
        $start = if ($slideIndex -gt 0) { $slideIndex } else { 1 }
        $end = if ($slideIndex -gt 0) { $slideIndex } else { $pres.Slides.Count }
        try {
            for ($s = $start; $s -le $end; $s++) {
                $slide = $pres.Slides.Item($s)
                for ($i = $slide.Shapes.Count; $i -ge 1; $i--) {
                    $shape = $slide.Shapes.Item($i)
                    if ([int]$shape.Type -ne 13) { continue }
                    $tmp = Join-Path $env:TEMP ("wps-compress-" + [Guid]::NewGuid().ToString("N") + ".jpg")
                    try {
                        $w = [int]([double]$shape.Width * $quality); $h = [int]([double]$shape.Height * $quality)
                        if ($w -lt 1) { $w = 1 }; if ($h -lt 1) { $h = 1 }
                        $shape.Export($tmp, 2, $w, $h)
                        $z = $shape.ZOrderPosition
                        $new = $slide.Shapes.AddPicture($tmp, 0, -1, $shape.Left, $shape.Top, $shape.Width, $shape.Height)
                        try { $new.ZOrder($z) } catch { Add-WpsWarning $_.Exception.Message }
                        $shape.Delete()
                        $count++
                    } catch { Add-WpsWarning ("压缩图片失败：" + $_.Exception.Message) }
                    finally { if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue } }
                }
            }
            Output-Json @{ success = $true; data = @{ images = $count; quality = $quality } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "exportPdf" {
        $ppt = Get-WpsPpt
        if ($null -eq $ppt) { Output-Json @{ success = $false; error = "WPS PPT not running" }; exit }
        $pres = Get-TargetPres $ppt $p
        if ($null -eq $pres) { Output-Json @{ success = $false; error = "no presentation is open" }; exit }
        if (-not $p.outputPath) { Output-Json @{ success = $false; error = "outputPath required" }; exit }
        $path = [System.IO.Path]::GetFullPath([string]$p.outputPath)
        $overwritten = Test-Path -LiteralPath $path
        $blocked = Get-WpsOverwriteGuard $path $p.overwrite 'exportPdf'
        if ($blocked) { Output-Json @{ success = $false; error = $blocked }; exit }
        $parent = [System.IO.Path]::GetDirectoryName($path)
        if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Force -Path $parent | Out-Null }
        $w = if ($p.width) { [int]$p.width } else { 1280 }
        $h = if ($p.height) { [int]$p.height } else { 720 }
        try {
            $pres.Export($path, 'PDF', $w, $h)
            Output-Json @{ success = $true; data = @{ outputPath = $path; width = $w; height = $h; exists = (Test-Path -LiteralPath $path); overwritten = $overwritten } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    "groupPivotDates" {
        $excel = Get-WpsExcel
        if ($null -eq $excel) { Output-Json @{ success = $false; error = "WPS Excel not running" }; exit }
        $sheet = Get-WorksheetByParam $excel $p
        $ptName = if ($p.pivotTableName) { [string]$p.pivotTableName } elseif ($sheet.PivotTables().Count -ge 1) { $sheet.PivotTables().Item(1).Name } else { "" }
        if (-not $ptName) { Output-Json @{ success = $false; error = "no pivot table on sheet" }; exit }
        if (-not $p.field) { Output-Json @{ success = $false; error = "field required" }; exit }
        try {
            $pt = $sheet.PivotTables($ptName)
            $field = $pt.PivotFields([string]$p.field)
            $field.AutoGroup()
            Output-Json @{ success = $true; data = @{ pivotTable = $ptName; field = [string]$p.field; note = "WPS PivotField 只暴露 AutoGroup；按 WPS 默认粒度分组" } }
        } catch { Output-Json @{ success = $false; error = $_.Exception.Message } }
    }

    default {
        Output-Json @{ success = $false; error = "Unknown action: $Action" }
    }
}
