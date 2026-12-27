# Input: newline-delimited JSON requests on stdin
# Output: newline-delimited JSON responses on stdout
# Pos: Resident WPS COM host. Replaces one PowerShell process per tool call.
#      Owns the single-instance lease (S2): WPS is one shared instance, so two hosts must never
#      drive it at the same time; the second one says so in Chinese instead of interleaving.
#
# Protocol (one JSON object per line, UTF-8):
#   request  {"id": <any>, "action": "<camelCaseAction>", "params": <object>}
#   response {"id": <any>, "ok": <bool>, "result": {success, data|error}, "ms": <int>}
#   control  action "__shutdown" stops the loop.
#
# Only stdout carries protocol frames; the success stream of the action call is
# discarded and the error stream is left for the parent process to capture.

param(
    [string]$Root = $PSScriptRoot
)

$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::InputEncoding = [System.Text.Encoding]::UTF8

# Capture the real process start before dot-sourcing the 580KB action module: the lease compares
# this with Process.StartTime, and taking it after a cold parse/AV scan made a healthy host look
# like a recycled PID (2s tolerance). This must stay above the dot-source.
$script:StartedUtc = [System.Diagnostics.Process]::GetCurrentProcess().StartTime.ToUniversalTime().ToString('o')
$script:WpsResult = $null

. (Join-Path $Root 'wps-actions.ps1')

function Write-Frame([string]$text) {
    [Console]::Out.WriteLine($text)
    [Console]::Out.Flush()
}

function Send-Response($id, $ok, $result, $ms) {
    $payload = @{ id = $id; ok = [bool]$ok; result = $result; ms = $ms }
    if ($script:WpsTouched) { $payload['wpsTouched'] = $true }
    $json = $null
    try { $json = $payload | ConvertTo-Json -Depth 32 -Compress } catch { $json = $null }
    if (-not $json) {
        # Keep the request id: a fallback frame with id 0 is discarded by the client and the call
        # then waits for the full timeout instead of failing immediately.
        $escapedId = 0
        try { $escapedId = [long]$id } catch { $escapedId = 0 }
        $json = '{"id":' + $escapedId + ',"ok":false,"result":{"success":false,"error":"response serialization failed","errorType":"INTERNAL"},"ms":0}'
    }
    Write-Frame $json
}

# ==================== Single-instance lease (S2) ====================
# Why: WPS exposes one shared instance to every automation client. Two DSH sessions each starting
# their own host used to interleave calls into that instance, which looks like "randomly stuck".
# A named mutex makes the second host refuse with a readable reason instead of racing.
#
# The mutex alone is not enough: a host killed while blocked inside COM lingers just long enough
# for the next one to arrive, and a host whose MCP server is gone would hold the lease forever.
# So the lease carries a state file (owner pid + its start time, owning client pid, heartbeat) and
# the newcomer takes over only when the recorded owner is **provably dead**: its process is gone
# (identity checked against startedUtc, so a recycled pid cannot fake liveness), or its client is
# gone, or the lease file is unreadable.
#
# A4（改进指南 §9 P0）：心跳**不再**是接管判据。以前"心跳超过 120s"会被当成过期，于是任何闲置
# 两分钟以上的健康宿主都会被新会话杀掉 —— 而现在心跳只出现在拒绝文案里（诊断用）。
# The state dir and mutex name are overridable so tests (host-lease.test.mjs) can run against a
# throw-away directory and a private mutex without touching a real session lease (FIXES 129).
$script:MutexName = if ($env:WPS_OFFICE_MUTEX_NAME) { $env:WPS_OFFICE_MUTEX_NAME } else { 'Local\dsh-plugin-wps-office-next-com-host' }
$script:StateDir = if ($env:WPS_OFFICE_STATE_DIR) { $env:WPS_OFFICE_STATE_DIR } else { Join-Path $env:USERPROFILE '.wps-office-mcp' }
$script:StateFile = Join-Path $script:StateDir 'com-host.json'
$script:BusySinceUtc = ''
$script:ClientPid = 0
if ($env:WPS_OFFICE_CLIENT_PID) { try { $script:ClientPid = [int]$env:WPS_OFFICE_CLIENT_PID } catch { $script:ClientPid = 0 } }
$script:HostMutex = $null

