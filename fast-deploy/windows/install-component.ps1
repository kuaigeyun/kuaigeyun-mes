# RiverEdge Windows component install (winget with MSI/exe fallback + CN backup mirrors)
# PowerShell 5.1 (powershell.exe -File): save as UTF-8 with BOM if non-ASCII comments/strings exist.
param(
    [Parameter(Mandatory)]
    [ValidateSet('node', 'python', 'uv', 'postgresql', 'caddy', 'libreoffice')]
    [string]$Component,
    [string]$UseMirror = '1',
    [string]$FastDeployDir = ''
)

$ErrorActionPreference = 'Stop'
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor [Net.SecurityProtocolType]::Tls13
} catch {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
}

if (-not $FastDeployDir) {
    $FastDeployDir = Split-Path $PSScriptRoot -Parent
}

function Write-Info([string]$Msg) {
    Write-Host "[$(Get-Date -Format 'HH:mm:ss')] INFO: $Msg" -ForegroundColor Blue
}

function Write-Ok([string]$Msg) {
    Write-Host "[$(Get-Date -Format 'HH:mm:ss')] OK: $Msg" -ForegroundColor Green
}

function Write-Err([string]$Msg) {
    Write-Host "[$(Get-Date -Format 'HH:mm:ss')] ERROR: $Msg" -ForegroundColor Red
    exit 1
}

function Get-UniqueUrls([string[]]$Urls) {
    $seen = @{}
    $result = @()
    foreach ($url in $Urls) {
        if ([string]::IsNullOrWhiteSpace($url)) { continue }
        if ($seen.ContainsKey($url)) { continue }
        $seen[$url] = $true
        $result += $url
    }
    return $result
}

# GitHub 直连与旧 ghproxy 在国内常失败；优先可用的公开加速（与 install-pgvector.ps1 对齐）
function Get-GhProxyUrls([string]$Url) {
    $proxied = @(
        "https://gh-proxy.com/$Url",
        "https://gh.llkk.cc/$Url",
        "https://hub.gitmirror.com/$Url",
        "https://ghfast.top/$Url",
        "https://ghproxy.net/$Url"
    )
    if ($UseMirror -eq '1') {
        return Get-UniqueUrls ($proxied + @($Url))
    }
    return Get-UniqueUrls (@($Url) + $proxied)
}

function Invoke-CurlDownload([string]$Url, [string]$Dest, [int]$MaxTimeSeconds = 600) {
    $curl = Get-Command curl.exe -ErrorAction SilentlyContinue
    if (-not $curl) { return $false }
    $curlArgs = @(
        '-fsSL', '--connect-timeout', '15', '--max-time', "$MaxTimeSeconds",
        '-A', 'riveredge-fast-deploy',
        '-L', '-o', $Dest, $Url
    )
    & $curl.Source @curlArgs
    if ($LASTEXITCODE -ne 0) { return $false }
    if (-not (Test-Path $Dest)) { return $false }
    return ((Get-Item $Dest).Length -gt 0)
}

function Invoke-DownloadWithFallback([string[]]$Urls, [string]$Dest, [int]$MaxTimeSeconds = 600) {
    foreach ($url in (Get-UniqueUrls $Urls)) {
        try {
            Write-Info "download: $url"
            if (Test-Path $Dest) { Remove-Item $Dest -Force -ErrorAction SilentlyContinue }
            if (Invoke-CurlDownload $url $Dest $MaxTimeSeconds) { return $true }
            Invoke-WebRequest -Uri $url -OutFile $Dest -UseBasicParsing -TimeoutSec $MaxTimeSeconds -UserAgent 'riveredge-fast-deploy'
            if ((Test-Path $Dest) -and ((Get-Item $Dest).Length -gt 0)) { return $true }
        } catch {
            Write-Info "download failed ($url): $($_.Exception.Message)"
        }
    }
    return $false
}

function Invoke-RestWithFallback([string[]]$Urls, [hashtable]$Headers = @{}) {
    if (-not $Headers.ContainsKey('User-Agent')) {
        $Headers['User-Agent'] = 'riveredge-fast-deploy'
    }
    foreach ($url in (Get-UniqueUrls $Urls)) {
        try {
            Write-Info "fetch: $url"
            return Invoke-RestMethod -Uri $url -UseBasicParsing -Headers $Headers -TimeoutSec 60
        } catch {
            Write-Info "fetch failed ($url): $($_.Exception.Message)"
        }
    }
    return $null
}

function Resolve-WingetPath {
    $cmd = Get-Command winget -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }

    $candidates = @(
        (Join-Path $env:LOCALAPPDATA 'Microsoft\WindowsApps\winget.exe')
    )
    foreach ($p in $candidates) {
        if (Test-Path $p) { return $p }
    }

    $windowsApps = Join-Path $env:ProgramFiles 'WindowsApps'
    if (Test-Path $windowsApps) {
        $found = Get-ChildItem $windowsApps -Filter 'winget.exe' -Recurse -ErrorAction SilentlyContinue |
            Select-Object -First 1 -ExpandProperty FullName
        if ($found) { return $found }
    }

    return $null
}

