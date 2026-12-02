param([Parameter(Mandatory)][string]$Installer)
$ErrorActionPreference = 'Stop'
# UI Automation omits hidden windows on hosted runners. Read the native NSIS
# dialog controls directly so the test can also run without an interactive desktop.
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class WizardText {
    delegate bool EnumProc(IntPtr h, IntPtr arg);
    [DllImport("user32")] static extern bool EnumWindows(EnumProc cb, IntPtr arg);
    [DllImport("user32")] static extern bool EnumChildWindows(IntPtr h, EnumProc cb, IntPtr arg);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h, out int pid);
    [DllImport("user32", CharSet=CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, uint msg, IntPtr len, StringBuilder text, uint flags, uint ms, out IntPtr result);
    public static string Read(int pid) {
        var all = new StringBuilder();
        EnumProc read = (h,arg) => {
            var buf = new StringBuilder(2048);
            IntPtr result;
            SendMessageTimeout(h,13,(IntPtr)buf.Capacity,buf,2,150,out result);
            all.AppendLine(buf.ToString());
            return true;
        };
        EnumWindows((h,arg) => {
            int owner;
            GetWindowThreadProcessId(h,out owner);
            if(owner==pid){read(h,arg); EnumChildWindows(h,read,arg);}
            return true;
        },IntPtr.Zero);
        return all.ToString();
    }
}
"@
$process = Start-Process -FilePath $Installer -PassThru -WindowStyle Hidden
try {
    $end = [DateTime]::UtcNow.AddSeconds(30)
    do {
        $words = [WizardText]::Read($process.Id)
        if ($words -match '欢迎' -and $words -match '下一步' -and $words -match '取消') {
            Write-Host "Verified Chinese welcome text, Next and Cancel in the actual NSIS dialog."
            return
        }
        Start-Sleep -Milliseconds 300
    } while (!$process.HasExited -and [DateTime]::UtcNow -lt $end)
    throw "Missing Chinese controls in setup process $($process.Id). Found: $words"
} finally {
    if (!$process.HasExited) { Stop-Process -Id $process.Id }
}