function Update-HostState([string]$phase, [string]$action = '', [int]$ms = 0) {
    # Best effort by design: bookkeeping must never take an action down.
    $snapshot = [ordered]@{
        phase = $phase
        hostPid = $PID
        clientPid = $script:ClientPid
        startedUtc = $script:StartedUtc
        clientStartedUtc = [string]$env:WPS_OFFICE_CLIENT_STARTED_UTC
        updatedUtc = (Get-Date).ToUniversalTime().ToString('o')
        busySinceUtc = $script:BusySinceUtc
        lastAction = $action
        lastMs = $ms
    }
    try {
        if (-not (Test-Path $script:StateDir)) { New-Item -ItemType Directory -Force -Path $script:StateDir | Out-Null }
        $tmp = $script:StateFile + '.' + $PID + '.tmp'
        [System.IO.File]::WriteAllText($tmp, ($snapshot | ConvertTo-Json -Compress), (New-Object System.Text.UTF8Encoding($false)))
        Move-Item -LiteralPath $tmp -Destination $script:StateFile -Force
    } catch { }
}

function Read-HostState {
    try {
        if (-not (Test-Path $script:StateFile)) { return $null }
        # 显式 UTF8：状态文件由本文件用 UTF8(no BOM) 写出，而 PS 5.1 的 Get-Content 默认按 ANSI 解码，
        # 一旦有中文进了状态（例如路径），读回来就是乱码，租约判断会基于坏数据做决定。
        return (Get-Content -LiteralPath $script:StateFile -Raw -Encoding UTF8 | ConvertFrom-Json)
    } catch { return $null }
}

function Test-ProcessAlive($processId) {
    if ($null -eq $processId) { return $false }
    try { return $null -ne (Get-Process -Id ([int]$processId) -ErrorAction SilentlyContinue) } catch { return $false }
}

# FIXES 96（W5-1）：**PID 会被复用** —— 只看"这个进程号在不在进程表里"，会把早就死掉的宿主判成"还活着"，
# 于是新宿主永远拒绝接管，报「检测到另一个 DSH 会话正在控制 WPS」，而其实一个宿主都没有。
# 实测：租约里 hostPid=41592，系统里 **0 个** wps-com-host.ps1 进程 —— 那个号已被无关进程占用；
# 用户除了手工删 %USERPROFILE%\.wps-office-mcp\com-host.json 之外没有别的办法。
# 租约里本来就记着宿主的启动时刻（startedUtc），拿它核对身份即可分辨复用。
function Test-OwnerAlive($processId, $startedUtc) {
    if (-not (Test-ProcessAlive $processId)) { return $false }
    if ([string]::IsNullOrEmpty($startedUtc)) { return $true }   # 旧租约没这一项：退回只看 PID
    try {
        $proc = Get-Process -Id ([int]$processId) -ErrorAction Stop
        $actual = $proc.StartTime.ToUniversalTime()
        $recorded = ([datetime]::Parse([string]$startedUtc)).ToUniversalTime()
        # 允许 2 秒误差：记录的时刻是宿主自己取的，与进程表里的 StartTime 可能有亚秒级差异。
        return ([math]::Abs(($actual - $recorded).TotalSeconds) -lt 2)
    } catch { return $false }
}

