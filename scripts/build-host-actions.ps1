# Input: mcp/scripts/wps-com.ps1 (upstream one-shot COM bridge)
# Output: host/wps-actions.ps1 (dot-sourceable action module exposing Invoke-WpsAction)
# Pos: Reproducible transformation of the one-shot bridge into a resident-host module.
#      Re-run after any upstream re-sync of wps-com.ps1.

param(
    [string]$Source = (Join-Path $PSScriptRoot '..\mcp\scripts\wps-com.ps1'),
    [string]$OutFile = (Join-Path $PSScriptRoot '..\host\wps-actions.ps1')
)

$ErrorActionPreference = 'Stop'

$src = [System.IO.File]::ReadAllText($Source)
# ReadAllText keeps the source BOM as a leading U+FEFF; drop it so we can write exactly one.
$src = $src.TrimStart([char]0xFEFF)

$before = $src
$src = $src -replace '(?s)param\(\s*\[string\]\$Action,\s*\[string\]\$Params\s*=\s*"\{\}"\s*\)', ''
if ($src -eq $before) { throw 'param block not found - upstream layout changed' }

$marker = 'try { $p = $Params | ConvertFrom-Json }'
$idx = $src.IndexOf($marker)
if ($idx -lt 0) { throw 'dispatch boundary not found - upstream layout changed' }
$head = $src.Substring(0, $idx)
$body = $src.Substring($idx)

# Read-only actions (derived from the operation topology) make Get-WpsApp use the registered-only
# lookup: a read must never start WPS or create ownership bookkeeping.
$readActionsPath = Join-Path $PSScriptRoot '..\spec\read-actions.json'
if (-not (Test-Path $readActionsPath)) {
    throw 'missing spec/read-actions.json - run `node scripts/gen-tool-surface.mjs` first (generated from mcp/src/spec/operations.ts)'
}
$readActionsList = @(Get-Content $readActionsPath -Raw -Encoding UTF8 | ConvertFrom-Json | ForEach-Object { [string]$_ })
$readQuoted = @($readActionsList | ForEach-Object { "'" + ($_ -replace "'", "''") + "'" })
$readTable = '$script:WpsReadOnlyActions = @(' + ($readQuoted -join ', ') + ')'
$readMarker = '$script:WpsReadOnlyActions = @() # __READ_ACTIONS__'
if (-not $head.Contains($readMarker)) { throw 'read-only action marker not found in bridge source - layout changed' }
$head = $head.Replace($readMarker, $readTable)

$beforeHead = $head
# Literal (not -replace) so the replacement's $ signs stay literal.
$nl = [string][char]13 + [string][char]10
$oldOutputJson = 'function Output-Json($obj) {' + $nl + '    $obj | ConvertTo-Json -Depth 10 -Compress' + $nl + '}'
$newOutputJson = @'
function Output-Json($obj) {
    if ($null -ne $script:WpsWarnings -and $script:WpsWarnings.Count -gt 0 -and $obj -is [hashtable]) {
        $obj['warnings'] = @($script:WpsWarnings)
        if ($obj.ContainsKey('data') -and $obj['data'] -is [hashtable]) { $obj['data']['warnings'] = @($script:WpsWarnings) }
    }
    if ($null -ne $script:WpsShortfalls -and $script:WpsShortfalls.Count -gt 0 -and $obj -is [hashtable]) {
        $obj['shortfalls'] = @($script:WpsShortfalls)
        if ($obj.ContainsKey('data') -and $obj['data'] -is [hashtable]) { $obj['data']['shortfalls'] = @($script:WpsShortfalls) }
        # R11: a shortfall means the caller did not get everything it asked for -> not success.
        # The bridge flips it here too, so the raw JSON never contradicts itself.
        if ($obj.ContainsKey('success')) { $obj['success'] = $false }
        # A failure must carry a reason; otherwise first-party handlers print "failed: undefined".
        if (-not $obj.ContainsKey('error') -or [string]::IsNullOrWhiteSpace([string]$obj['error'])) {
            $obj['error'] = 'partial: ' + ($script:WpsShortfalls -join '; ')
        }
        $obj['partial'] = $true
    }
    if ($obj -is [hashtable] -and $obj['success'] -eq $false -and $obj['error'] -is [string]) {
        $obj['error'] = Format-WpsErrorText $obj['error'] $script:WpsCurrentAction
    }
    $script:WpsResult = $obj
}
'@
# the here-string uses LF; keep the generated module uniformly CRLF
$newOutputJson = $newOutputJson.Replace([string][char]10, $nl).TrimEnd([char]13, [char]10)
if (-not $head.Contains($oldOutputJson)) { throw 'Output-Json not found - upstream layout changed' }
$head = $head.Replace($oldOutputJson, $newOutputJson)
if ($head -eq $beforeHead) { throw 'Output-Json not found - upstream layout changed' }

