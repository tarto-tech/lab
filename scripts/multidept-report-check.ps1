# Multi-department pagination + public QR verification.
# Run locally after fixing .env MONGODB_URI, or against the deployed host:
#   $env:SMOKE_BASE='https://lab-sigma-woad.vercel.app'; powershell -File scripts\multidept-report-check.ps1
# Leaves the database clean: purges the probe visit at the end.
$Base = if ($env:SMOKE_BASE) { $env:SMOKE_BASE } else { "http://localhost:3001" }
$ErrorActionPreference = "Stop"

$login = Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$Base/api/auth/login" -ContentType "application/json" -Body '{"username":"admin","password":"Admin@123"}' -SessionVariable s -TimeoutSec 120
"login: $($login.StatusCode)"

# pick CBC + LFT + URINE masters
$tests = (Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/tests" -WebSession $s -TimeoutSec 120).Content | ConvertFrom-Json
$cbc = $tests | Where-Object { $_.code -eq "CBC" }  | Select-Object -First 1
$lft = $tests | Where-Object { $_.code -eq "LFT" }  | Select-Object -First 1
$uri = $tests | Where-Object { $_.code -eq "URINE" }| Select-Object -First 1
$doctor = ((Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/doctors" -WebSession $s -TimeoutSec 120).Content | ConvertFrom-Json)[0]
$center = ((Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/centers" -WebSession $s -TimeoutSec 120).Content | ConvertFrom-Json)[0]
$price = $cbc.price + $lft.price + $uri.price

# create probe visit
$vBody = @{
  patientName = "Pagination Probe"; age = 40; gender = "male"; mobile = "9000000123"
  doctorId = $doctor._id; centerId = $center._id; testIds = @($cbc._id, $lft._id, $uri._id)
  discount = 0; payments = @(@{ amount = $price; mode = "cash" })
} | ConvertTo-Json -Depth 6
$visit = (Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$Base/api/visits" -ContentType "application/json" -Body $vBody -WebSession $s -TimeoutSec 180).Content | ConvertFrom-Json
"visit: $($visit.invoiceNo)"

$detail = (Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/visits/$($visit._id)/results" -WebSession $s -TimeoutSec 120).Content | ConvertFrom-Json

# measured values (calculated fields left blank — server flags them normally)
$vals = @{
  "Hemoglobin" = "15"; "WBC Total Count" = "6"; "Platelets" = "250"; "RBC Count" = "5"; "Hematocrit (PCV)" = "45"; "MCV" = "90"; "MCH" = "30"; "MCHC" = "34"
  "Serum Bilirubin (Total)" = "1.0"; "Serum Bilirubin (Direct)" = "0.3"; "Serum Bilirubin (Indirect)" = "0.70"
  "SGOT (AST)" = "35"; "SGPT (ALT)" = "28"; "SGOT/SGPT Ratio" = "1.25"; "Alkaline Phosphatase (ALP)" = "90"
  "Serum Total Protein" = "7.5"; "Serum Albumin" = "4.2"; "Serum Globulin" = "3.30"; "Albumin/Globulin (A/G) Ratio" = "1.27"
  "Colour" = "Pale Yellow"; "Appearance" = "Clear"; "Volume" = "50"; "Specific Gravity" = "1.020"; "pH" = "6.0"
  "Glucose" = "Negative"; "Urine Protein" = "Negative"; "Ketones" = "Negative"; "Urobilinogen" = "Normal"
  "Bilirubin" = "Negative"; "Nitrite" = "Positive"; "Blood" = "Trace"
  "Pus Cells" = "3"; "RBC" = "1"; "Epithelial Cells" = "Few"; "Casts" = "Nil"; "Crystals" = "Nil"; "Bacteria" = "Nil"
  "PHYSICAL EXAMINATION" = ""; "CHEMICAL EXAMINATION" = ""; "MICROSCOPY" = ""
}

foreach ($t in $detail.tests) {
  $results = @()
  foreach ($r in $t.results) {
    $key = $r.parameterId
    $results += @{ parameterId = $key; value = $vals[$r.parameterName]; remarks = "" }
  }
  $pBody = @{ action = "verify"; results = $results } | ConvertTo-Json -Depth 6
  $vr = Invoke-WebRequest -UseBasicParsing -Method Patch -Uri "$Base/api/visits/$($visit._id)/tests/$($t._id)" -ContentType "application/json" -Body $pBody -WebSession $s -TimeoutSec 180
  "verify $($t.testSnapshot.name): $($vr.StatusCode)"
}
"overall after verify: $($detail.overallStatus)"

# print payload: three departments present, per-result metadata intact
$pBody = @{ visitId = $visit._id; format = "standard"; action = "print" } | ConvertTo-Json -Depth 6
$print = (Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$Base/api/reports/print" -ContentType "application/json" -Body $pBody -WebSession $s -TimeoutSec 180).Content | ConvertFrom-Json
$depts = $print.visit.tests | ForEach-Object { $_.testSnapshot.category } | Sort-Object -Unique
"print payload departments: $($depts -join ', ')"
"qr attached: $([bool]$print.qrDataUrl)"
$flat = @($print.visit.tests | ForEach-Object { $_.results } | ForEach-Object { $_ })
"total result rows: $($flat.Count)"
"calculated rows flagged normal: $(@($flat | Where-Object { $_.calculated -and $_.flag -eq 'normal' }).Count) of $(@($flat | Where-Object { $_.calculated }).Count)"
"qualitative abnormal rows: $(@($flat | Where-Object { $_.flag -eq 'abnormal' }).Count) (Nitrite=Positive, Blood=Trace expected)"
$calcUnit = ($flat | Where-Object { $_.parameterName -like "*Ratio" } | Select-Object -First 1).unit
"ratio unit: $calcUnit"
$cbcUnit = ($flat | Where-Object { $_.parameterName -eq "WBC Total Count" }).unit
"CBC WBC unit: $cbcUnit"
$nit = $flat | Where-Object { $_.parameterName -eq "Nitrite" }
"Nitrite unit blank: $([string]::IsNullOrEmpty($nit.unit))  resultType: $($nit.resultType)  options: $($nit.options -join '/')  normals: $($nit.normalValues -join '/')"
$sg = $flat | Where-Object { $_.parameterName -eq "Specific Gravity" }
"SG machine: $($sg.machine)"

# public QR payload: same departments, abnormal flags preserved
$token = $visit.qrToken
$pub = (Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/reports/public/$token" -TimeoutSec 180).Content | ConvertFrom-Json
$pubDepts = $pub.tests | ForEach-Object { $_.testSnapshot.category } | Sort-Object -Unique
"public departments: $($pubDepts -join ', ')"
$pFlat = @($pub.tests | ForEach-Object { $_.results } | ForEach-Object { $_ })
"public abnormal rows: $(@($pFlat | Where-Object { $_.flag -eq 'abnormal' }).Count)"
"public qr attached: $([bool]$pub.qrDataUrl)"

# restore clean database
npx tsx scripts/purge-demo-data.mjs
