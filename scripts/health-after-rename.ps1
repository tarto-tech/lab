$Base = if ($env:SMOKE_BASE) { $env:SMOKE_BASE } else { "http://localhost:3001" }
$ErrorActionPreference = "Stop"
$login = Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$Base/api/auth/login" -ContentType "application/json" -Body '{"username":"admin","password":"Admin@123"}' -SessionVariable s -TimeoutSec 120
"login: $($login.StatusCode)"
$t = (Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/tests" -WebSession $s -TimeoutSec 120).Content | ConvertFrom-Json
"tests listed: $(@($t).Count) (first: $($t[0].code))"
$v = (Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/visits" -WebSession $s -TimeoutSec 120).Content | ConvertFrom-Json
"visits total: $($v.total) (expected 0 after purge)"
foreach ($p in "/login", "/billing", "/reports", "/r/seed-qr-0001") {
  try { $r = Invoke-WebRequest -UseBasicParsing -Uri "$Base$p" -TimeoutSec 120; "$p -> $($r.StatusCode)" }
  catch { "$p -> FAILED $($_.Exception.Message)" }
}