$body = $body -replace '(?m)^\s*exit\s*}\s*$', 'return }'
$body = $body -replace '(?m)^(\s*)exit\s*$', '$1return'
$body = $body -replace '(?m);\s*exit\s*}\s*$', '; return }'
$body = $body -replace '(?m);\s*exit\s*$', '; return'
$body = $body -replace '\{\s*exit\s*\}', '{ return }'

$crlf = [string][char]13 + [string][char]10

# ---- parameter key table -------------------------------------------------------
# Every action reads its parameters as properties of $p, and those property names ARE its contract.
# Extract them from the source rather than keeping a second hand-written list that would drift.
# An action whose parameter access cannot be read statically is left out of the table and thereby
# skips the check, so the guard can never reject a key that is genuinely read.
# Public tool parameter name -> the key this action reads, applied before the accepted-key check,
# plus the nested containers whose properties get merged onto the flat key set. Both used to be
# hand-written here; they now come from the operation spec (see mcp/src/spec/aliases.ts) so the
# bridge convention and the model-facing surface cannot drift apart.
$specDir = Join-Path $PSScriptRoot '..\spec'
# These tables are generated by scripts/gen-tool-surface.mjs from mcp/src/spec/*.ts. Fail with an
# actionable message (not a raw Get-Content path error) when the generator has not run yet.
foreach ($requiredSpec in @('param-aliases.json', 'param-containers.json', 'param-helpers.json', 'param-dynamic.json', 'param-extra-keys.json', 'read-actions.json')) {
    if (-not (Test-Path (Join-Path $specDir $requiredSpec))) {
        throw ('missing spec/' + $requiredSpec + ' - run `node scripts/gen-tool-surface.mjs` first (it is generated from mcp/src/spec/*.ts)')
    }
}
$paramAliases = @{}
$aliasJson = Get-Content (Join-Path $specDir 'param-aliases.json') -Raw -Encoding UTF8 | ConvertFrom-Json
foreach ($action in $aliasJson.PSObject.Properties) {
    $map = @{}
    foreach ($pair in $action.Value.PSObject.Properties) { $map[$pair.Name] = [string]$pair.Value }
    $paramAliases[$action.Name] = $map
}
$paramContainers = @{}
$containerJson = Get-Content (Join-Path $specDir 'param-containers.json') -Raw -Encoding UTF8 | ConvertFrom-Json
foreach ($action in $containerJson.PSObject.Properties) { $paramContainers[$action.Name] = @($action.Value) }

# Keys read by the shared resolvers (Resolve-Worksheet, Get-RowRefList, ...). An action that hands
# its bare $p to one of them inherits those keys, so the guard must accept them too. The table now
# comes from the operation spec (mcp/src/spec/bridge-helpers.ts) instead of being hand-written here.
$helperKeys = @{}
$helperJson = Get-Content (Join-Path $specDir 'param-helpers.json') -Raw -Encoding UTF8 | ConvertFrom-Json
foreach ($helper in $helperJson.PSObject.Properties) { $helperKeys[$helper.Name] = @($helper.Value) }

# Closed-set actions whose parameter keys the bridge reads dynamically (setCellFormat iterates its 12
# flat format keys, setThemeColors loops the 12 theme slots). The closed key list is declared in
# mcp/src/spec/aliases.ts (extraActionKeys) and generated into spec/param-extra-keys.json. With it the
# accepted-key check stays in force for these two actions instead of skipping them as "dynamic".
$extraActionKeys = @{}
$extraJson = Get-Content (Join-Path $specDir 'param-extra-keys.json') -Raw -Encoding UTF8 | ConvertFrom-Json
foreach ($action in $extraJson.PSObject.Properties) { $extraActionKeys[$action.Name] = @($action.Value | ForEach-Object { [string]$_ }) }

