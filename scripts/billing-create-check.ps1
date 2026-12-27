$Base = if ($env:SMOKE_BASE) { $env:SMOKE_BASE } else { "http://localhost:3001" }
$ErrorActionPreference = "Stop"
$login = Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$Base/api/auth/login" -ContentType "application/json" -Body '{"username":"receptionist","password":"Recep@123"}' -SessionVariable s -TimeoutSec 120
"login(receptionist): $($login.StatusCode)"

$doctors = (Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/doctors" -WebSession $s -TimeoutSec 120).Content | ConvertFrom-Json
$centers = (Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/centers" -WebSession $s -TimeoutSec 120).Content | ConvertFrom-Json
$tests = (Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/tests" -WebSession $s -TimeoutSec 120).Content | ConvertFrom-Json
$doctor = ($doctors | Where-Object { $_.name -notmatch "Self" } | Select-Object -First 1)
$center = ($centers | Select-Object -First 1)
$test = ($tests | Where-Object { $_.code -eq "CBC" } | Select-Object -First 1)
"picked doctor=$($doctor.name) center=$($center.name) test=$($test.name) price=$($test.price)"

$before = ((Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/visits" -WebSession $s -TimeoutSec 120).Content | ConvertFrom-Json).total

$payload = @{
  patientName = "Billing Probe Patient"
  age = 30
  gender = "male"
  mobile = "9990001111"
  doctorId = $doctor._id
  centerId = $center._id
  testIds = @($test._id)
  discount = 0
  payments = @(@{ amount = $test.price; mode = "cash" })
} | ConvertTo-Json -Depth 5
$visit = (Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$Base/api/visits" -ContentType "application/json" -Body $payload -WebSession $s -TimeoutSec 180).Content | ConvertFrom-Json
"created: $($visit.invoiceNo) mrn=$($visit.mrn) net=$($visit.netTotal) paid=$($visit.amountPaid) status=$($visit.paymentStatus)"

$after = ((Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/visits" -WebSession $s -TimeoutSec 120).Content | ConvertFrom-Json).total
"visits total: $before -> $after"
