# Offline regression: compile and exercise the restore child-process helper under Windows PowerShell 5.1.
# No archive, credentials, network, or database connection is used.
$ErrorActionPreference='Stop'
$restore=Join-Path (Split-Path -Parent $PSScriptRoot) 'scripts/restore-rehearsal-public.ps1'
$source=[IO.File]::ReadAllText($restore)
$match=[regex]::Match($source,'(?s)\$processSource=@''\r?\n(.*?)\r?\n''@')
if (!$match.Success) { throw 'Restore child-process source missing.' }
$typeName='ArtfolioRestoreProcess_'+[guid]::NewGuid().ToString('N')
Add-Type -TypeDefinition ($match.Groups[1].Value.Replace('ArtfolioRestoreProcess',$typeName)) -Language CSharp
$runner=$typeName -as [type]
if (!$runner) { throw 'Restore child-process helper did not compile.' }
$tokens=$null; $parseErrors=$null
$ast=[System.Management.Automation.Language.Parser]::ParseFile($restore,[ref]$tokens,[ref]$parseErrors)
if ($parseErrors.Count) { throw 'Restore PowerShell syntax did not parse.' }
$passphraseFunction=$ast.Find({param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Get-VerifiedProductionPassphrase'},$true)
if (!$passphraseFunction) { throw 'Production archive passphrase preflight missing.' }
. ([scriptblock]::Create($passphraseFunction.Extent.Text))
foreach ($name in 'Get-PrivateSchemaObjects','Assert-PrivateSchemaMatches') {
    $definition=$ast.Find({param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq $name},$true)
    if (!$definition) { throw ('Private schema comparison function missing: '+$name) }
    . ([scriptblock]::Create($definition.Extent.Text))
}
$a="-- Name: alpha(integer); Type: FUNCTION; Schema: artfolio_private; Owner: postgres`r`nCREATE FUNCTION artfolio_private.alpha(integer) RETURNS integer AS 'body-one';`r`n"
$b="-- Name: beta(); Type: FUNCTION; Schema: artfolio_private; Owner: postgres`r`nCREATE FUNCTION artfolio_private.beta() RETURNS integer AS 'body-two';`r`n"
$privateToc="132; 2615 75016 SCHEMA - artfolio_private postgres`r`n"
Assert-PrivateSchemaMatches ($a+$b) ($b+$a) $privateToc
$schemaPlain="-- Name: artfolio_private; Type: SCHEMA; Schema: -; Owner: postgres`r`nCREATE SCHEMA artfolio_private;`r`n"
$schemaQuoted="-- Name: artfolio_private; Type: SCHEMA; Schema: -; Owner: postgres`r`nCREATE SCHEMA  `"artfolio_private`" ;`r`n"
Assert-PrivateSchemaMatches ($schemaPlain+$a) ($a+$schemaQuoted) $privateToc
Assert-PrivateSchemaMatches $a ($schemaPlain+$a) $privateToc
Assert-PrivateSchemaMatches ($schemaPlain+$a) $a $privateToc
$missingTocStopped=$false
try { Assert-PrivateSchemaMatches $a ($schemaPlain+$a) '' }
catch { $missingTocStopped=$_.Exception.Message -match 'lacks the private schema namespace' }
if (!$missingTocStopped) { throw 'Private namespace missing from archive TOC was not rejected.' }
$unexpectedSchemaStopped=$false
try { Assert-PrivateSchemaMatches ($schemaPlain+$a) ($a+$schemaPlain.Replace('CREATE SCHEMA artfolio_private;','CREATE SCHEMA artfolio_private; GRANT ALL ON SCHEMA artfolio_private TO PUBLIC;')) $privateToc }
catch { $unexpectedSchemaStopped=$_.Exception.Message -match 'unexpected SQL' }
if (!$unexpectedSchemaStopped) { throw 'Unexpected private-schema SQL was not rejected.' }
$privateMismatchStopped=$false
try { Assert-PrivateSchemaMatches ($a+$b) ($b+$a.Replace('body-one','changed-private-body')) $privateToc }
catch { $privateMismatchStopped=$_.Exception.Message -match 'definitions differ' -and $_.Exception.Message -notmatch 'body-one|changed-private-body' }
if (!$privateMismatchStopped) { throw 'A changed private implementation was not rejected without exposing its body.' }
$fakeTypeName='ArtfolioFakeArchive_'+[guid]::NewGuid().ToString('N')
Add-Type -TypeDefinition ('public static class '+$fakeTypeName+' { public static void ValidateIntegrity(string path,string password) { if(password!="synthetic-correct") throw new System.Exception("Backup passphrase or encrypted-file integrity check failed."); } }') -Language CSharp
$fakeArchiveType=$fakeTypeName -as [type]
$script:passphraseAttempts=0; $script:passphraseInputs=@()
function Read-Host {
    param([string]$Prompt,[switch]$AsSecureString)
    $script:passphraseAttempts++
    ConvertTo-SecureString $script:passphraseInputs[$script:passphraseAttempts-1] -AsPlainText -Force
}
$childPath=Join-Path $env:TEMP ('artfolio-stdin-compat-'+[guid]::NewGuid().ToString('N')+'.ps1')
$powerShellExe=Join-Path $PSHOME 'powershell.exe'
if (!(Test-Path $powerShellExe -PathType Leaf)) { throw 'Windows PowerShell executable missing.' }
try {
    [IO.File]::WriteAllText($childPath,'$s=[Console]::OpenStandardInput(); $m=New-Object IO.MemoryStream; $s.CopyTo($m); [Console]::Out.Write([Convert]::ToBase64String($m.ToArray()))',[Text.UTF8Encoding]::new($false))
    $argsText='-NoProfile -NonInteractive -File "'+$childPath+'"'
    $probe='M1R-UTF8-'+[char]0x20B9+'-'+[char]0x2713
    $expected=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($probe))
    $actual=$runner::Run($powerShellExe,$argsText,'synthetic-only',$probe,$true,'offline encoding test')
    if ($actual -cne $expected) { throw 'UTF-8 standard input was altered or prefixed.' }
    $empty=$runner::Run($powerShellExe,$argsText,'synthetic-only','',$true,'offline empty input test')
    if ($empty) { throw 'Empty standard input yielded unexpected bytes.' }
    [IO.File]::WriteAllText($childPath,"throw 'private-canary-string'",[Text.UTF8Encoding]::new($false))
    $caught=$false
    try { $null=$runner::Run($powerShellExe,$argsText,'synthetic-only','sample',$true,'offline redaction test') }
    catch {
        $caught=$true
        if ($_.Exception.ToString().Contains('private-canary-string') -or $_.Exception.Message -notmatch 'Raw diagnostics withheld') { throw 'Child diagnostics were not safely redacted.' }
    }
    if (!$caught) { throw 'Failed child process did not stop.' }
    [IO.File]::WriteAllText($childPath,'[Console]::Error.WriteLine("ERROR:  42P01: relation does not exist"); exit 3',[Text.UTF8Encoding]::new($false))
    $classified=$false
    try { $null=$runner::Run($powerShellExe,$argsText,'synthetic-only','sample',$true,'offline relation test') }
    catch { $classified=$_.Exception.Message -match 'offline relation test \(undefined relation; SQLSTATE 42P01\)' -and $_.Exception.Message -match 'Raw diagnostics withheld' }
    if (!$classified) { throw 'Missing-relation SQLSTATE was masked by the input pipe failure.' }
    $script:passphraseAttempts=0; $script:passphraseInputs=@('synthetic-wrong','synthetic-correct')
    $verified=Get-VerifiedProductionPassphrase $fakeArchiveType 'synthetic-archive'
    if ($script:passphraseAttempts -ne 2 -or !$verified) { throw 'Production passphrase retry failed.' }
    $verified.Dispose()
    $script:passphraseAttempts=0; $script:passphraseInputs=@('synthetic-wrong','synthetic-wrong','synthetic-wrong')
    $rejected=$false
    try { $null=Get-VerifiedProductionPassphrase $fakeArchiveType 'synthetic-archive' }
    catch { $rejected=$_.Exception.Message -match 'three attempts' }
    if (!$rejected -or $script:passphraseAttempts -ne 3) { throw 'Production passphrase rejection failed.' }
    [ordered]@{host=$PSVersionTable.PSVersion.ToString();framework=[Environment]::Version.ToString();compile=$true;utf8NoBom=$true;emptyInput=$true;failureRedacted=$true;sqlStateClassified=$true;passphraseRetry=$true;threeAttemptStop=$true;privateObjectReorderingAccepted=$true;schemaFormattingAccepted=$true;schemaFilterAsymmetryAccepted=$true;missingSchemaTocRejected=$true;unexpectedSchemaSqlRejected=$true;privateBodyDriftRejected=$true;databaseConnectionsMade=$false} | ConvertTo-Json
} finally {
    if (Test-Path -LiteralPath $childPath) { Remove-Item -LiteralPath $childPath -Force }
}
