$Base = if ($env:SMOKE_BASE) { $env:SMOKE_BASE } else { "http://localhost:3001" }
$ErrorActionPreference = "Stop"
$login = Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$Base/api/auth/login" -ContentType "application/json" -Body '{"username":"admin","password":"Admin@123"}' -SessionVariable s -TimeoutSec 120

$vj = (Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/visits?q=seed-qr-0001" -WebSession $s -TimeoutSec 120).Content | ConvertFrom-Json
if (-not $vj.visits -or $vj.visits.Count -eq 0) {
  $all = (Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/visits?status=verified" -WebSession $s -TimeoutSec 120).Content | ConvertFrom-Json
  $visit = $all.visits[0]
} else { $visit = $vj.visits[0] }
"queue pick: $($visit.invoiceNo) overall=$($visit.overallStatus)"

$detail = (Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/visits/$($visit._id)/results" -WebSession $s -TimeoutSec 120).Content | ConvertFrom-Json
$verified = @($detail.tests | Where-Object { $_.status -eq "verified" })
"verified tests: $(@($verified).Count) -> " + (($verified | ForEach-Object { $_.testSnapshot.name }) -join ", ")
$subIds = @($verified | ForEach-Object { $_._id })

$payloadBody = @{ visitId = $visit._id; testIds = $subIds; format = "standard"; action = "print" } | ConvertTo-Json -Depth 5
$print = (Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$Base/api/reports/print" -ContentType "application/json" -Body $payloadBody -WebSession $s -TimeoutSec 180).Content | ConvertFrom-Json
$p = $print.visit
"print payload: invoice=$($p.invoiceNo) mrn=$($p.mrn) doctor=$($p.doctorSnapshot.name) patient=$($p.patientSnapshot.name)"
"tests in payload: $(@($p.tests).Count); first test dept=$($p.tests[0].testSnapshot.category) code=$($p.tests[0].testSnapshot.code) params=$( @($p.tests[0].results).Count )"
$r0 = $p.tests[0].results[0]
"sample result row: name=$($r0.parameterName) value=$($r0.value) unit=$($r0.unit) low=$($r0.refRangeLow) high=$($r0.refRangeHigh) flag=$($r0.flag) verifiedAt=$($p.tests[0].verifiedAt) enteredAt=$($p.tests[0].enteredAt)"
"interp present: $([bool]$p.tests[0].testSnapshot.interpretation) method=$($p.tests[0].testSnapshot.method)"
"qr attached: $([bool]$print.qrDataUrl)"
