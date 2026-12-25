#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Bursluluk Değerlendirme Raporu – Sınav Koleji Eryaman  (localhost + Render PostgreSQL)

Çalıştırma:  pip install -r requirements.txt
             python app.py          ->  http://localhost:5000
Render'da DATABASE_URL ortam değişkeni varsa PostgreSQL, yoksa analiz.db (SQLite) kullanır.
"""
from functools import wraps
import io
import os
import re
import sqlite3

from flask import Flask, g, jsonify, render_template, request, send_file, session
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

BASE = os.path.dirname(os.path.abspath(__file__))
DB_YOLU = os.path.join(BASE, "analiz.db")
DATABASE_URL = os.environ.get("DATABASE_URL")
if DATABASE_URL and DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql://", 1)

PG_KULLAN = bool(DATABASE_URL)
if PG_KULLAN:
    import psycopg2
    import psycopg2.extras

KADEMELER = list(range(4, 12))          # 4.-11. sınıflar

app = Flask(__name__)
app.secret_key = os.environ.get("SECRET_KEY", "eryaman-sinav-bursluluk-gizli-anahtar-2026")

# Yönetici bilgileri (İsterseniz Render ortam değişkenleriyle de ezebilirsiniz)
ADMIN_KULLANICI = os.environ.get("ADMIN_KULLANICI", "eryamansınav")
ADMIN_SIFRE = os.environ.get("ADMIN_SIFRE", "eryaman123")


def admin_gerekli(fn):
    """Yalnızca yönetici girişi yapmış kullanıcıların veri değiştirmesine izin verir."""
    @wraps(fn)
    def sarici(*args, **kwargs):
        if not session.get("admin"):
            return jsonify(hata="Bu işlem için yönetici girişi gereklidir."), 401
        return fn(*args, **kwargs)
    return sarici


SEMA_SQLITE = """
CREATE TABLE IF NOT EXISTS ayar(anahtar TEXT PRIMARY KEY, deger TEXT);
CREATE TABLE IF NOT EXISTS seans(
    id INTEGER PRIMARY KEY AUTOINCREMENT, saat TEXT NOT NULL,
    yil TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS seans_kademe(
    seans_id INTEGER NOT NULL REFERENCES seans(id) ON DELETE CASCADE,
    kademe INTEGER NOT NULL, basvuru INTEGER NOT NULL DEFAULT 0,
    katilim INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(seans_id, kademe));
CREATE TABLE IF NOT EXISTS seans_disi(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    seans_id INTEGER NOT NULL REFERENCES seans(id) ON DELETE CASCADE,
    kademe INTEGER NOT NULL, sayi INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS derslik(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    seans_id INTEGER NOT NULL REFERENCES seans(id) ON DELETE CASCADE,
    kademe INTEGER NOT NULL, ad TEXT NOT NULL DEFAULT '',
    ogrenci INTEGER NOT NULL DEFAULT 0, acildi INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS ogrenci(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    seans_id INTEGER NOT NULL REFERENCES seans(id) ON DELETE CASCADE,
    kademe INTEGER NOT NULL, sinif TEXT DEFAULT '', ad_soyad TEXT NOT NULL,
    tc TEXT DEFAULT '', telefon TEXT DEFAULT '', seans_disi INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS derslik_ozet(
    seans_id INTEGER NOT NULL REFERENCES seans(id) ON DELETE CASCADE,
    kademe INTEGER NOT NULL,
    acilan INTEGER NOT NULL DEFAULT 0, acilmayan INTEGER NOT NULL DEFAULT 0,
    ogrenci INTEGER NOT NULL DEFAULT 0,
    acilan_adlar TEXT NOT NULL DEFAULT '', kapali_adlar TEXT NOT NULL DEFAULT '',
    PRIMARY KEY(seans_id, kademe));
CREATE INDEX IF NOT EXISTS ix_ogrenci ON ogrenci(seans_id, kademe);
"""

SEMA_PG = [
    "CREATE TABLE IF NOT EXISTS ayar(anahtar TEXT PRIMARY KEY, deger TEXT)",
    """CREATE TABLE IF NOT EXISTS seans(
        id SERIAL PRIMARY KEY, saat TEXT NOT NULL,
        yil TEXT NOT NULL DEFAULT '')""",
    """CREATE TABLE IF NOT EXISTS seans_kademe(
        seans_id INTEGER NOT NULL REFERENCES seans(id) ON DELETE CASCADE,
        kademe INTEGER NOT NULL, basvuru INTEGER NOT NULL DEFAULT 0,
        katilim INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(seans_id, kademe))""",
    """CREATE TABLE IF NOT EXISTS seans_disi(
        id SERIAL PRIMARY KEY,
        seans_id INTEGER NOT NULL REFERENCES seans(id) ON DELETE CASCADE,
        kademe INTEGER NOT NULL, sayi INTEGER NOT NULL DEFAULT 0)""",
    """CREATE TABLE IF NOT EXISTS derslik(
        id SERIAL PRIMARY KEY,
        seans_id INTEGER NOT NULL REFERENCES seans(id) ON DELETE CASCADE,
        kademe INTEGER NOT NULL, ad TEXT NOT NULL DEFAULT '',
        ogrenci INTEGER NOT NULL DEFAULT 0, acildi INTEGER NOT NULL DEFAULT 1)""",
    """CREATE TABLE IF NOT EXISTS ogrenci(
        id SERIAL PRIMARY KEY,
        seans_id INTEGER NOT NULL REFERENCES seans(id) ON DELETE CASCADE,
        kademe INTEGER NOT NULL, sinif TEXT DEFAULT '', ad_soyad TEXT NOT NULL,
        tc TEXT DEFAULT '', telefon TEXT DEFAULT '', seans_disi INTEGER NOT NULL DEFAULT 0)""",
    """CREATE TABLE IF NOT EXISTS derslik_ozet(
        seans_id INTEGER NOT NULL REFERENCES seans(id) ON DELETE CASCADE,
        kademe INTEGER NOT NULL,
        acilan INTEGER NOT NULL DEFAULT 0, acilmayan INTEGER NOT NULL DEFAULT 0,
        ogrenci INTEGER NOT NULL DEFAULT 0,
        acilan_adlar TEXT NOT NULL DEFAULT '', kapali_adlar TEXT NOT NULL DEFAULT '',
        PRIMARY KEY(seans_id, kademe))""",
    "CREATE INDEX IF NOT EXISTS ix_ogrenci ON ogrenci(seans_id, kademe)",
]


class PGCursorWrapper:
    def __init__(self, cur, lastrowid=None):
        self._cur = cur
        self.lastrowid = lastrowid

    def fetchone(self):
        return self._cur.fetchone()

    def fetchall(self):
        return self._cur.fetchall()

    def __iter__(self):
        return iter(self._cur)


class PGConnWrapper:
    def __init__(self, conn):
        self._conn = conn

    def execute(self, sql, params=()):
        q = sql.replace("?", "%s")
        is_insert = q.strip().upper().startswith("INSERT")
        cur = self._conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
        if is_insert and "RETURNING" not in q.upper() and ("seans(" in q or "ogrenci(" in q):
            cur.execute(q + " RETURNING id", params)
            row = cur.fetchone()
            return PGCursorWrapper(cur, lastrowid=row["id"] if row else None)
        cur.execute(q, params)
        return PGCursorWrapper(cur)

    def commit(self):
        self._conn.commit()

    def close(self):
        self._conn.close()


def db():
    if "db" not in g:
        if PG_KULLAN:
            conn = psycopg2.connect(DATABASE_URL)
            g.db = PGConnWrapper(conn)
        else:
            g.db = sqlite3.connect(DB_YOLU)
            g.db.row_factory = sqlite3.Row
            g.db.execute("PRAGMA foreign_keys = ON")
    return g.db


@app.teardown_appcontext
def kapat(_):
    d = g.pop("db", None)
    if d:
        d.close()


ESKI_YIL = "2025-2026"          # yıl bilgisi olmayan eski kayıtlar bu yıla atanır
YIL_KALIBI = re.compile(r"^\d{4}-\d{4}$")


def sqliteden_pge_aktar(pg_conn):
    """analiz.db içindeki eski verileri PostgreSQL'e yalnızca bir kez aktarır."""
    if not os.path.exists(DB_YOLU):
        return
    cur = pg_conn.cursor()
    cur.execute("SELECT 1 FROM ayar WHERE anahtar='sqlite_aktarim_tamam'")
    if cur.fetchone():
        return

    cur.execute("SELECT COUNT(*) FROM seans")
    if cur.fetchone()[0] > 0:
        cur.execute("INSERT INTO ayar(anahtar, deger) VALUES('sqlite_aktarim_tamam', '1') ON CONFLICT (anahtar) DO NOTHING")
        return

    sc = sqlite3.connect(DB_YOLU)
    sc.row_factory = sqlite3.Row
    try:
        seans_kolonlar = [r[1] for r in sc.execute("PRAGMA table_info(seans)")]
        for r in sc.execute("SELECT * FROM seans"):
            yil = (r["yil"] if "yil" in seans_kolonlar and r["yil"] else ESKI_YIL)
            cur.execute(
                "INSERT INTO seans(id, saat, yil) VALUES(%s, %s, %s) ON CONFLICT (id) DO NOTHING",
                (r["id"], r["saat"], yil)
            )
        for r in sc.execute("SELECT * FROM seans_kademe"):
            cur.execute(
                "INSERT INTO seans_kademe(seans_id, kademe, basvuru, katilim) VALUES(%s, %s, %s, %s) ON CONFLICT (seans_id, kademe) DO NOTHING",
                (r["seans_id"], r["kademe"], r["basvuru"], r["katilim"])
            )
        for r in sc.execute("SELECT * FROM seans_disi"):
            cur.execute(
                "INSERT INTO seans_disi(id, seans_id, kademe, sayi) VALUES(%s, %s, %s, %s) ON CONFLICT (id) DO NOTHING",
                (r["id"], r["seans_id"], r["kademe"], r["sayi"])
            )
        for r in sc.execute("SELECT * FROM derslik"):
            cur.execute(
                "INSERT INTO derslik(id, seans_id, kademe, ad, ogrenci, acildi) VALUES(%s, %s, %s, %s, %s, %s) ON CONFLICT (id) DO NOTHING",
                (r["id"], r["seans_id"], r["kademe"], r["ad"], r["ogrenci"], r["acildi"])
            )
        tablolar = [r[0] for r in sc.execute("SELECT name FROM sqlite_master WHERE type='table'")]
        if "derslik_ozet" in tablolar:
            for r in sc.execute("SELECT * FROM derslik_ozet"):
                cur.execute(
                    """INSERT INTO derslik_ozet(seans_id, kademe, acilan, acilmayan, ogrenci, acilan_adlar, kapali_adlar)
                       VALUES(%s, %s, %s, %s, %s, %s, %s) ON CONFLICT (seans_id, kademe) DO NOTHING""",
                    (r["seans_id"], r["kademe"], r["acilan"], r["acilmayan"], r["ogrenci"], r["acilan_adlar"], r["kapali_adlar"])
                )
        for r in sc.execute("SELECT * FROM ogrenci"):
            cur.execute(
                """INSERT INTO ogrenci(id, seans_id, kademe, sinif, ad_soyad, tc, telefon, seans_disi)
                   VALUES(%s, %s, %s, %s, %s, %s, %s, %s) ON CONFLICT (id) DO NOTHING""",
                (r["id"], r["seans_id"], r["kademe"], r["sinif"], r["ad_soyad"], r["tc"], r["telefon"], r["seans_disi"])
            )

        for tablo in ("seans", "seans_disi", "derslik", "ogrenci"):
            cur.execute(f"SELECT setval(pg_get_serial_sequence('{tablo}', 'id'), COALESCE((SELECT MAX(id) FROM {tablo}), 1), true)")

        cur.execute("INSERT INTO ayar(anahtar, deger) VALUES('sqlite_aktarim_tamam', '1') ON CONFLICT (anahtar) DO NOTHING")
    finally:
        sc.close()


def sema_olustur():
    if PG_KULLAN:
        conn = psycopg2.connect(DATABASE_URL)
        cur = conn.cursor()
        for komut in SEMA_PG:
            cur.execute(komut)
        cur.execute("UPDATE seans SET yil=%s WHERE yil=''", (ESKI_YIL,))
        sqliteden_pge_aktar(conn)
        conn.commit()
        cur.close()
        conn.close()
    else:
        c = sqlite3.connect(DB_YOLU)
        c.executescript(SEMA_SQLITE)
        if "yil" not in [r[1] for r in c.execute("PRAGMA table_info(seans)")]:
            c.execute("ALTER TABLE seans ADD COLUMN yil TEXT NOT NULL DEFAULT ''")
        c.execute("UPDATE seans SET yil=? WHERE yil=''", (ESKI_YIL,))
        if not c.execute("SELECT 1 FROM ayar WHERE anahtar='derslik_gecis'").fetchone():
            c.execute("""INSERT OR IGNORE INTO derslik_ozet
                SELECT seans_id, kademe, SUM(acildi), SUM(1-acildi),
                       SUM(CASE WHEN acildi=1 THEN ogrenci ELSE 0 END),
                       COALESCE(group_concat(CASE WHEN acildi=1 THEN ad END, ', '), ''),
                       COALESCE(group_concat(CASE WHEN acildi=0 THEN ad END, ', '), '')
                FROM derslik GROUP BY seans_id, kademe""")
            c.execute("INSERT OR REPLACE INTO ayar VALUES('derslik_gecis','1')")
        c.commit()
        c.close()


def yil_al(x):
    x = (x or "").strip()
    return x if YIL_KALIBI.match(x) else ""


def sayi(x, varsayilan=0):
    try:
        return max(0, int(float(x)))
    except (TypeError, ValueError):
        return varsayilan


def saat_sirasi(s):
    """'09.00' / '9:00' gibi yazımları sıralanabilir sayıya çevirir."""
    m = re.match(r"(\d{1,2})\D*(\d{2})?", s or "")
    return int(m.group(1)) * 60 + int(m.group(2) or 0) if m else 9999


# ------------------------------------------------------------------ veri
def seans_getir(d, s):
    sid = s["id"]
    q = lambda sql, *a: [dict(r) for r in d.execute(sql, a)]
    ogrenci_sayisi = list(d.execute("SELECT COUNT(*) AS c FROM ogrenci WHERE seans_id=? AND seans_disi=0", (sid,)).fetchone().values())[0] if PG_KULLAN else d.execute("SELECT COUNT(*) FROM ogrenci WHERE seans_id=? AND seans_disi=0", (sid,)).fetchone()[0]
    disi_ogrenci_sayisi = list(d.execute("SELECT COUNT(*) AS c FROM ogrenci WHERE seans_id=? AND seans_disi=1", (sid,)).fetchone().values())[0] if PG_KULLAN else d.execute("SELECT COUNT(*) FROM ogrenci WHERE seans_id=? AND seans_disi=1", (sid,)).fetchone()[0]
    return {
        "id": sid, "saat": s["saat"], "yil": s["yil"],
        "kademeler": q("SELECT kademe,basvuru,katilim FROM seans_kademe WHERE seans_id=? ORDER BY kademe", sid),
        "seans_disi": q("SELECT kademe,sayi FROM seans_disi WHERE seans_id=? ORDER BY id", sid),
        "derslikler": q("SELECT kademe,acilan,acilmayan,ogrenci,acilan_adlar,kapali_adlar FROM derslik_ozet WHERE seans_id=? ORDER BY kademe", sid),
        "ogrenci_sayisi": ogrenci_sayisi,
        "disi_ogrenci_sayisi": disi_ogrenci_sayisi,
    }


def tum_seanslar(d, yil):
    satirlar = sorted(d.execute("SELECT * FROM seans WHERE yil=?", (yil,)), key=lambda r: (saat_sirasi(r["saat"]), r["id"]))
    return [seans_getir(d, s) for s in satirlar]


def seans_kaydet(d, sid, v):
    """Bir seansın tüm alt tablolarını verilen veriyle değiştirir."""
    d.execute("UPDATE seans SET saat=? WHERE id=?", ((v.get("saat") or "").strip(), sid))
    for tablo in ("seans_kademe", "seans_disi", "derslik_ozet"):
        d.execute(f"DELETE FROM {tablo} WHERE seans_id=?", (sid,))
    goruldu = set()
    for k in v.get("kademeler", []):
        kd = sayi(k.get("kademe"))
        if kd in KADEMELER and kd not in goruldu:
            goruldu.add(kd)
            d.execute("INSERT INTO seans_kademe(seans_id,kademe,basvuru,katilim) VALUES(?,?,?,?)",
                      (sid, kd, sayi(k.get("basvuru")), sayi(k.get("katilim"))))
    for k in v.get("seans_disi", []):
        if sayi(k.get("kademe")) in KADEMELER:
            d.execute("INSERT INTO seans_disi(seans_id,kademe,sayi) VALUES(?,?,?)",
                      (sid, sayi(k["kademe"]), sayi(k.get("sayi"))))
    goruldu = set()
    for k in v.get("derslikler", []):
        kd = sayi(k.get("kademe"))
        if kd in KADEMELER and kd not in goruldu:
            goruldu.add(kd)
            d.execute("INSERT INTO derslik_ozet(seans_id,kademe,acilan,acilmayan,ogrenci,acilan_adlar,kapali_adlar) VALUES(?,?,?,?,?,?,?)",
                      (sid, kd, sayi(k.get("acilan")), sayi(k.get("acilmayan")), sayi(k.get("ogrenci")),
                       (k.get("acilan_adlar") or "").strip(), (k.get("kapali_adlar") or "").strip()))


# ------------------------------------------------------------------ sayfa
@app.get("/")
def anasayfa():
    return render_template("index.html", admin=bool(session.get("admin")))


# ------------------------------------------------------------------ API: yönetici girişi
@app.get("/api/admin/durum")
def api_admin_durum():
    return jsonify(admin=bool(session.get("admin")), kullanici=ADMIN_KULLANICI if session.get("admin") else None)


@app.post("/api/admin/giris")
def api_admin_giris():
    v = request.get_json(force=True) or {}
    kullanici = (v.get("kullanici") or "").strip()
    sifre = v.get("sifre") or ""
    if kullanici == ADMIN_KULLANICI and sifre == ADMIN_SIFRE:
        session["admin"] = True
        return jsonify(ok=True, admin=True, kullanici=ADMIN_KULLANICI)
    return jsonify(hata="Kullanıcı adı veya şifre hatalı."), 401


@app.post("/api/admin/cikis")
def api_admin_cikis():
    session.pop("admin", None)
    return jsonify(ok=True, admin=False)


# ------------------------------------------------------------------ API: seans
@app.get("/api/seanslar")
def api_seanslar():
    yil = yil_al(request.args.get("yil"))
    return jsonify(tum_seanslar(db(), yil) if yil else [])


@app.get("/api/karsilastirma")
def api_karsilastirma():
    """Yıllar arası: yıl bazında ve yıl+kademe bazında başvuru / katılım toplamları."""
    d = db()
    yillar = {}
    for r in d.execute("""SELECT s.yil, sk.kademe, SUM(sk.basvuru) b, SUM(sk.katilim) t, COUNT(DISTINCT s.id) n
                          FROM seans s JOIN seans_kademe sk ON sk.seans_id=s.id
                          GROUP BY s.yil, sk.kademe ORDER BY s.yil, sk.kademe"""):
        y = yillar.setdefault(r["yil"], {"yil": r["yil"], "basvuru": 0, "katilim": 0, "kademeler": []})
        y["basvuru"] += r["b"]
        y["katilim"] += r["t"]
        y["kademeler"].append({"kademe": r["kademe"], "basvuru": r["b"], "katilim": r["t"]})
    for r in d.execute("SELECT yil, COUNT(*) n FROM seans GROUP BY yil"):
        yillar.setdefault(r["yil"], {"yil": r["yil"], "basvuru": 0, "katilim": 0, "kademeler": []})["seans"] = r["n"]
    return jsonify(sorted(yillar.values(), key=lambda y: y["yil"]))


@app.post("/api/seanslar")
@admin_gerekli
def api_seans_ekle():
    v = request.get_json(force=True)
    saat = (v.get("saat") or "").strip()
    yil = yil_al(v.get("yil"))
    if not yil:
        return jsonify(hata="Önce eğitim öğretim yılını seçin"), 400
    if not saat:
        return jsonify(hata="Seans saatini yazın (örn. 09.00)"), 400
    d = db()
    sid = d.execute("INSERT INTO seans(saat,yil) VALUES(?,?)", (saat, yil)).lastrowid
    seans_kaydet(d, sid, {"saat": saat, "kademeler": [{"kademe": k} for k in v.get("kademeler", [])]})
    d.commit()
    return jsonify(seans_getir(d, d.execute("SELECT * FROM seans WHERE id=?", (sid,)).fetchone()))


@app.put("/api/seanslar/<int:sid>")
@admin_gerekli
def api_seans_guncelle(sid):
    d = db()
    if not d.execute("SELECT 1 FROM seans WHERE id=?", (sid,)).fetchone():
        return jsonify(hata="Seans bulunamadı"), 404
    seans_kaydet(d, sid, request.get_json(force=True))
    d.commit()
    return jsonify(ok=True)


@app.delete("/api/seanslar/<int:sid>")
@admin_gerekli
def api_seans_sil(sid):
    d = db()
    d.execute("DELETE FROM seans WHERE id=?", (sid,))
    d.commit()
    return jsonify(ok=True)


# ------------------------------------------------------------------ API: öğrenci listesi
def satir_ayir(satir):
    for ayirici in ("\t", ";", ","):
        if ayirici in satir:
            return [p.strip() for p in satir.split(ayirici)]
    return [satir.strip()]


def ogrenci_ayristir(metin):
    """Her satır:  Sınıf ; Ad Soyad ; TC ; Telefon   (Excel'den yapıştırılan sekmeli metin de olur)
    1 sütun = ad | 2 sütun = sınıf, ad | 3 = sınıf, ad, tc | 4 = sınıf, ad, tc, telefon"""
    sonuc = []
    for ham in metin.splitlines():
        if not ham.strip():
            continue
        p = satir_ayir(ham)
        if p[0].upper().replace("İ", "I") in ("SINIF", "SIRA"):      # başlık satırı
            continue
        if len(p) == 1:
            sinif, ad, tc, tel = "", p[0], "", ""
        else:
            p += [""] * (4 - len(p))
            sinif, ad, tc, tel = p[:4]
        if ad:
            sonuc.append((sinif, ad, re.sub(r"\D", "", tc), re.sub(r"\D", "", tel)))
    return sonuc


@app.get("/api/seanslar/<int:sid>/ogrenciler")
def api_ogrenciler(sid):
    sql, a = "SELECT * FROM ogrenci WHERE seans_id=?", [sid]
    if request.args.get("kademe"):
        sql += " AND kademe=?"
        a.append(sayi(request.args["kademe"]))
    if request.args.get("disi") in ("0", "1"):
        sql += " AND seans_disi=?"
        a.append(int(request.args["disi"]))
    sql += " ORDER BY kademe, seans_disi, sinif, id"
    return jsonify([dict(r) for r in db().execute(sql, a)])


@app.post("/api/seanslar/<int:sid>/ogrenciler")
@admin_gerekli
def api_ogrenci_ekle(sid):
    """İki biçim: {satirlar:[{kademe,sinif,ad_soyad,tc,telefon,seans_disi}]} (hücre girişi)
    ya da {kademe, seans_disi, metin} (toplu yapıştırma)."""
    v = request.get_json(force=True)
    d = db()
    kayitlar = []
    if isinstance(v.get("satirlar"), list):
        for r in v["satirlar"]:
            kademe = sayi(r.get("kademe"))
            if kademe not in KADEMELER:
                return jsonify(hata="Kademe seçin"), 400
            kayitlar.append((sid, kademe, (r.get("sinif") or "").strip(), (r.get("ad_soyad") or "").strip(),
                             re.sub(r"\D", "", str(r.get("tc") or "")), re.sub(r"\D", "", str(r.get("telefon") or "")),
                             1 if r.get("seans_disi") else 0))
    else:
        kademe = sayi(v.get("kademe"))
        if kademe not in KADEMELER:
            return jsonify(hata="Kademe seçin"), 400
        kayitlar = [(sid, kademe, s, a, t, tl, 1 if v.get("seans_disi") else 0)
                    for s, a, t, tl in ogrenci_ayristir(v.get("metin") or "")]
    idler = []
    for k in kayitlar:
        idler.append(d.execute(
            "INSERT INTO ogrenci(seans_id,kademe,sinif,ad_soyad,tc,telefon,seans_disi) VALUES(?,?,?,?,?,?,?)", k).lastrowid)
    d.commit()
    return jsonify(eklenen=len(idler), idler=idler)


@app.put("/api/ogrenciler/<int:oid>")
@admin_gerekli
def api_ogrenci_guncelle(oid):
    v = request.get_json(force=True)
    kademe = sayi(v.get("kademe"))
    if kademe not in KADEMELER:
        return jsonify(hata="Kademe seçin"), 400
    d = db()
    d.execute("UPDATE ogrenci SET kademe=?, sinif=?, ad_soyad=?, tc=?, telefon=?, seans_disi=? WHERE id=?",
              (kademe, (v.get("sinif") or "").strip(), (v.get("ad_soyad") or "").strip(),
               re.sub(r"\D", "", str(v.get("tc") or "")), re.sub(r"\D", "", str(v.get("telefon") or "")),
               1 if v.get("seans_disi") else 0, oid))
    d.commit()
    return jsonify(ok=True)


@app.delete("/api/ogrenciler/<int:oid>")
@admin_gerekli
def api_ogrenci_sil(oid):
    d = db()
    d.execute("DELETE FROM ogrenci WHERE id=?", (oid,))
    d.commit()
    return jsonify(ok=True)


@app.delete("/api/seanslar/<int:sid>/ogrenciler")
@admin_gerekli
def api_ogrenci_temizle(sid):
    d = db()
    sql, a = "DELETE FROM ogrenci WHERE seans_id=?", [sid]
    if request.args.get("kademe"):
        sql += " AND kademe=?"
        a.append(sayi(request.args["kademe"]))
    d.execute(sql, a)
    d.commit()
    return jsonify(ok=True)


@app.get("/api/seanslar/<int:sid>/export.xlsx")
def api_export(sid):
    d = db()
    s = d.execute("SELECT * FROM seans WHERE id=?", (sid,)).fetchone()
    if not s:
        return jsonify(hata="Seans bulunamadı"), 404
    wb = Workbook()
    ince = Side(style="thin")
    kenar = Border(left=ince, right=ince, top=ince, bottom=ince)
    ws = wb.active
    ws.title = f"{s['saat']} SEANSI"[:31]
    ws.merge_cells("A1:H2")
    ws["A1"] = f"{s['yil']} · {s['saat']} SEANSI YOKLAMA LİSTESİ"
    ws["A1"].font = Font(size=18, bold=True)
    ws["A1"].fill = PatternFill("solid", fgColor="FFFF00")
    ws["A1"].alignment = Alignment(horizontal="center", vertical="center")
    basliklar = ["SIRA", "SEANS", "KADEME", "SINIF", "ÖĞRENCİ AD SOYAD", "TC KİMLİK NO",
                 "TELEFON NUMARASI", "SEANS DIŞI"]
    for i, b in enumerate(basliklar, 1):
        c = ws.cell(3, i, b)
        c.font, c.border = Font(bold=True), kenar
        c.fill = PatternFill("solid", fgColor="B8CCE4")
    rows = d.execute("SELECT * FROM ogrenci WHERE seans_id=? ORDER BY seans_disi,kademe,sinif,id", (sid,))
    for n, r in enumerate(rows, 1):
        for i, v in enumerate([n, s["saat"], f"{r['kademe']}.SINIF", r["sinif"], r["ad_soyad"],
                               r["tc"], r["telefon"], "Evet" if r["seans_disi"] else ""], 1):
            ws.cell(3 + n, i, v).border = kenar
    for harf, w in zip("ABCDEFGH", (7, 9, 10, 10, 34, 15, 18, 11)):
        ws.column_dimensions[harf].width = w
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return send_file(buf, as_attachment=True, download_name=f"yoklama_{s['saat'].replace(':', '.')}.xlsx",
                     mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")


# ------------------------------------------------------------------ API: seçili yılın verisini sıfırla
@app.post("/api/sifirla")
@admin_gerekli
def api_sifirla():
    yil = yil_al((request.get_json(force=True) or {}).get("yil"))
    if not yil:
        return jsonify(hata="Yıl seçili değil"), 400
    d = db()
    d.execute("DELETE FROM seans WHERE yil=?", (yil,))       # alt tablolar CASCADE ile silinir
    d.commit()
    return jsonify(ok=True)


sema_olustur()


if __name__ == "__main__":
    print("Program açıldı ->  http://localhost:5000")
    app.run(host="127.0.0.1", port=5000, debug=False)
