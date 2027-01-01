# Capture existing test-project API keys privately. No database writes.
[CmdletBinding()]
param([switch]$Configure, [switch]$Clipboard)
$ErrorActionPreference = 'Stop'
$projectRef = 'lusshzmyivdwnailwalv'
$projectUrl = 'https://' + $projectRef + '.supabase.co'
$repo = Split-Path -Parent $PSScriptRoot
$destination = Join-Path $repo '.env.m2.local'
if (-not $Configure) {
    [pscustomobject]@{ projectRef=$projectRef; projectUrl=$projectUrl; destination=$destination; clipboardMode=[bool]$Clipboard; configured=$false; databaseWrites=$false } | ConvertTo-Json
    return
}
if (Test-Path -LiteralPath $destination) { throw 'M2 configuration already exists; it was not overwritten.' }

function Get-SafeRequestFailure([string]$Stage, $Problem) {
    $response = $Problem.Exception.Response
    if ($null -ne $response) {
        return ($Stage + ' returned HTTP ' + [int]$response.StatusCode + '. No configuration was saved.')
    }
    return ($Stage + ' received no HTTP response. Check network access to the pinned test project. No configuration was saved.')
}

function Read-TestKey([string]$Label, [string]$ExpectedRole, [switch]$ReadClipboard) {
    $secure = $null
    $pointer = [IntPtr]::Zero
    try {
        if ($ReadClipboard) {
            $secure = Read-Host ($Label + ': copy the key, then press Enter without pasting') -AsSecureString
            $value = ([string](Get-Clipboard -Raw)).Trim()
            $overwritten = $false
            for ($attempt = 0; $attempt -lt 5; $attempt++) {
                try {
                    Set-Clipboard -Value ' ' -ErrorAction Stop
                    $overwritten = $true
                    break
                } catch { Start-Sleep -Milliseconds 100 }
            }
            if (-not $overwritten) {
                Write-Warning 'Windows could not overwrite the clipboard. Copy harmless text after this command to remove the key.'
            }
        } else {
            $secure = Read-Host $Label -AsSecureString
            $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
            $value = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer).Trim()
        }
        if ($value -match '^[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+$') {
            $parts = $value.Split('.')
            $payload = $parts[1].Replace('-','+').Replace('_','/')
            $payload = $payload.PadRight($payload.Length + ((4 - $payload.Length % 4) % 4), '=')
            try { $claims = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($payload)) | ConvertFrom-Json }
            catch { throw 'Key format is invalid.' }
            if ($claims.ref -ne $projectRef -or $claims.role -ne $ExpectedRole) { throw 'Key belongs to a different project or role; nothing was saved.' }
        } elseif ($ExpectedRole -eq 'anon' -and $value.StartsWith('sb_publishable_', [StringComparison]::Ordinal) -and $value -notmatch '\s') {
            # Opaque API keys cannot encode a project reference; the pinned
            # read-only Auth request below verifies that this key belongs here.
        } elseif ($ExpectedRole -eq 'service_role' -and $value.StartsWith('sb_secret_', [StringComparison]::Ordinal) -and $value -notmatch '\s') {
            # The pinned read-only PostgREST request below verifies the target.
        } else {
            if ([string]::IsNullOrWhiteSpace($value)) {
                throw 'No key was received. Copy the full key again; in Clipboard mode press Enter without pasting.'
            }
            if ($ExpectedRole -eq 'anon' -and $value.StartsWith('sb_secret_', [StringComparison]::Ordinal)) {
                throw 'This is a Secret key. The first prompt needs the Publishable key; use Secret only at the second prompt.'
            }
            if ($ExpectedRole -eq 'service_role' -and $value.StartsWith('sb_publishable_', [StringComparison]::Ordinal)) {
                throw 'This is a Publishable key. The second prompt needs the Secret key.'
            }
            throw 'Use this project Publishable/Secret API keys or its matching Legacy JWT keys.'
        }
        return $value
    } finally {
        if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
        if ($null -ne $secure) { $secure.Dispose() }
    }
}

$anon = $null
$service = $null
$created = $false
try {
    Write-Host ('TEST PROJECT ONLY: artfolio-m2-test (' + $projectRef + ')')
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    try {
        $preflight = Invoke-WebRequest -UseBasicParsing -Uri ($projectUrl + '/auth/v1/.well-known/jwks.json') -Method Get -TimeoutSec 20
        if ([int]$preflight.StatusCode -ne 200) { throw 'Unexpected connectivity response' }
    } catch { throw (Get-SafeRequestFailure 'Public connection preflight' $_) }
    Write-Host 'Use the Publishable and Secret keys from this test project Settings > API Keys. Matching Legacy JWT keys also work.'
    if ($Clipboard) { Write-Host 'Clipboard mode: copy each key, then press Enter at its prompt. Clipboard cleanup is attempted after each read.' }
    $anon = Read-TestKey 'Test project Publishable/anon key (hidden)' 'anon' -ReadClipboard:$Clipboard
    try {
        $publicResult = Invoke-WebRequest -UseBasicParsing -Uri ($projectUrl + '/auth/v1/settings') -Headers @{apikey=$anon} -Method Get -TimeoutSec 20
        if ([int]$publicResult.StatusCode -ne 200) { throw 'Unexpected public response' }
    } catch { throw (Get-SafeRequestFailure 'Publishable/anon key check' $_) }
    $service = Read-TestKey 'Test project Secret/service_role key (hidden)' 'service_role' -ReadClipboard:$Clipboard
    $privateHeaders = @{ apikey=$service }
    if ($service -match '^[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+$') {
        $privateHeaders.Authorization = 'Bearer ' + $service
    }
    try {
        $privateResult = Invoke-WebRequest -UseBasicParsing -Uri ($projectUrl + '/rest/v1/member_profiles?select=user_id&limit=0') -Headers $privateHeaders -Method Get -TimeoutSec 20
        if ([int]$privateResult.StatusCode -ne 200) { throw 'Unexpected private response' }
    } catch { throw (Get-SafeRequestFailure 'Secret/service key check' $_) }
    $file = [IO.File]::Open($destination,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
    $file.Dispose()
    $created = $true
    $acl = Get-Acl -LiteralPath $destination
    $acl.SetAccessRuleProtection($true,$false)
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
    $rule = New-Object Security.AccessControl.FileSystemAccessRule($sid,'FullControl','Allow')
    $acl.SetAccessRule($rule)
    Set-Acl -LiteralPath $destination -AclObject $acl
    $content = "NEXT_PUBLIC_SUPABASE_URL=$projectUrl`nNEXT_PUBLIC_SUPABASE_ANON_KEY=$anon`nSUPABASE_SERVICE_ROLE_KEY=$service`n"
    [IO.File]::WriteAllText($destination,$content,(New-Object Text.UTF8Encoding($false)))
    [pscustomobject]@{ configured=$true; projectRef=$projectRef; keysValidatedReadOnly=$true; databaseWrites=$false; path=$destination } | ConvertTo-Json
} catch {
    if ($created -and (Test-Path -LiteralPath $destination)) { Remove-Item -LiteralPath $destination -Force }
    throw
} finally { $anon=$null; $service=$null; $content=$null }