function Get-StaleOwnerReason {
    # $null means "the owner looks alive" - the newcomer must refuse.
    $state = Read-HostState
    if ($null -eq $state) { return 'the lease file is missing or unreadable' }
    if (-not (Test-OwnerAlive $state.hostPid $state.startedUtc)) { return 'the owning host process is gone (or its pid was reused by an unrelated process)' }
    if ([int]$state.clientPid -gt 0 -and -not (Test-ProcessAlive $state.clientPid)) { return 'the DSH/MCP client that owned it is gone' }
    if ([int]$state.clientPid -gt 0 -and -not (Test-OwnerAlive $state.clientPid ([string]$state.clientStartedUtc))) {
        return 'the DSH/MCP client pid was reused by an unrelated process (its start time no longer matches)'
    }
    # A4（改进指南 §9 P0）：**身份核对通过就不再判过期**。
    # 旧行为：心跳超过 $script:StaleHeartbeatSeconds 就把宿主判成过期并杀掉 —— 但心跳只表示
    # "最近有没有业务动作"，空闲的宿主本来就该没有心跳。结果是用户闲置两分钟后新开一个会话，
    # 就会杀掉一个完全健康的宿主（还会在新会话里看起来像"顺利拿到租约"，把问题藏起来）。
    # 现在心跳只作为**诊断信息**出现在拒绝文案里；接管仍然只依据"能证明原宿主/原客户端已死"。
    # 宿主进程真的卡死时，拒绝文案会告诉用户租约文件的位置，可以手工删除（见下面的提示）。
    return $null
}

function Get-HostStateHeartbeatNote {
    # 只用于拒绝文案，不参与任何判定。
    $state = Read-HostState
    if ($null -eq $state) { return '' }
    $age = $null
    try { $age = [int]((Get-Date).ToUniversalTime() - ([datetime]::Parse([string]$state.updatedUtc)).ToUniversalTime()).TotalSeconds } catch { $age = $null }
    if ($null -eq $age) { return '' }
    return '，心跳 ' + $age + 's 前'
}

function Acquire-HostMutex {
    $created = $false
    $mutex = $null
    try { $mutex = New-Object System.Threading.Mutex($true, $script:MutexName, [ref]$created) } catch { return $null }
    if ($created) { return $mutex }
    $taken = $false
    try { $taken = $mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $taken = $true }
    if ($taken) { return $mutex }
    $reason = Get-StaleOwnerReason
    if ($null -eq $reason) { return $null }
    $state = Read-HostState
    # FIXES 96（W5-1）：必须用**身份核对**而不是"PID 还在"来决定要不要杀 —— 否则一个被复用的 PID
    # 会让新宿主去 Stop-Process 一个毫不相干的进程。
    if ($null -ne $state -and (Test-OwnerAlive $state.hostPid $state.startedUtc)) {
        # Only the stale host is stopped. WPS itself is never killed: its documents may hold
        # unsaved work that nobody asked this plugin to throw away.
        try { Stop-Process -Id ([int]$state.hostPid) -Force -ErrorAction SilentlyContinue } catch { }
    }
    try { if ($mutex.WaitOne(5000)) { return $mutex } } catch [System.Threading.AbandonedMutexException] { return $mutex } catch { }
    return $null
}

$script:HostMutex = Acquire-HostMutex
if ($null -eq $script:HostMutex) {
    $state = Read-HostState
    $holder = ''
    if ($null -ne $state -and $state.hostPid) { $holder = '（占用者 hostPid=' + [string]$state.hostPid + '，clientPid=' + [string]$state.clientPid + '，最近动作：' + [string]$state.lastAction + (Get-HostStateHeartbeatNote) + '）' }
    $message = '检测到另一个 DSH 会话或自动化程序正在控制 WPS：本插件同一时间只允许一个宿主，' +
        '以免两个会话交叉操作同一个 WPS 实例（表现为「莫名其妙卡住」）。' +
        '请先关闭那个会话或结束它的 WPS 操作，然后重试。' + $holder +
        '（不要只删除租约文件 ' + $script:StateFile + '：命名互斥量仍被占用，删除只会破坏诊断信息且无法取得租约。' +
        '请先正常关闭占用它的会话；只有确认持有者已不存在时才结束上面的 hostPid，然后重试。）'
    try { Write-Frame ((@{ ready = $false; protocol = 1; error = $message } | ConvertTo-Json -Compress)) } catch { Write-Frame '{"ready":false,"protocol":1,"error":"another COM host is already running"}' }
    exit 1
}
Update-HostState 'starting'

