$Base = if ($env:SMOKE_BASE) { $env:SMOKE_BASE } else { "http://localhost:3001" }
$lab = "Sri Siddeshwara Diagnostic"
foreach ($p in "/login", "/r/seed-qr-0001", "/admin", "/billing", "/results", "/reports", "/finance") {
  try {
    $r = Invoke-WebRequest -UseBasicParsing -Uri "$Base$p" -TimeoutSec 180
    $has = $r.Content.Contains($lab)
    "$p -> $($r.StatusCode) labNamePresent=$has"
  } catch { "$p -> FAILED $($_.Exception.Message)" }
}
