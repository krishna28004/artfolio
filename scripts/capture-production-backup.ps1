# M1R only: encrypted, read-only PostgreSQL logical capture from Production or Rehearsal.
# Writes no plaintext database archive and never restores or changes the source.
[CmdletBinding()]
param(
    [ValidateSet('Production', 'Rehearsal')]
    [string]$ProjectProfile = 'Production',
    [string]$ClientDirectory = (Join-Path $env:TEMP 'artfolio-recovery-pg17/bin')
)

$ErrorActionPreference = 'Stop'
Write-Host ('Artfolio encrypted backup helper M1R-v5; ' + $ProjectProfile + ' is read-only.')
$repo = Split-Path -Parent $PSScriptRoot
$isProduction = $ProjectProfile -eq 'Production'
$configName = if ($isProduction) { '.env.local' } else { '.env.test.local' }
$otherConfigName = if ($isProduction) { '.env.test.local' } else { '.env.local' }
$config = [IO.File]::ReadAllText((Join-Path $repo $configName))
$otherConfig = [IO.File]::ReadAllText((Join-Path $repo $otherConfigName))
$urlPattern = '(?m)^\s*NEXT_PUBLIC_SUPABASE_URL\s*=\s*["'']?(https://[a-z0-9]{20}\.supabase\.co)/?["'']?\s*$'
$testUrlPattern = '(?m)^\s*ARTFOLIO_TEST_SUPABASE_URL\s*=\s*["'']?(https://[a-z0-9]{20}\.supabase\.co)/?["'']?\s*$'
$selectedPattern = if ($isProduction) { $urlPattern } else { $testUrlPattern }
$otherPattern = if ($isProduction) { $testUrlPattern } else { $urlPattern }
$selectedMatches = [regex]::Matches($config, $selectedPattern)
$otherMatches = [regex]::Matches($otherConfig, $otherPattern)
if ($selectedMatches.Count -ne 1 -or $otherMatches.Count -ne 1) {
    throw 'Production and rehearsal project URLs must each be configured exactly once.'
}
$projectUrl = [uri]$selectedMatches[0].Groups[1].Value
$otherUrl = [uri]$otherMatches[0].Groups[1].Value
if ($projectUrl.Host -eq $otherUrl.Host) { throw 'Production and rehearsal identities must differ.' }
$projectRef = $projectUrl.Host.Split('.')[0]
$databaseHost = (Read-Host ('From ' + $ProjectProfile + ' Connect, enter ONLY the Session pooler hostname (no URL, user, port or password)')).Trim().ToLowerInvariant()
if ($databaseHost -notmatch '^[a-z0-9][a-z0-9-]*\.pooler\.supabase\.com$') {
    throw 'Enter only the Session pooler hostname ending in .pooler.supabase.com.'
}
$userName = 'postgres.' + $projectRef

$identityWord = $ProjectProfile.ToUpperInvariant()
Write-Host ($ProjectProfile + ' project reference for Dashboard comparison: ' + $projectRef)
Write-Host ('Confirm the Dashboard is showing this exact ' + $ProjectProfile + ' project before continuing.')
$identityConfirmation = Read-Host ('Type ' + $identityWord + ' to confirm the Dashboard identity, or press Ctrl+C to stop')
if ($identityConfirmation -cne $identityWord) { throw ($ProjectProfile + ' identity was not confirmed; no database connection attempted.') }
$dbSecure = Read-Host ($ProjectProfile + ' database password (hidden)') -AsSecureString
if ($dbSecure.Length -eq 0) { $dbSecure.Dispose(); throw 'No database password entered.' }
$archiveSecure = $null
$archiveConfirm = $null
$dbPointer = [IntPtr]::Zero
$archivePointer = [IntPtr]::Zero
$confirmPointer = [IntPtr]::Zero

$source = @'
using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

