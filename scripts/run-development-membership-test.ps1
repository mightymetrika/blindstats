# Opt-in v49 membership integration test using existing synthetic Development accounts.
# No API keys or account passwords are printed or written to disk.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root

$namesToClear = @(
    "BLINDSTATS_IT_CONFIRM",
    "BLINDSTATS_IT_SUPABASE_URL",
    "BLINDSTATS_IT_SUPABASE_PUBLISHABLE_KEY",
    "BLINDSTATS_IT_A_EMAIL",
    "BLINDSTATS_IT_A_PASSWORD",
    "BLINDSTATS_IT_B_EMAIL",
    "BLINDSTATS_IT_B_PASSWORD"
)

function Get-LocalEnvironmentValue([string]$name, [string[]]$lines) {
    $pattern = "^\s*" + [regex]::Escape($name) + "\s*="
    $matchedLines = @($lines | Where-Object { $_ -match $pattern })
    if ($matchedLines.Count -ne 1) {
        throw "Expected exactly one '$name' entry in ignored .env.local."
    }
    $value = $matchedLines[0].Substring($matchedLines[0].IndexOf("=") + 1).Trim()
    if ($value.Length -ge 2 -and (
        ($value.StartsWith('"') -and $value.EndsWith('"')) -or
        ($value.StartsWith("'") -and $value.EndsWith("'"))
    )) {
        $value = $value.Substring(1, $value.Length - 2)
    }
    if (-not $value) { throw "The '$name' value is empty in .env.local." }
    return $value
}

function Read-TestPassword([string]$prompt) {
    $secure = Read-Host $prompt -AsSecureString
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
}

$exitCode = 1
try {
    if ((git branch --show-current) -ne "development") { throw "Development branch required." }
    if (-not (Test-Path -LiteralPath "supabase\.temp\project-ref")) { throw "Missing Supabase project link." }
    if ((Get-Content -LiteralPath "supabase\.temp\project-ref" -Raw).Trim() -ne "kfrfemqoalzxwzecyjjf") {
        throw "Refusing: linked Supabase project is not DEVELOPMENT."
    }
    $envFile = Join-Path $root ".env.local"
    if (-not (Test-Path -LiteralPath $envFile)) {
        throw "Expected ignored .env.local at $envFile."
    }
    $lines = Get-Content -LiteralPath $envFile
    $url = Get-LocalEnvironmentValue "NEXT_PUBLIC_SUPABASE_URL" $lines
    $key = Get-LocalEnvironmentValue "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY" $lines

    # Abort before prompting for credentials or sending network requests if
    # the local application configuration points anywhere but development.
    if ($url.TrimEnd('/') -ne "https://kfrfemqoalzxwzecyjjf.supabase.co") {
        throw "Refusing to run: .env.local is not linked to the expected DEVELOPMENT Supabase URL."
    }
    if (-not $key.StartsWith("sb_publishable_")) {
        throw "Refusing to run: .env.local key must begin with sb_publishable_."
    }

    $env:BLINDSTATS_IT_CONFIRM = "DEVELOPMENT_ONLY"
    $env:BLINDSTATS_IT_SUPABASE_URL = $url
    $env:BLINDSTATS_IT_SUPABASE_PUBLISHABLE_KEY = $key
    $env:BLINDSTATS_IT_A_EMAIL = Read-Host "Existing synthetic Development account A email (Free; two available Study slots and at least 8 MiB storage)"
    $env:BLINDSTATS_IT_A_PASSWORD = Read-TestPassword "Account A password"
    $env:BLINDSTATS_IT_B_EMAIL = Read-Host "Existing distinct synthetic Development account B email (Free; analyst)"
    $env:BLINDSTATS_IT_B_PASSWORD = Read-TestPassword "Account B password"

    Write-Host "Running synthetic v49 membership tests against DEVELOPMENT only..."
    & npx vitest run --config vitest.membership.integration.config.mts
    $exitCode = $LASTEXITCODE
}
finally {
    foreach ($name in $namesToClear) {
        Remove-Item "Env:$name" -ErrorAction SilentlyContinue
    }
}
exit $exitCode
