@echo off
setlocal
cd /d "%~dp0"

set "PORT=8000"
set "HOST=127.0.0.1"
set "RUN_TESTS=0"
set "FORCE_BUILD=0"
set "OPEN_BROWSER=1"

:parse_args
if "%~1"=="" goto args_done
if /i "%~1"=="--test" set "RUN_TESTS=1"
if /i "%~1"=="--build" set "FORCE_BUILD=1"
if /i "%~1"=="--no-browser" set "OPEN_BROWSER=0"
shift
goto parse_args
:args_done

title SpamGuard v3 - Liminal Terminal

echo ========================================================
echo   SpamGuard v3 - Starting Platform
echo ========================================================
echo.

where python >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Python is not available on PATH. Please install Python 3.11+ and retry.
    pause
    exit /b 1
)

if not exist "artifacts\models\spamguard_sms_pipeline_v3.joblib" (
    echo [WARN] Trained model pipeline not found.
    if exist "datasets\processed\sms_train.csv" (
        echo [INFO] Running training pipeline...
        python ml\train_and_evaluate.py
        if errorlevel 1 (
            echo [ERROR] Model training failed.
            pause
            exit /b 1
        )
    ) else (
        echo [ERROR] Missing datasets\processed\sms_train.csv and model artifact.
        echo         Run: python datasets\acquire_datasets.py
        echo         Then: python datasets\ingest_pipeline.py
        echo         Then: python ml\train_and_evaluate.py
        pause
        exit /b 1
    )
)

set "NEED_FRONTEND_BUILD=%FORCE_BUILD%"
if not exist "frontend\dist\index.html" set "NEED_FRONTEND_BUILD=1"

if "%NEED_FRONTEND_BUILD%"=="1" (
    echo [INFO] Building React + Tailwind Liminal Terminal frontend bundle...
    where npm >nul 2>nul
    if errorlevel 1 (
        echo [ERROR] npm is not available on PATH and frontend\dist\index.html is missing.
        echo         Install Node.js LTS or ensure pre-built frontend\dist\ files are present.
        pause
        exit /b 1
    )
    if not exist "frontend\node_modules" (
        call npm install --prefix frontend
        if errorlevel 1 (
            echo [ERROR] Frontend dependency installation failed.
            pause
            exit /b 1
        )
    )
    call npm run build --prefix frontend
    if errorlevel 1 (
        echo [ERROR] Frontend build failed.
        pause
        exit /b 1
    )
    echo.
)

if "%RUN_TESTS%"=="1" (
    echo [INFO] Running test suite before startup...
    python -m pytest backend\tests\ -v
    if errorlevel 1 (
        echo [ERROR] Tests failed. Fix issues before starting server.
        pause
        exit /b 1
    )
    echo.
)

if not exist "data" mkdir "data"

:: Cleanly restart any stale SpamGuard uvicorn server already holding the port
powershell -NoProfile -Command "$conns = Get-NetTCPConnection -LocalPort %PORT% -State Listen -ErrorAction SilentlyContinue; if ($conns) { foreach ($pidVal in ($conns.OwningProcess | Select-Object -Unique)) { if ($pidVal -le 4) { continue }; $proc = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $pidVal) -ErrorAction SilentlyContinue; $cmd = if ($proc) { [string]$proc.CommandLine } else { '' }; if ($cmd -match 'uvicorn' -and $cmd -match 'api:app') { Write-Host ('[INFO] Stopping previous SpamGuard server (PID ' + $pidVal + ') on port %PORT%...'); Stop-Process -Id $pidVal -Force -ErrorAction SilentlyContinue } else { Write-Host ('[ERROR] Port %PORT% is already in use by PID ' + $pidVal + ' (' + $cmd + ').'); exit 2 } } }"
if errorlevel 2 (
    pause
    exit /b 1
)

echo [INFO] Starting FastAPI server at http://%HOST%:%PORT%
if "%OPEN_BROWSER%"=="1" echo [INFO] Waiting for /health readiness before opening browser...
echo [INFO] Flags: --test (run pytest), --build (rebuild frontend), --no-browser
echo [INFO] Press Ctrl+C in this window to stop the server.
echo.

:: Wait until /health returns HTTP 200 (up to ~15s) before opening the default browser
if "%OPEN_BROWSER%"=="1" (
    start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for ($i = 0; $i -lt 30; $i++) { Start-Sleep -Milliseconds 500; try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://%HOST%:%PORT%/health' -TimeoutSec 2; if ($r.StatusCode -eq 200) { Start-Process 'http://%HOST%:%PORT%/'; exit 0 } } catch {} }"
)

python -m uvicorn api:app --host %HOST% --port %PORT%
if errorlevel 1 (
    echo.
    echo [ERROR] Server stopped with an error.
    pause
    exit /b 1
)

endlocal
