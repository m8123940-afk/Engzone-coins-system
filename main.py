"""Engzone Coins v2 — Telegram Mini App для кружка английского.

FastAPI. Хранилище: Postgres (DATABASE_URL, например Neon) или локальный SQLite.
"""
import base64
import csv
import hashlib
import hmac
import io
import json
import os
import secrets
import sqlite3
import threading
import time
import urllib.parse
import urllib.request
import uuid
from contextlib import asynccontextmanager, contextmanager
from pathlib import Path
from typing import Optional

from fastapi import Body, Depends, FastAPI, Header, HTTPException, Query
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

BASE = Path(__file__).parent
DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
IS_PG = DATABASE_URL.startswith("postgres")
SQLITE_PATH = os.getenv("SQLITE_PATH", str(BASE / "coins.db"))
BOT_TOKEN = os.getenv("BOT_TOKEN", "").strip()
WEBAPP_URL = os.getenv("WEBAPP_URL", "").strip().rstrip("/")
BOT_USERNAME = os.getenv("BOT_USERNAME", "").strip().lstrip("@")
DEV_MODE = os.getenv("DEV_MODE") == "1"
TEACHER_IDS = [int(x) for x in os.getenv("TEACHER_IDS", "5196079002").replace(" ", "").split(",") if x]
REFUND_WINDOW = 24 * 3600
TZ_OFFSET = 5 * 3600  # Ташкент
WEBHOOK_SECRET = hashlib.sha256(("wh" + BOT_TOKEN).encode()).hexdigest()[:32]
SIGN_KEY = (BOT_TOKEN or "dev-key").encode()
T_IN = ",".join(str(i) for i in TEACHER_IDS) or "0"

if IS_PG:
    import psycopg2
    import psycopg2.extras


def now() -> int:
    return int(time.time())


def err(status: int, code: str, **p):
    raise HTTPException(status, detail={"code": code, "p": p})


# ───────────────────────── database ─────────────────────────
class DB:
    def __init__(self, conn):
        self.conn = conn
        self.outbox = []  # сообщения для бота, уходят после коммита

    def q(self, sql, params=()):
        if IS_PG:
            sql = sql.replace("?", "%s")
        cur = self.conn.cursor()
        cur.execute(sql, params)
        return cur

    def one(self, sql, params=()):
        row = self.q(sql, params).fetchone()
        return dict(row) if row else None

    def all(self, sql, params=()):
        return [dict(r) for r in self.q(sql, params).fetchall()]


@contextmanager
def db():
    if IS_PG:
        conn = psycopg2.connect(DATABASE_URL, cursor_factory=psycopg2.extras.RealDictCursor)
    else:
        conn = sqlite3.connect(SQLITE_PATH, timeout=15)
        conn.row_factory = sqlite3.Row
    d = DB(conn)
    try:
        yield d
        conn.commit()
    except Exception:
        conn.rollback()
        d.outbox = []
        raise
    finally:
        conn.close()
    for chat_id, text in d.outbox:
        threading.Thread(target=send_safe, args=(chat_id, text), daemon=True).start()


def init_db():
    pk = "SERIAL PRIMARY KEY" if IS_PG else "INTEGER PRIMARY KEY AUTOINCREMENT"
    with db() as d:
        d.q("""CREATE TABLE IF NOT EXISTS users(
            id BIGINT PRIMARY KEY, first_name TEXT, last_name TEXT, username TEXT, photo_url TEXT,
            balance INTEGER NOT NULL DEFAULT 0, created_at BIGINT NOT NULL)""")
        d.q(f"""CREATE TABLE IF NOT EXISTS items(
            id {pk}, name TEXT NOT NULL, price INTEGER NOT NULL,
            active INTEGER NOT NULL DEFAULT 1, created_at BIGINT NOT NULL)""")
        d.q(f"""CREATE TABLE IF NOT EXISTS purchases(
            id {pk}, user_id BIGINT NOT NULL, item_id INTEGER, item_name TEXT NOT NULL,
            price INTEGER NOT NULL, created_at BIGINT NOT NULL, refunded_at BIGINT)""")
        d.q(f"""CREATE TABLE IF NOT EXISTS transactions(
            id {pk}, user_id BIGINT NOT NULL, amount INTEGER NOT NULL, kind TEXT NOT NULL,
            note TEXT, by_id BIGINT, created_at BIGINT NOT NULL)""")
        d.q("""CREATE TABLE IF NOT EXISTS wishlist(
            user_id BIGINT NOT NULL, item_id INTEGER NOT NULL, PRIMARY KEY(user_id,item_id))""")
        d.q(f"""CREATE TABLE IF NOT EXISTS notifications(
            id {pk}, user_id BIGINT NOT NULL, kind TEXT, title TEXT, body TEXT,
            created_at BIGINT NOT NULL, read_at BIGINT)""")
        d.q("CREATE INDEX IF NOT EXISTS idx_purchases_user ON purchases(user_id, created_at)")
        d.q("CREATE INDEX IF NOT EXISTS idx_tx_user ON transactions(user_id, created_at)")
        d.q("CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, created_at)")
    # новые колонки (для баз, созданных раньше) — каждая в своей транзакции
    cols = [
        ("users", "display_name TEXT"), ("users", "onboarded INTEGER NOT NULL DEFAULT 0"), ("users", "gender TEXT NOT NULL DEFAULT ''"),
        ("users", "lang TEXT NOT NULL DEFAULT 'ru'"), ("users", "notify_bot INTEGER NOT NULL DEFAULT 1"),
        ("users", "invite_code TEXT"), ("users", "claimed INTEGER NOT NULL DEFAULT 1"),
        ("users", "archived INTEGER NOT NULL DEFAULT 0"), ("users", "can_pm INTEGER NOT NULL DEFAULT 0"),
        ("items", "stock INTEGER"), ("items", "photo TEXT"), ("items", "photo_v BIGINT NOT NULL DEFAULT 0"),
        ("purchases", "delivered_at BIGINT"), ("transactions", "reversed INTEGER NOT NULL DEFAULT 0"),
    ]
    for table, col in cols:
        try:
            with db() as d:
                d.q(f"ALTER TABLE {table} ADD COLUMN {col}")
        except Exception:
            pass


