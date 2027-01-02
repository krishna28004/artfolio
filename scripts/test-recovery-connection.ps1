# M1R: local credential entry and a read-only database preflight.
# Default mode validates a plan without connecting. Never writes source/target data.
[CmdletBinding()]
param(
    [ValidateSet('Production', 'Rehearsal')]
    [string]$Profile = 'Production',
    [string]$DatabaseHost,
    [string]$ClientDirectory = (Join-Path $env:TEMP 'artfolio-recovery-pg17/bin'),
    [string]$ResultFile,
    [switch]$Connect
)

$ErrorActionPreference = 'Stop'
if ($ResultFile) {
    if (-not [IO.Path]::IsPathFullyQualified($ResultFile) -or
        [IO.Path]::GetExtension($ResultFile) -ne '.json' -or
        -not (Test-Path -LiteralPath (Split-Path -Parent $ResultFile) -PathType Container) -or
        (Test-Path -LiteralPath $ResultFile)) {
        throw 'Result file must be a new absolute JSON path in an existing directory.'
    }
}
$repo = Split-Path -Parent $PSScriptRoot
$configFile = if ($Profile -eq 'Production') { '.env.local' } else { '.env.test.local' }
$variable = if ($Profile -eq 'Production') { 'NEXT_PUBLIC_SUPABASE_URL' } else { 'ARTFOLIO_TEST_SUPABASE_URL' }
$raw = [IO.File]::ReadAllText((Join-Path $repo $configFile))
$pattern = '(?m)^\s*' + [regex]::Escape($variable) + '\s*=\s*["'']?(https://[a-z0-9]{20}\.supabase\.co)/?["'']?\s*$'
$matchesFound = [regex]::Matches($raw, $pattern)
if ($matchesFound.Count -ne 1) { throw 'Expected project URL is missing or ambiguous; inspect local configuration privately.' }
$match = $matchesFound[0]
$apiHost = ([uri]$match.Groups[1].Value).Host
$projectRef = $apiHost.Split('.')[0]
$otherConfig = if ($Profile -eq 'Production') { '.env.test.local' } else { '.env.local' }
$otherVariable = if ($Profile -eq 'Production') { 'ARTFOLIO_TEST_SUPABASE_URL' } else { 'NEXT_PUBLIC_SUPABASE_URL' }
$otherPattern = '(?m)^\s*' + [regex]::Escape($otherVariable) + '\s*=\s*["'']?(https://[a-z0-9]{20}\.supabase\.co)/?["'']?\s*$'
$otherMatches = [regex]::Matches([IO.File]::ReadAllText((Join-Path $repo $otherConfig)), $otherPattern)
if ($otherMatches.Count -ne 1 -or ([uri]$otherMatches[0].Groups[1].Value).Host -eq $apiHost) {
    throw 'Production and rehearsal identities must be configured, distinct, and unambiguous.'
}
if ($Connect -and [string]::IsNullOrWhiteSpace($DatabaseHost)) {
    $DatabaseHost = Read-Host 'From this project Connect panel, enter ONLY the Session pooler hostname (no URL, user or password)'
}
if ([string]::IsNullOrWhiteSpace($DatabaseHost)) { $DatabaseHost = 'db.' + $apiHost }
$DatabaseHost = $DatabaseHost.Trim().ToLowerInvariant()
if ($DatabaseHost -eq ('db.' + $apiHost)) {
    $databaseUser = 'postgres'
} elseif ($DatabaseHost -match '^[a-z0-9][a-z0-9-]*\.pooler\.supabase\.com$') {
    $databaseUser = 'postgres.' + $projectRef
} else {
    throw 'Host must be this exact project direct host or a Supabase Session pooler hostname. Use port 5432.'
}
$client = Join-Path $ClientDirectory 'psql.exe'
if (-not (Test-Path -LiteralPath $client -PathType Leaf)) { throw 'Portable psql client not found.' }
$plan = [ordered]@{
    profile = $Profile
    credentialSource = 'Local secure prompt only'
    method = 'Read-only SQL transaction'
    port = 5432
    tls = 'require'
    connected = $false
    backupCreated = $false
}
if (-not $Connect) {
    $plan | ConvertTo-Json
    return
}

Write-Host ('Read-only preflight for ' + $Profile + '. Check the matching project in Dashboard before entering its existing database password.')
Write-Host ('Compare this project reference privately with Dashboard: ' + $projectRef)
Write-Host 'This does not reset a password, export data, restore a backup, or modify a database.'
$secret = Read-Host 'Existing DATABASE password (hidden; never paste it into chat)' -AsSecureString
if ($secret.Length -eq 0) { $secret.Dispose(); throw 'No password entered.' }
$names = @('PGPASSWORD', 'PGOPTIONS', 'PGSSLMODE', 'PGCONNECT_TIMEOUT', 'PGAPPNAME')
$previous = @{}
foreach ($name in $names) { $previous[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }
$pointer = [IntPtr]::Zero
try {
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
    [Environment]::SetEnvironmentVariable('PGPASSWORD', [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer), 'Process')
    [Environment]::SetEnvironmentVariable('PGOPTIONS', '-c default_transaction_read_only=on -c statement_timeout=15000', 'Process')
    [Environment]::SetEnvironmentVariable('PGSSLMODE', 'require', 'Process')
    [Environment]::SetEnvironmentVariable('PGCONNECT_TIMEOUT', '15', 'Process')
    [Environment]::SetEnvironmentVariable('PGAPPNAME', 'artfolio-m1r-readonly-preflight', 'Process')
    $sql = @'
BEGIN TRANSACTION READ ONLY;
SELECT json_build_object(
  'read_only', current_setting('transaction_read_only'),
  'server_version', current_setting('server_version'),
  'artworks', (SELECT count(*) FROM public.artworks),
  'commissions', (SELECT count(*) FROM public.commissions),
  'auth_users', (SELECT count(*) FROM auth.users)
);
COMMIT;
'@
    $output = & $client -X -w -q -A -t -h $DatabaseHost -p 5432 -U $databaseUser -d postgres --set=ON_ERROR_STOP=1 --command=$sql 2>$null
    if ($LASTEXITCODE -ne 0) { throw 'Database preflight failed; no capture attempted. Check the hostname, existing password, and network privately.' }
    $result = ($output -join [Environment]::NewLine) | ConvertFrom-Json
    if ($result.read_only -ne 'on') { throw 'Read-only marker missing; stop before capture.' }
    $summary = [ordered]@{
        profile = $Profile
        connected = $true
        read_only = $result.read_only
        server_version = $result.server_version
        artworks = $result.artworks
        commissions = $result.commissions
        auth_users = $result.auth_users
        backupCreated = $false
    } | ConvertTo-Json
    if ($ResultFile) {
        $stream = [IO.File]::Open($ResultFile, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write)
        try {
            $writer = [IO.StreamWriter]::new($stream, [Text.UTF8Encoding]::new($false))
            try { $writer.WriteLine($summary); $writer.Flush() } finally { $writer.Dispose() }
        } finally { $stream.Dispose() }
    }
    $summary
} finally {
    foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process') }
    if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
    $secret.Dispose()
}