function Test-WingetSuccess([int]$ExitCode) {
    if ($ExitCode -eq 0) { return $true }
    if ($ExitCode -in @( -1978335189, -1978335212, 2316632107 )) { return $true }
    return $false
}

function Ensure-WingetBackupSource([string]$Name, [string]$Url) {
    $winget = Resolve-WingetPath
    if (-not $winget) { return $false }
    $list = & $winget source list 2>$null
    if ($list -match [regex]::Escape($Name)) { return $true }
    Write-Info "adding winget backup source: $Name"
    & $winget source add --name $Name --arg $Url --accept-source-agreements 2>$null | Out-Null
    return (Test-WingetSuccess $LASTEXITCODE)
}

function Invoke-WingetInstall([string[]]$WingetArgs) {
    $winget = Resolve-WingetPath
    if (-not $winget) { return $false }
    Write-Info "run: $winget $($WingetArgs -join ' ')"
    & $winget @WingetArgs
    return (Test-WingetSuccess $LASTEXITCODE)
}

function Invoke-WingetInstallVerified([string[]]$WingetArgs, [scriptblock]$VerifyFn) {
    # USTC/BFSU/清华 winget 源常 404 或不可达；华为云目前可用
    $backupSources = @(
        @{ Name = 'winget-huawei'; Url = 'https://mirrors.huaweicloud.com/winget-source' }
    )

    $ordered = @()
    if ($UseMirror -eq '1') {
        $ordered += $backupSources
        $ordered += @{ Name = ''; Url = '' }
    } else {
        $ordered += @{ Name = ''; Url = '' }
        $ordered += $backupSources
    }

    foreach ($src in $ordered) {
        $wingetArgsToRun = $WingetArgs
        if ($src.Name) {
            if (-not (Ensure-WingetBackupSource $src.Name $src.Url)) { continue }
            $wingetArgsToRun = @('--source', $src.Name) + $WingetArgs
        }
        if (Invoke-WingetInstall $wingetArgsToRun) {
            if (& $VerifyFn) { return $true }
            if ($src.Name) {
                Write-Info "winget ($($src.Name)) reported success but component not detected"
            } else {
                Write-Info 'winget reported success but component not detected, trying next source...'
            }
        }
    }
    return $false
}

function Get-InstallTempDir {
    $dir = Join-Path $env:TEMP 'riveredge-install'
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    return $dir
}

function Refresh-SessionPathFromRegistry {
    $machine = [System.Environment]::GetEnvironmentVariable('Path', 'Machine')
    $user = [System.Environment]::GetEnvironmentVariable('Path', 'User')
    if ($user -and $machine) {
        $env:Path = "$user;$machine"
    } elseif ($user) {
        $env:Path = $user
    } elseif ($machine) {
        $env:Path = $machine
    }
}

function Get-NodeExeCandidates {
    $list = @(
        (Join-Path $FastDeployDir '.tools\node\node.exe'),
        (Join-Path $env:LOCALAPPDATA 'Programs\nodejs\node.exe'),
        (Join-Path $env:ProgramFiles 'nodejs\node.exe'),
        (Join-Path ${env:ProgramFiles(x86)} 'nodejs\node.exe')
    )
    $nvmHome = if ($env:NVM_HOME) { $env:NVM_HOME } else { Join-Path $env:LOCALAPPDATA 'nvm' }
    $nvmLink = Join-Path $nvmHome 'nodejs\node.exe'
    if ($nvmHome) { $list += $nvmLink }
    return $list
}

function Test-NodeReady {
    foreach ($p in (Get-NodeExeCandidates)) {
        if ($p -and (Test-Path $p)) { return $true }
    }
    Refresh-SessionPathFromRegistry
    return ($null -ne (Get-Command node -ErrorAction SilentlyContinue))
}

function Test-PythonReady {
    foreach ($c in @('python3.12', 'python3', 'python', 'py')) {
        if (-not (Get-Command $c -ErrorAction SilentlyContinue)) { continue }
        $out = if ($c -eq 'py') { & py -3.12 --version 2>&1 } else { & $c --version 2>&1 }
        if ($out -match '3\.(1[2-9]|[2-9]\d)\.') { return $true }
    }
    foreach ($p in @(
        (Join-Path $env:LOCALAPPDATA 'Programs\Python\Python312\python.exe'),
        (Join-Path $env:LOCALAPPDATA 'Programs\Python\Python313\python.exe')
    )) {
        if (Test-Path $p) { return $true }
    }
    $pyRoot = Join-Path $env:LOCALAPPDATA 'Programs\Python'
    if (Test-Path $pyRoot) {
        foreach ($dir in Get-ChildItem $pyRoot -Directory -Filter 'Python3*' -ErrorAction SilentlyContinue) {
            if (Test-Path (Join-Path $dir.FullName 'python.exe')) { return $true }
        }
    }
    return $false
}