# ───────────────────────── тексты уведомлений ─────────────────────────
def coins_word(lang, n):
    if lang == "uz":
        return "koin"
    n = abs(n) % 100
    m = n % 10
    return "коинов" if 10 < n < 20 else "коина" if 1 < m < 5 else "коин" if m == 1 else "коинов"


NT = {
    "ru": {
        "coins_in": ("Учитель начислил коины", "+{n} {w}{note}. Баланс: {bal}"),
        "coins_out": ("Списание коинов", "−{n} {w}{note}. Баланс: {bal}"),
        "undo": ("Операция отменена", "Учитель отменил операцию: {signed} {w}. Баланс: {bal}"),
        "delivered": ("Вещь выдана", "«{item}» выдана. Пользуйся с удовольствием!"),
        "purchase_t": ("Новая покупка", "{who} купил(а) «{item}» за {n} {w}"),
        "refund_t": ("Возврат покупки", "{who} вернул(а) «{item}» (+{n} {w})"),
        "soldout_t": ("Вещь закончилась", "«{item}» больше нет в наличии"),
        "welcome": ("Добро пожаловать!", "Ты в Engzone Coins, {name}. Копи коины и меняй их на вещи."),
        "announce": ("Объявление", "{text}"),
        "invite": ("Engzone Coins", "Привет, {name}! Учитель добавил тебя в Engzone Coins — копи коины и меняй их на вещи."),
    },
    "uz": {
        "coins_in": ("O'qituvchi koin qo'shdi", "+{n} {w}{note}. Balans: {bal}"),
        "coins_out": ("Koinlar yechildi", "−{n} {w}{note}. Balans: {bal}"),
        "undo": ("Amal bekor qilindi", "O'qituvchi amalni bekor qildi: {signed} {w}. Balans: {bal}"),
        "delivered": ("Buyum topshirildi", "«{item}» topshirildi. Foydalanib yuring!"),
        "purchase_t": ("Yangi xarid", "{who} «{item}»ni {n} {w}ga sotib oldi"),
        "refund_t": ("Xarid qaytarildi", "{who} «{item}»ni qaytardi (+{n} {w})"),
        "soldout_t": ("Buyum tugadi", "«{item}» omborda qolmadi"),
        "welcome": ("Xush kelibsiz!", "Engzone Coins'ga xush kelibsiz, {name}. Koin to'plang va buyumlarga almashtiring."),
        "announce": ("E'lon", "{text}"),
        "invite": ("Engzone Coins", "Salom, {name}! O'qituvchi sizni Engzone Coins'ga qo'shdi — koin to'plang va buyumlarga almashtiring."),
    },
}


def notify(d: DB, uid: int, key: str, kind: str = "info", **p):
    u = d.one("SELECT lang,notify_bot FROM users WHERE id=?", (uid,)) or {"lang": "ru", "notify_bot": 1}
    lang = u["lang"] if u["lang"] in NT else "ru"
    title, body = NT[lang][key]
    if "n" in p:
        p.setdefault("w", coins_word(lang, p["n"]))
    if "note" in p:
        p["note"] = f" · {p['note']}" if p["note"] else ""
    body = body.format(**p)
    d.q("INSERT INTO notifications(user_id,kind,title,body,created_at) VALUES(?,?,?,?,?)", (uid, kind, title, body, now()))
    if uid > 0 and u["notify_bot"]:
        d.outbox.append((uid, f"{title}\n{body}"))


def notify_teachers(d: DB, key: str, **p):
    for tid in TEACHER_IDS:
        notify(d, tid, key, "teacher", **p)


