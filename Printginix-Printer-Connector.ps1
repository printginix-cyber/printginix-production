# Run on an authorised Windows print workstation, PowerShell 5.1+.
param(
 [Parameter(Mandatory=$true)][ValidateSet('main','printrunnersa','printginixezakeni')][string]$Branch,
 [Parameter(Mandatory=$true)][ValidateSet('A4','A3')][string]$Paper,
 [Parameter(Mandatory=$true)][string]$Printer,
 [Parameter(Mandatory=$true)][string]$SumatraPath,
 [string]$Origin = 'https://printginix-production.hcode.site'
)
$ErrorActionPreference='Stop'
if ($Origin -notmatch '^https://[A-Za-z0-9.-]+(:[0-9]+)?$') { throw 'HTTPS origin required.' }
if (!(Test-Path -LiteralPath $SumatraPath)) { throw 'Install SumatraPDF and supply the EXE path.' }
if (!(Get-Printer -Name $Printer -ErrorAction SilentlyContinue)) { throw 'Select an installed printer.' }
$secure=Read-Host 'Enter the private branch print connector token' -AsSecureString
$ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {$token=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)} finally {[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)}
$headers=@{Authorization="Bearer $token"}
Write-Host "Listening for fully paid $Branch $Paper jobs on $Printer. Ctrl+C to stop."
while($true){
  $job=$null;$path=$null;$resultSent=$false;$spoolStarted=$false
  try{
    $job=Invoke-RestMethod -Uri "$Origin/api/print-agent/claim?branch=$Branch" -Method Post -Headers $headers -ContentType 'application/json' -Body (@{printer=$Printer;size=$Paper}|ConvertTo-Json)
    if($null -eq $job){Start-Sleep -Seconds 8;continue}
    $id=$job.id;$claim=$job.claim
    if($id -notmatch '^[a-f0-9-]{36}$' -or $claim -notmatch '^[a-f0-9-]{36}$'){throw 'Invalid claim response.'}
    $claimHeaders=@{Authorization=$headers.Authorization;'x-print-claim'=$claim}
    $path=Join-Path ([IO.Path]::GetTempPath()) ("Printginix-"+$id+".pdf")
    Invoke-WebRequest -UseBasicParsing -Uri "$Origin/api/print-agent/file?branch=$Branch&id=$id" -Headers $claimHeaders -OutFile $path
    $copies=[int]$job.opts.copies
    if($copies -lt 1 -or $copies -gt 100 -or $job.opts.size -ne $Paper){throw 'Invalid print settings.'}
    $colour=if($job.opts.colour -eq 'bw'){'monochrome'}else{'color'}
    $duplex=if($job.opts.duplex){'duplexlong'}else{'simplex'}
    $settings="$($copies)x,paper=$Paper,$colour,$duplex,fit,ignore-pdf-print-settings"
    $spoolStarted=$true
    $p=Start-Process -FilePath $SumatraPath -ArgumentList @('-print-to',('"{0}"' -f $Printer),'-print-settings',('"{0}"' -f $settings),'-silent',('"{0}"' -f $path)) -Wait -PassThru
    if($p.ExitCode -ne 0){throw "Print command returned $($p.ExitCode). Review printer before retry."}
    Invoke-RestMethod -Uri "$Origin/api/print-agent/result?branch=$Branch&id=$id" -Method Post -Headers $claimHeaders -ContentType 'application/json' -Body '{"state":"printed","error":""}' | Out-Null
    $resultSent=$true;Write-Host "$id accepted by spooler. Confirm physical output."
  }catch{
    Write-Warning $_.Exception.Message
    if($job -and !$resultSent){
      # A failure after the printer command might have printed some pages.
      # Never resubmit automatically; staff must inspect the printer.
      try{Invoke-RestMethod -Uri "$Origin/api/print-agent/result?branch=$Branch&id=$id" -Method Post -Headers $claimHeaders -ContentType 'application/json' -Body '{"state":"failed","error":"Connector error or uncertain print result; inspect printer before retry."}'|Out-Null}catch{Write-Warning 'Claim could not be updated. Staff must inspect it manually.'}
    }
    Start-Sleep -Seconds 15
  }finally{if($path -and (Test-Path -LiteralPath $path)){Remove-Item -LiteralPath $path -Force}}
}