function Test-UvReady {
    Refresh-SessionPathFromRegistry
    if (Get-Command uv -ErrorAction SilentlyContinue) { return $true }
    foreach ($p in @(
        "$env:USERPROFILE\.local\bin\uv.exe",
        "$env:LOCALAPPDATA\Programs\Python\Python312\Scripts\uv.exe",
        "$env:LOCALAPPDATA\Programs\Python\Python313\Scripts\uv.exe"
    )) {
        if (Test-Path $p) { return $true }
    }
    foreach ($root in @(
        (Join-Path $env:APPDATA 'Python'),
        (Join-Path $env:LOCALAPPDATA 'Programs\Python')
    )) {
        if (-not (Test-Path $root)) { continue }
        foreach ($dir in Get-ChildItem $root -Directory -Filter 'Python*' -ErrorAction SilentlyContinue) {
            $exe = Join-Path $dir.FullName 'Scripts\uv.exe'
            if (Test-Path $exe) { return $true }
        }
    }
    return $false
}

function Test-PostgresqlReady {
    foreach ($p in @(
        "$env:ProgramFiles\PostgreSQL\15\bin\psql.exe",
        "$env:ProgramFiles\PostgreSQL\16\bin\psql.exe",
        "$env:ProgramFiles\PostgreSQL\17\bin\psql.exe",
        "$env:ProgramFiles\PostgreSQL\18\bin\psql.exe"
    )) {
        if (Test-Path $p) { return $true }
    }
    $svc = Get-Service -ErrorAction SilentlyContinue | Where-Object { $_.Name -like 'postgresql*' } | Select-Object -First 1
    return ($null -ne $svc)
}

function Test-CaddyReady {
    $bundled = Join-Path $FastDeployDir '.tools\caddy\caddy.exe'
    if (Test-Path $bundled) { return $true }
    return ($null -ne (Get-Command caddy -ErrorAction SilentlyContinue))
}

function Get-NodeDistBases([bool]$Mirror) {
    $official = 'https://nodejs.org/dist'
    $cn = @(
        'https://cdn.npmmirror.com/binaries/node',
        'https://npmmirror.com/mirrors/node',
        'https://registry.npmmirror.com/-/binary/node',
        'https://mirrors.huaweicloud.com/nodejs',
        'https://mirrors.cloud.tencent.com/nodejs-release',
        'https://mirrors.tuna.tsinghua.edu.cn/nodejs-release'
    )
    if ($Mirror) {
        return Get-UniqueUrls ($cn + @($official))
    }
    return Get-UniqueUrls (@($official) + $cn)
}

function Get-NodeReleaseVersion([bool]$Mirror) {
    $indexUrls = @()
    foreach ($base in (Get-NodeDistBases $Mirror)) {
        $indexUrls += if ($base -match 'nodejs\.org') {
            'https://nodejs.org/dist/index.json'
        } else {
            "$base/index.json"
        }
    }
    foreach ($indexUrl in (Get-UniqueUrls $indexUrls)) {
        try {
            $index = Invoke-RestWithFallback @($indexUrl)
            if (-not $index) { continue }
            $entry = $index | Where-Object { $_.version -match '^v22\.' -and $_.lts } | Select-Object -First 1
            if (-not $entry) {
                $entry = $index | Where-Object { $_.version -match '^v22\.' } | Select-Object -First 1
            }
            if ($entry) { return $entry.version.TrimStart('v') }
        } catch {
            Write-Info "node index fetch failed ($indexUrl): $($_.Exception.Message)"
        }
    }
    return '22.14.0'
}

function Get-NodeMsiUrls([string]$Ver, [bool]$Mirror) {
    $file = "node-v$Ver-x64.msi"
    $rel = "v$Ver/$file"
    $urls = @()
    foreach ($base in (Get-NodeDistBases $Mirror)) {
        $urls += "$base/$rel"
    }
    return Get-UniqueUrls $urls
}

function Get-NodeZipUrls([string]$Ver, [bool]$Mirror) {
    $folder = "node-v$Ver-win-x64"
    $file = "$folder.zip"
    $rel = "v$Ver/$file"
    $urls = @()
    foreach ($base in (Get-NodeDistBases $Mirror)) {
        $urls += "$base/$rel"
    }
    return Get-UniqueUrls $urls
}