# ───────────────────────── telegram ─────────────────────────
def tg(method: str, payload: dict):
    req = urllib.request.Request(
        f"https://api.telegram.org/bot{BOT_TOKEN}/{method}",
        data=json.dumps(payload).encode(), headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.loads(r.read())


def open_button():
    if not WEBAPP_URL:
        return None
    return {"inline_keyboard": [[{"text": "Engzone Coins", "web_app": {"url": WEBAPP_URL}}]]}


def send_safe(chat_id: int, text: str) -> bool:
    if not BOT_TOKEN:
        return False
    try:
        payload = {"chat_id": chat_id, "text": text}
        kb = open_button()
        if kb:
            payload["reply_markup"] = kb
        tg("sendMessage", payload)
        return True
    except Exception:
        return False


def send_document(chat_id: int, filename: str, data: bytes, caption: str = "") -> bool:
    if not BOT_TOKEN:
        return False
    try:
        b = uuid.uuid4().hex
        parts = [f'--{b}\r\nContent-Disposition: form-data; name="chat_id"\r\n\r\n{chat_id}\r\n'.encode(),
                 f'--{b}\r\nContent-Disposition: form-data; name="caption"\r\n\r\n{caption}\r\n'.encode(),
                 f'--{b}\r\nContent-Disposition: form-data; name="document"; filename="{filename}"\r\n'
                 f'Content-Type: text/csv\r\n\r\n'.encode(), data, f"\r\n--{b}--\r\n".encode()]
        req = urllib.request.Request(f"https://api.telegram.org/bot{BOT_TOKEN}/sendDocument", data=b"".join(parts),
                                     headers={"Content-Type": f"multipart/form-data; boundary={b}"})
        urllib.request.urlopen(req, timeout=20).read()
        return True
    except Exception:
        return False


def bot_link(start: str = "") -> str:
    if not BOT_USERNAME:
        return ""
    return f"https://t.me/{BOT_USERNAME}" + (f"?start={start}" if start else "")


def validate_init_data(init_data: str):
    if not BOT_TOKEN or not init_data:
        return None
    parsed = dict(urllib.parse.parse_qsl(init_data, keep_blank_values=True))
    given = parsed.pop("hash", None)
    if not given:
        return None
    check = "\n".join(f"{k}={v}" for k, v in sorted(parsed.items()))
    secret = hmac.new(b"WebAppData", BOT_TOKEN.encode(), hashlib.sha256).digest()
    calc = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(calc, given):
        return None
    try:
        if time.time() - int(parsed.get("auth_date", "0")) > 3 * 86400:
            return None
        return json.loads(parsed["user"]), parsed.get("start_param", "")
    except Exception:
        return None


# ───────────────────────── пользователи ─────────────────────────
def uname(u: dict) -> str:
    return ((u.get("display_name") or "").strip()
            or f'{u.get("first_name") or ""} {u.get("last_name") or ""}'.strip()
            or u.get("username") or f'ID {u["id"]}')


def short(u: dict) -> str:
    parts = uname(u).split()
    return parts[0] + (f" {parts[1][0]}." if len(parts) > 1 else "") if parts else ""


def public_user(u: dict) -> dict:
    return {"id": u["id"], "name": uname(u), "short": short(u), "username": u.get("username") or "",
            "photo_url": u.get("photo_url") or "", "gender": u.get("gender") or "", "balance": u.get("balance", 0),
            "claimed": bool(u.get("claimed", 1))}


def merge_placeholder(d: DB, ph: dict, real_id: int):
    """Ученик, добавленный учителем вручную, зашёл по приглашению — сливаем записи."""
    if ph["id"] == real_id or real_id in TEACHER_IDS:
        return
    for tbl in ("purchases", "transactions", "notifications"):
        d.q(f"UPDATE {tbl} SET user_id=? WHERE user_id=?", (real_id, ph["id"]))
    d.q("UPDATE users SET balance=balance+?, display_name=?, claimed=1, onboarded=1, "
        "gender=CASE WHEN gender='' THEN ? ELSE gender END WHERE id=?",
        (ph["balance"], ph.get("display_name") or "", ph.get("gender") or "", real_id))
    d.q("DELETE FROM users WHERE id=?", (ph["id"],))
    notify(d, real_id, "welcome", "info", name=ph.get("display_name") or "")


def auth(x_init_data: str = Header(default=""), x_dev_user: str = Header(default="")) -> dict:
    tg_user, start_param = None, ""
    if x_init_data:
        res = validate_init_data(x_init_data)
        if res:
            tg_user, start_param = res
    elif DEV_MODE and x_dev_user:
        uid, _, name = x_dev_user.partition(":")
        tg_user = {"id": int(uid), "first_name": urllib.parse.unquote(name) or f"User {uid}", "allows_write_to_pm": True}
    if not tg_user:
        err(401, "unauth")
    uid = int(tg_user["id"])
    lang = "uz" if str(tg_user.get("language_code", "")).startswith("uz") else "ru"
    with db() as d:
        d.q(
            """INSERT INTO users(id,first_name,last_name,username,photo_url,created_at,lang,can_pm) VALUES(?,?,?,?,?,?,?,?)
               ON CONFLICT(id) DO UPDATE SET first_name=excluded.first_name, last_name=excluded.last_name,
               username=excluded.username, photo_url=excluded.photo_url,
               can_pm=CASE WHEN excluded.can_pm=1 THEN 1 ELSE users.can_pm END""",
            (uid, tg_user.get("first_name") or "", tg_user.get("last_name") or "", tg_user.get("username") or "",
             tg_user.get("photo_url") or "", now(), lang, 1 if tg_user.get("allows_write_to_pm") else 0))
        if uid not in TEACHER_IDS:
            ph = None
            if start_param.startswith("inv_"):
                ph = d.one("SELECT * FROM users WHERE invite_code=? AND claimed=0", (start_param[4:],))
            if not ph and tg_user.get("username"):
                ph = d.one("SELECT * FROM users WHERE claimed=0 AND id<0 AND lower(username)=lower(?)", (tg_user["username"],))
            if ph:
                merge_placeholder(d, ph, uid)
        row = d.one("SELECT * FROM users WHERE id=?", (uid,))
    row["is_teacher"] = uid in TEACHER_IDS
    return row


def teacher_only(user: dict = Depends(auth)) -> dict:
    if not user["is_teacher"]:
        err(403, "forbidden")
    return user


# ───────────────────────── модели ─────────────────────────
class ItemIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=60)
    price: int = Field(..., ge=1, le=1_000_000)
    stock: Optional[int] = Field(default=None, ge=0, le=100_000)
    photo: Optional[str] = None  # data:image/jpeg;base64,...
    remove_photo: bool = False


class PurchaseIn(BaseModel):
    item_id: int


class RefundIn(BaseModel):
    purchase_id: int


class CoinsIn(BaseModel):
    user_id: int
    amount: int = Field(..., ge=-100_000, le=100_000)
    note: str = Field(default="", max_length=80)


class CoinsAllIn(BaseModel):
    amount: int = Field(..., ge=1, le=100_000)
    note: str = Field(default="", max_length=80)


class UndoIn(BaseModel):
    user_id: int


class StudentIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=60)
    gender: str = Field(default="", pattern="^(m|f|)$")
    username: str = Field(default="", max_length=40)
    telegram_id: Optional[int] = None


class StudentEdit(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=60)
    gender: Optional[str] = Field(default=None, pattern="^(m|f|)$")


class ProfileIn(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=60)
    lang: Optional[str] = Field(default=None, pattern="^(ru|uz)$")
    gender: Optional[str] = Field(default=None, pattern="^(m|f|)$")
    notify_bot: Optional[bool] = None


class WishIn(BaseModel):
    item_id: int


class AnnounceIn(BaseModel):
    text: str = Field(..., min_length=1, max_length=500)


