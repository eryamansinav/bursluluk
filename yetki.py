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


PANEL = """
<style>@media print { #yk, #yk-dugme { display:none !important } }</style>
<div id="yk" style="position:fixed;bottom:12px;right:12px;z-index:99999;font:14px sans-serif;color:#111;text-align:right">
  <button type="button" id="yk-dugme" style="padding:8px 14px;white-space:nowrap;border:0;border-radius:6px;background:#1f4e9a;color:#fff;cursor:pointer">Yönetici Girişi</button>
  <form id="yk-form" hidden style="margin-top:6px;padding:12px;width:220px;background:#fff;border:1px solid #ccc;border-radius:8px;box-shadow:0 4px 16px #0003;text-align:left">
    <input id="yk-ad" placeholder="Kullanıcı adı" autocomplete="username" required style="box-sizing:border-box;width:100%;margin-bottom:6px;padding:7px">
    <input id="yk-sifre" type="password" placeholder="Şifre" autocomplete="current-password" required style="box-sizing:border-box;width:100%;margin-bottom:6px;padding:7px">
    <button style="width:100%;padding:8px;cursor:pointer">Giriş yap</button>
    <div id="yk-mesaj" style="margin-top:6px;color:#b00020"></div>
  </form>
</div>
<script>
(function () {
  var yonetici = __DURUM__;
  var el = function (id) { return document.getElementById(id); };
  var asilFetch = window.fetch.bind(window);
  var dugme = el("yk-dugme");
  if (yonetici) dugme.textContent = "Yönetici · Çıkış";

  // Butonu üst menüde, "Veri Girişi" ile aynı sıranın sonuna yerleştir.
  // Menü bulunamazsa buton sağ alt köşede kalır.
  function yerlestir() {
    var ogeler = document.querySelectorAll("a, button");
    for (var i = 0; i < ogeler.length; i++) {
      if (/Veri Girişi$/.test(ogeler[i].textContent.trim())) {
        var oge = ogeler[i];
        if (oge.parentNode.tagName === "LI") oge = oge.parentNode.parentNode.lastElementChild;
        if (dugme.parentNode !== oge.parentNode) {
          dugme.style.marginLeft = "8px";
          dugme.style.alignSelf = "center";
          oge.parentNode.appendChild(dugme);
        }
        return;
      }
    }
  }
  yerlestir();
  new MutationObserver(function () {
    if (!dugme.isConnected || dugme.parentNode === el("yk")) {
      if (!dugme.isConnected) el("yk").prepend(dugme);
      yerlestir();
    }
  }).observe(document.body, {childList: true, subtree: true});

  // Giriş kutusunu butonun hemen altında aç
  function panelAc() {
    var f = el("yk-form"), r = dugme.getBoundingClientRect(), kutu = el("yk").style;
    if (dugme.parentNode !== el("yk")) {
      kutu.bottom = "auto";
      kutu.top = r.bottom + "px";
      kutu.right = Math.max(8, document.documentElement.clientWidth - r.right) + "px";
    }
    f.hidden = false;
  }

  dugme.onclick = function () {
    if (yonetici) asilFetch("/api/cikis", {method: "POST"}).then(function () { location.reload(); });
    else if (el("yk-form").hidden) panelAc();
    else el("yk-form").hidden = true;
  };
  el("yk-form").onsubmit = function (e) {
    e.preventDefault();
    asilFetch("/api/giris", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({kullanici: el("yk-ad").value, sifre: el("yk-sifre").value})
    }).then(function (r) {
      if (r.ok) location.reload();
      else el("yk-mesaj").textContent = "Kullanıcı adı veya şifre hatalı";
    }).catch(function () { el("yk-mesaj").textContent = "Sunucuya ulaşılamadı"; });
  };

  // Yetkisiz bir işlem denenirse giriş panelini aç
  window.fetch = function () {
    return asilFetch.apply(null, arguments).then(function (r) {
      if (r.status === 401 || r.status === 403) {
        panelAc();
        el("yk-mesaj").textContent = "Bu işlem için yönetici girişi gerekli";
      }
      return r;
    });
  };
})();
</script>
"""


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
        elif request.endpoint == "anasayfa" and yanit.status_code == 200:
            html = yanit.get_data(as_text=True)
            panel = PANEL.replace("__DURUM__", "true" if _yonetici() else "false")
            bas, etiket, son = html.rpartition("</body>")
            yanit.set_data(bas + panel + etiket + son if etiket else html + panel)
            yanit.headers["Cache-Control"] = "no-store"
        return yanit