function Install-NodeMsi([string]$Ver, [bool]$Mirror) {
    $file = "node-v$Ver-x64.msi"
    $tmpdir = Get-InstallTempDir
    $msi = Join-Path $tmpdir $file

    if (-not (Invoke-DownloadWithFallback (Get-NodeMsiUrls $Ver $Mirror) $msi)) {
        return $false
    }

    $argSets = @(
        @('/i', $msi, '/qn', 'ADDLOCAL=ALL', 'ALLUSERS=2', 'MSIINSTALLPERUSER=1'),
        @('/i', $msi, '/qn', 'ADDLOCAL=ALL')
    )
    foreach ($msiArgs in $argSets) {
        Write-Info "MSI install: $($msiArgs -join ' ')"
        $proc = Start-Process -FilePath 'msiexec.exe' -ArgumentList $msiArgs -Wait -PassThru
        if ($proc.ExitCode -eq 0) { return $true }
        Write-Info "MSI exit $($proc.ExitCode) (1603 = permission/conflict; will try next method)"
    }
    return $false
}

function Install-NodePortable([string]$Ver, [bool]$Mirror) {
    $folder = "node-v$Ver-win-x64"
    $file = "$folder.zip"
    $tmpdir = Get-InstallTempDir
    $zip = Join-Path $tmpdir $file
    $extract = Join-Path $tmpdir 'node-extract'
    $toolsDir = Join-Path $FastDeployDir '.tools\node'

    if (-not (Invoke-DownloadWithFallback (Get-NodeZipUrls $Ver $Mirror) $zip)) {
        throw 'all node portable download sources failed'
    }

    if (Test-Path $extract) { Remove-Item $extract -Recurse -Force }
    Expand-Archive -Path $zip -DestinationPath $extract -Force

    $inner = Get-ChildItem $extract -Directory | Select-Object -First 1
    if (-not $inner) { throw 'node zip has no root directory' }

    if (Test-Path $toolsDir) { Remove-Item $toolsDir -Recurse -Force }
    New-Item -ItemType Directory -Force -Path $toolsDir | Out-Null
    Copy-Item -Path (Join-Path $inner.FullName '*') -Destination $toolsDir -Recurse -Force

    $nodeExe = Join-Path $toolsDir 'node.exe'
    if (-not (Test-Path $nodeExe)) { throw 'node.exe not found after portable extract' }
}

function Install-Node {
    $mirror = ($UseMirror -eq '1')
    $ver = Get-NodeReleaseVersion $mirror

    # 国内：直连 MSI/便携包优先（winget 源常挂），再试 winget
    if ($mirror) {
        Write-Info "installing Node.js $ver via CN mirrors..."
        if (Install-NodeMsi $ver $mirror) {
            Refresh-SessionPathFromRegistry
            if (Test-NodeReady) {
                Write-Ok "Node.js $ver installed via MSI"
                return
            }
            Write-Info 'MSI 已写入系统，但当前进程仍检测不到 node，改用便携版供本机部署脚本立即可用...'
        }
        Write-Info 'MSI failed or not detectable, installing portable Node.js (no admin required)...'
        try {
            Install-NodePortable $ver $mirror
            $nodeExe = Join-Path (Join-Path $FastDeployDir '.tools\node') 'node.exe'
            Write-Ok "Node.js $ver portable: $nodeExe"
            return
        } catch {
            Write-Info "portable Node failed: $($_.Exception.Message); trying winget..."
        }
    }

    if (Invoke-WingetInstallVerified @('-e', '--id', 'OpenJS.NodeJS.LTS', '--accept-package-agreements', '--accept-source-agreements') { Test-NodeReady }) {
        Write-Ok 'Node.js installed via winget'
        return
    }

    if (-not $mirror) {
        Write-Info "winget unavailable or incomplete, installing Node.js $ver ..."
        if (Install-NodeMsi $ver $mirror) {
            Refresh-SessionPathFromRegistry
            if (Test-NodeReady) {
                Write-Ok "Node.js $ver installed via MSI"
                return
            }
            Write-Info 'MSI 已写入系统，但当前进程仍检测不到 node，改用便携版...'
        }
        Write-Info 'MSI failed or not detectable, installing portable Node.js (no admin required)...'
        try {
            Install-NodePortable $ver $mirror
        } catch {
            Write-Err "Node.js install failed: $($_.Exception.Message). Manual: https://nodejs.org/"
        }
        $nodeExe = Join-Path (Join-Path $FastDeployDir '.tools\node') 'node.exe'
        Write-Ok "Node.js $ver portable: $nodeExe"
        return
    }

    Write-Err "Node.js install failed. Manual: https://nodejs.org/ 或 https://npmmirror.com/mirrors/node"
}

function Get-PythonPreferredVersions {
    # npmmirror 同步有延迟；按新到旧尝试，避免单版本 404 导致整段失败
    return @('3.12.10', '3.12.9', '3.12.8')
}