class DeliverIn(BaseModel):
    delivered: bool = True


# ───────────────────────── приложение ─────────────────────────
def keepalive():
    """Бесплатный Render засыпает через 15 минут без трафика — пингуем сами себя."""
    while True:
        time.sleep(240)
        try:
            urllib.request.urlopen(f"{WEBAPP_URL}/health", timeout=15).read()
        except Exception:
            pass


@asynccontextmanager
async def lifespan(app: FastAPI):
    global BOT_USERNAME
    init_db()
    if BOT_TOKEN:
        try:
            if not BOT_USERNAME:
                BOT_USERNAME = tg("getMe", {})["result"]["username"]
            if WEBAPP_URL:
                tg("setWebhook", {"url": f"{WEBAPP_URL}/webhook/{WEBHOOK_SECRET}", "allowed_updates": ["message"]})
                tg("setChatMenuButton", {"menu_button": {"type": "web_app", "text": "Engzone Coins",
                                                          "web_app": {"url": WEBAPP_URL}}})
        except Exception as e:
            print("telegram setup failed:", e)
    if WEBAPP_URL.startswith("http"):
        threading.Thread(target=keepalive, daemon=True).start()
    yield


app = FastAPI(title="Engzone Coins", lifespan=lifespan)


@app.get("/health")
def health():
    return {"ok": True}


@app.post("/webhook/{secret}")
def webhook(secret: str, update: dict = Body(...)):
    if not BOT_TOKEN or not hmac.compare_digest(secret, WEBHOOK_SECRET):
        raise HTTPException(404)
    msg = update.get("message") or {}
    text = (msg.get("text") or "").strip()
    if text.startswith("/start") and msg.get("from"):
        frm = msg["from"]
        arg = text.partition(" ")[2].strip()
        with db() as d:
            d.q("""INSERT INTO users(id,first_name,last_name,username,photo_url,created_at,lang,can_pm) VALUES(?,?,?,?,?,?,?,1)
                   ON CONFLICT(id) DO UPDATE SET can_pm=1""",
                (frm["id"], frm.get("first_name") or "", frm.get("last_name") or "", frm.get("username") or "", "", now(),
                 "uz" if str(frm.get("language_code", "")).startswith("uz") else "ru"))
            if arg.startswith("inv_") and frm["id"] not in TEACHER_IDS:
                ph = d.one("SELECT * FROM users WHERE invite_code=? AND claimed=0", (arg[4:],))
                if ph:
                    merge_placeholder(d, ph, frm["id"])
        reply = ("Engzone Academy: коины, магазин и история покупок — в одном месте.\n"
                 "Engzone Academy: koinlar, do'kon va xaridlar tarixi — bir joyda.")
        send_safe(msg["chat"]["id"], reply)
    return {"ok": True}


# ── профиль / уведомления ──
@app.get("/api/me")
def me(user: dict = Depends(auth)):
    with db() as d:
        unread = d.one("SELECT COUNT(*) AS c FROM notifications WHERE user_id=? AND read_at IS NULL", (user["id"],))["c"]
    return {**public_user(user), "is_teacher": user["is_teacher"], "now": now(), "refund_window": REFUND_WINDOW,
            "onboarded": bool(user["is_teacher"] or user.get("onboarded")), "lang": user["lang"], "notify_bot": bool(user["notify_bot"]), "unread": unread,
            "bot_link": bot_link(), "bot_username": BOT_USERNAME}


@app.post("/api/profile")
def profile(body: ProfileIn, user: dict = Depends(auth)):
    with db() as d:
        if body.lang is not None:
            d.q("UPDATE users SET lang=? WHERE id=?", (body.lang, user["id"]))
        if body.gender is not None:
            d.q("UPDATE users SET gender=? WHERE id=?", (body.gender, user["id"]))
        if body.name is not None:
            nm = " ".join(body.name.split())
            if len(nm) < 2:
                err(400, "bad_name")
            d.q("UPDATE users SET display_name=?, onboarded=1 WHERE id=?", (nm, user["id"]))
        if body.notify_bot is not None:
            d.q("UPDATE users SET notify_bot=? WHERE id=?", (1 if body.notify_bot else 0, user["id"]))
    return {"ok": True}


@app.get("/api/notifications")
def notifications(user: dict = Depends(auth)):
    with db() as d:
        rows = d.all("SELECT id,kind,title,body,created_at,read_at FROM notifications WHERE user_id=? "
                     "ORDER BY created_at DESC, id DESC LIMIT 60", (user["id"],))
    return rows


@app.post("/api/notifications/read")
def notifications_read(user: dict = Depends(auth)):
    with db() as d:
        d.q("UPDATE notifications SET read_at=? WHERE user_id=? AND read_at IS NULL", (now(), user["id"]))
    return {"ok": True}


@app.post("/api/announce")
def announce(body: AnnounceIn, user: dict = Depends(teacher_only)):
    with db() as d:
        ids = [r["id"] for r in d.all(f"SELECT id FROM users WHERE archived=0 AND id NOT IN ({T_IN})")]
        for uid in ids:
            notify(d, uid, "announce", "announce", text=body.text.strip())
    return {"ok": True, "count": len(ids)}


# ── магазин ──
def clean_photo(photo: str) -> str:
    if not photo.startswith("data:image/jpeg;base64,") or len(photo) > 450_000:
        err(400, "bad_photo")
    raw = photo.split(",", 1)[1]
    try:
        if not base64.b64decode(raw)[:2] == b"\xff\xd8":
            err(400, "bad_photo")
    except Exception:
        err(400, "bad_photo")
    return raw


