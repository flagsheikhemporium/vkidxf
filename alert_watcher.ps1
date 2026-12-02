$LogFile = "D:\freqtrade-gate\user_data\logs\alerts.log"
$Cred = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("trader:ChangeMe123!"))
$Headers = @{ Authorization = "Basic $Cred" }
$CooldownSeconds = 7200  # 同一信号 2 小时内不重复刷屏
$LastAlert = @{}
$WShell = New-Object -ComObject WScript.Shell

function Send-Alert {
    param([string]$Key, [string]$Title, [string]$Body, [switch]$Force)
    $now = Get-Date
    if (-not $Force -and $LastAlert.ContainsKey($Key)) {
        if (($now - $LastAlert[$Key]).TotalSeconds -lt $CooldownSeconds) { return }
    }
    $LastAlert[$Key] = $now
    $line = "$($now.ToString('yyyy-MM-dd HH:mm:ss')) [$Key] $Title - $Body"
    Add-Content -Path $LogFile -Value $line -Encoding UTF8
    [console]::Beep(1000, 300)
    [console]::Beep(1400, 300)
    # 48 = 警告图标, 4096 = 全局最顶层置顶弹窗, 20 = 20秒不点自动关闭不阻塞轮询
    $null = $WShell.Popup($Body, 20, $Title, 48 + 4096)
}

function Get-LastCandle {
    param([string]$Pair)
    $url = "http://127.0.0.1:8080/api/v1/pair_candles?pair=$Pair&timeframe=15m&limit=25"
    $res = Invoke-RestMethod -Uri $url -Headers $Headers -TimeoutSec 8
    $cols = $res.columns
    $idx = @{}
    for ($i = 0; $i -lt $cols.Count; $i++) { $idx[$cols[$i]] = $i }
    $rows = $res.data
    $last = $rows[-1]
    $vols = @()
    for ($j = [math]::Max(0, $rows.Count - 21); $j -lt $rows.Count - 1; $j++) {
        $vols += [double]$rows[$j][$idx['volume']]
    }
    $volMa = if ($vols.Count -gt 0) { ($vols | Measure-Object -Average).Average } else { 1.0 }
    return [PSCustomObject]@{
        Open    = [double]$last[$idx['open']]
        High    = [double]$last[$idx['high']]
        Low     = [double]$last[$idx['low']]
        Close   = [double]$last[$idx['close']]
        Volume  = [double]$last[$idx['volume']]
        VolMa20 = [double]$volMa
        RSI     = [double]$last[$idx['rsi']]
    }
}

Send-Alert -Key "STARTUP" -Title "大号加仓哨兵已启动" -Body "正在每分钟监控 BTC(45000/46350/46820) 与 ETH(1365/1414/1444) 加仓信号" -Force

while ($true) {
    try {
        # --- BTC 监控 ---
        $btc = Get-LastCandle -Pair "BTC/USDT:USDT"
        $btcBear = $btc.Close -lt $btc.Open
        $btcVolRatio = if ($btc.VolMa20 -gt 0) { $btc.Volume / $btc.VolMa20 } else { 0 }

        if ($btcBear -and $btc.Close -le 44900 -and $btcVolRatio -ge 1.5) {
            Send-Alert -Key "BTC_BREAK_45000" `
                -Title "BTC 放量有效跌破 45000！" `
                -Body ("15m 收盘 {0:N1}，量能 {1:N1}x 均量。大号可右侧轻仓追空 0.3~0.5 层(1000~1500U)，防守 45400" -f $btc.Close, $btcVolRatio)
        }
        elseif ($btcBear -and $btc.High -ge 46820 -and $btc.High -le 47450) {
            Send-Alert -Key "BTC_ZONE2" `
                -Title "BTC 反抽第二黄金压力带收阴！" `
                -Body ("15m 最高 {0:N1} 收盘 {1:N1}（四重共振强压）。大号可加 1.0 层(3000U)" -f $btc.High, $btc.Close)
        }
        elseif ($btcBear -and $btc.High -ge 46350 -and $btc.High -lt 46820) {
            Send-Alert -Key "BTC_ZONE1" `
                -Title "BTC 反抽第一压力带收阴！" `
                -Body ("15m 最高 {0:N1} 收盘 {1:N1}（0.382/1H EMA20 共振）。大号可加 0.5 层(1500U)" -f $btc.High, $btc.Close)
        }

        # --- ETH 监控 ---
        $eth = Get-LastCandle -Pair "ETH/USDT:USDT"
        $ethBear = $eth.Close -lt $eth.Open
        $ethVolRatio = if ($eth.VolMa20 -gt 0) { $eth.Volume / $eth.VolMa20 } else { 0 }

        if ($ethBear -and $eth.Close -le 1360 -and $ethVolRatio -ge 1.5) {
            Send-Alert -Key "ETH_BREAK_1365" `
                -Title "ETH 放量有效跌破 1365！" `
                -Body ("15m 收盘 {0:N2}，量能 {1:N1}x 均量。大号可右侧轻仓追空 0.3~0.5 层(1000~1500U)" -f $eth.Close, $ethVolRatio)
        }
        elseif ($ethBear -and $eth.High -ge 1444 -and $eth.High -le 1475) {
            Send-Alert -Key "ETH_ZONE2" `
                -Title "ETH 反抽第二黄金压力带收阴！" `
                -Body ("15m 最高 {0:N2} 收盘 {1:N2}（贴近原均价强压）。大号可加 1.0 层(3000U)" -f $eth.High, $eth.Close)
        }
        elseif ($ethBear -and $eth.High -ge 1414 -and $eth.High -lt 1444) {
            Send-Alert -Key "ETH_ZONE1" `
                -Title "ETH 反抽第一压力带收阴！" `
                -Body ("15m 最高 {0:N2} 收盘 {1:N2}（0.382/1H EMA20 共振）。大号可加 0.5 层(1500U)" -f $eth.High, $eth.Close)
        }
    } catch {
        Add-Content -Path $LogFile -Value ("$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') [ERR] " + $_.Exception.Message) -Encoding UTF8
    }
    Start-Sleep -Seconds 60
}
