param(
  [string]$ExePath = ""
)

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$releaseDir = Join-Path $repoRoot "release"

if (-not $ExePath) {
  # The unpacked build launches instantly: there is no self-extract step, so
  # Windows does not have to unpack ~300 MB into TEMP on every start.
  $unpacked = Join-Path $releaseDir "win-unpacked\Vikon Studio.exe"
  if (Test-Path -LiteralPath $unpacked) {
    $ExePath = $unpacked
  } else {
    $candidate = Get-ChildItem -Path $releaseDir -Filter "*portable*.exe" -ErrorAction SilentlyContinue |
      Sort-Object LastWriteTime -Descending |
      Select-Object -First 1

    if (-not $candidate) {
      throw "No Vikon Studio build found in '$releaseDir'. Run 'npm run desktop:build' first."
    }
    $ExePath = $candidate.FullName
  }
}

if (-not (Test-Path -LiteralPath $ExePath)) {
  throw "Executable not found: $ExePath"
}

$ExePath = (Resolve-Path -LiteralPath $ExePath).Path
$desktop = [Environment]::GetFolderPath("Desktop")
if (-not $desktop) {
  throw "Could not locate the current user's Desktop folder."
}

$linkPath = Join-Path $desktop "Vikon Studio.lnk"
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($linkPath)
$shortcut.TargetPath = $ExePath
$shortcut.WorkingDirectory = Split-Path -Parent $ExePath
$shortcut.IconLocation = "$ExePath,0"
$shortcut.Description = "Vikon Studio - AI video generation"
$shortcut.Save()

Write-Host "Desktop shortcut created:"
Write-Host "  $linkPath"
Write-Host "  -> $ExePath"