public sealed class ArtfolioBoundedStream : Stream {
    private readonly Stream inner; private long remaining;
    public ArtfolioBoundedStream(Stream stream, long length) { inner = stream; remaining = length; }
    public override int Read(byte[] buffer, int offset, int count) {
        if (remaining <= 0) return 0;
        int read = inner.Read(buffer, offset, (int)Math.Min(count, remaining)); remaining -= read; return read;
    }
    public override bool CanRead { get { return true; } }
    public override bool CanSeek { get { return false; } }
    public override bool CanWrite { get { return false; } }
    public override long Length { get { throw new NotSupportedException(); } }
    public override long Position { get { throw new NotSupportedException(); } set { throw new NotSupportedException(); } }
    public override void Flush() { }
    public override long Seek(long o, SeekOrigin so) { throw new NotSupportedException(); }
    public override void SetLength(long v) { throw new NotSupportedException(); }
    public override void Write(byte[] b, int o, int c) { throw new NotSupportedException(); }
    protected override void Dispose(bool disposing) { if (disposing) inner.Dispose(); base.Dispose(disposing); }
}

public static class ArtfolioEncryptedDumpV2 {
    private static readonly byte[] Magic = Encoding.ASCII.GetBytes("ARTFOLIO-DB-V1");
    private const int SaltLength = 16, IvLength = 16, TagLength = 32, Iterations = 600000;
    private static byte[] Derive(byte[] password, byte[] salt) {
        byte[] output = new byte[64];
        using (HMACSHA256 h = new HMACSHA256(password)) {
            for (int block = 1; block <= 2; block++) {
                byte[] input = new byte[salt.Length + 4]; Buffer.BlockCopy(salt, 0, input, 0, salt.Length);
                input[input.Length-1] = (byte)block;
                byte[] u = h.ComputeHash(input), t = (byte[])u.Clone();
                for (int i = 1; i < Iterations; i++) { u = h.ComputeHash(u); for (int j=0;j<t.Length;j++) t[j] ^= u[j]; }
                Buffer.BlockCopy(t, 0, output, (block-1)*32, 32); Array.Clear(u,0,u.Length); Array.Clear(t,0,t.Length); Array.Clear(input,0,input.Length);
            }
        }
        return output;
    }
    private static void SetEnv(ProcessStartInfo s, string key, string value) { s.EnvironmentVariables[key] = value; }
    private static ProcessStartInfo StartInfo(string exe, string args, bool input, bool output, string dbPassword) {
        ProcessStartInfo s = new ProcessStartInfo(exe, args); s.UseShellExecute=false; s.CreateNoWindow=true;
        s.RedirectStandardInput=input; s.RedirectStandardOutput=output; s.RedirectStandardError=true;
        SetEnv(s,"PGPASSWORD",dbPassword); SetEnv(s,"PGSSLMODE","require");
        SetEnv(s,"PGOPTIONS","-c default_transaction_read_only=on -c statement_timeout=60000");
        SetEnv(s,"PGCONNECT_TIMEOUT","15"); SetEnv(s,"PGAPPNAME","artfolio-m1r-readonly-backup"); return s;
    }
    private static Process Launch(ProcessStartInfo s) { Process p = new Process(); p.StartInfo=s; p.Start(); return p; }
    private static string SafeDumpError(string text, int exitCode, string pipeError) {
        if(Regex.IsMatch(text,"28P01|password authentication failed",RegexOptions.IgnoreCase)) return "PostgreSQL rejected the entered password or project reference. No backup was saved.";
        if(Regex.IsMatch(text,"could not translate host|name or service not known|connection timed out|connection refused|no route to host|SSL error",RegexOptions.IgnoreCase)) return "PostgreSQL could not be reached. Check the Session pooler hostname and network, then retry once. No backup was saved.";
        if(Regex.IsMatch(text,"permission denied|insufficient privilege|must be owner|not authorized",RegexOptions.IgnoreCase)) return "The database role could not read all requested database objects. No backup was saved.";
        string stream = String.IsNullOrEmpty(pipeError) ? "none" : pipeError;
        return "pg_dump stopped before completing the archive. No backup was saved (exit code " + exitCode + "; stream error " + stream + "). The diagnostic did not match a known safe category.";
    }
    private static string SafePreflightError(string text) {
        if(Regex.IsMatch(text,"28P01|password authentication failed|role .* does not exist|no pg_hba.conf entry",RegexOptions.IgnoreCase)) return "PostgreSQL rejected the entered password, database user, or project reference. No dump was attempted.";
        if(Regex.IsMatch(text,"could not translate host|name or service not known|could not resolve|connection timed out|connection refused|no route to host|SSL error",RegexOptions.IgnoreCase)) return "PostgreSQL could not be reached. Check the selected project's Session pooler hostname and network. No dump was attempted.";
        if(Regex.IsMatch(text,"permission denied|insufficient privilege|must be owner|not authorized",RegexOptions.IgnoreCase)) return "The database role could not read the reviewed inventory. No dump was attempted.";
        if(Regex.IsMatch(text,"42P01|undefined table|relation .* does not exist",RegexOptions.IgnoreCase)) return "The selected database does not match the reviewed table inventory. No dump was attempted.";
        return "The read-only SQL preflight failed. Its diagnostic was withheld; no dump was attempted.";
    }
    public static string Preflight(string psql, string host, string user, string password) {
        string sql = "BEGIN TRANSACTION READ ONLY; SELECT json_build_object('read_only',current_setting('transaction_read_only'),'server_version',current_setting('server_version'),'artwork_views',(SELECT count(*) FROM public.artwork_views),'artworks',(SELECT count(*) FROM public.artworks),'audit_logs',(SELECT count(*) FROM public.audit_logs),'commission_events',(SELECT count(*) FROM public.commission_events),'commission_files',(SELECT count(*) FROM public.commission_files),'commission_intake_events',(SELECT count(*) FROM public.commission_intake_events),'commission_intake_settings',(SELECT count(*) FROM public.commission_intake_settings),'commission_refunds',(SELECT count(*) FROM public.commission_refunds),'commissions',(SELECT count(*) FROM public.commissions),'exhibition_settings',(SELECT count(*) FROM public.exhibition_settings),'notification_jobs',(SELECT count(*) FROM public.notification_jobs),'owner_login_alerts',(SELECT count(*) FROM public.owner_login_alerts),'payment_events',(SELECT count(*) FROM public.payment_events),'payments',(SELECT count(*) FROM public.payments),'quote_templates',(SELECT count(*) FROM public.quote_templates),'auth_users',(SELECT count(*) FROM auth.users),'storage_objects',(SELECT count(*) FROM storage.objects)); COMMIT;";
        string args = "-X -w -q -A -t -h " + host + " -p 5432 -U " + user + " -d postgres --set=ON_ERROR_STOP=1 --command=\"" + sql + "\"";
        Process p = Launch(StartInfo(psql,args,false,true,password)); Task<string> errors=p.StandardError.ReadToEndAsync(); string result = p.StandardOutput.ReadToEnd(); p.WaitForExit();
        string diagnostic = errors.Result;
        if (p.ExitCode != 0) throw new Exception(SafePreflightError(diagnostic));
        if (!Regex.IsMatch(result,"\\\"read_only\\\"\\s*:\\s*\\\"on\\\"")) throw new Exception("Read-only database preflight returned no read-only marker. No dump was attempted.");
        return result.Trim();
    }
    private static byte[] MacFile(string path, long count, byte[] key) {
        using (FileStream f = new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read))
        using (HMACSHA256 h = new HMACSHA256(key)) {
            byte[] b = new byte[1024*1024]; long left=count;
            while(left>0) { int n=f.Read(b,0,(int)Math.Min(b.Length,left)); if(n==0) throw new EndOfStreamException(); h.TransformBlock(b,0,n,b,0); left-=n; }
            h.TransformFinalBlock(new byte[0],0,0); Array.Clear(b,0,b.Length); return h.Hash;
        }
    }
    private static bool Equal(byte[] a, byte[] b) { if(a.Length!=b.Length)return false; int x=0; for(int i=0;i<a.Length;i++)x|=a[i]^b[i]; return x==0; }
    private static string HashFile(string path) { using(SHA256 h=SHA256.Create()) using(FileStream f=File.OpenRead(path)) return BitConverter.ToString(h.ComputeHash(f)).Replace("-","").ToLowerInvariant(); }
    public static string Capture(string pgDump, string pgRestore, string host, string user, string dbPassword, string archivePassword, string output) {
        byte[] pass=Encoding.UTF8.GetBytes(archivePassword), salt=new byte[SaltLength], iv=new byte[IvLength], keys=null;
        RandomNumberGenerator rng=RandomNumberGenerator.Create(); rng.GetBytes(salt); rng.GetBytes(iv); rng.Dispose(); keys=Derive(pass,salt);
        bool fileComplete=false;
        try {
            using(FileStream file=new FileStream(output,FileMode.CreateNew,FileAccess.Write,FileShare.None)) {
                file.Write(Magic,0,Magic.Length); file.Write(salt,0,salt.Length); file.Write(iv,0,iv.Length);
                using(Aes aes=Aes.Create()) {
                    aes.KeySize=256; aes.BlockSize=128; aes.Mode=CipherMode.CBC; aes.Padding=PaddingMode.PKCS7; aes.Key=keys.Take(32).ToArray(); aes.IV=iv;
                    string args="--format=custom --host="+host+" --port=5432 --username="+user+" --dbname=postgres --no-password";
                    Process p=null; Exception pipeError=null; string diagnosticText="";
                    try {
                        p=Launch(StartInfo(pgDump,args,false,true,dbPassword)); Task<string> diagnostics=null;
                        try { diagnostics=p.StandardError.ReadToEndAsync(); } catch(Exception ex) { pipeError=ex; }
                        try {
                            using(CryptoStream encrypted=new CryptoStream(file,aes.CreateEncryptor(),CryptoStreamMode.Write)) {
                                try { p.StandardOutput.BaseStream.CopyTo(encrypted); encrypted.FlushFinalBlock(); }
                                catch(Exception ex) { if(pipeError==null)pipeError=ex; }
                            }
                        } catch(Exception ex) { if(pipeError==null)pipeError=ex; }
                        try { p.WaitForExit(); } catch(Exception ex) { if(pipeError==null)pipeError=ex; }
                        if(diagnostics!=null) { try { diagnosticText=diagnostics.Result; } catch(Exception ex) { if(pipeError==null)pipeError=ex; } }
                        if(p.ExitCode!=0 || pipeError!=null) throw new Exception(SafeDumpError(diagnosticText,p.ExitCode,pipeError==null?null:pipeError.GetType().Name));
                    } catch(Exception ex) {
                        if(p!=null) { try { if(!p.HasExited)p.Kill(); p.WaitForExit(); } catch { } }
                        if(ex.Message.IndexOf("No backup was saved",StringComparison.OrdinalIgnoreCase)>=0) throw;
                        throw new Exception("pg_dump process did not complete (error "+ex.GetType().Name+"). No backup was saved.");
                    }
                }
            }
            long unsignedLength=new FileInfo(output).Length; byte[] tag=MacFile(output,unsignedLength,keys.Skip(32).Take(32).ToArray());
            using(FileStream f=new FileStream(output,FileMode.Append,FileAccess.Write,FileShare.None)) f.Write(tag,0,tag.Length);
            fileComplete=true;
            bool integrityVerified=false, pgRestoreVerified=false; int entries=0; string verifyError="";
            try { ValidateIntegrity(output,archivePassword); integrityVerified=true; entries=Verify(pgRestore,output,archivePassword); pgRestoreVerified=true; }
            catch(Exception ex) { verifyError=ex.Message; }
            return "{\"encryptedBytes\":"+new FileInfo(output).Length+",\"sha256\":\""+HashFile(output)+"\",\"archiveEntries\":"+entries+",\"archiveIntegrityVerified\":"+integrityVerified.ToString().ToLowerInvariant()+",\"pgRestoreVerified\":"+pgRestoreVerified.ToString().ToLowerInvariant()+",\"archiveVerificationError\":\""+verifyError.Replace("\\","\\\\").Replace("\"","\\\"")+"\",\"encryption\":\"AES-256-CBC + HMAC-SHA256; PBKDF2-HMAC-SHA256 600000 iterations\"}";
        } finally {
            Array.Clear(pass,0,pass.Length); if(keys!=null)Array.Clear(keys,0,keys.Length); Array.Clear(salt,0,salt.Length); Array.Clear(iv,0,iv.Length);
            if(!fileComplete && File.Exists(output)) File.Delete(output);
        }
    }
    public static void ValidateIntegrity(string path, string archivePassword) {
        byte[] pass=Encoding.UTF8.GetBytes(archivePassword); long length=new FileInfo(path).Length; int header=Magic.Length+SaltLength+IvLength;
        if(length<header+TagLength+16) throw new Exception("Encrypted capture is truncated.");
        byte[] salt=new byte[SaltLength],iv=new byte[IvLength],stored=new byte[TagLength],keys=null;
        try {
            using(FileStream f=File.OpenRead(path)) { byte[] magic=new byte[Magic.Length]; f.Read(magic,0,magic.Length); if(!Equal(magic,Magic))throw new Exception("Encrypted capture format is unrecognized."); f.Read(salt,0,salt.Length); f.Read(iv,0,iv.Length); f.Position=length-TagLength; f.Read(stored,0,stored.Length); }
            keys=Derive(pass,salt); byte[] actual=MacFile(path,length-TagLength,keys.Skip(32).Take(32).ToArray());
            if(!Equal(actual,stored)) throw new Exception("Backup passphrase or encrypted-file integrity check failed.");
            Array.Clear(actual,0,actual.Length);
        } finally { Array.Clear(pass,0,pass.Length); if(keys!=null)Array.Clear(keys,0,keys.Length); Array.Clear(salt,0,salt.Length); Array.Clear(iv,0,iv.Length); Array.Clear(stored,0,stored.Length); }
    }
    public static int Verify(string pgRestore, string path, string archivePassword) {
        string listing = VerifyListing(pgRestore,path,archivePassword);
        return Regex.Matches(listing,"(?m)^\\s*\\d+\\s*;").Count;
    }
    public static string VerifyListing(string pgRestore, string path, string archivePassword) {
        string listing = ReadArchiveOutput(pgRestore,path,archivePassword,"--list");
        if(Regex.Matches(listing,"(?m)^\\s*\\d+\\s*;").Count==0) throw new Exception("Archive TOC is empty.");
        return listing;
    }
    public static string PrivateSchemaSql(string pgRestore, string path, string archivePassword) {
        return ReadArchiveOutput(pgRestore,path,archivePassword,"--schema-only --schema=artfolio_private --no-owner --no-privileges --no-comments --no-security-labels --file=-");
    }
    public static string PublicRestoreSql(string pgRestore, string path, string archivePassword, string listFile) {
        if(listFile.IndexOf('"')>=0) throw new Exception("Invalid TOC path.");
        return ReadArchiveOutput(pgRestore,path,archivePassword,"--clean --if-exists --schema=public --no-owner --no-publications --no-subscriptions --use-list=\""+listFile+"\" --file=-");
    }
    private static string ReadArchiveOutput(string pgRestore, string path, string archivePassword, string args) {
        byte[] pass=Encoding.UTF8.GetBytes(archivePassword); long length=new FileInfo(path).Length; int header=Magic.Length+SaltLength+IvLength;
        if(length<header+TagLength+16) throw new Exception("Encrypted capture is truncated.");
        byte[] salt=new byte[SaltLength],iv=new byte[IvLength],stored=new byte[TagLength],keys=null;
        using(FileStream f=File.OpenRead(path)) { byte[] magic=new byte[Magic.Length]; f.Read(magic,0,magic.Length); if(!Equal(magic,Magic))throw new Exception("Encrypted capture format is unrecognized."); f.Read(salt,0,salt.Length); f.Read(iv,0,iv.Length); f.Position=length-TagLength; f.Read(stored,0,stored.Length); }
        keys=Derive(pass,salt); byte[] actual=MacFile(path,length-TagLength,keys.Skip(32).Take(32).ToArray());
        if(!Equal(actual,stored)) { Array.Clear(pass,0,pass.Length); Array.Clear(keys,0,keys.Length); throw new Exception("Backup passphrase or encrypted-file integrity check failed."); }
        try {
            using(Aes aes=Aes.Create()) {
                aes.KeySize=256; aes.BlockSize=128; aes.Mode=CipherMode.CBC; aes.Padding=PaddingMode.PKCS7; aes.Key=keys.Take(32).ToArray(); aes.IV=iv;
                Process p=null; Exception pipeError=null; string listing="", errorText="";
                try {
                    ProcessStartInfo info=StartInfo(pgRestore,args,true,true,"");
                    info.StandardOutputEncoding=new UTF8Encoding(false);
                    p=Launch(info);
                    Task<string> stdout=p.StandardOutput.ReadToEndAsync(); Task<string> stderr=p.StandardError.ReadToEndAsync();
                    try {
                        using(FileStream file=File.OpenRead(path)) { file.Position=header; using(ArtfolioBoundedStream bounded=new ArtfolioBoundedStream(file,length-header-TagLength)) using(CryptoStream decrypted=new CryptoStream(bounded,aes.CreateDecryptor(),CryptoStreamMode.Read)) decrypted.CopyTo(p.StandardInput.BaseStream); }
                    } catch(Exception ex) { pipeError=ex; }
                    try { p.StandardInput.Close(); } catch(Exception ex) { if(pipeError==null)pipeError=ex; }
                    p.WaitForExit(); listing=stdout.Result; errorText=stderr.Result;
                } catch(Exception ex) {
                    if(p!=null) { try { if(!p.HasExited){p.Kill();p.WaitForExit();} } catch { } }
                    throw new Exception("pg_restore archive verification could not complete ("+ex.GetType().Name+"). The encrypted archive was retained but is not restore-verified.");
                }
                if(p.ExitCode!=0 || String.IsNullOrWhiteSpace(listing)) {
                    string stream=pipeError==null?"none":pipeError.GetType().Name;
                    if(Regex.IsMatch(errorText,"unsupported version|did not find magic string|appears to be a text format dump",RegexOptions.IgnoreCase)) throw new Exception("pg_restore rejected the decrypted archive format. The encrypted archive was retained but is not restore-verified.");
                    throw new Exception("pg_restore archive verification failed (exit code "+p.ExitCode+"; stream error "+stream+"; output characters "+listing.Length+"). The encrypted archive was retained but is not restore-verified.");
                }
                return listing;
            }
        } finally { Array.Clear(pass,0,pass.Length); Array.Clear(keys,0,keys.Length); Array.Clear(salt,0,salt.Length); Array.Clear(iv,0,iv.Length); Array.Clear(stored,0,stored.Length); }
    }
}
'@