# Actions whose parameter keys cannot be read statically are declared in the spec. Anything dynamic
# that is NOT declared makes this generator fail: a silently skipped action means the guard does not
# apply to it, and "changed but did nothing" then looks exactly like "changed correctly".
$dynamicDeclared = @{}
$dynamicJson = Get-Content (Join-Path $specDir 'param-dynamic.json') -Raw -Encoding UTF8 | ConvertFrom-Json
foreach ($item in $dynamicJson.PSObject.Properties) { $dynamicDeclared[$item.Name] = [string]$item.Value }
$dynamicPatterns = @('\$p\.\$', '\$p\[', '\$p\.PSObject', "Get-PropOrNull\s+\`$p\s+(?!')")
$paramKeys = @{}
$dynamicActions = New-Object System.Collections.Generic.List[string]
$caseRx = [regex]'(?m)^ {4}"([A-Za-z][A-Za-z0-9]*)" \{\s*$'
$caseHits = $caseRx.Matches($body)
for ($i = 0; $i -lt $caseHits.Count; $i++) {
    $caseName = $caseHits[$i].Groups[1].Value
    $from = $caseHits[$i].Index
    $to = if ($i + 1 -lt $caseHits.Count) { $caseHits[$i + 1].Index } else { $body.Length }
    $caseText = $body.Substring($from, $to - $from)

    $isDynamic = $false
    foreach ($pattern in $dynamicPatterns) { if ([regex]::IsMatch($caseText, $pattern)) { $isDynamic = $true } }

    $keys = New-Object System.Collections.Generic.HashSet[string]
    foreach ($m in [regex]::Matches($caseText, "\`$p\.'([^']+)'")) { [void]$keys.Add($m.Groups[1].Value) }
    foreach ($m in [regex]::Matches($caseText, '\$p\.([A-Za-z_][A-Za-z0-9_]*)')) { [void]$keys.Add($m.Groups[1].Value) }
    foreach ($m in [regex]::Matches($caseText, "Get-PropOrNull\s+\`$p\s+'([^']+)'")) { [void]$keys.Add($m.Groups[1].Value) }
    # `$p.PSObject` is .NET reflection (used to enumerate the parameter bag), not a parameter name.
    # It must never become an accepted key: the key table is the guard's whole point.
    [void]$keys.Remove('PSObject')

    # A bare $p handed to one of the shared resolvers contributes that resolver's keys.
    foreach ($line in ($caseText -split "\r?\n")) {
        if (-not [regex]::IsMatch($line, "\`$p(?![.\w'])")) { continue }
        if ([regex]::IsMatch($line, "Get-PropOrNull\s+\`$p\s*'")) { continue }
        $calleeText = $line.Trim()
        $calleeText = $calleeText -replace '^\$[\w:\.\[\]'']+\s*=\s*', ''
        $calleeText = $calleeText -replace '^(if|elseif)\s*\([^)]*\)\s*\{\s*', ''
        $calleeText = $calleeText -replace '^\{\s*', ''
        $calleeMatch = [regex]::Match($calleeText, '^([A-Za-z][A-Za-z0-9_-]*)')
        if (-not $calleeMatch.Success) { continue }
        $callee = $calleeMatch.Groups[1].Value
        if ($helperKeys.ContainsKey($callee)) { foreach ($k in $helperKeys[$callee]) { [void]$keys.Add($k) } }
        elseif ($callee -ne 'return') { $isDynamic = $true }
    }

    # Closed-set dynamic actions: their accepted key set is fixed in spec/param-extra-keys.json. The
    # bridge reads these keys through a loop / dynamic property access, but the set is closed, so
    # they are NOT skipped as dynamic: merge the declared keys and enforce the key table as usual.
    if ($extraActionKeys.ContainsKey($caseName)) {
        $isDynamic = $false
        foreach ($k in $extraActionKeys[$caseName]) { [void]$keys.Add([string]$k) }
    }

    # An alias is a parameter the action does accept, because the alias table feeds it through.
    if ($paramAliases.ContainsKey($caseName)) {
        foreach ($alias in $paramAliases[$caseName].Keys) { [void]$keys.Add($alias) }
    }
    # Likewise a container key: its properties are merged onto the parameter set before the check.
    if ($paramContainers.ContainsKey($caseName)) {
        foreach ($container in $paramContainers[$caseName]) { [void]$keys.Add($container) }
    }

    if ($isDynamic) { [void]$dynamicActions.Add($caseName) }
    else { $paramKeys[$caseName] = @($keys | Sort-Object) }
}
# Fail loudly on an undeclared dynamic action: skipping it silently would leave it unguarded.
$undeclaredDynamic = @($dynamicActions | Where-Object { -not $dynamicDeclared.ContainsKey($_) } | Sort-Object)
if ($undeclaredDynamic.Count -gt 0) {
    throw ('dynamic actions missing from spec/param-dynamic.json: ' + ($undeclaredDynamic -join ', ') + ' - declare each one (with a reason) in mcp/src/spec/aliases.ts')
}
# A closed-set action declared in param-extra-keys.json must exist as a bridge case; a stale entry
# would silently widen nothing (or hide a renamed action).
$unknownClosed = @($extraActionKeys.Keys | Where-Object { -not $paramKeys.ContainsKey($_) } | Sort-Object)
if ($unknownClosed.Count -gt 0) {
    throw ('spec/param-extra-keys.json names actions without a closed key table: ' + ($unknownClosed -join ', ') + ' - check mcp/src/spec/aliases.ts extraActionKeys')
}

