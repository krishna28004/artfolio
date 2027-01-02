# M1R: offline comparison of encrypted PostgreSQL archive TOCs.
# Decrypts only into a pg_restore --list pipe; never writes plaintext database data.
[CmdletBinding()]
param(
    [string]$ProductionArchive = (Join-Path $env:LOCALAPPDATA 'ArtfolioRecovery/production-20261030T200711Z-26419787/production-database.afb'),
    [string]$RehearsalArchive = (Join-Path $env:LOCALAPPDATA 'ArtfolioRecovery/rehearsal-20261030T212300Z-f9e75eda/rehearsal-database.afb'),
    [string]$ClientDirectory = (Join-Path $env:TEMP 'artfolio-recovery-pg17/bin')
)

$ErrorActionPreference = 'Stop'
foreach ($candidate in @($ProductionArchive,$RehearsalArchive)) {
    $item = Get-Item -LiteralPath $candidate -ErrorAction Stop
    if ($item.PSIsContainer -or $item.Extension -ne '.afb' -or
        (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0)) {
        throw 'Each archive path must name a regular .afb file, not a directory or link.'
    }
}
$pgRestore = Join-Path $ClientDirectory 'pg_restore.exe'
if (-not (Test-Path -LiteralPath $pgRestore -PathType Leaf)) { throw 'PostgreSQL 17.11 pg_restore is missing.' }

$captureScript = Join-Path $PSScriptRoot 'capture-production-backup.ps1'
$content = [IO.File]::ReadAllText($captureScript)
$sourcePattern = '(?s)\$source = @''\r?\n(.*?)\r?\n''@'
$match = [regex]::Match($content,$sourcePattern)
if (-not $match.Success) { throw 'Encrypted archive verifier source is missing.' }
$suffix = [guid]::NewGuid().ToString('N')
$dumpName = 'ArtfolioEncryptedDump_' + $suffix
$typeSource = $match.Groups[1].Value.Replace('ArtfolioBoundedStream','ArtfolioBoundedStream_' + $suffix).Replace('ArtfolioEncryptedDumpV2',$dumpName)
Add-Type -TypeDefinition $typeSource -Language CSharp
$dumpType = $dumpName -as [type]
if ($null -eq $dumpType) { throw 'Encrypted archive verifier could not be loaded.' }

function Read-ArchiveToc([string]$Path,[string]$Label) {
    $secure = Read-Host ($Label + ' backup encryption passphrase (hidden)') -AsSecureString
    if ($secure.Length -eq 0) { $secure.Dispose(); throw ('No ' + $Label + ' passphrase entered.') }
    $pointer = [IntPtr]::Zero
    $plain = $null
    try {
        $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
        $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
        $dumpType::ValidateIntegrity($Path,$plain)
        $listing = $dumpType::VerifyListing($pgRestore,$Path,$plain)
        $entryLines = @($listing -split "`r?`n" | Where-Object { $_ -match '^\s*\d+\s*;' })
        if ($entryLines.Count -eq 0) { throw ($Label + ' archive had no TOC entries.') }
        $entries = @($entryLines | ForEach-Object {
            if ($_ -notmatch '^\s*\d+\s*;\s+\d+\s+\d+\s+(.*)$') { throw 'TOC entry could not be normalized safely.' }
            $Matches[1].Trim()
        })
        return [pscustomobject]@{
            Label = $Label
            Path = (Resolve-Path -LiteralPath $Path).Path
            Bytes = (Get-Item -LiteralPath $Path).Length
            Sha256 = (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
            Listing = $listing
            TocEntryCount = $entryLines.Count
            Entries = $entries
        }
    } finally {
        if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
        $secure.Dispose()
        $plain = $null
        [GC]::Collect(); [GC]::WaitForPendingFinalizers()
    }
}

# Complete both integrity/list checks before creating any report files.
$production = Read-ArchiveToc -Path $ProductionArchive -Label 'Production'
$rehearsal = Read-ArchiveToc -Path $RehearsalArchive -Label 'Rehearsal'
$stamp = [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ') + '-' + [guid]::NewGuid().ToString('N').Substring(0,8)
$reportDirectory = Join-Path $env:LOCALAPPDATA ('ArtfolioRecovery/object-review-' + $stamp)
[IO.Directory]::CreateDirectory($reportDirectory) | Out-Null
[IO.File]::WriteAllText((Join-Path $reportDirectory 'production-toc.txt'),$production.Listing,[Text.UTF8Encoding]::new($false))
[IO.File]::WriteAllText((Join-Path $reportDirectory 'rehearsal-toc.txt'),$rehearsal.Listing,[Text.UTF8Encoding]::new($false))
$comparison = @(Compare-Object -ReferenceObject $production.Entries -DifferenceObject $rehearsal.Entries)
$productionOnly = @($comparison | Where-Object SideIndicator -eq '<=' | ForEach-Object InputObject)
$rehearsalOnly = @($comparison | Where-Object SideIndicator -eq '=>' | ForEach-Object InputObject)
[IO.File]::WriteAllLines((Join-Path $reportDirectory 'production-only-objects.txt'),$productionOnly,[Text.UTF8Encoding]::new($false))
[IO.File]::WriteAllLines((Join-Path $reportDirectory 'rehearsal-only-objects.txt'),$rehearsalOnly,[Text.UTF8Encoding]::new($false))

[ordered]@{
    production = [ordered]@{ bytes=$production.Bytes; sha256=$production.Sha256; tocEntries=$production.TocEntryCount; integrityVerified=$true }
    rehearsal = [ordered]@{ bytes=$rehearsal.Bytes; sha256=$rehearsal.Sha256; tocEntries=$rehearsal.TocEntryCount; integrityVerified=$true }
    productionOnlyObjectDescriptors = $productionOnly.Count
    rehearsalOnlyObjectDescriptors = $rehearsalOnly.Count
    reportDirectory = $reportDirectory
    plaintextDatabaseWritten = $false
    databaseConnectionsMade = $false
} | ConvertTo-Json -Depth 4
