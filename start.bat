@echo off
setlocal

REM 切换到当前脚本所在目录
cd /d %~dp0

echo [1/3] 准备 Python 虚拟环境...
if not exist ".venv" (
    python -m venv .venv
)

echo [2/3] 激活虛拟環境並安裝依賴...
call .venv\Scripts\activate
pip install -r requirements.txt

echo [3/3] 啟動應用使用時長記錄器 (Flask)...
python app.py

endlocal
pause