$tableLines = foreach ($k in ($paramKeys.Keys | Sort-Object)) {
    $vals = ($paramKeys[$k] | ForEach-Object { "'$_'" }) -join ', '
    ("    '" + $k + "' = @(" + $vals + ")")
}
$containerLines = foreach ($k in ($paramContainers.Keys | Sort-Object)) {
    $vals = ($paramContainers[$k] | ForEach-Object { "'$_'" }) -join ', '
    ("    '" + $k + "' = @(" + $vals + ")")
}
$aliasLines = foreach ($k in ($paramAliases.Keys | Sort-Object)) {
    $pairs = foreach ($alias in ($paramAliases[$k].Keys | Sort-Object)) { "'" + $alias + "' = '" + $paramAliases[$k][$alias] + "'" }
    ("    '" + $k + "' = @{ " + ($pairs -join '; ') + " }")
}
$keyTable = '# Accepted parameter names per action, derived from the switch below by the generator.' + $crlf +
            '$script:ActionParamKeys = @{' + $crlf + ($tableLines -join $crlf) + $crlf + '}' + $crlf + $crlf +
            '# Public tool parameter name -> the key the action reads, applied before the check.' + $crlf +
            '$script:ActionParamAliases = @{' + $crlf + ($aliasLines -join $crlf) + $crlf + '}' + $crlf + $crlf +
            '# Container parameters whose properties are merged onto the flat key set.' + $crlf +
            '$script:ActionNestedParams = @{' + $crlf + ($containerLines -join $crlf) + $crlf + '}' + $crlf + $crlf

# Reject parameters the action does not read, right after $p is materialised.
$guard = '    Clear-WpsWarnings' + $crlf +
         '    Clear-WpsShortfalls' + $crlf +
         '    $script:WpsCurrentAction = $Action' + $crlf +
         '    $p = Add-WpsParamAliases $Action $p' + $crlf +
         '    $p = Expand-WpsNestedParams $Action $p' + $crlf +
         '    $__paramError = Test-WpsActionParamKeys $Action $p $script:ActionParamKeys[$Action]' + $crlf +
         '    if ($null -ne $__paramError) { Output-Json @{ success = $false; error = $__paramError }; return }' + $crlf +
         '    $__slideError = Test-WpsSlideIndexInRange $Action $p' + $crlf +
         '    if ($null -ne $__slideError) { Output-Json @{ success = $false; error = $__slideError }; return }' + $crlf