@app.get("/api/items")
def items(user: dict = Depends(auth)):
    with db() as d:
        rows = d.all("""SELECT i.id,i.name,i.price,i.stock,i.photo_v,
                               CASE WHEN i.photo IS NULL THEN 0 ELSE 1 END AS has_photo,
                               EXISTS(SELECT 1 FROM wishlist w WHERE w.item_id=i.id AND w.user_id=?) AS wished
                        FROM items i WHERE i.active=1 ORDER BY i.price ASC, i.id ASC""", (user["id"],))
    for r in rows:
        r["has_photo"], r["wished"] = bool(r["has_photo"]), bool(r["wished"])
    return rows


@app.get("/photo/{item_id}")
def photo(item_id: int):
    with db() as d:
        r = d.one("SELECT photo FROM items WHERE id=?", (item_id,))
    if not r or not r["photo"]:
        raise HTTPException(404)
    return Response(base64.b64decode(r["photo"]), media_type="image/jpeg",
                    headers={"Cache-Control": "public, max-age=604800"})


@app.post("/api/items")
def add_item(body: ItemIn, user: dict = Depends(teacher_only)):
    ph = clean_photo(body.photo) if body.photo else None
    with db() as d:
        row = d.one("INSERT INTO items(name,price,stock,photo,photo_v,created_at) VALUES(?,?,?,?,?,?) RETURNING id",
                    (body.name.strip(), body.price, body.stock, ph, now() if ph else 0, now()))
    return {"ok": True, "id": row["id"]}


@app.put("/api/items/{item_id}")
def edit_item(item_id: int, body: ItemIn, user: dict = Depends(teacher_only)):
    with db() as d:
        if not d.one("SELECT id FROM items WHERE id=? AND active=1", (item_id,)):
            err(404, "item_gone")
        d.q("UPDATE items SET name=?, price=?, stock=? WHERE id=?", (body.name.strip(), body.price, body.stock, item_id))
        if body.photo:
            d.q("UPDATE items SET photo=?, photo_v=? WHERE id=?", (clean_photo(body.photo), now(), item_id))
        elif body.remove_photo:
            d.q("UPDATE items SET photo=NULL, photo_v=0 WHERE id=?", (item_id,))
    return {"ok": True}


@app.delete("/api/items/{item_id}")
def delete_item(item_id: int, user: dict = Depends(teacher_only)):
    with db() as d:
        d.q("UPDATE items SET active=0 WHERE id=?", (item_id,))
    return {"ok": True}


@app.post("/api/wish")
def wish(body: WishIn, user: dict = Depends(auth)):
    with db() as d:
        if d.one("SELECT 1 AS x FROM wishlist WHERE user_id=? AND item_id=?", (user["id"], body.item_id)):
            d.q("DELETE FROM wishlist WHERE user_id=? AND item_id=?", (user["id"], body.item_id))
            on = False
        else:
            d.q("INSERT INTO wishlist(user_id,item_id) VALUES(?,?) ON CONFLICT DO NOTHING", (user["id"], body.item_id))
            on = True
    return {"ok": True, "wished": on}


# ── покупки ──
@app.post("/api/purchase")
def purchase(body: PurchaseIn, user: dict = Depends(auth)):
    if user["is_teacher"]:
        err(400, "teacher_no_buy")
    t = now()
    with db() as d:
        item = d.one("SELECT id,name,price,stock FROM items WHERE id=? AND active=1", (body.item_id,))
        if not item:
            err(404, "item_gone")
        if item["stock"] is not None:
            if d.q("UPDATE items SET stock=stock-1 WHERE id=? AND stock>0", (item["id"],)).rowcount != 1:
                err(400, "sold_out")
        if d.q("UPDATE users SET balance=balance-? WHERE id=? AND balance>=?",
               (item["price"], user["id"], item["price"])).rowcount != 1:
            err(400, "not_enough")
        pid = d.one("INSERT INTO purchases(user_id,item_id,item_name,price,created_at) VALUES(?,?,?,?,?) RETURNING id",
                    (user["id"], item["id"], item["name"], item["price"], t))["id"]
        d.q("INSERT INTO transactions(user_id,amount,kind,note,created_at) VALUES(?,?,?,?,?)",
            (user["id"], -item["price"], "purchase", item["name"], t))
        balance = d.one("SELECT balance FROM users WHERE id=?", (user["id"],))["balance"]
        notify_teachers(d, "purchase_t", who=uname(user), item=item["name"], n=item["price"])
        if item["stock"] == 1:
            notify_teachers(d, "soldout_t", item=item["name"])
    return {"ok": True, "purchase_id": pid, "balance": balance}


@app.post("/api/refund")
def refund(body: RefundIn, user: dict = Depends(auth)):
    t = now()
    with db() as d:
        if d.q("UPDATE purchases SET refunded_at=? WHERE id=? AND user_id=? AND refunded_at IS NULL AND created_at>=?",
               (t, body.purchase_id, user["id"], t - REFUND_WINDOW)).rowcount != 1:
            p = d.one("SELECT * FROM purchases WHERE id=? AND user_id=?", (body.purchase_id, user["id"]))
            if not p:
                err(404, "purchase_not_found")
            if p["refunded_at"]:
                err(400, "already_refunded")
            err(400, "refund_expired")
        p = d.one("SELECT * FROM purchases WHERE id=?", (body.purchase_id,))
        d.q("UPDATE users SET balance=balance+? WHERE id=?", (p["price"], user["id"]))
        d.q("UPDATE items SET stock=stock+1 WHERE id=? AND stock IS NOT NULL", (p["item_id"],))
        d.q("INSERT INTO transactions(user_id,amount,kind,note,created_at) VALUES(?,?,?,?,?)",
            (user["id"], p["price"], "refund", p["item_name"], t))
        balance = d.one("SELECT balance FROM users WHERE id=?", (user["id"],))["balance"]
        notify_teachers(d, "refund_t", who=uname(user), item=p["item_name"], n=p["price"])
    return {"ok": True, "balance": balance}


