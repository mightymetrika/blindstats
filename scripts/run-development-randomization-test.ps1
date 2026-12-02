# Opt-in v48 synthetic test. Uses the existing ignored DEVELOPMENT credentials.
# The server secret is used only for the service-only activation RPC; normal
# assignment, authorization and revelation use the two signed-in user accounts.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$names = @("BLINDSTATS_IT_CONFIRM", "BLINDSTATS_IT_SUPABASE_URL", "BLINDSTATS_IT_SUPABASE_PUBLISHABLE_KEY",
    "BLINDSTATS_IT_SUPABASE_SERVICE_ROLE_KEY", "BLINDSTATS_IT_A_EMAIL", "BLINDSTATS_IT_A_PASSWORD",
    "BLINDSTATS_IT_B_EMAIL", "BLINDSTATS_IT_B_PASSWORD")
function Get-LocalValue([string]$name, [string[]]$lines) {
    $matchedLines = @($lines | Where-Object { $_ -match ("^\s*" + [regex]::Escape($name) + "\s*=") })
    if ($matchedLines.Count -ne 1) { throw "Expected exactly one '$name' in ignored .env.local." }
    $value = $matchedLines[0].Substring($matchedLines[0].IndexOf('=') + 1).Trim()
    if ($value.Length -ge 2 -and (($value.StartsWith('"') -and $value.EndsWith('"')) -or
        ($value.StartsWith("'") -and $value.EndsWith("'")))) {
        $value = $value.Substring(1, $value.Length - 2)
    }
    if (-not $value) { throw "Empty '$name' in .env.local." }
    return $value
}
function Read-PrivatePassword([string]$prompt) {
    $secure = Read-Host $prompt -AsSecureString
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}
$exitCode = 1
try {
    if ((git branch --show-current) -ne "development") { throw "Development branch required." }
    if (-not (Test-Path -LiteralPath "supabase\.temp\project-ref")) { throw "Missing Supabase project link." }
    if ((Get-Content -LiteralPath "supabase\.temp\project-ref" -Raw).Trim() -ne "kfrfemqoalzxwzecyjjf") {
        throw "Refusing: linked Supabase project is not DEVELOPMENT."
    }
    $lines = Get-Content -LiteralPath (Join-Path $root ".env.local")
    $url = Get-LocalValue "NEXT_PUBLIC_SUPABASE_URL" $lines
    $key = Get-LocalValue "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY" $lines
    if ($url.TrimEnd('/') -ne "https://kfrfemqoalzxwzecyjjf.supabase.co") { throw "Refusing: local URL is not DEVELOPMENT." }
    if (-not $key.StartsWith("sb_publishable_")) { throw "Expected Development publishable key." }
    $secret = Get-LocalValue "SUPABASE_SERVICE_ROLE_KEY" $lines
    # Legacy JWT service keys are checked for their project and role in the test
    # before any network calls. Opaque sb_secret_ keys are not decoded or logged.
    $env:BLINDSTATS_IT_CONFIRM = "DEVELOPMENT_ONLY"
    $env:BLINDSTATS_IT_SUPABASE_URL = $url
    $env:BLINDSTATS_IT_SUPABASE_PUBLISHABLE_KEY = $key
    $env:BLINDSTATS_IT_SUPABASE_SERVICE_ROLE_KEY = $secret
    $env:BLINDSTATS_IT_A_EMAIL = Read-Host "Existing DEVELOPMENT account A email (Study manager)"
    $env:BLINDSTATS_IT_A_PASSWORD = Read-PrivatePassword "Account A password"
    $env:BLINDSTATS_IT_B_EMAIL = Read-Host "Existing DEVELOPMENT account B email (recipient)"
    $env:BLINDSTATS_IT_B_PASSWORD = Read-PrivatePassword "Account B password"
    Write-Host "Running v48 synthetic randomization tests against DEVELOPMENT only..."
    & npx vitest run --config vitest.randomization.integration.config.mts
    $exitCode = $LASTEXITCODE
}
finally {
    foreach ($name in $names) { Remove-Item "Env:$name" -ErrorAction SilentlyContinue }
    Remove-Variable secret, lines -ErrorAction SilentlyContinue
}
exit $exitCode
