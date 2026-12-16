# Zero-dependency PowerShell 5.1 bundler for Beat-Circuit.
# Produces standalone dist/index.html and dist/tests.html usable via http:// or file://.

$ErrorActionPreference = 'Stop'

$rootDir = Split-Path -Parent $PSScriptRoot
$distDir = Join-Path $rootDir 'dist'
if (-not (Test-Path -LiteralPath $distDir)) {
  New-Item -ItemType Directory -Path $distDir | Out-Null
}

$utf8Read = [System.Text.Encoding]::UTF8
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Read-Utf8([string]$relativePath) {
  $fullPath = Join-Path $rootDir $relativePath
  return [System.IO.File]::ReadAllText($fullPath, $utf8Read)
}

function Strip-ModuleSyntax([string]$code) {
  # Remove single-line and multi-line import statements
  $cleaned = [regex]::Replace($code, '(?ms)^\s*import\s+(?:[\s\S]*?\s+from\s+)?[''"][^''"]+[''"];?\s*\r?\n?', '')
  # Remove leading export keywords on declarations
  $cleaned = [regex]::Replace($cleaned, '(?m)^export\s+(?=(?:async\s+function|function|class|const|let|var)\b)', '')
  return $cleaned
}

# Topological dependency order for src/ modules
$modulePaths = @(
  'src\storage\StorageManager.js',
  'src\circuit\ChipRegistry.js',
  'src\audio\SynthEngine.js',
  'src\audio\BeatScheduler.js',
  'src\combat\Entities.js',
  'src\circuit\CircuitPipeline.js',
  'src\combat\WaveDirector.js',
  'src\combat\CombatWorld.js',
  'src\input\InputController.js',
  'src\render\CanvasRenderer.js',
  'src\ui\OverlayManager.js',
  'src\game\GameEngine.js'
)

$sharedParts = New-Object System.Collections.Generic.List[string]
foreach ($rel in $modulePaths) {
  $raw = Read-Utf8 $rel
  $stripped = Strip-ModuleSyntax $raw
  $sharedParts.Add("// === $rel ===`n$stripped")
}

# 1. Build dist/index.html
$indexHtml = Read-Utf8 'index.html'
$cssText = Read-Utf8 'styles\main.css'
$mainJs = Strip-ModuleSyntax (Read-Utf8 'src\main.js')

$bundleAppJs = "(function() {`n'use strict';`n" + ($sharedParts -join "`n") + "`n// === src\main.js ===`n$mainJs`n})();"

$bundledIndex = $indexHtml.Replace(
  '<link rel="stylesheet" href="styles/main.css" />',
  "<style>`n$cssText`n  </style>"
).Replace(
  '<script type="module" src="src/main.js"></script>',
  "<script>`n$bundleAppJs`n  </script>"
)

$outIndexPath = Join-Path $distDir 'index.html'
[System.IO.File]::WriteAllText($outIndexPath, $bundledIndex, $utf8NoBom)

# 2. Build dist/tests.html
$testsHtml = Read-Utf8 'tests\runner.html'
$unitTestJs = Strip-ModuleSyntax (Read-Utf8 'tests\unit.test.js')
$bundleTestsJs = "(function() {`n'use strict';`n" + ($sharedParts -join "`n") + "`n// === tests\unit.test.js ===`n$unitTestJs`nrenderTestReport(document.getElementById('test-root'));`n})();"

$bundledTests = [regex]::Replace(
  $testsHtml,
  '<script type="module">[\s\S]*?</script>',
  "<script>`n$bundleTestsJs`n  </script>"
)

$outTestsPath = Join-Path $distDir 'tests.html'
[System.IO.File]::WriteAllText($outTestsPath, $bundledTests, $utf8NoBom)

Write-Output "Bundled successfully:"
Write-Output " - $outIndexPath"
Write-Output " - $outTestsPath"
