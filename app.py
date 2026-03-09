import threading
import time
import os
import json
from datetime import datetime, date, timedelta

import psutil
from flask import Flask, jsonify, render_template, request

try:
    import win32gui
    import win32process
except ImportError:
    win32gui = None
    win32process = None


BASE_DIR = os.path.dirname(__file__)
LOG_FILE = os.path.join(BASE_DIR, "usage_log.jsonl")
CONFIG_FILE = os.path.join(BASE_DIR, "config.json")
POLL_INTERVAL_SECONDS = 1


app = Flask(__name__)

usage_lock = threading.Lock()
current_app_name = None
_tracker_started = False


def load_config() -> dict:
    if not os.path.exists(CONFIG_FILE):
        return {"blacklist": []}
    try:
        with open(CONFIG_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
            if not isinstance(data, dict):
                return {"blacklist": []}
            data.setdefault("blacklist", [])
            return data
    except Exception:
        return {"blacklist": []}


def save_config(config: dict) -> None:
    try:
        with open(CONFIG_FILE, "w", encoding="utf-8") as f:
            json.dump(config, f, ensure_ascii=False, indent=2)
    except Exception as exc:
        print(f"保存配置失败: {exc}", flush=True)


def get_blacklist() -> set[str]:
    cfg = load_config()
    bl = cfg.get("blacklist") or []
    return set(str(x) for x in bl)


def get_active_window_info() -> tuple[str | None, str | None]:
    """返回当前前台窗口的进程名和窗口标题。"""
    if win32gui is None or win32process is None:
        print("win32 相关库未正确导入，无法检测前台窗口。", flush=True)
        return None, None

    try:
        hwnd = win32gui.GetForegroundWindow()
        if not hwnd:
            return None, None
        title = win32gui.GetWindowText(hwnd) or ""
        _, pid = win32process.GetWindowThreadProcessId(hwnd)
        proc = psutil.Process(pid)
        return proc.name(), title
    except Exception as exc:
        print(f"获取前台窗口信息失败: {exc}", flush=True)
        return None, None


def append_log_entry(app_name: str) -> None:
    ts = datetime.now().isoformat(timespec="seconds")
    entry = {"timestamp": ts, "date": ts[:10], "app": app_name}
    try:
        with open(LOG_FILE, "a", encoding="utf-8") as f:
            f.write(json.dumps(entry, ensure_ascii=False) + "\n")
    except Exception:
        # 静默失败即可，避免影响主线程
        pass


def tracker_loop():
    global current_app_name
    print("使用时长监控线程已启动。", flush=True)
    while True:
        app_name, title = get_active_window_info()
        if app_name is not None:
            with usage_lock:
                current_app_name = app_name
            print(f"当前检测到的窗口: {title} ({app_name})", flush=True)
            append_log_entry(app_name)
        time.sleep(POLL_INTERVAL_SECONDS)


def start_tracker_thread():
    t = threading.Thread(target=tracker_loop, daemon=True)
    t.start()
    return t


def ensure_tracker_started():
    """确保无论通过 python app.py 还是 flask run 启动，采集线程都能启动一次。"""
    global _tracker_started
    if not _tracker_started:
        start_tracker_thread()
        _tracker_started = True


def aggregate_today_usage():
    today_str = date.today().isoformat()
    counts: dict[str, int] = {}
    blacklist = get_blacklist()

    if os.path.exists(LOG_FILE):
        try:
            with open(LOG_FILE, "r", encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if not line:
                        continue
                    try:
                        rec = json.loads(line)
                    except json.JSONDecodeError:
                        continue
                    if rec.get("date") != today_str:
                        continue
                    app_name = rec.get("app") or "未知应用"
                    if app_name in blacklist:
                        continue
                    counts[app_name] = counts.get(app_name, 0) + 1
        except Exception:
            counts = {}

    # 每条记录约等于 1 秒
    total_seconds = sum(counts.values())
    result = []
    for name, sec in sorted(counts.items(), key=lambda x: -x[1]):
        pct = (sec / total_seconds * 100) if total_seconds else 0
        result.append(
            {
                "name": name,
                "seconds": sec,
                "minutes": round(sec / 60, 1),
                "percent": round(pct, 1),
            }
        )

    return {
        "total_seconds": total_seconds,
        "total_minutes": round(total_seconds / 60, 1),
        "items": result,
        "today": today_str,
    }


def aggregate_last_7_days():
    """统计过去 7 天（含今天）每天的总使用时长。"""
    today = date.today()
    start = today - timedelta(days=6)
    totals: dict[str, int] = {}
    blacklist = get_blacklist()

    if os.path.exists(LOG_FILE):
        try:
            with open(LOG_FILE, "r", encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if not line:
                        continue
                    try:
                        rec = json.loads(line)
                    except json.JSONDecodeError:
                        continue
                    d_str = rec.get("date")
                    app_name = rec.get("app") or "未知应用"
                    if not d_str or app_name in blacklist:
                        continue
                    try:
                        d = date.fromisoformat(d_str)
                    except ValueError:
                        continue
                    if d < start or d > today:
                        continue
                    key = d.isoformat()
                    totals[key] = totals.get(key, 0) + 1
        except Exception:
            totals = {}

    days = []
    for i in range(7):
        d = start + timedelta(days=i)
        key = d.isoformat()
        sec = totals.get(key, 0)
        days.append(
            {
                "date": key,
                "total_seconds": sec,
                "total_minutes": round(sec / 60, 1),
            }
        )

    return {"days": days}


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/settings")
def settings_page():
    return render_template("settings.html")


@app.route("/api/today")
def get_today_stats():
    # 确保在直接访问接口时，采集线程已启动
    ensure_tracker_started()
    data = aggregate_today_usage()
    with usage_lock:
        now_app = current_app_name
    data["current_app"] = now_app
    return jsonify(data)


@app.route("/api/last7")
def get_last7():
    """过去 7 天每天总时长。"""
    ensure_tracker_started()
    return jsonify(aggregate_last_7_days())


@app.route("/api/blacklist", methods=["GET", "POST"])
def api_blacklist():
    """获取或更新应用黑名单。"""
    if request.method == "GET":
        cfg = load_config()
        return jsonify({"blacklist": cfg.get("blacklist", [])})

    data = request.get_json(silent=True) or {}
    items = data.get("blacklist", [])
    if not isinstance(items, list):
        return jsonify({"error": "blacklist must be a list"}), 400
    items = [str(x) for x in items]
    cfg = load_config()
    cfg["blacklist"] = items
    save_config(cfg)
    return jsonify({"blacklist": items})


if __name__ == "__main__":
    ensure_tracker_started()
    # 关闭自动重载，避免后台线程被启动两次
    app.run(host="127.0.0.1", port=5000, debug=False, use_reloader=False)