function Get-PythonInstallerUrls([bool]$Mirror, [string]$Version = '3.12.10') {
    $file = "python-$Version-amd64.exe"
    $official = "https://www.python.org/ftp/python/$Version/$file"
    # mirrors.aliyun.com/python-release-windows 已长期 404，勿再列入
    $cn = @(
        "https://npmmirror.com/mirrors/python/$Version/$file",
        "https://cdn.npmmirror.com/binaries/python/$Version/$file",
        "https://mirrors.huaweicloud.com/python/$Version/$file"
    )
    if ($Mirror) {
        return Get-UniqueUrls ($cn + @($official))
    }
    return Get-UniqueUrls (@($official) + $cn)
}

function Install-PythonFromInstaller([bool]$Mirror) {
    $tmpdir = Get-InstallTempDir
    foreach ($ver in (Get-PythonPreferredVersions)) {
        $urls = Get-PythonInstallerUrls $Mirror $ver
        $file = "python-$ver-amd64.exe"
        $exe = Join-Path $tmpdir $file
        Write-Info "try Python $ver installer..."
        if (-not (Invoke-DownloadWithFallback $urls $exe)) {
            Write-Info "Python $ver download failed, next version..."
            continue
        }
        Write-Info 'silent Python install...'
        $proc = Start-Process -FilePath $exe -ArgumentList @(
            '/quiet', 'InstallAllUsers=0', 'PrependPath=1', 'Include_test=0'
        ) -Wait -PassThru
        if ($proc.ExitCode -eq 0) {
            Refresh-SessionPathFromRegistry
            Write-Ok "Python $ver installed (PATH refreshed for this session)"
            return $true
        }
        Write-Info "Python $ver installer exit $($proc.ExitCode)"
    }
    return $false
}

function Install-Python {
    $mirror = ($UseMirror -eq '1')

    if ($mirror) {
        Write-Info 'installing Python 3.12 via CN mirrors...'
        if (Install-PythonFromInstaller $true) { return }
        Write-Info 'Python mirror install failed; trying winget...'
    }

    if (Invoke-WingetInstallVerified @('-e', '--id', 'Python.Python.3.12', '--accept-package-agreements', '--accept-source-agreements') { Test-PythonReady }) {
        Refresh-SessionPathFromRegistry
        Write-Ok 'Python 3.12 installed via winget'
        return
    }

    if (-not $mirror) {
        Write-Info 'winget unavailable or incomplete, installing Python 3.12 via official installer...'
        if (-not (Install-PythonFromInstaller $false)) {
            Write-Err 'Python download failed from all sources. Manual: https://www.python.org/downloads/'
        }
        return
    }

    Write-Err "Python download/install failed. Manual: https://www.python.org/downloads/ 或 https://npmmirror.com/mirrors/python/"
}

function Get-PythonExeCandidatesForPip {
    Refresh-SessionPathFromRegistry
    $list = @()
    foreach ($c in @('python3.12', 'python3', 'python', 'py')) {
        if (Get-Command $c -ErrorAction SilentlyContinue) { $list += $c }
    }
    foreach ($p in @(
        (Join-Path $env:LOCALAPPDATA 'Programs\Python\Python312\python.exe'),
        (Join-Path $env:LOCALAPPDATA 'Programs\Python\Python313\python.exe')
    )) {
        if ((Test-Path $p) -and ($list -notcontains $p)) { $list += $p }
    }
    $pyRoot = Join-Path $env:LOCALAPPDATA 'Programs\Python'
    if (Test-Path $pyRoot) {
        foreach ($dir in Get-ChildItem $pyRoot -Directory -Filter 'Python3*' -ErrorAction SilentlyContinue) {
            $exe = Join-Path $dir.FullName 'python.exe'
            if ((Test-Path $exe) -and ($list -notcontains $exe)) { $list += $exe }
        }
    }
    return $list
}

function Install-UvFromPip {
    $indexes = @(
        @{ Url = 'https://pypi.tuna.tsinghua.edu.cn/simple/'; Hosts = @('pypi.tuna.tsinghua.edu.cn') },
        @{ Url = 'https://mirrors.aliyun.com/pypi/simple/'; Hosts = @('mirrors.aliyun.com') },
        @{ Url = 'https://mirrors.cloud.tencent.com/pypi/simple/'; Hosts = @('mirrors.cloud.tencent.com') },
        @{ Url = 'https://pypi.org/simple/'; Hosts = @('pypi.org', 'files.pythonhosted.org') }
    )
    foreach ($py in (Get-PythonExeCandidatesForPip)) {
        foreach ($idx in $indexes) {
            try {
                $trustedArgs = @()
                foreach ($hostName in $idx.Hosts) {
                    $trustedArgs += '--trusted-host'
                    $trustedArgs += $hostName
                }
                Write-Info "pip install uv ($py) index=$($idx.Url)"
                if ($py -eq 'py') {
                    & py -3.12 -m pip install --user uv -i $idx.Url @trustedArgs
                } else {
                    & $py -m pip install --user uv -i $idx.Url @trustedArgs
                }
                Refresh-SessionPathFromRegistry
                if (Test-UvReady) { return $true }
            } catch {
                Write-Info "pip uv failed ($py / $($idx.Url)): $($_.Exception.Message)"
            }
        }
    }
    return $false
}

