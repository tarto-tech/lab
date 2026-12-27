$Base = if ($env:SMOKE_BASE) { $env:SMOKE_BASE } else { "http://localhost:3001" }
$ErrorActionPreference = "Stop"

# login
$login = Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$Base/api/auth/login" `
  -ContentType "application/json" -Body '{"username":"admin","password":"Admin@123"}' `
  -SessionVariable s -TimeoutSec 120
"login: $($login.StatusCode)"

# create a fresh LFT-only visit
$lftId = ((Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/tests?q=LFT" -WebSession $s -TimeoutSec 60).Content | ConvertFrom-Json)[0]._id
$doctorId = ((Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/doctors" -WebSession $s -TimeoutSec 60).Content | ConvertFrom-Json)[0]._id
$centerId = ((Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/centers" -WebSession $s -TimeoutSec 60).Content | ConvertFrom-Json)[0]._id
$visitBody = @{
  patientName="LFT Calc Test"; age=35; gender="male"; mobile="9000000099"
  doctorId=$doctorId; centerId=$centerId; testIds=@($lftId)
  discount=0; payments=@(@{amount=600;mode="cash"})
} | ConvertTo-Json -Depth 5
$visit = (Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$Base/api/visits" `
  -ContentType "application/json" -Body $visitBody -WebSession $s -TimeoutSec 120).Content | ConvertFrom-Json
"created visit: $($visit.invoiceNo)"

# load the detail and find the LFT test entry
$detail = (Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/visits/$($visit._id)/results" -WebSession $s -TimeoutSec 60).Content | ConvertFrom-Json
$lftEntry = $detail.tests[0]
$subId = $lftEntry._id
"LFT subId: $subId  params: $(@($lftEntry.results).Count)"

# build result payload: fill measured fields; leave calculated ones blank (server ignores value anyway)
$byName = @{}
foreach ($r in $lftEntry.results) { $byName[$r.parameterName] = $r }
$measured = @{
  "Serum Bilirubin (Total)"    = "1.0"
  "Serum Bilirubin (Direct)"   = "0.3"
  "SGOT (AST)"                 = "35"
  "SGPT (ALT)"                 = "28"
  "Alkaline Phosphatase (ALP)" = "90"
  "Serum Total Protein"        = "7.5"
  "Serum Albumin"              = "4.2"
  # calculated — will be derived on client; we still submit them so the draft saves
  "Serum Bilirubin (Indirect)" = "0.70"   # 1.0-0.3
  "SGOT/SGPT Ratio"            = "1.25"   # 35/28
  "Serum Globulin"             = "3.30"   # 7.5-4.2
  "Albumin/Globulin (A/G) Ratio" = "1.27" # 4.2/3.3
}
$results = @()
foreach ($r in $lftEntry.results) {
  $results += @{ parameterId=$r.parameterId; value=$measured[$r.parameterName]; remarks="" }
}
$patchBody = @{ action="verify"; results=$results } | ConvertTo-Json -Depth 5
$patched = (Invoke-WebRequest -UseBasicParsing -Method Patch `
  -Uri "$Base/api/visits/$($visit._id)/tests/$subId" `
  -ContentType "application/json" -Body $patchBody -WebSession $s -TimeoutSec 120).Content | ConvertFrom-Json
"after verify: overall=$($patched.overallStatus)"

# fetch print payload and check method/calculated fields
$printBody = @{ visitId=$visit._id; testIds=@($subId); format="standard"; action="print" } | ConvertTo-Json -Depth 5
$payload = (Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$Base/api/reports/print" `
  -ContentType "application/json" -Body $printBody -WebSession $s -TimeoutSec 120).Content | ConvertFrom-Json
$results2 = $payload.visit.tests[0].results
"print payload results: $(@($results2).Count)"
foreach ($r in $results2) {
  $calcMark = if ($r.calculated) {"[CALC]"} else {"      "}
  "$calcMark $($r.parameterName.PadRight(40)) val=$($r.value)  flag=$($r.flag)"
}
