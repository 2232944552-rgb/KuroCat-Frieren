param([Parameter(Mandatory)][string]$Installer)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$process = Start-Process -FilePath $Installer -PassThru -WindowStyle Hidden
try {
    $matchProcess = [Windows.Automation.PropertyCondition]::new(
        [Windows.Automation.AutomationElement]::ProcessIdProperty, $process.Id)
    $desktop = [Windows.Automation.AutomationElement]::RootElement
    $end = [DateTime]::UtcNow.AddSeconds(30)
    do {
        $window = $desktop.FindFirst([Windows.Automation.TreeScope]::Children, $matchProcess)
        if ($window) {
            $controls = $window.FindAll([Windows.Automation.TreeScope]::Descendants,
                [Windows.Automation.Condition]::TrueCondition)
            $words = @($controls | ForEach-Object { $_.Current.Name }) -join ' '
            if ($words -match '欢迎' -and $words -match '下一步' -and $words -match '取消') {
                Write-Host "Verified Simplified Chinese welcome text and navigation buttons."
                return
            }
        }
        Start-Sleep -Milliseconds 300
    } while (!$process.HasExited -and [DateTime]::UtcNow -lt $end)
    throw "Expected Chinese welcome, Next and Cancel controls. Found: $words"
} finally {
    if (!$process.HasExited) { Stop-Process -Id $process.Id }
}