function Get-UvPortableReleaseVersion {
    $fallback = '0.13.7'
    $api = 'https://api.github.com/repos/astral-sh/uv/releases/latest'
    foreach ($apiUrl in (Get-GhProxyUrls $api)) {
        try {
            $rel = Invoke-RestWithFallback @($apiUrl)
            if ($rel -and $rel.tag_name) {
                return ($rel.tag_name -replace '^v', '')
            }
        } catch {
            Write-Info "uv release API failed ($apiUrl): $($_.Exception.Message)"
        }
    }
    return $fallback
}

function Install-UvPortable {
    # 便携 zip 经 GitHub 加速；版本对齐 releases/latest（失败则用已知可用版本）
    $ver = Get-UvPortableReleaseVersion
    $file = 'uv-x86_64-pc-windows-msvc.zip'
    $official = "https://github.com/astral-sh/uv/releases/download/$ver/$file"
    $urls = Get-GhProxyUrls $official
    $tmpdir = Get-InstallTempDir
    $zip = Join-Path $tmpdir $file
    if (-not (Invoke-DownloadWithFallback $urls $zip)) { return $false }

    $extract = Join-Path $tmpdir 'uv-extract'
    if (Test-Path $extract) { Remove-Item $extract -Recurse -Force }
    Expand-Archive -Path $zip -DestinationPath $extract -Force

    $uvExe = Get-ChildItem $extract -Filter 'uv.exe' -Recurse | Select-Object -First 1
    if (-not $uvExe) { return $false }

    $destDir = Join-Path $env:USERPROFILE '.local\bin'
    New-Item -ItemType Directory -Force -Path $destDir | Out-Null
    Copy-Item $uvExe.FullName (Join-Path $destDir 'uv.exe') -Force
    Refresh-SessionPathFromRegistry
    $localBin = Join-Path $env:USERPROFILE '.local\bin'
    if ($env:Path -notlike "*$localBin*") {
        $env:Path = "$localBin;$env:Path"
    }
    return (Test-UvReady)
}

function Install-Uv {
    Refresh-SessionPathFromRegistry
    if (Install-UvFromPip) {
        Write-Ok 'uv installed via pip (CN PyPI mirror)'
        return
    }
    if (Install-UvPortable) {
        Write-Ok 'uv portable installed'
        return
    }

    $scripts = Get-UniqueUrls @(
        'https://astral.sh/uv/install.ps1'
    )
    foreach ($url in $scripts) {
        try {
            Write-Info "installing uv via $url"
            Invoke-Expression "irm '$url' | iex"
            if (Test-UvReady) {
                Write-Ok 'uv installed'
                return
            }
            Write-Info "uv script ran but binary not detected ($url)"
        } catch {
            Write-Info "uv install failed ($url): $($_.Exception.Message)"
        }
    }
    Write-Err 'uv install failed from all sources'
}

function Read-BackendEnvValue([string]$Key, [string]$Default = '') {
    $backendEnv = Join-Path (Split-Path $FastDeployDir -Parent) 'riveredge-backend\.env'
    if (-not (Test-Path $backendEnv)) { return $Default }
    foreach ($line in Get-Content $backendEnv) {
        if ($line -match "^${Key}=(.*)$") {
            return $Matches[1].Trim('"').Trim("'")
        }
    }
    return $Default
}

function Get-PostgresqlInstallerInfo([int]$Major = 16) {
    $builds = @{
        16 = @{ Ver = '16.8-1'; File = 'postgresql-16.8-1-windows-x64.exe' }
        17 = @{ Ver = '17.4-1'; File = 'postgresql-17.4-1-windows-x64.exe' }
    }
    if ($builds.ContainsKey($Major)) {
        return $builds[$Major].File, $builds[$Major].Ver
    }
    $file = "postgresql-$Major.8-1-windows-x64.exe"
    return $file, "$Major.8-1"
}

function Get-PostgresqlInstallerUrls([int]$Major = 16) {
    # EDB 官方是 Windows 安装包真源；ftp.postgresql.org 上已无同名 windows 安装器（404）
    $candidates = @(
        @{ Major = 16; Ver = '16.10-1'; File = 'postgresql-16.10-1-windows-x64.exe' },
        @{ Major = 16; Ver = '16.8-1'; File = 'postgresql-16.8-1-windows-x64.exe' },
        @{ Major = 17; Ver = '17.5-1'; File = 'postgresql-17.5-1-windows-x64.exe' },
        @{ Major = 17; Ver = '17.4-1'; File = 'postgresql-17.4-1-windows-x64.exe' }
    )
    $urls = @()
    foreach ($c in $candidates) {
        if ($c.Major -ne $Major -and $Major -ne 0) { continue }
        $urls += "https://get.enterprisedb.com/postgresql/$($c.File)"
    }
    if ($urls.Count -eq 0) {
        $file, $verTag = Get-PostgresqlInstallerInfo $Major
        $urls += "https://get.enterprisedb.com/postgresql/$file"
    }
    return Get-UniqueUrls $urls
}

