"""Engzone Coins — Telegram Mini App for the English club.

FastAPI backend. Storage: Postgres (DATABASE_URL, e.g. Neon) or local SQLite.
"""
import hashlib
import hmac
import json
import os
import sqlite3
import time
import urllib.parse
import urllib.request
from contextlib import asynccontextmanager, contextmanager
from pathlib import Path
from typing import Optional

from fastapi import Body, Depends, FastAPI, Header, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

BASE = Path(__file__).parent
DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
IS_PG = DATABASE_URL.startswith("postgres")
SQLITE_PATH = os.getenv("SQLITE_PATH", str(BASE / "coins.db"))
BOT_TOKEN = os.getenv("BOT_TOKEN", "").strip()
WEBAPP_URL = os.getenv("WEBAPP_URL", "").strip().rstrip("/")
DEV_MODE = os.getenv("DEV_MODE") == "1"
TEACHER_IDS = [int(x) for x in os.getenv("TEACHER_IDS", "5196079002").replace(" ", "").split(",") if x]
REFUND_WINDOW = 24 * 3600  # возврат — только первые 24 часа
WEBHOOK_SECRET = hashlib.sha256(("wh" + BOT_TOKEN).encode()).hexdigest()[:32]

if IS_PG:
    import psycopg2
    import psycopg2.extras


# ───────────────────────── database ─────────────────────────
class DB:
    def __init__(self, conn):
        self.conn = conn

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
    try:
        yield DB(conn)
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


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
        d.q("CREATE INDEX IF NOT EXISTS idx_purchases_user ON purchases(user_id, created_at)")
        d.q("CREATE INDEX IF NOT EXISTS idx_tx_user ON transactions(user_id, created_at)")


# ───────────────────────── telegram auth ─────────────────────────
def validate_init_data(init_data: str) -> Optional[dict]:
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
        return json.loads(parsed["user"])
    except Exception:
        return None


def auth(
    x_init_data: str = Header(default=""),
    x_dev_user: str = Header(default=""),
) -> dict:
    tg_user = None
    if x_init_data:
        tg_user = validate_init_data(x_init_data)
    elif DEV_MODE and x_dev_user:  # только для локальной проверки
        uid, _, name = x_dev_user.partition(":")
        tg_user = {"id": int(uid), "first_name": urllib.parse.unquote(name) or f"User {uid}"}
    if not tg_user:
        raise HTTPException(401, "Откройте приложение из Telegram")
    uid = int(tg_user["id"])
    with db() as d:
        d.q(
            """INSERT INTO users(id,first_name,last_name,username,photo_url,created_at) VALUES(?,?,?,?,?,?)
               ON CONFLICT(id) DO UPDATE SET first_name=excluded.first_name, last_name=excluded.last_name,
               username=excluded.username, photo_url=excluded.photo_url""",
            (uid, tg_user.get("first_name") or "", tg_user.get("last_name") or "",
             tg_user.get("username") or "", tg_user.get("photo_url") or "", int(time.time())),
        )
        row = d.one("SELECT * FROM users WHERE id=?", (uid,))
    row["is_teacher"] = uid in TEACHER_IDS
    return row


def teacher_only(user: dict = Depends(auth)) -> dict:
    if not user["is_teacher"]:
        raise HTTPException(403, "Только для учителя")
    return user


def public_user(u: dict) -> dict:
    name = f'{u.get("first_name") or ""} {u.get("last_name") or ""}'.strip() or u.get("username") or f'ID {u["id"]}'
    return {"id": u["id"], "name": name, "username": u.get("username") or "",
            "photo_url": u.get("photo_url") or "", "balance": u.get("balance", 0)}


# ───────────────────────── models ─────────────────────────
class ItemIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=60)
    price: int = Field(..., ge=1, le=1_000_000)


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


# ───────────────────────── app ─────────────────────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    if BOT_TOKEN and WEBAPP_URL:
        try:
            tg("setWebhook", {"url": f"{WEBAPP_URL}/webhook/{WEBHOOK_SECRET}", "allowed_updates": ["message"]})
            tg("setChatMenuButton", {"menu_button": {"type": "web_app", "text": "Engzone Coins",
                                                      "web_app": {"url": WEBAPP_URL}}})
        except Exception as e:  # бот не должен ронять сервер
            print("telegram setup failed:", e)
    yield


app = FastAPI(title="Engzone Coins", lifespan=lifespan)


