$Base = if ($env:SMOKE_BASE) { $env:SMOKE_BASE } else { "http://localhost:3001" }
$ErrorActionPreference = "Stop"
$login = Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$Base/api/auth/login" -ContentType "application/json" -Body '{"username":"admin","password":"Admin@123"}' -SessionVariable s -TimeoutSec 120

$code = "ZZDEL" + (Get-Random -Maximum 999)
$created = (Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$Base/api/tests" -ContentType "application/json" -WebSession $s -TimeoutSec 120 -Body (@{ code = $code; name = "Delete probe"; category = "QA"; price = 10 } | ConvertTo-Json)).Content | ConvertFrom-Json
"created: $($created._id) code=$($created.code)"

$del = Invoke-WebRequest -UseBasicParsing -Method Delete -Uri "$Base/api/tests/$($created._id)" -WebSession $s -TimeoutSec 120
"delete status: $($del.StatusCode) body=$($del.Content)"

$list = (Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/tests" -WebSession $s -TimeoutSec 120).Content | ConvertFrom-Json
"still listed (should be False): " + [bool]($list | Where-Object { $_._id -eq $created._id })
"inactive fetch by id active flag: " + ((Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/tests/$($created._id)" -WebSession $s -TimeoutSec 120).Content | ConvertFrom-Json).active