$script:WpsResult = $null

# The action layer is written against Windows PowerShell 5.1 semantics. Spawning the absolute
# path already pins the version; this assertion is the belt to that suspenders: if a different
# PowerShell is somehow used, fail loudly instead of misbehaving subtly.
$psVersion = $PSVersionTable.PSVersion.ToString()
$psMajor = [int]$PSVersionTable.PSVersion.Major
if ($psMajor -ne 5) {
    Write-Frame ('{"ready":false,"protocol":1,"error":"unsupported PowerShell ' + $psVersion + '; this host requires Windows PowerShell 5.1"}')
    exit 1
}

# FIXES 102（A4 定性）：**ready 必须等回收做完再发**。
# 以前这里是「先发 ready，再回收」——而回收里全是针对遗留 WPS 的 COM 调用
# （GetActiveObject / Test-WpsAppUsable / Test-WpsAppHasUnsavedWork / Quit），这条路上**没有任何超时**。
# 后果（实测复现）：
#   ① 客户端看到 ready 就以为宿主可用（它的 30 秒启动兜底**在这一刻就满足了**）；
#   ② 客户端紧接着发的第一个请求排在管道里 —— 宿主此时还没进主循环，根本不读 stdin；
#   ③ 如果那个遗留实例正卡在模态对话框/繁忙状态（本项目一直在防的失效模式），COM 会一直等，
#      于是**第一个请求永远得不到响应**。param-contract 的 2 小时挂起就是这么来的（它有 invoke 无超时）。
# 顺序证据：在"响应到达的那一刻"检查回收记录文件 —— 已经被 Clear-WpsOwnedApps 删掉了，
# 说明响应确实排在回收之后（详见 docs/FIXES.md 102）。
# 把 ready 挪到回收之后：客户端等待的是"宿主真正可用"，卡住时会由它的启动超时报出来，而不是无限等。
#
# FIXES 66: a predecessor that was force-killed (FIXES 65) left WPS instances behind. Now that this
# host holds the lease, reclaim them - unless the recorded owner is still alive, or a document holds
# unsaved work. One file probe when there is nothing to reclaim.
try { $null = Invoke-WpsOrphanReclaim } catch { }
# A previous host may have been force-killed while alerts were suppressed. Restore the external
# WPS process defaults now (only for already-running instances; never starts one).
$alertMarker = Join-Path $script:StateDir 'alerts-suppressed.flag'
if (Test-Path -LiteralPath $alertMarker) {
    try {
        Reset-WpsGlobalAlertDefaults
        Remove-Item -LiteralPath $alertMarker -Force -ErrorAction SilentlyContinue
    } catch { }
}
$script:WpsTouched = $false

Write-Frame ('{"ready":true,"pid":' + $PID + ',"clientPid":' + $script:ClientPid + ',"protocol":1,"psVersion":"' + $psVersion + '","actions":"wps-actions.ps1"}')
Update-HostState 'idle'


# ==================== 会话级目标绑定写前守卫（TARGET_MISMATCH）====================
# 客户端（mcp/src/client/wps-client.ts）在 open/switch/create/saveAs/convertFormat/close 成功后记录本会话目标，
# 并在之后每个非 open/switch/create 写动作的协议顶层附带 guard={app,name}（不再塞进 params）。
# 这里在派发前核对“本次真正要操作的对象”是否就是绑定目标：PPT 的 presentationName / close*(name)
# 只要等于绑定目标就放行，即使它不是当前活动窗口；未指定目标时才核对 Active*。不一致就拒绝执行。
# 只读查找用 Get-WpsAppRegistered：守卫不能因为要核对就启动一个 WPS 实例，也不能经 Get-WpsExcel 等入口启动实例。
$script:TargetGuardBypass = @(
    'openWorkbook', 'openDocument', 'openPresentation',
    'switchWorkbook', 'switchDocument', 'switchPresentation',
    'createWorkbook', 'createDocument', 'createPresentation'
)
$script:TargetGuardKinds = @{
    excel = @{ aliases = @('excel', 'et'); noun = '工作簿'; appLabel = 'WPS表格'; switchTool = 'wps_excel_switch_workbook' }
    word = @{ aliases = @('word', 'wps'); noun = '文档'; appLabel = 'WPS文字'; switchTool = 'wps_word_switch_document' }
    ppt = @{ aliases = @('ppt', 'wpp'); noun = '演示文稿'; appLabel = 'WPS演示'; switchTool = 'wps_ppt_switch_presentation' }
}

