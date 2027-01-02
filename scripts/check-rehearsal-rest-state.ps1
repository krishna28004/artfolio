# Read-only M1R outcome check. Sends no SQL and returns table status/count only.
[CmdletBinding()]
param([switch]$AnonAccess,[switch]$AnonDiagnostic)
$ErrorActionPreference='Stop'
$repo=Split-Path -Parent $PSScriptRoot
$settings=@{}
foreach ($line in [IO.File]::ReadAllLines((Join-Path $repo '.env.test.local'))) {
    if ($line -match '^([A-Z][A-Z0-9_]*)=(.*)$') {
        $settings[$Matches[1]]=$Matches[2].Trim().Trim('"',"'")
    }
}
$url=$settings['ARTFOLIO_TEST_SUPABASE_URL'].TrimEnd('/')
$ref=$settings['ARTFOLIO_TEST_PROJECT_REF']
$key=if($AnonAccess -or $AnonDiagnostic){$settings['ARTFOLIO_TEST_SUPABASE_ANON_KEY']}else{$settings['ARTFOLIO_TEST_SUPABASE_SERVICE_ROLE_KEY']}
if ($url -cne ('https://'+$ref+'.supabase.co') -or $ref -notmatch '^[a-z]{20}$' -or !$key -or $key -match '\s') {
    throw 'Rehearsal API configuration is missing or inconsistent.'
}
$headers=@{apikey=$key;Prefer='count=exact'}
if (!$AnonAccess -and !$AnonDiagnostic) { $headers.Authorization='Bearer '+$key }
if ($AnonDiagnostic) {
    try {
        $response=Invoke-WebRequest -Uri ($url+'/rest/v1/artworks?select=id&limit=0') -Method Get -Headers $headers -UseBasicParsing -TimeoutSec 15
        [ordered]@{target='artfolio-rehearsal';role='anon';status=[int]$response.StatusCode;errorCode='';rowsRequested=0;writes=$false} | ConvertTo-Json
    } catch [System.Net.WebException] {
        $response=$_.Exception.Response
        if (!$response) { throw 'Rehearsal anon API connection failed; no result confirmed.' }
        $reader=New-Object IO.StreamReader($response.GetResponseStream())
        try { $body=$reader.ReadToEnd() | ConvertFrom-Json } finally { $reader.Dispose() }
        $code=if ([string]$body.code -match '^[A-Z0-9_]{3,20}$') { [string]$body.code } else { 'unclassified' }
        [ordered]@{target='artfolio-rehearsal';role='anon';status=[int]$response.StatusCode;errorCode=$code;rowsRequested=0;writes=$false} | ConvertTo-Json
    }
    return
}
$results=[ordered]@{}
$tables=if($AnonAccess){@('artworks','commissions','users','artworks_legacy_20260924','commissions_legacy_20260924')}else{@(
    'artwork_views','artworks','audit_logs','commission_events','commission_files',
    'commission_intake_events','commission_intake_settings','commission_refunds','commissions',
    'exhibition_settings','notification_jobs','owner_login_alerts','payment_events','payments',
    'quote_templates','users','artworks_legacy_20260924','commissions_legacy_20260924'
)}
foreach ($table in $tables) {
    $requestUrl=if($AnonAccess){$url+'/rest/v1/'+$table+'?select=id&limit=0'}else{$url+'/rest/v1/'+$table+'?select=*'}
    $method=if($AnonAccess){'Get'}else{'Head'}
    try {
        $response=Invoke-WebRequest -Uri $requestUrl -Method $method -Headers $headers -UseBasicParsing -TimeoutSec 15
        $results[$table]=[ordered]@{status=[int]$response.StatusCode;contentRange=[string]$response.Headers['Content-Range']}
    } catch [System.Net.WebException] {
        $response=$_.Exception.Response
        if (!$response) { throw 'Rehearsal API connection failed; no result confirmed.' }
        $results[$table]=[ordered]@{status=[int]$response.StatusCode;contentRange=[string]$response.Headers['Content-Range']}
    }
}
[ordered]@{target='artfolio-rehearsal';role=if($AnonAccess){'anon'}else{'service_role'};method=if($AnonAccess){'GET (limit 0)'}else{'HEAD'};writes=$false;tables=$results} | ConvertTo-Json -Depth 4
