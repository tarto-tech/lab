$Base = if ($env:SMOKE_BASE) { $env:SMOKE_BASE } else { "http://localhost:3001" }
$ErrorActionPreference = "Stop"
$out = @()

$login = Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$Base/api/auth/login" -ContentType "application/json" -Body '{"username":"admin","password":"Admin@123"}' -SessionVariable s -TimeoutSec 120
$loginJson = $login.Content | ConvertFrom-Json
$out += "login: $($login.StatusCode) role=$($loginJson.user.role)"

$tj = (Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/tests?q=cbc" -WebSession $s -TimeoutSec 120).Content | ConvertFrom-Json
$out += "tests(q=cbc): count=$(($tj | Measure-Object).Count) first=$($tj[0].code)"

$vj = (Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/visits" -WebSession $s -TimeoutSec 120).Content | ConvertFrom-Json
$out += "visits: total=$($vj.total) statuses=" + (($vj.visits | ForEach-Object { $_.paymentStatus + "/" + $_.overallStatus }) -join ", ")

$id = $vj.visits[0]._id
$ij = (Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/visits/$id/invoice" -WebSession $s -TimeoutSec 120).Content | ConvertFrom-Json
$out += "invoice: $($ij.invoiceNo) qr=$([bool]$ij.qrDataUrl) net=$($ij.netTotal) pay=$($ij.paymentStatus)"

$pj = (Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/reports/public/seed-qr-0001" -TimeoutSec 120).Content | ConvertFrom-Json
$out += "publicQR: $($pj.invoiceNo) verified=$(@($pj.tests).Count) patient=$($pj.patient.name)"

$rj = (Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/reports/receipts?debtOnly=true" -WebSession $s -TimeoutSec 120).Content | ConvertFrom-Json
$out += "receipts(debt): count=$($rj.totals.count) billed=$($rj.totals.totalBilled) due=$($rj.totals.totalDue)"

$dj = (Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/reports/doctor-share" -WebSession $s -TimeoutSec 120).Content | ConvertFrom-Json
$out += "share rows: " + (($dj.rows | ForEach-Object { "$($_.doctorName) gross=$($_.grossBilled) net=$($_.netPayable) outst=$($_.outstanding)" }) -join " | ")

$out += "qr page: " + (Invoke-WebRequest -UseBasicParsing -Uri "$Base/r/seed-qr-0001" -TimeoutSec 120).StatusCode
$out += "billing page: " + (Invoke-WebRequest -UseBasicParsing -Uri "$Base/billing" -TimeoutSec 120).StatusCode
$out += "finance page: " + (Invoke-WebRequest -UseBasicParsing -Uri "$Base/finance" -TimeoutSec 120).StatusCode

$out | Set-Content -Encoding utf8 "$PSScriptRoot\..\smoke-results.txt"
Write-Output ($out -join "`n")
