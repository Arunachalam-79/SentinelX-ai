@echo off
REM One-command start (Windows). Needs Python 3.10+.
cd /d "%~dp0backend"
if not exist .venv ( echo Creating virtualenv... & python -m venv .venv )
call .venv\Scripts\activate.bat
pip install -q -r requirements.txt
if not exist ..\frontend\dist\index.html (
  echo Building frontend...
  pushd ..\frontend & call npm install --no-audit --no-fund & call npm run build & popd
)
echo.
echo   SentinelX AI  -^>  http://localhost:8000
echo   Login: analyst@sentinelx.demo / Sentinel#2026
echo.
python run.py
