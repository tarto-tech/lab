$Base = if ($env:SMOKE_BASE) { $env:SMOKE_BASE } else { "http://localhost:3001" }
$ErrorActionPreference = "Stop"
$login = Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$Base/api/auth/login" -ContentType "application/json" -Body '{"username":"admin","password":"Admin@123"}' -SessionVariable s -TimeoutSec 120
"login: $($login.StatusCode)"

foreach ($ep in "tests", "doctors", "centers") {
  try {
    $list = (Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/$ep" -WebSession $s -TimeoutSec 120).Content | ConvertFrom-Json
    "$ep active-listed: $(@($list).Count) -> " + ((@($list) | ForEach-Object { $_.name + "(" + $_.code + ")" }) -join ", ")
  } catch {
    "$ep FAILED: $($_.Exception.Message)"
  }
}