$plainDb = $null
$plainArchive = $null
$plainConfirm = $null
$captureDirectory = $null
$outputFile = $null
try {
    $dbPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($dbSecure)
    $plainDb = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($dbPointer)
    $typeSuffix = [guid]::NewGuid().ToString('N')
    $streamTypeName = 'ArtfolioBoundedStream_' + $typeSuffix
    $dumpTypeName = 'ArtfolioEncryptedDump_' + $typeSuffix
    $source = $source.Replace('ArtfolioBoundedStream',$streamTypeName).Replace('ArtfolioEncryptedDumpV2',$dumpTypeName)
    Add-Type -TypeDefinition $source -Language CSharp
    $dumpType = $dumpTypeName -as [type]
    if ($null -eq $dumpType) { throw 'Encrypted backup helper type could not be loaded.' }
    $psql = Join-Path $ClientDirectory 'psql.exe'
    $pgDump = Join-Path $ClientDirectory 'pg_dump.exe'
    $pgRestore = Join-Path $ClientDirectory 'pg_restore.exe'
    foreach ($client in @($psql,$pgDump,$pgRestore)) { if (-not (Test-Path -LiteralPath $client -PathType Leaf)) { throw 'Required PostgreSQL 17.11 client utility is missing.' } }
    $preflight = $dumpType::Preflight($psql,$databaseHost,$userName,$plainDb)
    $summary = $preflight | ConvertFrom-Json
    $expectedBaseline = if ($isProduction) {
        [ordered]@{ artworks = 10; commissions = 1; auth_users = 1; storage_objects = 0 }
    } else {
        [ordered]@{
            artwork_views = 0; artworks = 10; audit_logs = 0; commission_events = 0
            commission_files = 0; commission_intake_events = 0; commission_intake_settings = 1
            commission_refunds = 0; commissions = 0; exhibition_settings = 1
            notification_jobs = 0; owner_login_alerts = 0; payment_events = 0
            payments = 0; quote_templates = 0; auth_users = 0; storage_objects = 0
        }
    }
    $manifestBaseline = if ($isProduction) {
        [ordered]@{ artworks = 10; commissions = 1; authUsers = 1; storageObjects = 0 }
    } else {
        $expectedBaseline
    }
    if ($summary.read_only -ne 'on' -or $summary.server_version -notmatch '^17\.' -or
        @($expectedBaseline.Keys | Where-Object {
            $property = $summary.PSObject.Properties[$_]
            $null -eq $property -or [int]$property.Value -ne [int]$expectedBaseline[$_]
        }).Count -gt 0) {
        throw ('Live preflight did not match the reviewed ' + $ProjectProfile + ' baseline; no dump attempted.')
    }
    $archiveSecure = Read-Host 'Choose a NEW private passphrase to encrypt the backup (hidden)' -AsSecureString
    if ($archiveSecure.Length -lt 14) { throw 'Use a backup passphrase of at least 14 characters.' }
    $archiveConfirm = Read-Host 'Re-enter the backup passphrase (hidden)' -AsSecureString
    $archivePointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($archiveSecure)
    $confirmPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($archiveConfirm)
    $plainArchive = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($archivePointer)
    $plainConfirm = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($confirmPointer)
    if (-not [string]::Equals($plainArchive,$plainConfirm,[StringComparison]::Ordinal)) { throw 'Backup passphrases did not match.' }
    $timeTag = [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ') + '-' + [guid]::NewGuid().ToString('N').Substring(0,8)
    $base = Join-Path $env:LOCALAPPDATA 'ArtfolioRecovery'
    [IO.Directory]::CreateDirectory($base) | Out-Null
    $profileTag = $ProjectProfile.ToLowerInvariant()
    $captureDirectory = Join-Path $base ($profileTag + '-' + $timeTag)
    $security = New-Object Security.AccessControl.DirectorySecurity
    $security.SetAccessRuleProtection($true,$false)
    $currentSid = [Security.Principal.WindowsIdentity]::GetCurrent().User
    $inherit = [Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [Security.AccessControl.InheritanceFlags]::ObjectInherit
    $rule = New-Object Security.AccessControl.FileSystemAccessRule($currentSid,'FullControl',$inherit,'None','Allow')
    $security.AddAccessRule($rule)
    $systemSid = New-Object Security.Principal.SecurityIdentifier('S-1-5-18')
    $systemRule = New-Object Security.AccessControl.FileSystemAccessRule($systemSid,'FullControl',$inherit,'None','Allow')
    $security.AddAccessRule($systemRule)
    [IO.Directory]::CreateDirectory($captureDirectory,$security) | Out-Null
    $archiveName = $profileTag + '-database.afb'
    $outputFile = Join-Path $captureDirectory $archiveName
    $captureJson = $dumpType::Capture($pgDump,$pgRestore,$databaseHost,$userName,$plainDb,$plainArchive,$outputFile)
    $captureResult = $captureJson | ConvertFrom-Json
    $manifest = [ordered]@{
        sourceProfile = $ProjectProfile
        sourceProjectRef = $projectRef
        capturedAtUtc = [DateTime]::UtcNow.ToString('o')
        postgresVersion = $summary.server_version
        baseline = $manifestBaseline
        dumpFormat = 'PostgreSQL custom archive; all database schemas/data accessible to database role'
        globalRolesIncluded = $false
        storageFileBytesIncluded = $false
        backupArchive = $archiveName
        encryption = $captureResult.encryption
        encryptedBytes = $captureResult.encryptedBytes
        sha256 = $captureResult.sha256
        pgRestoreTocEntries = $captureResult.archiveEntries
        archiveIntegrityVerified = $captureResult.archiveIntegrityVerified
        pgRestoreVerified = $captureResult.pgRestoreVerified
        archiveVerificationError = $captureResult.archiveVerificationError
        restoreVerified = $false
    }
    $manifestPath = Join-Path $captureDirectory 'manifest.json'
    [IO.File]::WriteAllText($manifestPath,($manifest | ConvertTo-Json -Depth 6),[Text.UTF8Encoding]::new($false))
    [ordered]@{
        encryptedArchiveCreated = $true
        encrypted = $true
        backupPath = $outputFile
        manifestPath = $manifestPath
        encryptedBytes = $captureResult.encryptedBytes
        sha256 = $captureResult.sha256
        pgRestoreTocEntries = $captureResult.archiveEntries
        archiveIntegrityVerified = $captureResult.archiveIntegrityVerified
        pgRestoreVerified = $captureResult.pgRestoreVerified
        archiveVerificationError = $captureResult.archiveVerificationError
        postgresVersion = $summary.server_version
        restoreVerified = $false
        storageFileBytesIncluded = $false
        globalRolesIncluded = $false
    } | ConvertTo-Json
} finally {
    if ($dbPointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($dbPointer) }
    if ($archivePointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($archivePointer) }
    if ($confirmPointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($confirmPointer) }
    $dbSecure.Dispose()
    if ($null -ne $archiveSecure) { $archiveSecure.Dispose() }
    if ($null -ne $archiveConfirm) { $archiveConfirm.Dispose() }
    $plainDb=$null; $plainArchive=$null; $plainConfirm=$null
    [GC]::Collect(); [GC]::WaitForPendingFinalizers()
}
