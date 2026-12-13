# Measure private resident bytes across the Windows process tree. Run outside the player.
param(
  [int]$PlayerId,
  [ValidateRange(1, 3600)][int]$Seconds = 60
)

$ErrorActionPreference = 'Stop'
if (-not $PlayerId) {
  $windows = @(Get-Process -Name TerraPlayer, electron -ErrorAction SilentlyContinue |
    Where-Object { $_.MainWindowTitle -like '*TerraPlayer*' })
  if ($windows.Count -ne 1) { throw 'Specify -PlayerId with the main TerraPlayer process ID.' }
  $PlayerId = $windows[0].Id
}
$player = Get-Process -Id $PlayerId
if ($player.ProcessName -notin 'TerraPlayer', 'electron') { throw 'Expected TerraPlayer or Electron.' }

$clock = [Diagnostics.Stopwatch]::StartNew()
$peak = 0
$samples = 0
do {
  $rows = Get-CimInstance -ClassName Win32_PerfRawData_PerfProc_Process -Property IDProcess,CreatingProcessID,WorkingSetPrivate
  if ($player.HasExited) { throw 'The player closed before measurement finished.' }
  $children = @{}
  $root = $null
  foreach ($row in $rows) {
    if (!$row.IDProcess) { continue }
    if ($row.IDProcess -eq $PlayerId) { $root = $row }
    $children[[int]$row.CreatingProcessID] += @($row)
  }
  if (!$root) { throw 'Missing counters for the main process.' }
  $seen = @{}
  $pending = New-Object System.Collections.Queue
  $pending.Enqueue($root)
  $bytes = 0L
  while ($pending.Count) {
    $item = $pending.Dequeue()
    $id = [int]$item.IDProcess
    if ($seen[$id]) { continue }
    $seen[$id] = $true
    $bytes += [long]$item.WorkingSetPrivate
    foreach ($child in $children[$id]) { $pending.Enqueue($child) }
  }
  if (!$bytes -or $seen.Count -lt 2) { throw 'No complete player process tree found.' }
  $peak = [Math]::Max([long]$peak, $bytes)
  $samples++
  '{0,5:n1}s   {1,5:n1} MB   {2} processes' -f $clock.Elapsed.TotalSeconds, ($bytes / 1000000), $seen.Count
  Start-Sleep -Milliseconds 500
} while ($clock.Elapsed.TotalSeconds -lt $Seconds)
'Peak private working set {0:n2} MB across {1} samples' -f ($peak / 1000000), $samples
if ($peak -ge 200000000) { exit 1 }
