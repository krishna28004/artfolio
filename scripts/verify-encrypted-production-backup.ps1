# Read-only verification of an existing encrypted Artfolio production archive.
# Does not contact Production, write a plaintext dump, restore, or change the archive.
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$ArchivePath,
    [string]$ClientDirectory = (Join-Path $env:TEMP 'artfolio-recovery-pg17/bin')
)

$ErrorActionPreference = 'Stop'
$resolved = (Resolve-Path -LiteralPath $ArchivePath -ErrorAction Stop).Path
$archive = Get-Item -LiteralPath $resolved
if ($archive.PSIsContainer -or $archive.Extension -ne '.afb' -or
    (($archive.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0)) {
    throw 'ArchivePath must name a regular .afb file, not a directory or link.'
}
$captureScript = Join-Path $PSScriptRoot 'capture-production-backup.ps1'
$content = [IO.File]::ReadAllText($captureScript)
$sourcePattern = '(?s)\$source = @''\r?\n(.*?)\r?\n''@'
$match = [regex]::Match($content, $sourcePattern)
if (-not $match.Success) { throw 'Encrypted archive verifier source is missing.' }

$suffix = [guid]::NewGuid().ToString('N')
$dumpName = 'ArtfolioEncryptedDump_' + $suffix
$typeSource = $match.Groups[1].Value.Replace('ArtfolioBoundedStream','ArtfolioBoundedStream_' + $suffix).Replace('ArtfolioEncryptedDumpV2',$dumpName)
Add-Type -TypeDefinition $typeSource -Language CSharp
$dumpType = $dumpName -as [type]
if ($null -eq $dumpType) { throw 'Encrypted archive verifier could not be loaded.' }
$pgRestore = Join-Path $ClientDirectory 'pg_restore.exe'
if (-not (Test-Path -LiteralPath $pgRestore -PathType Leaf)) { throw 'PostgreSQL 17.11 pg_restore is missing.' }

$secure = Read-Host 'Backup encryption passphrase (hidden; no database password needed)' -AsSecureString
if ($secure.Length -eq 0) { $secure.Dispose(); throw 'No passphrase entered.' }
$pointer = [IntPtr]::Zero
$plain = $null
try {
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    $sha256 = (Get-FileHash -LiteralPath $resolved -Algorithm SHA256).Hash.ToLowerInvariant()
    $integrity = $false
    $entries = 0
    $verified = $false
    $verificationError = ''
    try {
        $dumpType::ValidateIntegrity($resolved,$plain)
        $integrity = $true
        $entries = $dumpType::Verify($pgRestore,$resolved,$plain)
        $verified = $true
    } catch { $verificationError = $_.Exception.Message }
    [ordered]@{
        archiveExists = $true
        encryptedBytes = $archive.Length
        sha256 = $sha256
        archiveIntegrityVerified = $integrity
        pgRestoreVerified = $verified
        pgRestoreTocEntries = $entries
        restoreVerified = $false
        verificationError = $verificationError
    } | ConvertTo-Json
} finally {
    if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
    $secure.Dispose()
    $plain = $null
    [GC]::Collect(); [GC]::WaitForPendingFinalizers()
}
