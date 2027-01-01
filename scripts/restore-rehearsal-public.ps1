# M1R approved limited restoration. Default is an offline plan; -Execute writes only public objects.
[CmdletBinding()]
param(
    [switch]$Execute,
    [switch]$RehearseOnly,
    [string]$ClientDirectory = (Join-Path $env:TEMP 'artfolio-recovery-pg17/bin')
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$sourceDirectory = Join-Path $env:LOCALAPPDATA 'ArtfolioRecovery/production-20261030T200711Z-26419787'
$targetDirectory = Join-Path $env:LOCALAPPDATA 'ArtfolioRecovery/rehearsal-20261030T212300Z-f9e75eda'
$sourceArchive = Join-Path $sourceDirectory 'production-database.afb'
$targetArchive = Join-Path $targetDirectory 'rehearsal-database.afb'
foreach ($entry in @(
    @($sourceArchive,'96ab74387cc9eeb65d1488f14af2593bb69755fed86c6b99edba0db8c89b3264'),
    @($targetArchive,'be9f5e955db6580b590c919269c8fe6e6b1a4bd3488fed7ed252d561739dd4fd')
)) {
    $item = Get-Item -LiteralPath $entry[0]
    if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Backup must be a regular file.' }
    if ((Get-FileHash -LiteralPath $entry[0] -Algorithm SHA256).Hash.ToLowerInvariant() -cne $entry[1]) { throw 'Pinned backup hash mismatch.' }
}
function Project-Reference($file,$variable) {
    $pattern='(?m)^\s*'+[regex]::Escape($variable)+'\s*=\s*["'']?https://([a-z0-9]{20})\.supabase\.co/?["'']?\s*$'
    $matchesFound=[regex]::Matches([IO.File]::ReadAllText($file),$pattern)
    if ($matchesFound.Count -ne 1) { throw 'Project URL missing or ambiguous.' }
    $matchesFound[0].Groups[1].Value
}
$productionRef=Project-Reference (Join-Path $repo '.env.local') 'NEXT_PUBLIC_SUPABASE_URL'
$rehearsalRef=Project-Reference (Join-Path $repo '.env.test.local') 'ARTFOLIO_TEST_SUPABASE_URL'
$sourceManifest=Get-Content (Join-Path $sourceDirectory 'manifest.json') -Raw | ConvertFrom-Json
$targetManifest=Get-Content (Join-Path $targetDirectory 'manifest.json') -Raw | ConvertFrom-Json
if ($productionRef -eq $rehearsalRef -or $sourceManifest.sourceProjectRef -cne $productionRef -or $targetManifest.sourceProjectRef -cne $rehearsalRef) { throw 'Source/target identities do not match the preservation captures.' }
foreach ($exe in 'psql.exe','pg_restore.exe','pg_dump.exe') { if (!(Test-Path (Join-Path $ClientDirectory $exe) -PathType Leaf)) { throw ('Missing PostgreSQL client: '+$exe) } }
if (!$Execute -and !$RehearseOnly) {
    [ordered]@{ mode='offline plan'; target='Rehearsal only'; sourceArchiveHashVerified=$true; targetPreservationHashVerified=$true; includedSchema='public'; excluded='Auth, Storage, Realtime, Vault, private implementations, migration history, ownership, schema/default ACLs'; transaction='One transaction; validate before COMMIT; ON_ERROR_STOP'; databaseConnectionsMade=$false; restored=$false } | ConvertTo-Json
    return
}

$capture=[IO.File]::ReadAllText((Join-Path $PSScriptRoot 'capture-production-backup.ps1'))
$match=[regex]::Match($capture,'(?s)\$source = @''\r?\n(.*?)\r?\n''@')
if (!$match.Success) { throw 'Archive helper source missing.' }
$suffix=[guid]::NewGuid().ToString('N')
$typeName='ArtfolioEncryptedDump_'+$suffix
Add-Type -TypeDefinition ($match.Groups[1].Value.Replace('ArtfolioBoundedStream','ArtfolioBoundedStream_'+$suffix).Replace('ArtfolioEncryptedDumpV2',$typeName)) -Language CSharp
$archiveType=$typeName -as [type]
$processSource=@'
using System;
using System.Diagnostics;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
public static class ArtfolioRestoreProcess {
 public static string Run(string exe,string args,string password,string input,bool readOnly,string stage) {
  var info=new ProcessStartInfo(exe,args); info.UseShellExecute=false; info.CreateNoWindow=true;
  info.RedirectStandardInput=true; info.RedirectStandardOutput=true; info.RedirectStandardError=true;
  // Windows PowerShell 5.1 uses .NET Framework, which has no StandardInputEncoding property.
  // Write UTF-8 bytes directly to the redirected stream without a BOM or shell arguments.
  info.StandardOutputEncoding=new UTF8Encoding(false);
  info.EnvironmentVariables["PGPASSWORD"]=password;
  info.EnvironmentVariables["PGSSLMODE"]="require";
  info.EnvironmentVariables["PGCONNECT_TIMEOUT"]="15";
  info.EnvironmentVariables["PGAPPNAME"]="artfolio-m1r-public-only";
  info.EnvironmentVariables["PGOPTIONS"]="-c default_transaction_read_only="+(readOnly?"on":"off")+" -c statement_timeout=120000 -c lock_timeout=5000";
  info.EnvironmentVariables.Remove("PGHOSTADDR"); info.EnvironmentVariables.Remove("PGSERVICE");
  using(var p=new Process()) {
   p.StartInfo=info; p.Start();
   Task<string> output=p.StandardOutput.ReadToEndAsync(), error=p.StandardError.ReadToEndAsync();
   byte[] inputBytes=Encoding.UTF8.GetBytes(input??""); Exception inputFailure=null;
   try { if(inputBytes.Length>0) { p.StandardInput.BaseStream.Write(inputBytes,0,inputBytes.Length); p.StandardInput.BaseStream.Flush(); } }
   catch(Exception ex) { inputFailure=ex; }
   finally { Array.Clear(inputBytes,0,inputBytes.Length); try { p.StandardInput.BaseStream.Close(); } catch(Exception ex) { if(inputFailure==null) inputFailure=ex; } }
   p.WaitForExit(); string result=output.Result, diagnostic=error.Result;
   if(p.ExitCode!=0 || inputFailure!=null) {
    Match guard=Regex.Match(diagnostic,"M1R_[A-Z_]+");
    string category=guard.Success?guard.Value:Regex.IsMatch(diagnostic,"42P01|undefined table|relation .* does not exist",RegexOptions.IgnoreCase)?"undefined relation":Regex.IsMatch(diagnostic,"password authentication|28P01",RegexOptions.IgnoreCase)?"authentication":Regex.IsMatch(diagnostic,"permission denied|must be owner",RegexOptions.IgnoreCase)?"permissions":Regex.IsMatch(diagnostic,"depend|constraint|already exists",RegexOptions.IgnoreCase)?"dependency or constraint":inputFailure!=null?"input pipe":"connection or SQL failure";
    Match state=Regex.Match(diagnostic,"ERROR:\\s+([0-9A-Z]{5}):");
    throw new Exception("Database operation stopped during "+stage+" ("+category+(state.Success?"; SQLSTATE "+state.Groups[1].Value:"")+"). No successful COMMIT is confirmed; do not retry a write until its outcome is checked. Raw diagnostics withheld.");
   }
   return result.Trim();
  }
 }
}
'@
$processName='ArtfolioRestoreProcess_'+$suffix
Add-Type -TypeDefinition $processSource.Replace('ArtfolioRestoreProcess',$processName) -Language CSharp
$processType=$processName -as [type]

function Get-VerifiedProductionPassphrase([type]$ArchiveType,[string]$ArchivePath) {
    for ($attempt=1; $attempt -le 3; $attempt++) {
        $candidate=Read-Host 'PRODUCTION BACKUP passphrase used to encrypt the 510206-byte archive (hidden; not a database password or Rehearsal passphrase)' -AsSecureString
        if (!$candidate -or !$candidate.Length) { if ($candidate) { $candidate.Dispose() }; throw 'No Production backup passphrase entered; no database connection attempted.' }
        $pointer=[IntPtr]::Zero; $plain=$null; $verified=$false
        try {
            $pointer=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($candidate)
            $plain=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
            $ArchiveType::ValidateIntegrity($ArchivePath,$plain)
            $verified=$true
        } catch {
            if ($_.Exception.ToString() -notmatch 'Backup passphrase or encrypted-file integrity check failed') { $candidate.Dispose(); throw }
        } finally {
            if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
            $plain=$null
        }
        if ($verified) { return $candidate }
        $candidate.Dispose()
        if ($attempt -lt 3) { Write-Host 'That passphrase did not unlock the Production backup. Try the separate Production backup passphrase again.' }
    }
    throw 'The Production backup did not unlock after three attempts. The pinned archive hash matches; no database connection or restore was attempted.'
}

$databasePointer=[IntPtr]::Zero; $archivePointer=[IntPtr]::Zero
$plainDatabase=$null; $plainArchive=$null; $publicSql=$null; $privateSql=$null; $livePrivateSql=$null
$databaseSecret=$null; $archiveSecret=$null
$listPath=$null
try {
    $archiveSecret=Get-VerifiedProductionPassphrase $archiveType $sourceArchive
    $databaseHost=(Read-Host 'REHEARSAL Session pooler hostname only').Trim().ToLowerInvariant()
    if ($databaseHost -notmatch '^[a-z0-9][a-z0-9-]*\.pooler\.supabase\.com$') { throw 'Invalid Session pooler hostname.' }
    Write-Host ('Approved target reference: '+$rehearsalRef)
    $databaseSecret=Read-Host 'REHEARSAL database password (hidden)' -AsSecureString
    if (!$databaseSecret -or !$databaseSecret.Length) { throw 'No Rehearsal database password entered.' }
    $databasePointer=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($databaseSecret)
    $archivePointer=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($archiveSecret)
    $plainDatabase=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($databasePointer)
    $plainArchive=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($archivePointer)
    $archiveType::ValidateIntegrity($sourceArchive,$plainArchive)
    $toc=$archiveType::VerifyListing((Join-Path $ClientDirectory 'pg_restore.exe'),$sourceArchive,$plainArchive)
    $selected=@($toc -split "`r?`n" | Where-Object {
        $_ -match '^\s*\d+;\s+\d+\s+\d+\s+(TABLE DATA|TABLE|SEQUENCE OWNED BY|SEQUENCE SET|SEQUENCE|FUNCTION|CONSTRAINT|FK CONSTRAINT|INDEX|TRIGGER|POLICY|ROW SECURITY|ACL|COMMENT) public '
    })
    if (@($selected | Where-Object {$_ -match '\sTABLE DATA public '}).Count -ne 18) { throw 'Expected exactly 18 public table-data entries.' }
    $listPath=Join-Path $env:TEMP ('artfolio-public-toc-'+$suffix+'.txt')
    [IO.File]::WriteAllLines($listPath,[string[]]$selected,[Text.UTF8Encoding]::new($false))
    $publicSql=$archiveType::PublicRestoreSql((Join-Path $ClientDirectory 'pg_restore.exe'),$sourceArchive,$plainArchive,$listPath)
    # pg_restore emits disabled timeouts in its header; retain the guarded session limits.
    $publicSql=[regex]::Replace($publicSql,'(?m)^SET (statement_timeout|lock_timeout|idle_in_transaction_session_timeout|transaction_timeout) = 0;\r?\n','')
    $privateSql=$archiveType::PrivateSchemaSql((Join-Path $ClientDirectory 'pg_restore.exe'),$sourceArchive,$plainArchive)
    $connection='-h '+$databaseHost+' -p 5432 -U postgres.'+$rehearsalRef+' -d postgres -w'
    $psqlArgs='-X -q -A -t --set=ON_ERROR_STOP=1 --set=VERBOSITY=verbose --file=- '+$connection
    $dumpArgs='--schema-only --schema=artfolio_private --no-owner --no-privileges --no-comments --no-security-labels '+$connection
    $livePrivateSql=$processType::Run((Join-Path $ClientDirectory 'pg_dump.exe'),$dumpArgs,$plainDatabase,'',$true,'private schema read')
    function Get-PrivateSchemaObjects([string]$sql) {
        # pg_dump and pg_restore can emit identical objects in a different order.
        # Compare each object body, not the order of their sections or dump headers.
        $heads=[regex]::Matches($sql,'(?m)^-- Name: ([^;\r\n]+); Type: ([^;\r\n]+); Schema: ([^;\r\n]+); Owner: [^\r\n]*\r?$')
        if ($heads.Count -eq 0) { throw 'Private schema dump had no recognizable object sections; no restore attempted.' }
        $objects=@{}
        for ($i=0; $i -lt $heads.Count; $i++) {
            $head=$heads[$i]
            $key=$head.Groups[2].Value+'|'+$head.Groups[3].Value+'|'+$head.Groups[1].Value
            if ($objects.ContainsKey($key)) { throw 'Private schema dump contained duplicate object sections; no restore attempted.' }
            $end=if ($i+1 -lt $heads.Count) { $heads[$i+1].Index } else { $sql.Length }
            $body=$sql.Substring($head.Index+$head.Length,$end-$head.Index-$head.Length)
            $normalized=(($body -split "`r?`n" | Where-Object {
                $_.Trim() -and $_ -notmatch '^\s*--' -and $_ -notmatch '^\s*\\(un)?restrict '
            }) -join "`n").Trim()
            if (!$normalized) { throw 'Private schema object had no definition after normalization; no restore attempted.' }
            if ($key -ceq 'SCHEMA|-|artfolio_private') {
                # The namespace declaration has no implementation body. pg_dump and
                # pg_restore may format its name/whitespace differently; owner and
                # ACLs are intentionally outside this comparison. Require that the
                # section contain only creation of this exact schema.
                $schemaStatement=[regex]::Replace($normalized,'\s+',' ').Trim()
                if ($schemaStatement -cnotmatch '^CREATE SCHEMA (?:artfolio_private|"artfolio_private")(?: AUTHORIZATION [a-zA-Z_][a-zA-Z0-9_]*)? ?;$') {
                    throw 'Private schema declaration contained unexpected SQL; no restore attempted.'
                }
                $normalized='CREATE SCHEMA artfolio_private;'
            }
            $objects[$key]=$normalized
        }
        return $objects
    }
    function Assert-PrivateSchemaMatches([string]$sourceSql,[string]$targetSql,[string]$archiveToc) {
        # pg_restore --schema=artfolio_private may omit the SCHEMA TOC entry,
        # because the entry's Schema column is '-'. The live pg_dump can include
        # it. Verify the namespace in the full archive TOC, then compare the
        # actual private implementations on both sides.
        if ($archiveToc -notmatch '(?m)^\s*\d+;\s+\d+\s+\d+\s+SCHEMA - artfolio_private \S+\r?$') {
            throw 'Production archive lacks the private schema namespace; no restore attempted.'
        }
        $sourceObjects=Get-PrivateSchemaObjects $sourceSql
        $targetObjects=Get-PrivateSchemaObjects $targetSql
        foreach ($objects in @($sourceObjects,$targetObjects)) {
            if (@($objects.Keys | Where-Object { $_ -like 'FUNCTION|artfolio_private|*' }).Count -eq 0) {
                throw 'Private schema dump lacks implementation functions; no restore attempted.'
            }
            $objects.Remove('SCHEMA|-|artfolio_private')
        }
        $names=@($sourceObjects.Keys+$targetObjects.Keys | Sort-Object -Unique)
        $different=@($names | Where-Object {
            !$sourceObjects.ContainsKey($_) -or !$targetObjects.ContainsKey($_) -or
            $sourceObjects[$_] -cne $targetObjects[$_]
        })
        if ($different.Count) {
            # Object names reveal which implementation differs; never print SQL bodies.
            throw ('Private implementation definitions differ from the backup ('+$different.Count+' object(s): '+($different -join ', ')+'); no restore attempted.')
        }
    }
    function Read-ResultMarker($outputText) {
        # Dump sequence/set_config queries can return values before the final JSON marker.
        $marker=@($outputText -split "`r?`n" | Where-Object { $_ -match '^\s*\{.*"rollbackRehearsalPassed"\s*:' } | Select-Object -Last 1)
        if ($marker.Count -ne 1) { throw 'Operation success marker missing; inspect outcome before retrying.' }
        $marker[0] | ConvertFrom-Json
    }
    Assert-PrivateSchemaMatches $privateSql $livePrivateSql $toc
    $expectedTables=@('artwork_views','artworks','audit_logs','commission_events','commission_files','commission_intake_events','commission_intake_settings','commission_refunds','commissions','exhibition_settings','notification_jobs','owner_login_alerts','payment_events','payments','quote_templates')
    $legacyTables=@('artworks_legacy_20260924','commissions_legacy_20260924','users')
    $sourceTables=@($selected | Where-Object {$_ -match '\sTABLE public '} | ForEach-Object {
        if ($_ -notmatch '\sTABLE public ([a-z0-9_]+) ') { throw 'Source public table descriptor could not be parsed.' }
        $Matches[1]
    })
    if ($sourceTables.Count -ne 18 -or @(Compare-Object -ReferenceObject @($expectedTables+$legacyTables) -DifferenceObject $sourceTables).Count -ne 0) {
        throw 'Source public table set differs from the reviewed 18 tables; no restore attempted.'
    }
    $counts=@{artworks=10;commission_intake_settings=1;exhibition_settings=1}
    $checks=@($expectedTables | ForEach-Object { $n=0;if($counts.ContainsKey($_)){$n=$counts[$_]}; "IF (SELECT count(*) FROM public.$_) <> $n THEN RAISE EXCEPTION 'M1R_TARGET_DATA_CHANGED'; END IF;" }) -join "`n"
    $lockTables=($expectedTables | ForEach-Object {'public.'+$_}) -join ','
    $tableNames=($expectedTables | Sort-Object | ForEach-Object {"'"+$_+"'"}) -join ','
    $artworkIds="ARRAY['behind-the-lens','chrome-elegy','luminous-veil','monsoon-child','radiant-spirit','sorcerer-supreme','sovereign-gaze','tears-in-the-rain','the-curious-mr-bean','the-dreamer']::text[]"
    $guard=@"
DO `$m1r`$
BEGIN
IF current_setting('server_version_num')::int / 10000 <> 17 THEN RAISE EXCEPTION 'M1R_TARGET_VERSION'; END IF;
IF (SELECT array_agg(tablename::text ORDER BY tablename) FROM pg_tables WHERE schemaname='public') <> ARRAY[$tableNames]::text[] THEN RAISE EXCEPTION 'M1R_TARGET_TABLES_CHANGED'; END IF;
$checks
IF (SELECT array_agg(id::text ORDER BY id COLLATE "C") FROM public.artworks) <> $artworkIds THEN RAISE EXCEPTION 'M1R_TARGET_ARTWORK_IDS_CHANGED'; END IF;
IF EXISTS(SELECT 1 FROM public.artworks WHERE updated_at <> '2026-10-16T09:07:02.382923+00:00'::timestamptz) THEN RAISE EXCEPTION 'M1R_TARGET_DATA_CHANGED'; END IF;
IF NOT EXISTS(SELECT 1 FROM public.commission_intake_settings WHERE id=1 AND accepting_requests=false) OR NOT EXISTS(SELECT 1 FROM public.exhibition_settings WHERE id='main' AND is_published=true) THEN RAISE EXCEPTION 'M1R_TARGET_SETTINGS_CHANGED'; END IF;
IF (SELECT count(*) FROM auth.users)<>0 OR (SELECT count(*) FROM storage.objects)<>0 OR (SELECT count(*) FROM storage.buckets)<>3 THEN RAISE EXCEPTION 'M1R_MANAGED_DATA_CHANGED'; END IF;
IF EXISTS(SELECT 1 FROM pg_publication_tables WHERE schemaname='public') THEN RAISE EXCEPTION 'M1R_REALTIME_DEPENDENCY'; END IF;
IF to_regclass('cron.job') IS NOT NULL OR to_regclass('supabase_functions.hooks') IS NOT NULL THEN RAISE EXCEPTION 'M1R_AUTOMATION_REVIEW_REQUIRED'; END IF;
END;
`$m1r`$;
"@
    # No write connection is attempted until archive scope and private definitions pass.
    $null=$processType::Run((Join-Path $ClientDirectory 'psql.exe'),$psqlArgs,$plainDatabase,('BEGIN READ ONLY;'+$guard+'ROLLBACK;'),$true,'target baseline')
    $validation=@'
DO $m1r$
DECLARE t record; r text;
BEGIN
IF (SELECT count(*) FROM pg_tables WHERE schemaname='public')<>18 OR (SELECT count(*) FROM public.artworks)<>10 OR (SELECT count(*) FROM public.commissions)<>1 OR (SELECT count(*) FROM public.users)<>1 OR (SELECT count(*) FROM public.payments)<>0 OR (SELECT count(*) FROM public.commission_refunds)<>0 THEN RAISE EXCEPTION 'M1R_RESTORED_COUNTS'; END IF;
FOR t IN SELECT c.oid,c.relrowsecurity,c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') LOOP
 IF NOT t.relrowsecurity THEN RAISE EXCEPTION 'M1R_RLS_DISABLED'; END IF;
 FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
  IF has_table_privilege(r,t.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR EXISTS(SELECT 1 FROM pg_attribute a WHERE a.attrelid=t.oid AND a.attnum>0 AND NOT a.attisdropped AND (has_column_privilege(r,t.oid,a.attnum,'INSERT') OR has_column_privilege(r,t.oid,a.attnum,'UPDATE') OR has_column_privilege(r,t.oid,a.attnum,'REFERENCES'))) THEN RAISE EXCEPTION 'M1R_CLIENT_WRITE_GRANTED'; END IF;
  IF t.relname<>'artworks' AND (has_table_privilege(r,t.oid,'SELECT') OR EXISTS(SELECT 1 FROM pg_attribute a WHERE a.attrelid=t.oid AND a.attnum>0 AND NOT a.attisdropped AND has_column_privilege(r,t.oid,a.attnum,'SELECT'))) THEN RAISE EXCEPTION 'M1R_PRIVATE_READ_GRANTED'; END IF;
  IF t.relname='artworks' AND (has_table_privilege(r,t.oid,'SELECT') OR EXISTS(SELECT 1 FROM pg_attribute a WHERE a.attrelid=t.oid AND a.attnum>0 AND NOT a.attisdropped AND has_column_privilege(r,t.oid,a.attnum,'SELECT') AND a.attname NOT IN ('id','title','artist','year','description','image_url','thumbnail_url','texture_url','medium','dimensions','price','category','is_available','is_featured','display_order','position_3d','rotation_3d','wall_identifier','created_at','updated_at','publication_status','sale_status','image_urls'))) THEN RAISE EXCEPTION 'M1R_ARTWORK_READ_SCOPE'; END IF;
 END LOOP;
END LOOP;
IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND (has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE'))) THEN RAISE EXCEPTION 'M1R_RPC_PUBLIC_EXECUTE'; END IF;
IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='artworks' AND policyname='Artfolio published rows only' AND permissive='RESTRICTIVE') THEN RAISE EXCEPTION 'M1R_PUBLICATION_POLICY'; END IF;
IF (SELECT count(*) FROM auth.users)<>0 OR (SELECT count(*) FROM storage.objects)<>0 OR (SELECT count(*) FROM storage.buckets)<>3 THEN RAISE EXCEPTION 'M1R_MANAGED_DATA_CHANGED'; END IF;
END;
$m1r$;
'@
    # The guard is repeated under locks to reject changes since the read-only preflight.
    # The three source-only tables are absent in the reviewed target. pg_restore
    # --clean may issue DROP POLICY ... ON each table before DROP TABLE IF EXISTS;
    # IF EXISTS applies to the policy, not to its parent table. Create empty
    # placeholders only after the guarded baseline, inside the same transaction.
    # pg_restore then drops them and creates the archived definitions. A failure
    # rolls all placeholder creation and cleanup back with the whole transaction.
    $legacyPlaceholders=($legacyTables | ForEach-Object { 'CREATE TABLE public.'+$_+'();' }) -join "`n"
    $body='BEGIN; SET LOCAL statement_timeout=''120s''; SET LOCAL lock_timeout=''5s''; LOCK TABLE '+$lockTables+' IN ACCESS EXCLUSIVE MODE NOWAIT;'+$guard+"`n"+$legacyPlaceholders+"`n"+$publicSql+"`n"+$validation
    $trial=Read-ResultMarker ($processType::Run((Join-Path $ClientDirectory 'psql.exe'),$psqlArgs,$plainDatabase,($body+"`nROLLBACK;`nSELECT json_build_object('rollbackRehearsalPassed',true,'publicRestoreCommitted',false);"),$false,'rollback trial'))
    if ($trial.rollbackRehearsalPassed -ne $true) { throw 'Rollback rehearsal did not return its success marker.' }
    if ($RehearseOnly) { $trial | ConvertTo-Json; return }
    $sql=$body+"`nCOMMIT;`nSELECT json_build_object('publicRestoreCommitted',true,'rollbackRehearsalPassed',true,'fullProjectRestoreVerified',false,'publicTables',(SELECT count(*) FROM pg_tables WHERE schemaname='public'),'artworks',(SELECT count(*) FROM public.artworks),'commissions',(SELECT count(*) FROM public.commissions),'authUsers',(SELECT count(*) FROM auth.users),'storageObjects',(SELECT count(*) FROM storage.objects));"
    $result=$processType::Run((Join-Path $ClientDirectory 'psql.exe'),$psqlArgs,$plainDatabase,$sql,$false,'commit transaction')
    Read-ResultMarker $result | ConvertTo-Json
} finally {
    if($databasePointer -ne [IntPtr]::Zero){[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($databasePointer)}
    if($archivePointer -ne [IntPtr]::Zero){[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($archivePointer)}
    if ($databaseSecret) { $databaseSecret.Dispose() }
    if ($archiveSecret) { $archiveSecret.Dispose() }
    $plainDatabase=$null;$plainArchive=$null;$publicSql=$null;$privateSql=$null;$livePrivateSql=$null;$sql=$null;$body=$null
    if($listPath -and (Test-Path -LiteralPath $listPath)){Remove-Item -LiteralPath $listPath}
}
