$Base = if ($env:SMOKE_BASE) { $env:SMOKE_BASE } else { "http://localhost:3001" }
$ErrorActionPreference = "Stop"
$login = Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$Base/api/auth/login" -ContentType "application/json" -Body '{"username":"admin","password":"Admin@123"}' -SessionVariable s -TimeoutSec 120
"login: $($login.StatusCode)"

# ── 1) Round-trip PATCH of LFT exactly as the new Admin editor does ──
$lft = ((Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/tests?q=LFT" -WebSession $s -TimeoutSec 60).Content | ConvertFrom-Json)[0]
$patchBody = @{ parameters = $lft.parameters } | ConvertTo-Json -Depth 12
$pr = Invoke-WebRequest -UseBasicParsing -Method Patch -Uri "$Base/api/tests/$($lft._id)" -ContentType "application/json" -Body $patchBody -WebSession $s -TimeoutSec 120
"PATCH LFT round-trip: $($pr.StatusCode)"
foreach ($p in (($pr.Content | ConvertFrom-Json).parameters)) {
  $mark = if ($p.calculated) { "[CALC]" } else { "      " }
  "$mark $($p.name.PadRight(40)) type=$($p.resultType) calc=$($p.calculated) opts=$(@($p.options).Count) normals=$(@($p.normalValues).Count) machine=$($p.machine)"
}

# ── 2) Round-trip PATCH of URINE (selects must survive) ──
$uri = ((Invoke-WebRequest -UseBasicParsing -Uri "$Base/api/tests?q=URINE" -WebSession $s -TimeoutSec 60).Content | ConvertFrom-Json)[0]
$uBody = @{ parameters = $uri.parameters } | ConvertTo-Json -Depth 12
$ur = Invoke-WebRequest -UseBasicParsing -Method Patch -Uri "$Base/api/tests/$($uri._id)" -ContentType "application/json" -Body $uBody -WebSession $s -TimeoutSec 120
"PATCH URINE round-trip: $($ur.StatusCode)"
$urParams = ($ur.Content | ConvertFrom-Json).parameters
"  select params: $(@($urParams | Where-Object { $_.resultType -eq 'select' }).Count)"
"  text headings: $(@($urParams | Where-Object { $_.resultType -eq 'text' }).Count)"
"  number params: $(@($urParams | Where-Object { $_.resultType -eq 'number' }).Count)"
$nitrite = $urParams | Where-Object { $_.name -eq "Nitrite" }
"  Nitrite options: $($nitrite.options -join ' / ')  normals: $($nitrite.normalValues -join ' / ')"

# ── 3) Create a probe test through the same API the Admin editor uses ──
$code = "ZZPROBE" + (Get-Random -Maximum 99)
$createBody = @{
  code = $code; name = "Admin Editor Probe"; category = "Biochemistry"; price = 99
  interpretation = "probe"; method = "probe panel"
  parameters = @(
    @{ name = "Glucose Qual"; unit = ""; resultType = "select";
       options = @("Negative","Trace","Positive"); normalValues = @("Negative");
       refRangeText = "Negative"; method = "Dipstick-GOD/POD"; machine = "URI-PLUS600" },
    @{ name = "Indirect Bilirubin"; unit = "mg/dL"; resultType = "number"; calculated = $true;
       refRangeLow = 0.0; refRangeHigh = 0.8; method = "Calculated" },
    @{ name = "Measured Value"; unit = "mg/dL"; resultType = "number";
       refRangeLow = 0.3; refRangeHigh = 1.2; method = "Diazo" },
    @{ name = "SECTION HEADING"; unit = ""; resultType = "text"; refRangeText = "" }
  )
} | ConvertTo-Json -Depth 8
$cr = Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$Base/api/tests" -ContentType "application/json" -Body $createBody -WebSession $s -TimeoutSec 120
$created = $cr.Content | ConvertFrom-Json
"CREATE probe: $($cr.StatusCode) code=$($created.code)"
foreach ($p in $created.parameters) {
  $mark = if ($p.calculated) { "[CALC]" } else { "      " }
  "$mark $($p.name.PadRight(24)) type=$($p.resultType) opts=$($p.options -join '/') normals=$($p.normalValues -join '/') machine=$($p.machine)"
}

# ── 4) Clean up the probe ──
$del = Invoke-WebRequest -UseBasicParsing -Method Delete -Uri "$Base/api/tests/$($created._id)" -WebSession $s -TimeoutSec 60
"DELETE probe: $($del.StatusCode) $($del.Content)"
