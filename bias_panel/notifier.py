# 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import json
import os
import smtplib
import socket
import sqlite3
import ssl
import threading
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from email.header import Header
from email.mime.text import MIMEText
from pathlib import Path

ALERTS_FILE = Path("/data/alerts.json")
LIVE_DB_FILE = Path("/data/tradesv3_live.sqlite")

SMTP_HOST = os.environ.get("SMTP_HOST", "smtp.qq.com").strip()
SMTP_PORT = int(os.environ.get("SMTP_PORT", "465"))
SMTP_USER = os.environ.get("SMTP_USER", "").strip()
SMTP_PASS = os.environ.get("SMTP_PASS", "").strip()
ALERT_TO_EMAIL = os.environ.get("ALERT_TO_EMAIL", SMTP_USER).strip()

CN_TZ = timezone(timedelta(hours=8))


def now_cn() -> str:
    return datetime.now(CN_TZ).strftime("%Y-%m-%d %H:%M:%S")


def _resolve_smtp_target(host: str) -> str:
    """Resolve real IP via AliDNS DoH if local DNS returns Clash fake-IP (198.18.x.x)."""
    try:
        ip = socket.gethostbyname(host)
        if not ip.startswith("198.18."):
            return host
    except Exception:
        pass
    try:
        url = f"https://dns.alidns.com/resolve?name={host}&type=A"
        req = urllib.request.Request(url, headers={"User-Agent": "QuantBiasEngine/1.0"})
        with urllib.request.urlopen(req, timeout=8) as r:
            raw = json.loads(r.read().decode("utf-8"))
        for ans in raw.get("Answer", []):
            if ans.get("type") == 1 and ans.get("data"):
                return str(ans["data"])
    except Exception:
        pass
    return host


class _DirectSMTP_SSL(smtplib.SMTP_SSL):
    def __init__(self, connect_ip: str, tls_hostname: str, port: int = 465, timeout: int = 15, context=None):
        self._tls_hostname = tls_hostname
        super().__init__(host=connect_ip, port=port, timeout=timeout, context=context)

    def _get_socket(self, host, port, timeout):
        new_socket = socket.create_connection((host, port), timeout, self.source_address)
        return self.context.wrap_socket(new_socket, server_hostname=self._tls_hostname)


def send_email(subject: str, body: str) -> bool:
    if not (SMTP_USER and SMTP_PASS and ALERT_TO_EMAIL):
        return False
    try:
        msg = MIMEText(body, "plain", "utf-8")
        msg["From"] = SMTP_USER
        msg["To"] = ALERT_TO_EMAIL
        msg["Subject"] = Header(subject, "utf-8")
        target = _resolve_smtp_target(SMTP_HOST)
        ctx = ssl.create_default_context()
        with _DirectSMTP_SSL(target, SMTP_HOST, SMTP_PORT, timeout=15, context=ctx) as srv:
            srv.login(SMTP_USER, SMTP_PASS)
            srv.sendmail(SMTP_USER, [ALERT_TO_EMAIL], msg.as_string())
        print(f"[notifier] Email sent: {subject}", flush=True)
        return True
    except Exception as e:
        print(f"[notifier] Email failed ({subject}): {e}", flush=True)
        return False


def fetch_gate_prices(contracts) -> dict:
    out = {}
    for c in set(contracts):
        try:
            url = f"https://api.gateio.ws/api/v4/futures/usdt/tickers?contract={c}"
            req = urllib.request.Request(url, headers={"User-Agent": "QuantBiasEngine/1.0"})
            with urllib.request.urlopen(req, timeout=8) as r:
                arr = json.loads(r.read().decode("utf-8"))
            if arr:
                out[c] = float(arr[0]["last"])
        except Exception:
            pass
    return out


