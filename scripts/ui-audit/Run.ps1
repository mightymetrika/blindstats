param(
    [ValidateSet('lead','contributor','public')][string]$Role = 'lead',
    [string]$AdditionalStudyId = '',
    [string]$AdditionalStudyName = '',
    [string]$SourceCommit = '4b78086846ebf484d5cbaa1433e6be4dbcb36087',
    [string]$AppCommit = '',
    [string]$Preview = 'https://blindstats-nadrpkqh6-blindstats.vercel.app',
    [switch]$PublicFromPreview,
    [ValidateSet('all','active')][string]$Focus = 'all',
    [switch]$SeedFixture,
    [string]$CompareTo = ''
)
$ErrorActionPreference = 'Stop'
$repo = Join-Path $HOME 'Documents\blindstats'
$baseline = '4b78086846ebf484d5cbaa1433e6be4dbcb36087'
if (-not $AppCommit) { $AppCommit = if ($SourceCommit -eq $baseline) { '5e1c18fc752b9d477b9937ae1c28673ef3ab6d65' } else { $SourceCommit } }
if ($SourceCommit -notmatch '^[0-9a-f]{40}$' -or $AppCommit -notmatch '^[0-9a-f]{40}$') { throw 'Supply exact 40-character source and application commits.' }
if ($Preview -notmatch '^https://blindstats-[a-z0-9]+-blindstats\.vercel\.app$') { throw 'Invalid protected Preview origin.' }
if ($SourceCommit -ne $baseline -and ($Preview -eq 'https://blindstats-nadrpkqh6-blindstats.vercel.app' -or -not $PublicFromPreview)) { throw 'New releases require the verified new Preview and -PublicFromPreview to avoid mixing source versions.' }
Set-Location -LiteralPath $repo
function Assert-Exit([string]$Operation) { if ($LASTEXITCODE -ne 0) { throw "$Operation failed (exit $LASTEXITCODE)." } }
$remote = (git remote get-url origin | Out-String).Trim(); Assert-Exit 'Git remote'
if ($remote -notin @('https://mightymetrika@github.com/mightymetrika/blindstats.git','https://github.com/mightymetrika/blindstats.git','https://github.com/mightymetrika/blindstats')) { throw 'Unexpected repository.' }
$head = (git rev-parse HEAD | Out-String).Trim(); Assert-Exit 'Git HEAD'
if ($head -ne $sourceCommit) { throw 'HEAD does not match the requested source commit.' }
$dirty = (git status --porcelain --untracked-files=no | Out-String).Trim(); Assert-Exit 'Git status'
if ($dirty) {
    $outside = @(git status --porcelain --untracked-files=no -- . ':(exclude)scripts/ui-audit/**'); Assert-Exit 'Application status'
    if ($outside.Count -gt 0) { throw 'Tracked files outside audit tooling have uncommitted changes.' }
}
if ($SeedFixture -and ($SourceCommit -ne $baseline -or $Role -ne 'lead' -or $Focus -ne 'active' -or $Preview -ne 'https://blindstats-nadrpkqh6-blindstats.vercel.app')) { throw 'Seed only from accepted v52 Development Preview with lead and active focus.' }
if ($CompareTo) {
    $CompareTo = [IO.Path]::GetFullPath($CompareTo)
    $downloads = [IO.Path]::GetFullPath((Join-Path $HOME 'Downloads')) + '\'
    if (-not $CompareTo.StartsWith($downloads,[StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path -LiteralPath (Join-Path $CompareTo 'manifest.json'))) { throw 'CompareTo must be a prior audit folder in Downloads.' }
}
if (($AdditionalStudyId -eq '') -ne ($AdditionalStudyName -eq '')) { throw 'AdditionalStudyId and AdditionalStudyName must be provided together.' }
if ($AdditionalStudyId -and $AdditionalStudyId -notmatch '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$') { throw 'Invalid Study UUID.' }
$node = (node --version | Out-String).Trim(); Assert-Exit 'Node version'
if ($node -notmatch '^v24\.') { throw 'Expected the project Node.js 24 runtime.' }
git diff --quiet $AppCommit $SourceCommit -- src public supabase/migrations package.json package-lock.json next.config.ts proxy.ts
Assert-Exit 'Application source equivalence'
Write-Host "AUDIT SOURCE VERIFIED: $sourceCommit" -ForegroundColor Green
# Read-only HTTP check: protected Preview should still redirect to Vercel authentication or deny anonymous access.
if ($Role -ne 'public' -or $PublicFromPreview) {
    $protection = curl.exe --silent --show-error --connect-timeout 10 --max-time 20 --output NUL --write-out '%{http_code}|%{redirect_url}' "$preview/login"
    Assert-Exit 'Preview protection check'
    if ($protection -notmatch '^401\|' -and $protection -notmatch '^30[1278]\|https://vercel\.com/') { throw 'Expected protected Preview. No authenticated capture attempted.' }
}
# Isolated, pinned audit dependency. No application npm install or lockfile changes.
$toolsDir = Join-Path $env:LOCALAPPDATA 'BlindStats-UIAudit\playwright-1.56.1'
[void][IO.Directory]::CreateDirectory($toolsDir)
$pwPackage = Join-Path $toolsDir 'node_modules\playwright\package.json'
$installed = $false
if (Test-Path -LiteralPath $pwPackage) {
    $installed = ((Get-Content -LiteralPath $pwPackage -Raw | ConvertFrom-Json).version -eq '1.56.1') -and (Test-Path -LiteralPath (Join-Path $toolsDir 'node_modules\playwright\index.mjs'))
}
if (-not $installed) {
    Write-Host 'Installing isolated Playwright 1.56.1 (uses installed Edge)...' -ForegroundColor Cyan
    if (-not (Test-Path -LiteralPath (Join-Path $toolsDir 'package.json'))) {
        [IO.File]::WriteAllText((Join-Path $toolsDir 'package.json'),'{"name":"blindstats-ui-audit-tools","private":true}',(New-Object System.Text.UTF8Encoding($false)))
    }
    npm.cmd install --prefix $toolsDir playwright@1.56.1 --no-save --package-lock=false --ignore-scripts --no-audit --no-fund
    Assert-Exit 'Isolated Playwright install'
}
$stamp = Get-Date -Format 'yyyyMMdd_HHmmss'
$outDir = Join-Path $HOME "Downloads\BlindStats_UI_Audit_${stamp}_$Role"
if (Test-Path -LiteralPath $outDir) { throw 'Output directory already exists.' }
[void][IO.Directory]::CreateDirectory($outDir)
$collector = Join-Path $repo 'scripts\ui-audit\collect.mjs'
$prompt = Join-Path $repo 'scripts\ui-audit\Gemini_Review_Prompt.txt'
Copy-Item -LiteralPath $prompt -Destination (Join-Path $outDir 'Gemini_Review_Prompt.txt')
# Export only tracked implementation trees from the exact audited commit. No environment files,
# local working files, Git history, node_modules, or handoff/operator credentials are copied.
$sourceZip = Join-Path $outDir 'BlindStats_Source.zip'
$paths = @('src','public','supabase/migrations','tests','package.json','package-lock.json','next.config.ts','proxy.ts','tsconfig.json','eslint.config.mjs','README.md','LICENSE')
$tracked = @(git ls-tree -r --name-only $sourceCommit -- @paths); Assert-Exit 'Source inventory'
if ($tracked.Count -eq 0 -or @($tracked | Where-Object { $_ -match '(^|/)\.env($|\.)|(^|/)(credentials|secrets)(\.|/|$)|\.(pem|pfx|p12|key)$' }).Count -gt 0) { throw 'Unexpected sensitive-looking tracked source path; inspect export scope.' }
git archive --format=zip "--output=$sourceZip" $sourceCommit -- @paths
Assert-Exit 'Tracked source export'
$sourceMeta = [ordered]@{source_commit=$sourceCommit; accepted_app_commit=$appCommit; repository='https://github.com/mightymetrika/blindstats'; preview=$preview; production='https://blindstats.com'; public_origin=$(if ($PublicFromPreview) { $Preview } else { 'https://blindstats.com' }); preview_source_note='Operator-supplied verified Preview for accepted app commit. Local source equivalence checked; deployment provenance comes from release/Preview logs.'; captured_role=$Role; source_sha256=(Get-FileHash -LiteralPath $sourceZip -Algorithm SHA256).Hash; source_file_count=$tracked.Count; warning='Inspect all screenshots before sharing externally. Archive is not a content-level redaction guarantee.'}
$sourceMeta | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $outDir 'source-metadata.json') -Encoding UTF8
Write-Host "`nCAPTURING SCREENSHOTS IN EDGE" -ForegroundColor Cyan
# Preserve empty argument positions in Windows PowerShell 5.1: supply optional args only as a pair.
$publicMode = if ($PublicFromPreview) { 'preview' } else { 'production' }
# Use explicit sentinel for empty values: PowerShell 5.1 drops empty native arguments.
$extraIdArg = if ($AdditionalStudyId) { $AdditionalStudyId } else { '-' }
$extraNameArg = if ($AdditionalStudyName) { $AdditionalStudyName } else { '-' }
$seedArg = if ($SeedFixture) { 'yes' } else { 'no' }
$nodeArgs = @($collector,$toolsDir,$outDir,$preview,$Role,$publicMode,$extraIdArg,$extraNameArg,$Focus,$seedArg)
node @nodeArgs
$captureExit = $LASTEXITCODE
$manifestPath = Join-Path $outDir 'manifest.json'
if (-not (Test-Path -LiteralPath $manifestPath)) { throw "Capture did not create a manifest. Partial output: $outDir" }
$manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
$entries = @($manifest.entries | Where-Object { $_.status -eq 'captured' })
$images = @($entries | ForEach-Object { $_.files } | Sort-Object -Unique)
if ($images.Count -eq 0) { throw "No screenshots captured. Inspect manifest in $outDir" }
$screenshots = Join-Path $outDir 'screenshots'
# Package only files explicitly recorded as captured. Remove orphan partial image attempts.
foreach ($image in $images) {
    if ($image -notmatch '^\d{3}-[a-z0-9-]+\.png$' -or -not (Test-Path -LiteralPath (Join-Path $screenshots $image))) { throw 'Invalid manifest image entry.' }
}
Get-ChildItem -LiteralPath $screenshots -File | Where-Object { $_.Name -notin $images } | Remove-Item -Force
# Gemini could list ZIP contents but could not inspect the images or source inside.
# Supply ordinary PNG and text attachments, with source limited to the captured UI paths.
Add-Type -AssemblyName System.IO.Compression.FileSystem
$batches = Join-Path $outDir 'Gemini_Batches'
[void][IO.Directory]::CreateDirectory($batches)
$sourceArchive = [IO.Compression.ZipFile]::OpenRead($sourceZip)
try {
    for ($i=0; $i -lt $images.Count; $i+=8) {
        $batchNum = [int]($i/8)+1
        $batchNames = @($images | Select-Object -Skip $i -First 8)
        $batchDir = Join-Path $batches ('Batch_{0:D2}' -f $batchNum)
        [void][IO.Directory]::CreateDirectory($batchDir)
        foreach ($name in $batchNames) { Copy-Item -LiteralPath (Join-Path $screenshots $name) -Destination $batchDir }
        $batchEntries = @($entries | Where-Object { @($_.files | Where-Object { $_ -in $batchNames }).Count -gt 0 })
        $batchPaths = @($batchEntries | ForEach-Object { $_.source -split ';' | ForEach-Object { $_.Trim() } } | Sort-Object -Unique)
        $sourceText = New-Object Text.StringBuilder
        [void]$sourceText.AppendLine("BlindStats source commit: $SourceCommit; batch: $batchNum")
        foreach ($path in $batchPaths) {
            if ($path -notmatch '^src/[A-Za-z0-9_./\[\]-]+\.tsx?$' -or $path.Contains('..') -or $path -notin $tracked) { throw "Unexpected source path: $path" }
            $entry = $sourceArchive.GetEntry($path)
            if (-not $entry) { throw "Missing source entry: $path" }
            $reader = [IO.StreamReader]::new($entry.Open(),[Text.Encoding]::UTF8)
            try {
                [void]$sourceText.AppendLine("`n===== FILE: $path =====")
                [void]$sourceText.AppendLine($reader.ReadToEnd())
            } finally { $reader.Dispose() }
        }
        [IO.File]::WriteAllText((Join-Path $batchDir 'ui-source.txt'),$sourceText.ToString(),(New-Object Text.UTF8Encoding($false)))
        $batchMeta = [ordered]@{source=$sourceMeta; batch=$batchNum; entries=$batchEntries; omitted_states=@($manifest.entries | Where-Object { $_.status -eq 'skipped' }); source_paths=$batchPaths; coverage_note='Only the listed images are attached. Some long pages may be truncated. Code is limited to referenced UI files.'}
        $batchMeta | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath (Join-Path $batchDir 'batch-manifest.txt') -Encoding UTF8
    }
} finally { $sourceArchive.Dispose() }
$guide = @'
Open one Gemini chat and paste Gemini_Review_Prompt.txt as the first message.
For each Batch_XX folder attach the individual PNGs, ui-source.txt and batch-manifest.txt directly. Do not attach ZIPs or the whole repository dump.
Ask Gemini to confirm that the actual images and source contents are readable and to wait until all batches arrive before ranking findings.
After the last batch, ask for the final ranked shortlist (no minimum, at most 7 items for this second pass). Return it to ChatGPT for independent source review.
Inspect screenshots and text for private or sensitive material before any upload. This is not a redaction guarantee.
'@
[IO.File]::WriteAllText((Join-Path $outDir 'START_HERE.txt'),$guide,(New-Object Text.UTF8Encoding($false)))
# Master archive for local retention or returning to ChatGPT (not a single Gemini attachment).
$master = $outDir + '.zip'
$masterPaths = @($screenshots,$sourceZip,$manifestPath,(Join-Path $outDir 'source-metadata.json'),(Join-Path $outDir 'Gemini_Review_Prompt.txt'))
if ($CompareTo) { node (Join-Path $repo 'scripts\ui-audit\compare.mjs') $CompareTo $outDir; Assert-Exit 'Visual comparison'; $masterPaths += (Join-Path $outDir 'comparison.json'); Write-Host "Comparison: $(Join-Path $outDir 'comparison.html')" }
Compress-Archive -LiteralPath $masterPaths -DestinationPath $master
Write-Host "`nBLINDSTATS UI AUDIT PACKAGE CREATED" -ForegroundColor Green
Write-Host "Captured states: $($entries.Count); images: $($images.Count); skipped states: $(@($manifest.entries | Where-Object { $_.status -eq 'skipped' }).Count)"
if ($captureExit -ne 0) { Write-Warning 'Capture ended early. Package is partial; read the manifest before reviewing.' }
Write-Host "Master ZIP: $master"
Write-Host "Gemini batches and prompt: $outDir"
Write-Host 'Inspect screenshots for sensitive content before upload. No external upload performed.'
if ($SeedFixture) { Write-Host 'Fixture setup was authorized: private synthetic Study, empty blinding workflow, configure-only access and private project. See setupActions in manifest for verified writes.' } else { Write-Host 'No application dependencies or deliberate database mutations performed.' }
Write-Host 'No hosted deployments changed by this tool.'
Write-Host 'For Gemini, open START_HERE.txt and attach files directly from each Batch folder.'
