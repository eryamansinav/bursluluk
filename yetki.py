# -*- coding: utf-8 -*-
"""Yönetici girişi: ziyaretçiler yalnızca görüntüler, yönetici veri girer.

app.py içinde, sema_olustur() satırının hemen altına:
    import yetki
    yetki.kur(app, db)
"""
import hmac
import os
import secrets
from datetime import timedelta

from flask import jsonify, request, session

# Render'da ortam değişkeni tanımlanırsa koddaki değerlerin yerine geçer.
KULLANICI = os.environ.get("YONETICI_KULLANICI", "eryamansınav")
SIFRE = os.environ.get("YONETICI_SIFRE", "eryaman123")

# True: ziyaretçiler TC ve telefonu yıldızlı görür (KVKK). False: tam görür.
ZIYARETCIDEN_GIZLE = True


def _sade(ad):
    """'eryamansınav', 'eryamansinav' ve büyük harfli yazımlar aynı sayılır."""
    return ad.strip().replace("İ", "i").replace("I", "i").replace("ı", "i").lower()


def _esit(a, b):
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


def _yonetici():
    return session.get("yonetici") is True


def _maskele(deger):
    deger = deger or ""
    return deger[:3] + "*" * (len(deger) - 3) if len(deger) > 3 else "*" * len(deger)


def kur(app, db):
    # Oturum anahtarı bir kez rastgele üretilip veritabanında saklanır.
    with app.app_context():
        d = db()
        d.execute("INSERT INTO ayar(anahtar, deger) VALUES('oturum_anahtari', ?) "
                  "ON CONFLICT (anahtar) DO NOTHING", (secrets.token_hex(32),))
        d.commit()
        app.secret_key = d.execute(
            "SELECT deger FROM ayar WHERE anahtar='oturum_anahtari'").fetchone()["deger"]

    app.config.update(
        PERMANENT_SESSION_LIFETIME=timedelta(hours=8),
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_SECURE=bool(os.environ.get("RENDER")),
    )

    # index.html içinde {{ yonetici }} kullanılabilsin
    app.context_processor(lambda: {"yonetici": _yonetici()})

    @app.post("/api/giris")
    def api_giris():
        v = request.get_json(silent=True) or {}
        ad_dogru = _esit(_sade(str(v.get("kullanici") or "")), _sade(KULLANICI))
        sifre_dogru = _esit(str(v.get("sifre") or ""), SIFRE)
        if not (ad_dogru and sifre_dogru):
            return jsonify(hata="Kullanıcı adı veya şifre hatalı"), 401
        session.clear()
        session.permanent = True
        session["yonetici"] = True
        return jsonify(ok=True)

    @app.post("/api/cikis")
    def api_cikis():
        session.clear()
        return jsonify(ok=True)

    @app.before_request
    def yetki_kontrol():
        if request.endpoint in ("api_giris", "api_cikis"):
            return None
        # Ekleme, güncelleme, silme ve sıfırlama yalnızca yöneticiye
        if request.method not in ("GET", "HEAD", "OPTIONS"):
            if not _yonetici():
                return jsonify(hata="Bu işlem için yönetici girişi gerekli"), 401
            v = request.get_json(silent=True)
            # Yıldızlı (gizlenmiş) bilginin gerçek verinin üzerine yazılmasını önle
            if isinstance(v, dict):
                satirlar = v.get("satirlar") if isinstance(v.get("satirlar"), list) else [v]
                for r in satirlar:
                    if isinstance(r, dict) and ("*" in str(r.get("tc") or "") or "*" in str(r.get("telefon") or "")):
                        return jsonify(hata="Sayfayı yenileyip tekrar deneyin"), 400
        if request.endpoint == "api_export" and ZIYARETCIDEN_GIZLE and not _yonetici():
            return jsonify(hata="Excel indirmek için yönetici girişi gerekli"), 403
        return None

    @app.after_request
    def yetki_sonrasi(yanit):
        if request.endpoint == "api_ogrenciler" and yanit.status_code == 200:
            if ZIYARETCIDEN_GIZLE and not _yonetici():
                liste = yanit.get_json()
                for r in liste:
                    r["tc"] = _maskele(r.get("tc"))
                    r["telefon"] = _maskele(r.get("telefon"))
                yanit.set_data(app.json.dumps(liste))
            yanit.headers["Cache-Control"] = "no-store"
        elif request.endpoint == "anasayfa":
            yanit.headers["Cache-Control"] = "no-store"
        return yanit
