$Base = if ($env:SMOKE_BASE) { $env:SMOKE_BASE } else { "http://localhost:3001" }
$ErrorActionPreference = "Stop"

function loginAs($u,$p) {
  $r = Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$Base/api/auth/login" -ContentType "application/json" -Body "{`"username`":`"$u`",`"password`":`"$p`"}" -SessionVariable sv -TimeoutSec 120
  if ($r.StatusCode -ne 200) { throw "login failed" }
  return $sv
}
function tryGet($sv, $url) {
  try { $r = Invoke-WebRequest -UseBasicParsing -Uri "$Base$url" -WebSession $sv -TimeoutSec 60; return $r.StatusCode }
  catch { return $_.Exception.Response.StatusCode.value__ }
}

$a = loginAs "admin" "Admin@123"
$recv = loginAs "receptionist" "Recep@123"

"=== ADMIN ==="
"GET /api/tests:            " + (tryGet $a "/api/tests")
"GET /api/visits:           " + (tryGet $a "/api/visits")
"GET /api/reports/receipts: " + (tryGet $a "/api/reports/receipts")
"GET /api/reports/doctor-share: " + (tryGet $a "/api/reports/doctor-share")
"GET /api/users:            " + (tryGet $a "/api/users")

"=== RECEPTIONIST ==="
"GET /api/tests:            " + (tryGet $recv "/api/tests")
"GET /api/visits:           " + (tryGet $recv "/api/visits")
"GET /api/reports/receipts: " + (tryGet $recv "/api/reports/receipts")          + " (expect 403)"
"GET /api/reports/doctor-share: " + (tryGet $recv "/api/reports/doctor-share")  + " (expect 403)"
"GET /api/users:            " + (tryGet $recv "/api/users")                     + " (expect 403)"

"=== STALE ACCOUNTS ==="
try { loginAs "technician" "Tech@123"; "technician login: ALLOWED (BUG)" } catch { "technician login: blocked OK" }
try { loginAs "cashier" "Cash@123"; "cashier login: ALLOWED (BUG)" } catch { "cashier login: blocked OK" }