@app.get("/api/history")
def history(user: dict = Depends(auth)):
    t = now()
    with db() as d:
        ps = d.all("SELECT * FROM purchases WHERE user_id=? ORDER BY created_at DESC, id DESC LIMIT 200", (user["id"],))
        tx = d.all("SELECT id,amount,kind,note,created_at FROM transactions WHERE user_id=? "
                   "ORDER BY created_at DESC, id DESC LIMIT 200", (user["id"],))
    for p in ps:
        p["refund_until"] = p["created_at"] + REFUND_WINDOW
        p["refundable"] = p["refunded_at"] is None and t < p["refund_until"]
    return {"now": t, "purchases": ps, "transactions": tx}


# ── кошелёк и рейтинг ──
SCORE_SQL = ("COALESCE(SUM(CASE WHEN t.kind='grant' THEN t.amount "
             "WHEN t.kind='undo' AND t.amount<0 THEN t.amount ELSE 0 END),0)")


def leaderboard_rows(d: DB, since: int):
    rows = d.all(f"""SELECT u.id,u.first_name,u.last_name,u.display_name,u.username,u.photo_url,u.gender,u.balance,
                            {SCORE_SQL} AS score
                     FROM users u LEFT JOIN transactions t ON t.user_id=u.id AND t.created_at>=?
                     WHERE u.archived=0 AND u.id NOT IN ({T_IN})
                     GROUP BY u.id ORDER BY score DESC, u.id ASC""", (since,))
    return [{**public_user(r), "score": r["score"]} for r in rows]


@app.get("/api/leaderboard")
def leaderboard(period: str = Query(default="week"), user: dict = Depends(auth)):
    since = {"week": now() - 7 * 86400, "month": now() - 30 * 86400}.get(period, 0)
    with db() as d:
        rows = leaderboard_rows(d, since)
    place = next((i + 1 for i, r in enumerate(rows) if r["id"] == user["id"]), None)
    for r in rows:
        if not user["is_teacher"]:
            r["name"] = r["short"]
            r["username"] = ""
    return {"rows": rows[:30], "me": place, "total": len(rows), "my_score": next((r["score"] for r in rows if r["id"] == user["id"]), 0)}


@app.get("/api/wallet")
def wallet(user: dict = Depends(auth)):
    t = now()
    with db() as d:
        s = d.one(f"""SELECT {SCORE_SQL} AS earned,
                  COALESCE(SUM(CASE WHEN t.kind IN ('purchase','refund') THEN -t.amount ELSE 0 END),0) AS spent,
                  COALESCE(SUM(CASE WHEN t.created_at>=? THEN (CASE WHEN t.kind='grant' THEN t.amount
                       WHEN t.kind='undo' AND t.amount<0 THEN t.amount ELSE 0 END) ELSE 0 END),0) AS week
                  FROM transactions t WHERE t.user_id=?""", (t - 7 * 86400, user["id"]))
        buys = d.one("SELECT COUNT(*) AS c FROM purchases WHERE user_id=? AND refunded_at IS NULL", (user["id"],))["c"]
        wl = d.one("SELECT COUNT(*) AS c FROM wishlist WHERE user_id=?", (user["id"],))["c"]
        rows = leaderboard_rows(d, 0)
        recent = d.all("SELECT id,amount,kind,note,created_at FROM transactions WHERE user_id=? "
                       "ORDER BY created_at DESC, id DESC LIMIT 5", (user["id"],))
    rank = next((i + 1 for i, r in enumerate(rows) if r["id"] == user["id"]), None)
    return {"balance": user["balance"], "earned": s["earned"], "spent": s["spent"], "week": s["week"], "purchases": buys,
            "wishlist": wl, "rank": rank, "total": len(rows), "recent": recent}


# ── учитель: ученики ──
def invite_for(st: dict) -> str:
    return bot_link("inv_" + st["invite_code"]) if st.get("invite_code") and not st.get("claimed", 1) else bot_link()


@app.get("/api/students")
def students(user: dict = Depends(teacher_only)):
    with db() as d:
        rows = d.all(f"SELECT * FROM users WHERE archived=0 AND id NOT IN ({T_IN}) ORDER BY balance DESC")
    out = []
    for r in rows:
        p = public_user(r)
        p["invite_link"] = invite_for(r)
        out.append(p)
    out.sort(key=lambda r: r["name"].lower())
    return {"students": out, "total_coins": sum(r["balance"] for r in out)}


@app.post("/api/students")
def add_student(body: StudentIn, user: dict = Depends(teacher_only)):
    name, uname_ = body.name.strip(), body.username.strip().lstrip("@")
    sent = False
    with db() as d:
        if body.telegram_id:
            if d.one("SELECT 1 AS x FROM users WHERE id=?", (body.telegram_id,)):
                err(400, "student_exists")
            d.q("INSERT INTO users(id,first_name,display_name,gender,username,claimed,created_at) VALUES(?,?,?,?,?,1,?)",
                (body.telegram_id, name, name, body.gender, uname_, now()))
            sid, code = body.telegram_id, ""
        else:
            code = secrets.token_urlsafe(6)
            sid = d.one("SELECT COALESCE(MIN(id),0) AS m FROM users")["m"]
            sid = min(sid, 0) - 1
            d.q("INSERT INTO users(id,first_name,display_name,gender,username,invite_code,claimed,created_at) VALUES(?,?,?,?,?,?,0,?)",
                (sid, name, name, body.gender, uname_, code, now()))
        st = d.one("SELECT * FROM users WHERE id=?", (sid,))
    link = invite_for(st)
    if body.telegram_id:  # бот может написать первым только тем, кто уже запускал бота
        sent = send_safe(body.telegram_id, NT["ru"]["invite"][1].format(name=name) + (f"\n{link}" if link else ""))
    return {"ok": True, "student": {**public_user(st), "invite_link": link}, "sent": sent}