function Start-PostgresqlWindowsService {
    $services = @(Get-Service -ErrorAction SilentlyContinue | Where-Object { $_.Name -like 'postgresql*' })
    foreach ($svc in $services) {
        Write-Info "starting service: $($svc.Name)"
        if ($svc.Status -ne 'Running') {
            Start-Service -Name $svc.Name -ErrorAction SilentlyContinue
        }
    }
    Start-Sleep -Seconds 3
}

function Install-PostgresqlEdb {
    $superpass = Read-BackendEnvValue 'DB_PASSWORD' ''
    if ([string]::IsNullOrWhiteSpace($superpass)) {
        Write-Info 'DB_PASSWORD not in .env yet, using temporary superuser password (will be applied in bootstrap)'
        $superpass = 'riveredge_pg_setup'
    }
    $port = Read-BackendEnvValue 'DB_PORT' '5432'

    $urls = Get-PostgresqlInstallerUrls 16
    $tmpdir = Get-InstallTempDir
    $exe = $null
    foreach ($url in $urls) {
        $file = ([uri]$url).Segments[-1]
        $candidate = Join-Path $tmpdir $file
        if (Invoke-DownloadWithFallback @($url) $candidate) {
            $exe = $candidate
            break
        }
    }
    if (-not $exe) {
        throw 'PostgreSQL installer download failed from all EDB sources (no CN mirror for Windows installer; need reach get.enterprisedb.com or choose remote DB)'
    }

    Write-Info "silent PostgreSQL install (port $port)..."
    $installerArgs = @(
        '--mode', 'unattended',
        '--unattendedmodeui', 'none',
        '--superpassword', $superpass,
        '--serverport', $port,
        '--install_runtimes', '1',
        '--enable_acledit', '0'
    )
    $proc = Start-Process -FilePath $exe -ArgumentList $installerArgs -Wait -PassThru
    if ($proc.ExitCode -ne 0) {
        throw "PostgreSQL installer failed (exit $($proc.ExitCode)). Try running Git Bash as Administrator."
    }
    Start-PostgresqlWindowsService
}

function Install-Postgresql {
    # 国内：EDB 直下优先（winget 默认 CDN 常慢/失败）
    if ($UseMirror -eq '1') {
        Write-Info 'installing PostgreSQL 16 via EDB installer (CN path: direct download first)...'
        try {
            Install-PostgresqlEdb
            Write-Ok 'PostgreSQL installed via EDB installer (reopen terminal to refresh PATH)'
            try {
                $pgv = Join-Path $FastDeployDir 'windows\install-pgvector.ps1'
                if (Test-Path $pgv) {
                    Write-Info 'installing pgvector for PostgreSQL...'
                    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $pgv -FastDeployDir $FastDeployDir -UseMirror $UseMirror
                }
            } catch {
                Write-Info "pgvector install skipped: $($_.Exception.Message)"
            }
            return
        } catch {
            Write-Info "EDB install failed: $($_.Exception.Message); trying winget..."
        }
    }

    if (Invoke-WingetInstallVerified @('-e', '--id', 'PostgreSQL.PostgreSQL', '--accept-package-agreements', '--accept-source-agreements') { Test-PostgresqlReady }) {
        Start-PostgresqlWindowsService
        Write-Ok 'PostgreSQL installed via winget'
        try {
            $pgv = Join-Path $FastDeployDir 'windows\install-pgvector.ps1'
            if (Test-Path $pgv) {
                Write-Info 'installing pgvector for PostgreSQL...'
                & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $pgv -FastDeployDir $FastDeployDir -UseMirror $UseMirror
            }
        } catch {
            Write-Info "pgvector install skipped: $($_.Exception.Message)"
        }
        return
    }

    if ($UseMirror -ne '1') {
        Write-Info 'winget unavailable or incomplete, installing PostgreSQL 16 via EDB installer...'
        try {
            Install-PostgresqlEdb
        } catch {
            Write-Err @(
                "PostgreSQL install failed: $($_.Exception.Message)",
                'Options:',
                '  1) Run Git Bash as Administrator and retry',
                '  2) Download from https://www.postgresql.org/download/windows/',
                '  3) Choose remote database in wizard stage 2 to skip local PG'
            ) -join [Environment]::NewLine
        }
        Write-Ok 'PostgreSQL installed via EDB installer (reopen terminal to refresh PATH)'
        try {
            $pgv = Join-Path $FastDeployDir 'windows\install-pgvector.ps1'
            if (Test-Path $pgv) {
                Write-Info 'installing pgvector for PostgreSQL...'
                & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $pgv -FastDeployDir $FastDeployDir -UseMirror $UseMirror
            }
        } catch {
            Write-Info "pgvector install skipped: $($_.Exception.Message)"
        }
        return
    }

    Write-Err @(
        'PostgreSQL install failed.',
        'Options:',
        '  1) Run Git Bash as Administrator and retry',
        '  2) Download from https://www.postgresql.org/download/windows/',
        '  3) Choose remote database in wizard stage 2 to skip local PG'
    ) -join [Environment]::NewLine
}