function Resolve-TargetGuardKind([string]$app) {
    $a = ([string]$app).Trim().ToLowerInvariant()
    if (-not $a) { return '' }
    foreach ($kind in @('excel', 'word', 'ppt')) {
        if ($script:TargetGuardKinds[$kind].aliases -contains $a) { return $kind }
    }
    return ''
}

function Get-TargetGuardMessage([string]$kind, [string]$activeName, [string]$expectedName, [string]$action, [string]$subject = '当前活动') {
    $info = $script:TargetGuardKinds[$kind]
    if ($null -eq $info) { return '' }
    if ($activeName) {
        $text = 'TARGET_MISMATCH：' + $subject + $info.noun + '是「' + $activeName + '」，会话锁定目标是「' + $expectedName + '」，本次动作未执行，文件未被修改。' +
            '（动作：' + $action + '）下一步：用 ' + $info.switchTool + ' 切回「' + $expectedName + '」，或重新打开/关闭绑定目标后再试。'
    } else {
        $text = 'TARGET_MISMATCH：当前没有打开的' + $info.noun + '（' + $info.appLabel + '未运行，或没有活动' + $info.noun + '），会话锁定目标是「' + $expectedName + '」，本次动作未执行。' +
            '（动作：' + $action + '）下一步：重新打开「' + $expectedName + '」，或用 ' + $info.switchTool + ' 选定目标后再试。'
    }
    # 文案已含「（动作：…）下一步：…」，Format-WpsErrorText 对它原样返回；仍走一遍以保持错误格式单一出口。
    return (Format-WpsErrorText $text $action)
}

function Get-TargetBaseName([string]$value) {
    if ([string]::IsNullOrWhiteSpace($value)) { return '' }
    try { return [System.IO.Path]::GetFileName($value.Trim()) } catch { return $value.Trim() }
}

$script:OwnedRecordActions = @(
    'openWorkbook', 'openDocument', 'openPresentation',
    'switchWorkbook', 'switchDocument', 'switchPresentation',
    'createWorkbook', 'createDocument', 'createPresentation',
    'closeWorkbook', 'closeDocument', 'closePresentation',
    'save', 'saveAs', 'convertToPDF', 'convertFormat',
    'importCsv', 'compareDocuments', 'mailMerge', 'createLabelSheet', 'createEnvelope'
)