@app.put("/api/students/{sid}")
def edit_student(sid: int, body: StudentEdit, user: dict = Depends(teacher_only)):
    with db() as d:
        if not d.one("SELECT id FROM users WHERE id=?", (sid,)):
            err(404, "student_not_found")
        if body.name is not None:
            d.q("UPDATE users SET display_name=? WHERE id=?", (body.name.strip(), sid))
        if body.gender is not None:
            d.q("UPDATE users SET gender=? WHERE id=?", (body.gender, sid))
    return {"ok": True}


@app.delete("/api/students/{sid}")
def archive_student(sid: int, user: dict = Depends(teacher_only)):
    with db() as d:
        d.q("UPDATE users SET archived=1 WHERE id=?", (sid,))
    return {"ok": True}


@app.post("/api/students/{sid}/invite")
def resend_invite(sid: int, user: dict = Depends(teacher_only)):
    with db() as d:
        st = d.one("SELECT * FROM users WHERE id=?", (sid,))
    if not st:
        err(404, "student_not_found")
    link = invite_for(st)
    sent = sid > 0 and send_safe(sid, NT[st["lang"] if st["lang"] in NT else "ru"]["invite"][1].format(name=uname(st)) + (f"\n{link}" if link else ""))
    return {"ok": True, "link": link, "sent": bool(sent)}


@app.get("/api/students/{uid}/transactions")
def student_tx(uid: int, user: dict = Depends(teacher_only)):
    with db() as d:
        rows = d.all("SELECT id,amount,kind,note,created_at,reversed FROM transactions WHERE user_id=? "
                     "ORDER BY created_at DESC, id DESC LIMIT 30", (uid,))
    return rows


# ── учитель: коины ──
@app.post("/api/coins")
def coins(body: CoinsIn, user: dict = Depends(teacher_only)):
    if body.amount == 0:
        err(400, "no_amount")
    if body.user_id in TEACHER_IDS:
        err(400, "teacher_target")
    t = now()
    with db() as d:
        target = d.one("SELECT * FROM users WHERE id=?", (body.user_id,))
        if not target:
            err(404, "student_not_found")
        if d.q("UPDATE users SET balance=balance+? WHERE id=? AND balance+?>=0",
               (body.amount, body.user_id, body.amount)).rowcount != 1:
            err(400, "remove_too_much", n=target["balance"])
        d.q("INSERT INTO transactions(user_id,amount,kind,note,by_id,created_at) VALUES(?,?,?,?,?,?)",
            (body.user_id, body.amount, "grant" if body.amount > 0 else "remove", body.note.strip(), user["id"], t))
        balance = d.one("SELECT balance FROM users WHERE id=?", (body.user_id,))["balance"]
        notify(d, body.user_id, "coins_in" if body.amount > 0 else "coins_out", "coins",
               n=abs(body.amount), note=body.note.strip(), bal=balance)
    return {"ok": True, "balance": balance}


@app.post("/api/coins/all")
def coins_all(body: CoinsAllIn, user: dict = Depends(teacher_only)):
    t = now()
    with db() as d:
        ids = [r["id"] for r in d.all(f"SELECT id FROM users WHERE archived=0 AND id NOT IN ({T_IN})")]
        for uid in ids:
            d.q("UPDATE users SET balance=balance+? WHERE id=?", (body.amount, uid))
            d.q("INSERT INTO transactions(user_id,amount,kind,note,by_id,created_at) VALUES(?,?,?,?,?,?)",
                (uid, body.amount, "grant", body.note.strip(), user["id"], t))
            bal = d.one("SELECT balance FROM users WHERE id=?", (uid,))["balance"]
            notify(d, uid, "coins_in", "coins", n=body.amount, note=body.note.strip(), bal=bal)
    return {"ok": True, "count": len(ids)}


@app.post("/api/coins/undo")
def coins_undo(body: UndoIn, user: dict = Depends(teacher_only)):
    with db() as d:
        last = d.one("SELECT * FROM transactions WHERE user_id=? AND kind IN ('grant','remove') AND reversed=0 "
                     "ORDER BY created_at DESC, id DESC LIMIT 1", (body.user_id,))
        if not last:
            err(400, "nothing_to_undo")
        delta = -last["amount"]
        if d.q("UPDATE users SET balance=balance+? WHERE id=? AND balance+?>=0", (delta, body.user_id, delta)).rowcount != 1:
            cur = d.one("SELECT balance FROM users WHERE id=?", (body.user_id,))
            err(400, "undo_too_much", n=cur["balance"] if cur else 0)
        d.q("UPDATE transactions SET reversed=1 WHERE id=?", (last["id"],))
        d.q("INSERT INTO transactions(user_id,amount,kind,note,by_id,created_at) VALUES(?,?,?,?,?,?)",
            (body.user_id, delta, "undo", last["note"] or "", user["id"], now()))
        balance = d.one("SELECT balance FROM users WHERE id=?", (body.user_id,))["balance"]
        notify(d, body.user_id, "undo", "coins", signed=("+" if delta > 0 else "−") + str(abs(delta)), n=abs(delta), bal=balance)
    return {"ok": True, "balance": balance, "delta": delta}


# ── учитель: заказы / статистика / экспорт ──
@app.get("/api/orders")
def orders(user: dict = Depends(teacher_only)):
    t = now()
    with db() as d:
        rows = d.all("""SELECT p.id,p.item_name,p.price,p.created_at,p.refunded_at,p.delivered_at,
                               u.id AS user_id,u.first_name,u.last_name,u.display_name,u.username,u.gender,u.photo_url
                        FROM purchases p JOIN users u ON u.id=p.user_id
                        ORDER BY p.created_at DESC, p.id DESC LIMIT 300""")
    out = []
    for r in rows:
        who = public_user({**r, "id": r["user_id"]})
        out.append({"id": r["id"], "item_name": r["item_name"], "price": r["price"], "created_at": r["created_at"],
                    "refunded_at": r["refunded_at"], "delivered_at": r["delivered_at"], "student": who["name"],
                    "gender": who["gender"], "photo_url": who["photo_url"], "student_id": who["id"],
                    "refundable": r["refunded_at"] is None and t < r["created_at"] + REFUND_WINDOW})
    return {"now": t, "orders": out}