def tg(method: str, payload: dict):
    req = urllib.request.Request(
        f"https://api.telegram.org/bot{BOT_TOKEN}/{method}",
        data=json.dumps(payload).encode(), headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.loads(r.read())


@app.get("/health")
def health():
    return {"ok": True}


@app.post("/webhook/{secret}")
def webhook(secret: str, update: dict = Body(...)):
    if not BOT_TOKEN or not hmac.compare_digest(secret, WEBHOOK_SECRET):
        raise HTTPException(404)
    msg = update.get("message") or {}
    if (msg.get("text") or "").startswith("/start") and WEBAPP_URL:
        try:
            tg("sendMessage", {
                "chat_id": msg["chat"]["id"],
                "text": "Engzone Academy: твои коины, магазин и история покупок — в одном месте.",
                "reply_markup": {"inline_keyboard": [[{"text": "Открыть Engzone Coins", "web_app": {"url": WEBAPP_URL}}]]},
            })
        except Exception as e:
            print("sendMessage failed:", e)
    return {"ok": True}


# ── общее ──
@app.get("/api/me")
def me(user: dict = Depends(auth)):
    return {**public_user(user), "is_teacher": user["is_teacher"], "now": int(time.time()),
            "refund_window": REFUND_WINDOW}


@app.get("/api/items")
def items(user: dict = Depends(auth)):
    with db() as d:
        return d.all("SELECT id,name,price FROM items WHERE active=1 ORDER BY price ASC, id ASC")


# ── покупки ──
@app.post("/api/purchase")
def purchase(body: PurchaseIn, user: dict = Depends(auth)):
    if user["is_teacher"]:
        raise HTTPException(400, "Учитель не покупает вещи")
    now = int(time.time())
    with db() as d:
        item = d.one("SELECT * FROM items WHERE id=? AND active=1", (body.item_id,))
        if not item:
            raise HTTPException(404, "Этой вещи уже нет в магазине")
        cur = d.q("UPDATE users SET balance=balance-? WHERE id=? AND balance>=?",
                  (item["price"], user["id"], item["price"]))
        if cur.rowcount != 1:
            raise HTTPException(400, "Не хватает коинов")
        pid = d.one(
            "INSERT INTO purchases(user_id,item_id,item_name,price,created_at) VALUES(?,?,?,?,?) RETURNING id",
            (user["id"], item["id"], item["name"], item["price"], now))["id"]
        d.q("INSERT INTO transactions(user_id,amount,kind,note,created_at) VALUES(?,?,?,?,?)",
            (user["id"], -item["price"], "purchase", item["name"], now))
        balance = d.one("SELECT balance FROM users WHERE id=?", (user["id"],))["balance"]
    return {"ok": True, "purchase_id": pid, "balance": balance}


@app.post("/api/refund")
def refund(body: RefundIn, user: dict = Depends(auth)):
    now = int(time.time())
    with db() as d:
        cur = d.q(
            "UPDATE purchases SET refunded_at=? WHERE id=? AND user_id=? AND refunded_at IS NULL AND created_at>=?",
            (now, body.purchase_id, user["id"], now - REFUND_WINDOW))
        if cur.rowcount != 1:
            p = d.one("SELECT * FROM purchases WHERE id=? AND user_id=?", (body.purchase_id, user["id"]))
            if not p:
                raise HTTPException(404, "Покупка не найдена")
            if p["refunded_at"]:
                raise HTTPException(400, "Эта покупка уже возвращена")
            raise HTTPException(400, "Прошло больше 24 часов — возврат невозможен")
        p = d.one("SELECT * FROM purchases WHERE id=?", (body.purchase_id,))
        d.q("UPDATE users SET balance=balance+? WHERE id=?", (p["price"], user["id"]))
        d.q("INSERT INTO transactions(user_id,amount,kind,note,created_at) VALUES(?,?,?,?,?)",
            (user["id"], p["price"], "refund", p["item_name"], now))
        balance = d.one("SELECT balance FROM users WHERE id=?", (user["id"],))["balance"]
    return {"ok": True, "balance": balance}


@app.get("/api/history")
def history(user: dict = Depends(auth)):
    now = int(time.time())
    with db() as d:
        ps = d.all("SELECT * FROM purchases WHERE user_id=? ORDER BY created_at DESC, id DESC LIMIT 200", (user["id"],))
        tx = d.all("SELECT id,amount,kind,note,created_at FROM transactions WHERE user_id=? "
                   "ORDER BY created_at DESC, id DESC LIMIT 200", (user["id"],))
    for p in ps:
        p["refund_until"] = p["created_at"] + REFUND_WINDOW
        p["refundable"] = p["refunded_at"] is None and now < p["refund_until"]
    return {"now": now, "purchases": ps, "transactions": tx}


# ── учитель: магазин ──
@app.post("/api/items")
def add_item(body: ItemIn, user: dict = Depends(teacher_only)):
    with db() as d:
        row = d.one("INSERT INTO items(name,price,created_at) VALUES(?,?,?) RETURNING id",
                    (body.name.strip(), body.price, int(time.time())))
    return {"ok": True, "id": row["id"]}


@app.delete("/api/items/{item_id}")
def delete_item(item_id: int, user: dict = Depends(teacher_only)):
    with db() as d:
        d.q("UPDATE items SET active=0 WHERE id=?", (item_id,))
    return {"ok": True}


# ── учитель: ученики и коины ──
@app.get("/api/students")
def students(user: dict = Depends(teacher_only)):
    with db() as d:
        rows = d.all("SELECT * FROM users ORDER BY balance DESC, first_name ASC")
    rows = [public_user(r) for r in rows if r["id"] not in TEACHER_IDS]
    rows.sort(key=lambda r: r["name"].lower())
    return {"students": rows, "total_coins": sum(r["balance"] for r in rows)}


@app.post("/api/coins")
def coins(body: CoinsIn, user: dict = Depends(teacher_only)):
    if body.amount == 0:
        raise HTTPException(400, "Укажите количество коинов")
    if body.user_id in TEACHER_IDS:
        raise HTTPException(400, "Коины начисляются только ученикам")
    now = int(time.time())
    with db() as d:
        target = d.one("SELECT * FROM users WHERE id=?", (body.user_id,))
        if not target:
            raise HTTPException(404, "Ученик не найден")
        cur = d.q("UPDATE users SET balance=balance+? WHERE id=? AND balance+?>=0",
                  (body.amount, body.user_id, body.amount))
        if cur.rowcount != 1:
            raise HTTPException(400, f"У ученика только {target['balance']} коинов — столько и можно списать")
        d.q("INSERT INTO transactions(user_id,amount,kind,note,by_id,created_at) VALUES(?,?,?,?,?,?)",
            (body.user_id, body.amount, "grant" if body.amount > 0 else "remove", body.note.strip(), user["id"], now))
        balance = d.one("SELECT balance FROM users WHERE id=?", (body.user_id,))["balance"]
    return {"ok": True, "balance": balance}


@app.post("/api/coins/all")
def coins_all(body: CoinsAllIn, user: dict = Depends(teacher_only)):
    now = int(time.time())
    with db() as d:
        ids = [r["id"] for r in d.all("SELECT id FROM users") if r["id"] not in TEACHER_IDS]
        for uid in ids:
            d.q("UPDATE users SET balance=balance+? WHERE id=?", (body.amount, uid))
            d.q("INSERT INTO transactions(user_id,amount,kind,note,by_id,created_at) VALUES(?,?,?,?,?,?)",
                (uid, body.amount, "grant", body.note.strip(), user["id"], now))
    return {"ok": True, "count": len(ids)}


@app.get("/api/students/{uid}/transactions")
def student_tx(uid: int, user: dict = Depends(teacher_only)):
    with db() as d:
        return d.all("SELECT id,amount,kind,note,created_at FROM transactions WHERE user_id=? "
                     "ORDER BY created_at DESC, id DESC LIMIT 30", (uid,))


@app.get("/api/orders")
def orders(user: dict = Depends(teacher_only)):
    now = int(time.time())
    with db() as d:
        rows = d.all("""SELECT p.id,p.item_name,p.price,p.created_at,p.refunded_at,
                               u.id AS user_id,u.first_name,u.last_name,u.username
                        FROM purchases p JOIN users u ON u.id=p.user_id
                        ORDER BY p.created_at DESC, p.id DESC LIMIT 200""")
    out = []
    for r in rows:
        who = public_user({"id": r["user_id"], "first_name": r["first_name"], "last_name": r["last_name"],
                           "username": r["username"]})
        out.append({"id": r["id"], "item_name": r["item_name"], "price": r["price"], "created_at": r["created_at"],
                    "refunded_at": r["refunded_at"], "student": who["name"], "username": who["username"],
                    "refundable": r["refunded_at"] is None and now < r["created_at"] + REFUND_WINDOW})
    return {"now": now, "orders": out}


# ── фронтенд ──
app.mount("/static", StaticFiles(directory=BASE / "static"), name="static")


@app.get("/")
def index():
    return FileResponse(BASE / "static" / "index.html", headers={"Cache-Control": "no-cache"})