def _check_price_alerts():
    if not ALERTS_FILE.exists():
        return
    try:
        alerts = json.loads(ALERTS_FILE.read_text(encoding="utf-8"))
    except Exception:
        return
    pending = [a for a in alerts if not a.get("triggered")]
    if not pending:
        return
    prices = fetch_gate_prices([a["contract"] for a in pending])
    changed = False
    for a in alerts:
        if a.get("triggered"):
            continue
        px = prices.get(a["contract"])
        if px is None:
            continue
        op = a.get("op", "<=")
        target = float(a["price"])
        hit = (px <= target) if op == "<=" else (px >= target)
        if hit:
            a["triggered"] = True
            a["triggered_at"] = now_cn()
            a["triggered_price"] = px
            changed = True
            body = (
                f"触发时间：{now_cn()} (北京时间)\n"
                f"合约标的：{a['contract']}\n"
                f"触发条件：{op} {target}\n"
                f"当前实价：{px}\n\n"
                f"操作提示：{a.get('note', '')}\n\n"
                f"— Quant Bias Engine 24h 盯盘警报"
            )
            send_email(a.get("title", f"价格警报 {a['contract']} {op} {target}"), body)
    if changed:
        try:
            ALERTS_FILE.write_text(json.dumps(alerts, ensure_ascii=False, indent=2), encoding="utf-8")
        except Exception:
            pass


def _read_trades_snapshot():
    if not LIVE_DB_FILE.exists():
        return {}
    try:
        con = sqlite3.connect(f"file:{LIVE_DB_FILE}?mode=ro", uri=True, timeout=5)
        rows = con.execute(
            "SELECT id, pair, is_short, is_open, open_rate, close_rate, stake_amount, leverage, "
            "close_profit_abs, close_profit, enter_tag, exit_reason FROM trades"
        ).fetchall()
        con.close()
        return {
            r[0]: {
                "pair": r[1],
                "is_short": bool(r[2]),
                "is_open": bool(r[3]),
                "open_rate": r[4],
                "close_rate": r[5],
                "stake_amount": r[6],
                "leverage": r[7],
                "close_profit_abs": r[8],
                "close_profit": r[9],
                "enter_tag": r[10],
                "exit_reason": r[11],
            }
            for r in rows
        }
    except Exception:
        return {}


def _monitor_loop():
    print("[notifier] 24h price alert & trade event email monitor started.", flush=True)
    known = _read_trades_snapshot()
    while True:
        try:
            _check_price_alerts()
            curr = _read_trades_snapshot()
            for tid, tr in curr.items():
                side_cn = "做空 SHORT" if tr["is_short"] else "做多 LONG"
                if tid not in known:
                    nom = (tr["stake_amount"] or 0.0) * (tr["leverage"] or 10.0)
                    subj = f"🤖【机器人开单】#{tid} {tr['pair']} {side_cn}"
                    body = (
                        f"时间：{now_cn()} (北京时间)\n"
                        f"订单：#{tid} | {tr['pair']} | {side_cn}\n"
                        f"开仓价：{tr['open_rate']}\n"
                        f"保证金：{tr['stake_amount']:.2f} USDT (名义仓位约 {nom:.1f} USDT)\n"
                        f"策略信号：{tr['enter_tag']}\n\n"
                        f"查看后台：http://127.0.0.1:18080"
                    )
                    send_email(subj, body)
                elif known[tid]["is_open"] and (not tr["is_open"]):
                    pnl = tr["close_profit_abs"] or 0.0
                    pct = (tr["close_profit"] or 0.0) * 100.0
                    icon = "🟢" if pnl >= 0 else "🔴"
                    subj = f"{icon}【机器人平仓】#{tid} {tr['pair']} {pnl:+.2f}U ({pct:+.2f}%)"
                    body = (
                        f"时间：{now_cn()} (北京时间)\n"
                        f"订单：#{tid} | {tr['pair']} | {side_cn}\n"
                        f"开仓价：{tr['open_rate']} -> 平仓价：{tr['close_rate']}\n"
                        f"已实现盈亏：{pnl:+.4f} USDT ({pct:+.2f}%)\n"
                        f"平仓原因：{tr['exit_reason']}\n\n"
                        f"查看后台：http://127.0.0.1:18080"
                    )
                    send_email(subj, body)
            known = curr
        except Exception as e:
            print(f"[notifier] loop err: {e}", flush=True)
        time.sleep(15)


def start_notifier_daemon():
    t = threading.Thread(target=_monitor_loop, daemon=True)
    t.start()