@app.post("/api/orders/{pid}/deliver")
def deliver(pid: int, body: DeliverIn, user: dict = Depends(teacher_only)):
    with db() as d:
        p = d.one("SELECT * FROM purchases WHERE id=?", (pid,))
        if not p:
            err(404, "purchase_not_found")
        if p["refunded_at"]:
            err(400, "already_refunded")
        d.q("UPDATE purchases SET delivered_at=? WHERE id=?", (now() if body.delivered else None, pid))
        if body.delivered and not p["delivered_at"]:
            notify(d, p["user_id"], "delivered", "delivered", item=p["item_name"])
    return {"ok": True}


@app.get("/api/stats")
def stats(user: dict = Depends(teacher_only)):
    t = now()
    day0 = (t + TZ_OFFSET) // 86400 - 13
    with db() as d:
        tx = d.all("SELECT amount,kind,created_at FROM transactions WHERE created_at>=?", (t - 15 * 86400,))
        pc = d.one("SELECT COUNT(*) AS c FROM purchases WHERE created_at>=? AND refunded_at IS NULL", (t - 7 * 86400,))["c"]
        top = d.all("SELECT item_name AS name, COUNT(*) AS c FROM purchases WHERE refunded_at IS NULL "
                    "GROUP BY item_name ORDER BY c DESC, item_name ASC LIMIT 5")
        pending = d.one("SELECT COUNT(*) AS c FROM purchases WHERE refunded_at IS NULL AND delivered_at IS NULL")["c"]
        circ = d.one(f"SELECT COALESCE(SUM(balance),0) AS s, COUNT(*) AS n FROM users WHERE archived=0 AND id NOT IN ({T_IN})")
    series = [{"day": day0 + i, "granted": 0, "spent": 0} for i in range(14)]
    g7 = s7 = 0
    for x in tx:
        i = (x["created_at"] + TZ_OFFSET) // 86400 - day0
        if x["kind"] == "grant" and x["amount"] > 0:
            if 0 <= i < 14:
                series[i]["granted"] += x["amount"]
            if x["created_at"] >= t - 7 * 86400:
                g7 += x["amount"]
        if x["kind"] == "purchase":
            if 0 <= i < 14:
                series[i]["spent"] += -x["amount"]
            if x["created_at"] >= t - 7 * 86400:
                s7 += -x["amount"]
    return {"series": series, "granted7": g7, "spent7": s7, "purchases7": pc, "top_items": top, "pending": pending,
            "circulation": circ["s"], "students": circ["n"], "tz": TZ_OFFSET}


def build_csv(kind: str) -> bytes:
    buf = io.StringIO()
    w = csv.writer(buf)
    with db() as d:
        if kind == "orders":
            w.writerow(["Дата", "Ученик", "Вещь", "Цена", "Возвращено", "Выдано"])
            for r in d.all("""SELECT p.created_at,p.item_name,p.price,p.refunded_at,p.delivered_at,u.first_name,u.last_name,u.display_name,u.username,u.id
                              FROM purchases p JOIN users u ON u.id=p.user_id ORDER BY p.created_at DESC"""):
                f = lambda ts: time.strftime("%Y-%m-%d %H:%M", time.gmtime(ts + TZ_OFFSET)) if ts else ""
                w.writerow([f(r["created_at"]), uname(r), r["item_name"], r["price"], f(r["refunded_at"]), f(r["delivered_at"])])
        else:
            w.writerow(["Дата", "Ученик", "Операция", "Коины", "Комментарий"])
            names = {"grant": "Начисление", "remove": "Списание", "purchase": "Покупка", "refund": "Возврат", "undo": "Отмена"}
            for r in d.all("""SELECT t.created_at,t.kind,t.amount,t.note,u.first_name,u.last_name,u.display_name,u.username,u.id
                              FROM transactions t JOIN users u ON u.id=t.user_id ORDER BY t.created_at DESC"""):
                w.writerow([time.strftime("%Y-%m-%d %H:%M", time.gmtime(r["created_at"] + TZ_OFFSET)), uname(r),
                            names.get(r["kind"], r["kind"]), r["amount"], r["note"] or ""])
    return ("\ufeff" + buf.getvalue()).encode("utf-8")


def sign(uid: int, exp: int) -> str:
    return hmac.new(SIGN_KEY, f"{uid}.{exp}".encode(), hashlib.sha256).hexdigest()[:24]


@app.post("/api/export")
def export(kind: str = Query(default="ops"), user: dict = Depends(teacher_only)):
    kind = "orders" if kind == "orders" else "ops"
    data = build_csv(kind)
    fname = f"engzone-{kind}-{time.strftime('%Y%m%d', time.gmtime(now() + TZ_OFFSET))}.csv"
    sent = send_document(user["id"], fname, data, "Engzone Coins")
    exp = now() + 600
    link = f"{WEBAPP_URL}/export/{kind}/{user['id']}.{exp}.{sign(user['id'], exp)}" if WEBAPP_URL else ""
    return {"ok": True, "sent": sent, "link": link}


@app.get("/export/{kind}/{token}")
def export_dl(kind: str, token: str):
    try:
        uid, exp, sig = token.split(".")
        ok = int(exp) > now() and hmac.compare_digest(sig, sign(int(uid), int(exp))) and int(uid) in TEACHER_IDS
    except Exception:
        ok = False
    if not ok:
        raise HTTPException(403)
    k = "orders" if kind == "orders" else "ops"
    return Response(build_csv(k), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="engzone-{k}.csv"'})


# ── фронтенд ──
app.mount("/static", StaticFiles(directory=BASE / "static"), name="static")


@app.get("/")
def index():
    return FileResponse(BASE / "static" / "index.html", headers={"Cache-Control": "no-cache"})