# Anchor on the dispatch switch, not on "the first newline": the source's line endings must not be
# able to decide where the guard lands. A previous LF-only source made this split a line in half.
$guardBoundary = 'try { $p = $Params | ConvertFrom-Json }'
if ($body.IndexOf($guardBoundary) -lt 0) { throw 'parameter guard boundary not found - upstream layout changed' }
$switchAt = $body.IndexOf('switch ($Action)')
if ($switchAt -lt 0) { throw 'dispatch switch not found - upstream layout changed' }
$body = $body.Substring(0, $switchAt) + $guard + $body.Substring($switchAt)

$header = '# GENERATED by scripts/build-host-actions.ps1 - do not edit by hand.' + $crlf +
          '# Source: mcp/scripts/wps-com.ps1 (upstream lc2panda/wps-skills).' + $crlf + $crlf
$wrapperOpen = 'function Invoke-WpsAction {' + $crlf + '    param([string]$Action, [string]$Params = ''{}'')' + $crlf + $crlf
$module = $header + $head + $keyTable + $wrapperOpen + $body + $crlf + '}' + $crlf

# The exit->return rewrites above can consume a CRLF and leave a bare LF behind; normalize the
# entire generated module before parsing/writing so PowerShell 5.1 and the lint gate see pure CRLF.
$module = $module.Replace("`r`n", "`n").Replace("`r", "`n").Replace("`n", "`r`n")

# Tokenize() happily accepts a malformed hash literal, so parse the module for real before
# writing it: a generated file that does not load takes every action down with it.
$parseErrors = $null
$null = [System.Management.Automation.Language.Parser]::ParseInput($module, [ref]$null, [ref]$parseErrors)
if ($parseErrors -and $parseErrors.Count -gt 0) {
    $first = $parseErrors[0]
    throw ('generated module has ' + $parseErrors.Count + ' parse error(s); first: line ' + $first.Extent.StartLineNumber + ' ' + $first.Message)
}

# The generated module is dot-sourced by a long-lived host: an `exit` in a helper function would
# kill the host process instead of failing one action. The dispatch body's exits were rewritten to
# `return` above, so anything left is a helper - refuse to ship it.
# Count on a comment-stripped copy: a comment that merely mentions the keyword is not a statement.
$exitLeftBeforeWrite = ([regex]::Matches(([regex]::Replace($module, '(?m)#.*$', '')), '\bexit\b')).Count
if ($exitLeftBeforeWrite -ne 0) {
    throw ('generated module still contains ' + $exitLeftBeforeWrite + ' exit statement(s); keep exit in the dispatch body (it becomes return) and out of helper functions')
}

$enc = New-Object System.Text.UTF8Encoding($true)
[System.IO.File]::WriteAllText($OutFile, $module, $enc)

$bytes = [System.IO.File]::ReadAllBytes($OutFile)
$bom = ($bytes[0..2] | ForEach-Object { $_.ToString('X2') }) -join ' '
$text = [System.IO.File]::ReadAllText($OutFile)
$exitLeft = ([regex]::Matches($text, '\bexit\b')).Count
$cases = ([regex]::Matches($text, '(?m)^\s{4}"[A-Za-z]')).Count
$funcs = ([regex]::Matches($text, '(?m)^function ')).Count
$invoke = ([regex]::Matches($text, 'function Invoke-WpsAction')).Count
$paramsInHead = ([regex]::Matches($head, '\$Action\b|\$Params\b')).Count

'generated: ' + $OutFile
'bytes=' + $bytes.Length + ' bom=' + $bom
'exit_remaining=' + $exitLeft + ' switch_cases=' + $cases + ' functions=' + $funcs + ' invokeDefs=' + $invoke
'head_refs_Action_or_Params=' + $paramsInHead
'param_keys=' + $paramKeys.Count + ' dynamic=' + $dynamicActions.Count + ' closed=' + (@($extraActionKeys.Keys | Sort-Object) -join ',')
if ($dynamicActions.Count -gt 0) { 'param_keys_skipped=' + (($dynamicActions | Sort-Object) -join ',') }
'guard_installed=' + ([regex]::Matches($text, 'Test-WpsActionParamKeys \$Action')).Count
'slide_index_guard=' + ([regex]::Matches($text, 'Test-WpsSlideIndexInRange \$Action')).Count
'param_aliases=' + $paramAliases.Count + ' containers=' + $paramContainers.Count