while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }
    $line = $line.Trim()
    if ($line.Length -eq 0) { continue }

    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    $script:WpsTouched = $false
    $script:WpsOwnedDirty = $false
    $script:WpsResult = $null
    $req = $null
    try { $req = $line | ConvertFrom-Json } catch { Send-Response 0 $false @{ success = $false; error = 'invalid request json' } 0; continue }

    $id = 0
    if ($null -ne $req.id) { $id = $req.id }
    $action = [string]$req.action
    if (-not $action) { Send-Response $id $false @{ success = $false; error = 'missing action' } 0; continue }
    if ($action -eq '__env') {
        Send-Response $id $true @{ success = $true; data = @{
            psVersion = $PSVersionTable.PSVersion.ToString()
            psMajor = [int]$PSVersionTable.PSVersion.Major
            pid = $PID
            clientPid = $script:ClientPid
            exe = [System.Diagnostics.Process]::GetCurrentProcess().MainModule.FileName
        } } 0
        continue
    }

    # Contract probe: answer what an action accepts without executing anything. Used by
    # scripts/param-contract.mjs to compare every tool schema against the bridge in one pass.
    if ($action -eq '__validateParams') {
        $target = [string]$req.params.action
        $accepted = $script:ActionParamKeys[$target]
        $given = @()
        if ($null -ne $req.params.keys) { $given = @($req.params.keys) }
        $unknown = @()
        if ($null -ne $accepted) { $unknown = @($given | Where-Object { $accepted -notcontains $_ }) }
        $containers = $script:ActionNestedParams[$target]
        Send-Response $id $true @{ success = $true; data = @{
            action = $target
            validated = ($null -ne $accepted)
            accepted = @($accepted)
            given = $given
            unknown = $unknown
            containers = @($containers)
        } } 0
        continue
    }

    if ($action -eq '__shutdown') {
        $script:BusySinceUtc = ''
        # Release the WPS instances this host started; instances that were already running, or that
        # hold unsaved work, are deliberately left alone (FIXES 57).
        $closed = @()
        try { $closed = @(Close-WpsAppsStartedByUs) } catch { $closed = @() }
        # Ownership is settled; the exit net at the end of the file must not quit them again.
        $script:WpsAppOwned = @{}
        Update-HostState 'stopped'
        Send-Response $id $true @{ success = $true; data = @{ message = 'shutdown'; closed = $closed } } 0
        break
    }

    # ---- 会话级目标绑定：只读协议顶层的 guard，绝不从动作参数袋里读取 ----
    $targetApp = ''
    $targetName = ''
    if ($null -ne $req.params) {
        try {
            $reservedProp = $req.params.PSObject.Properties['__targetApp']
            $reservedName = $req.params.PSObject.Properties['__targetName']
            if ($null -ne $reservedProp -or $null -ne $reservedName) {
                $sw.Stop()
                Send-Response $id $false @{ success = $false; error = 'params 不能包含内部字段 __targetApp/__targetName；目标守卫只能由会话绑定施加。'; errorType = 'INVALID_PARAMS' } ([int]$sw.ElapsedMilliseconds)
                continue
            }
        } catch { }
    }
    if ($null -ne $req.guard) {
        try {
            $targetApp = [string]$req.guard.app
            $targetName = [string]$req.guard.name
        } catch { }
    }

    # 写前守卫：有绑定期望 + 非 open/switch/create → 按本次真正要操作的对象核对；不一致 → 拒绝且不执行。
    if ($targetName -and $script:TargetGuardBypass -notcontains $action) {
        $guardKind = Resolve-TargetGuardKind $targetApp
        if ($guardKind) {
            $explicitTarget = ''
            $isClose = ($action -match '^close(Workbook|Document|Presentation)$')
            if ($guardKind -eq 'ppt' -and $null -ne $req.params) {
                try { if ($null -ne $req.params.presentationName) { $explicitTarget = [string]$req.params.presentationName } } catch { }
                if (-not $explicitTarget -and $isClose) {
                    try { if ($null -ne $req.params.name) { $explicitTarget = [string]$req.params.name } } catch { }
                }
            } elseif ($isClose -and $null -ne $req.params) {
                try { if ($null -ne $req.params.name) { $explicitTarget = [string]$req.params.name } } catch { }
            }
            $guardActiveName = ''
            $mismatch = $false
            if ($explicitTarget) {
                # An explicit target is the actual object the bridge will resolve. It may be a
                # non-active presentation/workbook; that is safe when it equals the bound target.
                $guardActiveName = Get-TargetBaseName $explicitTarget
                if ($guardActiveName -ne $targetName) { $mismatch = $true }
            } else {
                $guardApp = $null
                try { $guardApp = Get-WpsAppRegistered $guardKind } catch { $guardApp = $null }
                if ($null -ne $guardApp) {
                    try {
                        $guardActive = $null
                        if ($guardKind -eq 'excel') { $guardActive = $guardApp.ActiveWorkbook }
                        elseif ($guardKind -eq 'word') { $guardActive = $guardApp.ActiveDocument }
                        else { $guardActive = $guardApp.ActivePresentation }
                        if ($null -ne $guardActive) { $guardActiveName = [string]$guardActive.Name }
                    } catch { $guardActiveName = '' }
                }
                if ($guardActiveName -ne $targetName) { $mismatch = $true }
            }
            if ($mismatch) {
                $sw.Stop()
                $guardSubject = if ($explicitTarget) { '本次指定' } else { '当前活动' }
                $guardMsg = Get-TargetGuardMessage $guardKind $guardActiveName $targetName $action $guardSubject
                # 直接回包：不写 $script:WpsResult、不设 BusySince、不经 Invoke-WpsAction（零副作用），
                # 状态文件保持 idle，后续请求照常执行。
                $script:BusySinceUtc = ''
                Update-HostState 'idle' $action ([int]$sw.ElapsedMilliseconds)
                Send-Response $id $false @{ success = $false; error = $guardMsg; errorType = 'TARGET_MISMATCH'; data = @{ targetApp = $guardKind; activeName = $guardActiveName; expectedName = $targetName; action = $action } } ([int]$sw.ElapsedMilliseconds)
                continue
            }
        }
    }

    $paramsJson = '{}'
    if ($null -ne $req.params) {
        try {
            $paramsJson = $req.params | ConvertTo-Json -Depth 32 -Compress
        } catch {
            # Fail closed: running the action with {} after a serialization failure used to turn
            # e.g. close(name) into close(active). Never dispatch when params could not be encoded.
            $sw.Stop()
            Send-Response $id $false @{ success = $false; error = ('params 序列化失败，动作未执行：' + $_.Exception.Message); errorType = 'INVALID_PARAMS' } ([int]$sw.ElapsedMilliseconds)
            continue
        }
    }

    # Published before the call so a watcher can tell "busy since X" from "idle"; a request that
    # never returns therefore leaves a visible timestamp behind instead of a silent gap.
    $script:BusySinceUtc = (Get-Date).ToUniversalTime().ToString('o')
    Update-HostState 'busy' $action 0

    try {
        $null = Invoke-WpsAction -Action $action -Params $paramsJson
    } catch {
        $script:WpsResult = @{ success = $false; error = (Format-WpsErrorText $_.Exception.Message $action); errorType = $_.Exception.GetType().Name }
    }

    $sw.Stop()
    $script:BusySinceUtc = ''
    Update-HostState 'idle' $action ([int]$sw.ElapsedMilliseconds)
    # Refresh the ownership ledger only when this action could change it (or a new owned WPS
    # instance was created). Doing a full COM document enumeration after every read was costly and
    # widened the window where a force-kill could corrupt the ledger.
    if ($script:WpsOwnedDirty -or ($script:WpsTouched -and ($script:OwnedRecordActions -contains $action))) {
        try { $null = Save-WpsOwnedApps } catch { }
    }
    $result = $script:WpsResult
    if ($null -eq $result) { $result = @{ success = $false; error = ('action produced no result: ' + $action) } }
    $ok = $true
    if ($result.success -eq $false) { $ok = $false }
    Send-Response $id $ok $result $sw.ElapsedMilliseconds
}

# Exit net (FIXES 65): the loop above can also end on stdin EOF - a client that closes the pipe or
# exits without sending __shutdown. Cleanup used to live only inside the __shutdown branch, so those
# exits abandoned every WPS instance this host had started. Safe on any path: Close-WpsAppsStartedByUs
# skips instances it did not start and instances that hold unsaved work.
# Note: a force-killed client takes this whole process tree down on Windows before any of this runs,
# so that path is handled by scripts/run-tests.ps1 reaping the headless orphans instead.
$script:BusySinceUtc = ''
try { $null = Close-WpsAppsStartedByUs } catch { }
Update-HostState 'stopped'