function Get-CaddyPortableVersion {
    $fromEnv = $env:CADDY_BINARY_VERSION
    if (-not [string]::IsNullOrWhiteSpace($fromEnv)) {
        return $fromEnv.Trim().TrimStart('v')
    }
    return '2.11.7'
}

function Get-CaddyPortableZipUrls([string]$Ver) {
    $asset = "caddy_${Ver}_windows_amd64.zip"
    $official = "https://github.com/caddyserver/caddy/releases/download/v${Ver}/$asset"
    if ($UseMirror -eq '1') {
        return Get-GhProxyUrls $official
    }
    return Get-UniqueUrls (@($official) + (Get-GhProxyUrls $official))
}

function Install-CaddyPortable {
    $ver = Get-CaddyPortableVersion
    $urls = Get-CaddyPortableZipUrls $ver

    $toolsDir = Join-Path $FastDeployDir '.tools\caddy'
    New-Item -ItemType Directory -Force -Path $toolsDir | Out-Null
    $tmpdir = Get-InstallTempDir
    $zip = Join-Path $tmpdir 'caddy.zip'

    if (-not (Invoke-DownloadWithFallback $urls $zip 180)) {
        Write-Err 'Caddy download failed from all sources'
    }
    Expand-Archive -Path $zip -DestinationPath $toolsDir -Force

    $exe = Join-Path $toolsDir 'caddy.exe'
    if (-not (Test-Path $exe)) {
        Write-Err 'caddy.exe not found after extract'
    }
    Write-Ok "portable Caddy installed: $exe"
}

function Test-LibreOfficeReady {
    foreach ($p in @(
        (Join-Path $env:ProgramFiles 'LibreOffice\program\soffice.exe'),
        (Join-Path ${env:ProgramFiles(x86)} 'LibreOffice\program\soffice.exe')
    )) {
        if (Test-Path $p) { return $true }
    }
    Refresh-SessionPathFromRegistry
    return ($null -ne (Get-Command soffice -ErrorAction SilentlyContinue))
}

function Install-LibreOffice {
    if (Invoke-WingetInstallVerified @('-e', '--id', 'TheDocumentFoundation.LibreOffice', '--accept-package-agreements', '--accept-source-agreements') { Test-LibreOfficeReady }) {
        Refresh-SessionPathFromRegistry
        Write-Ok 'LibreOffice installed via winget'
        return
    }
    Write-Err @(
        'LibreOffice install failed.',
        'Manual: https://www.libreoffice.org/download/download-libreoffice/',
        '或 winget install -e --id TheDocumentFoundation.LibreOffice'
    ) -join [Environment]::NewLine
}

function Install-Caddy {
    # 国内：winget（华为源）往往比 GitHub Release 代理更快；失败再下便携包
    if ($UseMirror -eq '1') {
        Write-Info 'installing Caddy via winget (CN backup source first)...'
        if (Invoke-WingetInstallVerified @('-e', '--id', 'CaddyServer.Caddy', '--accept-package-agreements', '--accept-source-agreements') { Test-CaddyReady }) {
            Write-Ok 'Caddy installed via winget'
            return
        }
        Write-Info 'winget failed, downloading portable Caddy via GitHub proxies...'
        try {
            Install-CaddyPortable
            return
        } catch {
            Write-Info "portable Caddy failed: $($_.Exception.Message)"
        }
        Write-Err 'Caddy install failed. Manual: winget install CaddyServer.Caddy 或从 GitHub Releases 下载 windows_amd64.zip 解压到 fast-deploy/.tools/caddy/'
    }

    if (Invoke-WingetInstallVerified @('-e', '--id', 'CaddyServer.Caddy', '--accept-package-agreements', '--accept-source-agreements') { Test-CaddyReady }) {
        Write-Ok 'Caddy installed via winget'
        return
    }

    Write-Info 'winget unavailable or incomplete, downloading portable Caddy...'
    Install-CaddyPortable
}

switch ($Component) {
    'node' { Install-Node }
    'python' { Install-Python }
    'uv' { Install-Uv }
    'postgresql' { Install-Postgresql }
    'caddy' { Install-Caddy }
    'libreoffice' { Install-LibreOffice }
}
