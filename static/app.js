/* Bursluluk Değerlendirme Raporu – tarayıcı tarafı (bağımlılık: Chart.js) */
"use strict";

const YONETICI = window.YONETICI === true;
const KADEMELER = [4, 5, 6, 7, 8, 9, 10, 11];
const YILLAR = (() => { const a = []; for (let y = 2023; y <= 2033; y++) a.push(`${y}-${y + 1}`); return a; })();
const kd = k => `${k}.SINIF`;
const $ = (s, el = document) => el.querySelector(s);
const toplam = (liste, f) => liste.reduce((t, x) => t + (+f(x) || 0), 0);
const yuzde = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const yilAd = y => `${y} Eğitim Öğretim Yılı`;
const yilAdBuyuk = y => `${y} EĞİTİM ÖĞRETİM YILI`;

let seanslar = [];
let grafikler = [];
let yil = (() => { try { return localStorage.getItem("secilenYil") || ""; } catch { return ""; } })();
const saveTimers = {};
const MAVI = "#4f81bd", KIRMIZI = "#c0504d", YESIL = "#2e9c6a";
const RENKLER = ["#4f81bd", "#c0504d", "#2e9c6a", "#e0a030", "#7b5ea7", "#2aa7b8", "#8a8f9c", "#d9627d"];

/* ------------------------------------------------------------ yardımcılar */
async function api(url, method = "GET", body) {
  const r = await fetch(url, {
    method, headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && YONETICI) location.reload();   // oturum süresi dolmuş
  if (!r.ok) throw new Error(j.hata || "İşlem başarısız");
  return j;
}
function toast(m) {
  const t = $("#toast"); t.textContent = m; t.classList.add("goster");
  clearTimeout(toast.z); toast.z = setTimeout(() => t.classList.remove("goster"), 2200);
}
const yukle = async () => (seanslar = yil ? await api(`/api/seanslar?yil=${encodeURIComponent(yil)}`) : []);
const seansBul = id => seanslar.find(s => s.id === +id);
const kademeSecenek = (sec) => KADEMELER.map(k => `<option value="${k}" ${k === sec ? "selected" : ""}>${kd(k)}</option>`).join("");
const yilSecenek = (sec) => `<option value="">Yıl seçiniz</option>` + YILLAR.map(y => `<option value="${y}" ${y === sec ? "selected" : ""}>${yilAd(y)}</option>`).join("");

function grafikTemizle() { grafikler.forEach(g => g.destroy()); grafikler = []; }
function grafikCiz(canvas, cfg) { const g = new Chart(canvas, cfg); grafikler.push(g); return g; }

function yilDegistir(v) {
  yil = v;
  try { localStorage.setItem("secilenYil", v); } catch { /* yoksay */ }
  if ((location.hash || "").startsWith("#/seans/")) location.hash = "#/giris";
  else yonlendir();
}
function yilIste(baslik) {
  $("#gorunum").innerHTML = `<div class="kart yil-kart"><h2>📅 ${baslik}</h2>
    <p class="alt">Veriler eğitim öğretim yılına göre ayrı tutulur. Devam etmek için yılı seçin.</p>
    <select id="yilIste" class="buyuk">${yilSecenek("")}</select></div>`;
  $("#yilIste").onchange = e => yilDegistir(e.target.value);
}
const yilKontrol = () => { if (!yil) { yilIste("Önce eğitim öğretim yılını seçiniz"); return false; } return true; };

/* etiketli çubuk grafik eklentisi */
const etiketEklenti = (bicim = v => v) => ({ id: "etiket", afterDatasetsDraw(c) {
  const x = c.ctx; x.save(); x.font = "600 11px system-ui"; x.textAlign = "center"; x.fillStyle = "#333";
  c.data.datasets.forEach((d, i) => { const m = c.getDatasetMeta(i); if (m.hidden) return;
    m.data.forEach((b, j) => { const v = d.data[j]; if (v == null) return;
      x.fillText(d.type === "line" ? `%${v}` : bicim(v), b.x, b.y - (d.type === "line" ? 14 : 4)); }); });
  x.restore();
} });

/* ------------------------------------------------------------ otomatik kayıt */
function kaydetPlanla(id) {
  const d = $(`#durum-${id}`); if (d) d.textContent = "Kaydediliyor…";
  clearTimeout(saveTimers[id]);
  const veri = seansBul(id);
  saveTimers[id] = setTimeout(async () => {
    try {
      await api(`/api/seanslar/${id}`, "PUT", veri);
      const d2 = $(`#durum-${id}`); if (d2) d2.textContent = "✓ Kaydedildi";
    } catch (e) { toast(e.message); }
  }, 500);
}

/* ============================================================ 0) ANA SAYFA */
async function anaGoster() {
  const el = $("#gorunum");
  let ozet = "";
  if (yil && seanslar.length) {
    const H = hesapla();
    ozet = `<div>
      <span class="chip">${seanslar.length} seans</span><span class="chip">Başvuru: ${H.B}</span>
      <span class="chip">Katılım: ${H.T}</span><span class="chip">Katılım oranı: %${yuzde(H.T, H.B)}</span></div>`;
  } else if (yil) ozet = `<p class="alt" style="margin:10px 0 0">Bu yıl için henüz veri girilmedi.</p>`;
  el.innerHTML = `
    <h1>Ana Sayfa</h1>
    <p class="alt">Önce eğitim öğretim yılını seçin; veriler ve rapor seçilen yıla göre gösterilir.</p>
    <div class="kart yil-kart">
      <h2>📅 İlk olarak yılı seçiniz</h2>
      <div class="satir">
        <select id="yilAna" class="buyuk">${yilSecenek(yil)}</select>
        ${yil ? `<a class="btn ana" href="#/giris">${YONETICI ? "✏️ Veri girişi" : "👁 Verileri gör"}</a><a class="btn" href="#/rapor">📈 Rapor oluştur</a>` : ""}
      </div>
      ${ozet}
    </div>
    <h2 style="margin-top:26px">📊 Yıllar arası değerlendirme</h2>
    <div id="karsilastirma"><div class="kart bos">Yükleniyor…</div></div>`;
  $("#yilAna").onchange = e => yilDegistir(e.target.value);
  try { karsilastirmaCiz(await api("/api/karsilastirma")); }
  catch (e) { $("#karsilastirma").innerHTML = `<div class="kart bos">${esc(e.message)}</div>`; }
}

function karsilastirmaCiz(veri) {
  const kap = $("#karsilastirma");
  const yillar = veri.filter(y => y.basvuru > 0 || y.katilim > 0);
  if (!yillar.length) { kap.innerHTML = `<div class="kart bos">Karşılaştırma için henüz veri yok.</div>`; return; }
  if (yillar.length < 2) kap.innerHTML = `<p class="alt">Şu an yalnızca <b>${yillar[0].yil}</b> yılına ait veri var. İkinci bir yılın verisi girildiğinde karşılaştırma otomatik oluşur.</p>`;
  else kap.innerHTML = "";

  const oran = y => yuzde(y.katilim, y.basvuru);
  const fark = (yeni, eski) => { const d = Math.round((yeni - eski) * 10) / 10; return d > 0 ? `<span class="art">▲ +${d}</span>` : d < 0 ? `<span class="azal">▼ ${d}</span>` : `<span class="notr">= 0</span>`; };

  /* genel katılım */
  const satirlar = yillar.map((y, i) => {
    const o = i ? yillar[i - 1] : null;
    return `<tr class="${y.yil === yil ? "secili" : ""}"><td><b>${y.yil}</b></td><td>${y.basvuru}</td><td>${y.katilim}</td>
      <td>${Math.max(0, y.basvuru - y.katilim)}</td><td>%${oran(y)}</td>
      <td>${o ? `Katılım ${fark(y.katilim, o.katilim)} · Oran ${fark(oran(y), oran(o))} puan` : "–"}</td></tr>`;
  }).join("");
  kap.insertAdjacentHTML("beforeend", `
    <h3>Genel katılım</h3>
    <div class="izgara g2">
      <div class="kart"><div class="grafik"><canvas id="gYil"></canvas></div></div>
      <div class="kart"><table><tr><th>Eğitim öğretim yılı</th><th>Başvuru</th><th>Katılım</th><th>Katılmayan</th><th>Oran</th><th class="sol">Önceki yıla göre</th></tr>${satirlar}</table></div>
    </div>
    <h3>Sınıf (kademe) bazlı katılım karşılaştırması</h3>
    <div class="kart">
      <div class="satir" style="margin-bottom:10px"><label>Gösterilen:
        <select id="kMetrik"><option value="oran">Katılım oranı (%)</option><option value="katilim">Katılım sayısı</option><option value="basvuru">Başvuru sayısı</option></select></label></div>
      <div class="grafik" style="height:340px"><canvas id="gKadYil"></canvas></div>
    </div>
    <div class="kart" id="kadTablo"></div>`);

  grafikCiz($("#gYil"), {
    type: "bar",
    data: { labels: yillar.map(y => y.yil), datasets: [
      { label: "Başvuru", data: yillar.map(y => y.basvuru), backgroundColor: KIRMIZI, order: 2 },
      { label: "Katılım", data: yillar.map(y => y.katilim), backgroundColor: MAVI, order: 2 },
      { type: "line", label: "Katılım oranı (%)", data: yillar.map(oran), yAxisID: "y1", borderColor: YESIL, backgroundColor: YESIL, tension: .25, order: 1 }] },
    options: { responsive: true, maintainAspectRatio: false, layout: { padding: { top: 18 } }, plugins: { legend: { position: "bottom" } },
      scales: { y: { beginAtZero: true, ticks: { precision: 0 } }, y1: { position: "right", min: 0, max: 110, grid: { drawOnChartArea: false }, ticks: { callback: v => v <= 100 ? `%${v}` : "" } } } },
    plugins: [etiketEklenti()],
  });

  /* kademe bazlı */
  const kademeler = KADEMELER.filter(k => yillar.some(y => y.kademeler.some(x => x.kademe === k)));
  const hucre = (y, k) => y.kademeler.find(x => x.kademe === k) || null;
  const deger = (h, m) => !h ? null : m === "oran" ? yuzde(h.katilim, h.basvuru) : h[m];
  let kadGrafik = null;
  const ciz = () => {
    const m = $("#kMetrik").value;
    if (kadGrafik) { kadGrafik.destroy(); grafikler = grafikler.filter(g => g !== kadGrafik); }
    kadGrafik = grafikCiz($("#gKadYil"), {
      type: "bar",
      data: { labels: kademeler.map(kd), datasets: yillar.map((y, i) => ({ label: y.yil, data: kademeler.map(k => deger(hucre(y, k), m)), backgroundColor: RENKLER[i % RENKLER.length] })) },
      options: { responsive: true, maintainAspectRatio: false, layout: { padding: { top: 18 } }, plugins: { legend: { position: "bottom" } },
        scales: { y: { beginAtZero: true, ticks: { precision: 0, callback: v => m === "oran" ? `%${v}` : v } } } },
      plugins: [etiketEklenti(v => m === "oran" ? `%${v}` : v)],
    });
  };
  $("#kMetrik").onchange = ciz; ciz();

  const son = yillar[yillar.length - 1], onc = yillar.length > 1 ? yillar[yillar.length - 2] : null;
  const hucreMetin = h => h ? `${h.katilim}/${h.basvuru} · <b>%${yuzde(h.katilim, h.basvuru)}</b>` : "–";
  $("#kadTablo").innerHTML = `<table><tr><th class="sol">Kademe</th>${yillar.map(y => `<th>${y.yil}<br><small>katılım/başvuru · oran</small></th>`).join("")}${onc ? `<th>Değişim<br><small>${onc.yil} → ${son.yil}</small></th>` : ""}</tr>
    ${kademeler.map(k => {
      const a = hucre(onc || son, k), b = hucre(son, k);
      return `<tr><td class="sol"><b>${kd(k)}</b></td>${yillar.map(y => `<td>${hucreMetin(hucre(y, k))}</td>`).join("")}
        ${onc ? `<td>${a && b && a.basvuru && b.basvuru ? `${fark(yuzde(b.katilim, b.basvuru), yuzde(a.katilim, a.basvuru))} puan` : "–"}</td>` : ""}</tr>`;
    }).join("")}
    <tr class="toplam"><td class="sol">GENEL</td>${yillar.map(y => `<td>${y.katilim}/${y.basvuru} · %${oran(y)}</td>`).join("")}${onc ? `<td>${fark(oran(son), oran(onc))} puan</td>` : ""}</tr></table>`;
}

/* ============================================================ 1) VERİ GİRİŞİ */
function girisGoster() {
  const el = $("#gorunum");
  el.innerHTML = `
    <h1>Veri Girişi · ${esc(yilAd(yil))}</h1>
    <p class="alt">Önce seansı ve o seansta sınav yapılan kademeleri ekleyin; sonra başvuru/katılım sayılarını,
    seans dışı öğrencileri ve derslik (sınıf) durumunu hücrelere girin. Değişiklikler otomatik kaydedilir.</p>
    <div class="kart">
      <h2>➕ Yeni seans</h2>
      <div class="satir">
        <input id="yeniSaat" placeholder="Seans saati (örn. 09.00)" style="width:200px">
        <div class="kutu-kademe" id="yeniKademe">
          ${KADEMELER.map(k => `<label><input type="checkbox" value="${k}">${kd(k)}</label>`).join("")}
        </div>
        <button class="ana" id="seansEkle">Seansı ekle</button>
      </div>
    </div>
    <div id="seansKartlari"></div>
    <div class="satir" style="justify-content:space-between;margin-top:10px">
      <button class="tehlike kucuk" id="sifirla">${esc(yil)} yılının verilerini sıfırla</button>
      <a class="btn ana" href="#/rapor">Rapor oluştur ▸</a>
    </div>`;
  $("#seansEkle").onclick = async () => {
    const saat = $("#yeniSaat").value.trim();
    const kademeler = [...document.querySelectorAll("#yeniKademe input:checked")].map(i => +i.value);
    if (!saat) return toast("Seans saatini yazın");
    if (!kademeler.length) return toast("En az bir kademe seçin");
    try { await api("/api/seanslar", "POST", { saat, kademeler, yil }); await yukle(); girisGoster(); toast("Seans eklendi"); }
    catch (e) { toast(e.message); }
  };
  $("#sifirla").onclick = async () => {
    if (!confirm(`${yilAd(yil)} için tüm seanslar, sayılar ve öğrenci listeleri silinecek (diğer yıllara dokunulmaz). Emin misiniz?`)) return;
    await api("/api/sifirla", "POST", { yil }); await yukle(); girisGoster();
  };
  kartlariCiz();
}

function kartlariCiz() {
  const kap = $("#seansKartlari");
  kap.innerHTML = "";
  if (!seanslar.length) { kap.innerHTML = `<div class="kart bos">Bu yıl için henüz seans yok. Yukarıdan ilk seansı ekleyin.</div>`; return; }
  seanslar.forEach(s => kap.appendChild(kartOlustur(s)));
}

function kartOlustur(s) {
  const kart = document.createElement("div");
  kart.className = "kart"; kart.id = `kart-${s.id}`;
  kartIcerik(kart, s);
  return kart;
}

function dersBul(s, k) {
  let d = s.derslikler.find(x => x.kademe === k);
  if (!d) { d = { kademe: k, acilan: 0, acilmayan: 0, ogrenci: 0, acilan_adlar: "", kapali_adlar: "" }; s.derslikler.push(d); }
  return d;
}

function kartIcerik(kart, s) {
  const mevcut = new Set(s.kademeler.map(k => k.kademe));
  const eksik = KADEMELER.filter(k => !mevcut.has(k));
  const dersler = s.kademeler.map(k => dersBul(s, k.kademe));
  const adVar = dersler.some(d => d.acilan_adlar || d.kapali_adlar);
  kart.innerHTML = `
    <div class="seans-baslik">
      <div class="satir"><span class="saat">🕘 <input value="${esc(s.saat)}" data-saat style="width:110px;font-size:20px;font-weight:800"> SEANSI</span>
        <span class="kaydet-durum" id="durum-${s.id}"></span></div>
      <div class="satir">
        <a class="btn" href="#/seans/${s.id}">👥 Öğrenci listesi (${s.ogrenci_sayisi + s.disi_ogrenci_sayisi})</a>
        <button class="tehlike kucuk" data-sil>Seansı sil</button>
      </div>
    </div>
    <div class="izgara g2">
      <div>
        <h3>Kademe · Başvuru · Katılım</h3>
        <table>
          <tr><th class="sol">Kademe</th><th>Başvuru</th><th>Katılım</th><th>Katılmayan</th><th>Oran</th><th></th></tr>
          ${s.kademeler.map(k => `<tr data-kademe="${k.kademe}">
            <td class="sol"><b>${kd(k.kademe)}</b></td>
            <td><input class="sayi" type="number" min="0" data-alan="basvuru" value="${k.basvuru}"></td>
            <td><input class="sayi" type="number" min="0" data-alan="katilim" value="${k.katilim}"></td>
            <td data-eksik></td><td data-oran></td>
            <td><button class="kucuk tehlike" data-kademe-sil title="Kademeyi bu seanstan çıkar">✕</button></td></tr>`).join("")}
          <tr class="toplam"><td class="sol">TOPLAM</td><td data-tb></td><td data-tk></td><td data-te></td><td data-to></td><td></td></tr>
        </table>
        ${eksik.length ? `<div class="satir" style="margin-top:8px"><select data-yeni-kademe>${eksik.map(k => `<option value="${k}">${kd(k)}</option>`).join("")}</select>
          <button class="kucuk" data-kademe-ekle>+ Kademe ekle</button></div>` : ""}
        <h3>Seans dışı öğrenciler <small style="text-transform:none">(toplama dahil edilmez)</small></h3>
        <table>
          ${s.seans_disi.length ? `<tr><th class="sol">Kademe</th><th>Sayı</th><th></th></tr>` : ""}
          ${s.seans_disi.map((x, i) => `<tr data-disi="${i}">
            <td class="sol"><select data-disi-kademe>${kademeSecenek(x.kademe)}</select></td>
            <td><input class="sayi" type="number" min="0" data-disi-sayi value="${x.sayi}"></td>
            <td><button class="kucuk tehlike" data-disi-sil>✕</button></td></tr>`).join("")}
        </table>
        <button class="kucuk" data-disi-ekle style="margin-top:6px">+ Seans dışı öğrenci ekle</button>
      </div>
      <div>
        <h3>Derslik (sınıf) durumu</h3>
        <table>
          <tr><th class="sol">Kademe</th><th>Açılan sınıf</th><th>Açılmayan sınıf</th><th>Açılan sınıflardaki öğrenci</th><th>Sınıf ort.</th></tr>
          ${dersler.map(d => `<tr data-dk="${d.kademe}">
            <td class="sol"><b>${kd(d.kademe)}</b></td>
            <td><input class="sayi" type="number" min="0" data-dk-alan="acilan" value="${d.acilan}"></td>
            <td><input class="sayi" type="number" min="0" data-dk-alan="acilmayan" value="${d.acilmayan}"></td>
            <td><input class="sayi" type="number" min="0" data-dk-alan="ogrenci" value="${d.ogrenci}"></td>
            <td data-ort></td></tr>`).join("")}
          <tr class="toplam"><td class="sol">TOPLAM</td><td data-da></td><td data-dm></td><td data-do></td><td data-dort></td></tr>
        </table>
        <details ${adVar ? "open" : ""}>
          <summary>Sınıf adları (isteğe bağlı — raporda gösterilir)</summary>
          <table>
            <tr><th class="sol">Kademe</th><th>Açılan sınıflar</th><th>Açılmayan sınıflar</th></tr>
            ${dersler.map(d => `<tr data-dad="${d.kademe}"><td class="sol"><b>${kd(d.kademe)}</b></td>
              <td><input style="width:100%" data-ad-alan="acilan_adlar" placeholder="4A, 4B, 4C" value="${esc(sinifAdlari(d.acilan_adlar))}"></td>
              <td><input style="width:100%" data-ad-alan="kapali_adlar" placeholder="4D" value="${esc(d.kapali_adlar)}"></td></tr>`).join("")}
          </table>
          <h3>Sınıf başına öğrenci sayısı</h3>
          <div data-sinif-sayilari></div>
        </details>
      </div>
    </div>`;
  baglaKart(kart, s);
  ozetGuncelle(kart, s);
}

function ozetGuncelle(kart, s) {
  s.kademeler.forEach(k => {
    const tr = kart.querySelector(`tr[data-kademe="${k.kademe}"]`); if (!tr) return;
    const eksik = Math.max(0, k.basvuru - k.katilim);
    $("[data-eksik]", tr).textContent = eksik;
    $("[data-oran]", tr).innerHTML = k.katilim > k.basvuru
      ? `<span class="rozet uyari">Katılım > başvuru</span>`
      : `<div class="satir" style="flex-wrap:nowrap;justify-content:center"><div class="cubuk"><i style="width:${yuzde(k.katilim, k.basvuru)}%"></i></div><b>%${yuzde(k.katilim, k.basvuru)}</b></div>`;
  });
  const b = toplam(s.kademeler, k => k.basvuru), t = toplam(s.kademeler, k => k.katilim);
  $("[data-tb]", kart).textContent = b; $("[data-tk]", kart).textContent = t;
  $("[data-te]", kart).textContent = Math.max(0, b - t); $("[data-to]", kart).textContent = `%${yuzde(t, b)}`;
  /* derslik */
  const ort = (o, a) => a > 0 ? (Math.round(o / a * 10) / 10) : "–";
  let ta = 0, tm = 0, to = 0;
  s.kademeler.forEach(k => {
    const d = dersBul(s, k.kademe), tr = kart.querySelector(`tr[data-dk="${k.kademe}"]`); if (!tr) return;
    $("[data-ort]", tr).textContent = ort(d.ogrenci, d.acilan);
    ta += d.acilan; tm += d.acilmayan; to += d.ogrenci;
  });
  $("[data-da]", kart).textContent = ta; $("[data-dm]", kart).textContent = tm;
  $("[data-do]", kart).textContent = to; $("[data-dort]", kart).textContent = ort(to, ta);
}

function yenidenCiz(s) {   // yapı değişince (satır ekle/sil) kartı yeniden çiz ve kaydet
  const kart = $(`#kart-${s.id}`); kartIcerik(kart, s); kaydetPlanla(s.id);
}

function baglaKart(kart, s) {
  $("[data-saat]", kart).oninput = e => { s.saat = e.target.value; kaydetPlanla(s.id); };
  $("[data-sil]", kart).onclick = async () => {
    if (!confirm(`${s.saat} seansı ve öğrenci listesi silinsin mi?`)) return;
    await api(`/api/seanslar/${s.id}`, "DELETE"); await yukle(); kartlariCiz();
  };
  kart.querySelectorAll("tr[data-kademe]").forEach(tr => {
    const k = s.kademeler.find(x => x.kademe === +tr.dataset.kademe);
    tr.querySelectorAll("input[data-alan]").forEach(inp => inp.oninput = () => {
      k[inp.dataset.alan] = Math.max(0, +inp.value || 0); ozetGuncelle(kart, s); kaydetPlanla(s.id);
    });
    $("[data-kademe-sil]", tr).onclick = () => { s.kademeler = s.kademeler.filter(x => x !== k); s.derslikler = s.derslikler.filter(d => d.kademe !== k.kademe); yenidenCiz(s); };
  });
  const ke = $("[data-kademe-ekle]", kart);
  if (ke) ke.onclick = () => {
    s.kademeler.push({ kademe: +$("[data-yeni-kademe]", kart).value, basvuru: 0, katilim: 0 });
    s.kademeler.sort((a, b) => a.kademe - b.kademe); yenidenCiz(s);
  };
  // seans dışı
  $("[data-disi-ekle]", kart).onclick = () => { s.seans_disi.push({ kademe: s.kademeler[0]?.kademe ?? 4, sayi: 1 }); yenidenCiz(s); };
  kart.querySelectorAll("tr[data-disi]").forEach(tr => {
    const x = s.seans_disi[+tr.dataset.disi];
    $("[data-disi-kademe]", tr).onchange = e => { x.kademe = +e.target.value; kaydetPlanla(s.id); };
    $("[data-disi-sayi]", tr).oninput = e => { x.sayi = Math.max(0, +e.target.value || 0); kaydetPlanla(s.id); };
    $("[data-disi-sil]", tr).onclick = () => { s.seans_disi.splice(+tr.dataset.disi, 1); yenidenCiz(s); };
  });
  // derslik (hücre hücre)
  kart.querySelectorAll("tr[data-dk]").forEach(tr => {
    const d = dersBul(s, +tr.dataset.dk);
    tr.querySelectorAll("input[data-dk-alan]").forEach(inp => inp.oninput = () => {
      d[inp.dataset.dkAlan] = Math.max(0, +inp.value || 0); ozetGuncelle(kart, s); kaydetPlanla(s.id);
    });
  });
  kart.querySelectorAll("tr[data-dad]").forEach(tr => {
    const d = dersBul(s, +tr.dataset.dad);
    const bilinen = new Map(sinifAyir(d.acilan_adlar).map(x => [x.ad, x.n]));   // ad düzeltilirken sayı kaybolmasın
    tr.querySelectorAll("input[data-ad-alan]").forEach(inp => inp.oninput = () => {
      if (inp.dataset.adAlan === "acilan_adlar") {
        sinifAyir(d.acilan_adlar).forEach(x => bilinen.set(x.ad, x.n));
        d.acilan_adlar = sinifBirlestir(sinifAyir(inp.value).map(x => ({ ad: x.ad, n: bilinen.get(x.ad) ?? null })));
        sinifSayilariCiz(kart, s);
      } else d[inp.dataset.adAlan] = inp.value;
      kaydetPlanla(s.id);
    });
  });
  sinifSayilariCiz(kart, s);
}

/* Açılan her sınıf için ayrı öğrenci sayısı hücresi */
function sinifSayilariCiz(kart, s) {
  const kap = $("[data-sinif-sayilari]", kart);
  const dersler = s.kademeler.map(k => dersBul(s, k.kademe)).filter(d => d.acilan_adlar);
  kap.innerHTML = dersler.map(d => `<div class="sinif-satir"><b>${kd(d.kademe)}</b>
    ${sinifAyir(d.acilan_adlar).map((x, i) => `<label>${esc(x.ad)}
      <input class="sayi" type="number" min="0" data-k="${d.kademe}" data-i="${i}" value="${x.n ?? ""}"></label>`).join("")}</div>`).join("")
    || `<p class="alt">Önce yukarıya açılan sınıfların adlarını yazın.</p>`;
  kap.querySelectorAll("input").forEach(inp => inp.oninput = () => {
    const d = dersBul(s, +inp.dataset.k), liste = sinifAyir(d.acilan_adlar);
    liste[+inp.dataset.i].n = inp.value === "" ? null : Math.max(0, Math.round(+inp.value) || 0);
    d.acilan_adlar = sinifBirlestir(liste);
    if (liste.every(x => x.n != null)) {      // hepsi girildiyse toplam kendiliğinden hesaplanır
      d.ogrenci = toplam(liste, x => x.n);
      $(`tr[data-dk="${d.kademe}"] [data-dk-alan="ogrenci"]`, kart).value = d.ogrenci;
      ozetGuncelle(kart, s);
    }
    kaydetPlanla(s.id);
  });
}

/* ============================================================ 2) ÖĞRENCİ LİSTESİ (hücre hücre) */
const OGR_KOLON = ["sinif", "ad_soyad", "tc", "telefon"];

async function seansDetayGoster(id) {
  const s = seansBul(id);
  if (!s) { $("#gorunum").innerHTML = `<div class="kart bos">Seans bulunamadı. <a href="#/giris">Geri dön</a></div>`; return; }
  const el = $("#gorunum");
  el.innerHTML = `
    <p><a href="#/giris">← Veri girişine dön</a></p>
    <h1>🕘 ${esc(s.saat)} SEANSI · Öğrenci listesi <small style="font-weight:500;color:var(--soluk)">${esc(yil)}</small></h1>
    <p class="alt">Hücrelere tek tek yazın; <b>Enter</b> bir alt satıra geçer, son satırda yeni satır açar. Excel'den kopyaladığınız satırları
    (Sınıf · Ad Soyad · TC · Telefon) herhangi bir hücreye <b>yapıştırabilirsiniz</b>. Değişiklikler otomatik kaydedilir.</p>
    <div class="kart">
      <div class="satir yazdir-gizle" style="justify-content:space-between;margin-bottom:10px">
        <div class="satir">
          <select id="fKademe"><option value="">Tüm kademeler</option>${s.kademeler.map(k => `<option value="${k.kademe}">${kd(k.kademe)}</option>`).join("")}</select>
          <input id="fAra" placeholder="Ad / TC ara…">
          <span id="lSayi" class="rozet not"></span><span class="kaydet-durum" id="lDurum"></span>
        </div>
        <div class="satir">
          <button class="ana" id="satirEkle">+ Satır ekle</button>
          <button id="satir10">+ 10 satır</button>
          <a class="btn" href="/api/seanslar/${id}/export.xlsx">⬇ Excel</a>
          <button class="tehlike kucuk" id="lTemizle">Listeyi temizle</button>
        </div>
      </div>
      <div style="overflow:auto;max-height:640px"><table class="hucre" id="lTablo"></table></div>
    </div>`;
  let liste = [];
  const durum = m => { const d = $("#lDurum"); if (d) d.textContent = m; };
  const yeniNesne = (kademe, disi = 0) => ({ id: null, kademe, sinif: "", ad_soyad: "", tc: "", telefon: "", seans_disi: disi });
  const veriGonder = o => ({ kademe: o.kademe, sinif: o.sinif, ad_soyad: o.ad_soyad, tc: o.tc, telefon: o.telefon, seans_disi: o.seans_disi });
  const dolu = o => o.sinif || o.ad_soyad || o.tc || o.telefon;
  const varsayilanKademe = () => +$("#fKademe").value || liste[liste.length - 1]?.kademe || s.kademeler[0]?.kademe || 4;

  async function kaydet(o) {
    if (o._mesgul) { o._tekrar = true; return; }
    o._mesgul = true;
    try {
      if (!o.id) {
        if (!dolu(o)) return;
        const r = await api(`/api/seanslar/${id}/ogrenciler`, "POST", { satirlar: [veriGonder(o)] });
        o.id = r.idler[0];
      } else await api(`/api/ogrenciler/${o.id}`, "PUT", veriGonder(o));
      durum("✓ Kaydedildi");
    } catch (e) { toast(e.message); }
    finally { o._mesgul = false; if (o._tekrar) { o._tekrar = false; kaydet(o); } }
  }
  const planla = o => { durum("Kaydediliyor…"); clearTimeout(o._z); o._z = setTimeout(() => kaydet(o), 500); };

  const gorunen = () => {
    const ara = $("#fAra").value.toLocaleLowerCase("tr"), fk = $("#fKademe").value;
    return liste.filter(o => (!fk || o.kademe === +fk) && (!ara || (o.ad_soyad + o.tc + o.sinif).toLocaleLowerCase("tr").includes(ara)));
  };
  const sayac = () => { $("#lSayi").textContent = `${liste.filter(dolu).length} öğrenci`; };

  function ciz(odak) {
    const g = gorunen();
    sayac();
    $("#lTablo").innerHTML = `<tr><th>#</th><th>Kademe</th><th>Sınıf</th><th class="sol">Ad Soyad</th><th>TC Kimlik No</th><th>Telefon</th><th>Seans dışı</th><th></th></tr>` +
      g.map((o, i) => `<tr data-i="${i}"><td class="no">${i + 1}</td>
        <td><select data-c="kademe">${s.kademeler.some(k => k.kademe === o.kademe) ? "" : `<option value="${o.kademe}" selected>${kd(o.kademe)}</option>`}${s.kademeler.map(k => `<option value="${k.kademe}" ${k.kademe === o.kademe ? "selected" : ""}>${kd(k.kademe)}</option>`).join("")}</select></td>
        <td style="width:90px"><input type="text" data-c="sinif" value="${esc(o.sinif)}"></td>
        <td style="min-width:260px"><input type="text" data-c="ad_soyad" value="${esc(o.ad_soyad)}"></td>
        <td style="width:140px"><input type="text" inputmode="numeric" maxlength="11" data-c="tc" value="${esc(o.tc)}"></td>
        <td style="width:150px"><input type="text" inputmode="numeric" data-c="telefon" value="${esc(o.telefon)}"></td>
        <td><input type="checkbox" data-c="seans_disi" ${o.seans_disi ? "checked" : ""}></td>
        <td><button class="kucuk tehlike" data-sil title="Satırı sil">✕</button></td></tr>`).join("");
    if (odak != null) { const h = $(`#lTablo tr[data-i="${odak.i}"] [data-c="${odak.c}"]`); if (h) { h.focus(); h.select?.(); } }
  }

  function satirlarEkle(adet, odakla = true) {
    const k = varsayilanKademe(), onceki = liste[liste.length - 1];
    for (let i = 0; i < adet; i++) liste.push(yeniNesne(k, onceki?.seans_disi || 0));
    if ($("#fAra").value) $("#fAra").value = "";
    ciz(odakla ? { i: gorunen().length - adet, c: "sinif" } : null);
  }

  const tablo = $("#lTablo");
  tablo.addEventListener("input", e => {
    const h = e.target.closest("[data-c]"); if (!h) return;
    const o = gorunen()[+h.closest("tr").dataset.i]; if (!o) return;
    const c = h.dataset.c;
    if (c === "seans_disi") o.seans_disi = h.checked ? 1 : 0;
    else if (c === "kademe") o.kademe = +h.value;
    else if (c === "tc" || c === "telefon") { o[c] = h.value.replace(/\D/g, ""); if (h.value !== o[c]) h.value = o[c]; }
    else o[c] = h.value;
    sayac(); planla(o);
  });
  tablo.addEventListener("keydown", e => {
    if (e.key !== "Enter" || !e.target.matches("input[type=text]")) return;
    e.preventDefault();
    const tr = e.target.closest("tr"), c = e.target.dataset.c, i = +tr.dataset.i, g = gorunen();
    if (i + 1 >= g.length) { const k = g[i]?.kademe ?? varsayilanKademe(); liste.push(yeniNesne(k, g[i]?.seans_disi || 0)); ciz({ i: i + 1, c }); }
    else { const n = $(`#lTablo tr[data-i="${i + 1}"] [data-c="${c}"]`); n?.focus(); n?.select(); }
  });
  tablo.addEventListener("click", async e => {
    const b = e.target.closest("[data-sil]"); if (!b) return;
    const o = gorunen()[+b.closest("tr").dataset.i]; if (!o) return;
    clearTimeout(o._z);
    if (o.id) { try { await api(`/api/ogrenciler/${o.id}`, "DELETE"); } catch (er) { return toast(er.message); } }
    liste = liste.filter(x => x !== o); ciz();
  });
  tablo.addEventListener("paste", async e => {
    const h = e.target.closest("input[type=text]"); if (!h) return;
    const metin = (e.clipboardData || window.clipboardData).getData("text");
    const satirlar = metin.replace(/\r/g, "").replace(/\n+$/, "").split("\n").map(r => r.split("\t"));
    if (satirlar.length === 1 && satirlar[0].length === 1) return;          // tek hücre: normal yapıştırma
    e.preventDefault();
    const g = gorunen(), o0 = g[+h.closest("tr").dataset.i]; if (!o0) return;
    let c0 = OGR_KOLON.indexOf(h.dataset.c); if (c0 < 0) c0 = 0;
    const doldur = (o, hucreler) => hucreler.forEach((v, j) => { const c = OGR_KOLON[c0 + j]; if (c) o[c] = c === "tc" || c === "telefon" ? v.replace(/\D/g, "") : v.trim(); });
    const basliksiz = satirlar.filter(r => !/^(s[ıi]n[ıi]f|s[ıi]ra)$/i.test((r[0] || "").trim()));
    doldur(o0, basliksiz[0] || []); planla(o0);
    const yeniler = basliksiz.slice(1).filter(r => r.some(x => x.trim())).map(r => { const o = yeniNesne(o0.kademe, o0.seans_disi); doldur(o, r); return o; });
    if (yeniler.length) {
      try {
        const r = await api(`/api/seanslar/${id}/ogrenciler`, "POST", { satirlar: yeniler.map(veriGonder) });
        yeniler.forEach((o, n) => { o.id = r.idler[n]; });
        liste.splice(liste.indexOf(o0) + 1, 0, ...yeniler);
        toast(`${yeniler.length + 1} satır yapıştırıldı`);
      } catch (er) { return toast(er.message); }
    }
    ciz();
  });

  $("#satirEkle").onclick = () => satirlarEkle(1);
  $("#satir10").onclick = () => satirlarEkle(10);
  $("#lTemizle").onclick = async () => {
    const fk = $("#fKademe").value;
    if (!confirm(fk ? `${kd(fk)} listesi silinsin mi?` : "Bu seansın tüm öğrenci listesi silinsin mi?")) return;
    await api(`/api/seanslar/${id}/ogrenciler${fk ? "?kademe=" + fk : ""}`, "DELETE");
    liste = await api(`/api/seanslar/${id}/ogrenciler`); ciz(); await yukle();
  };
  $("#fAra").oninput = () => ciz(); $("#fKademe").onchange = () => ciz();
  liste = await api(`/api/seanslar/${id}/ogrenciler`);
  if (!liste.length) liste.push(yeniNesne(s.kademeler[0]?.kademe ?? 4));
  ciz();
}

/* ============================================================ ZİYARETÇİ: salt okunur */
function verileriGoster() {
  const tablo = (basliklar, satirlar) => `<table><tr>${basliklar.map(b => `<th>${b}</th>`).join("")}</tr>${satirlar}</table>`;
  const kartlar = seanslar.map(s => {
    const b = toplam(s.kademeler, k => k.basvuru), t = toplam(s.kademeler, k => k.katilim);
    const kademe = tablo(["Kademe", "Başvuru", "Katılım", "Katılmayan", "Oran"],
      s.kademeler.map(k => `<tr><td><b>${kd(k.kademe)}</b></td><td>${k.basvuru}</td><td>${k.katilim}</td><td>${Math.max(0, k.basvuru - k.katilim)}</td><td>%${yuzde(k.katilim, k.basvuru)}</td></tr>`).join("") +
      `<tr class="toplam"><td>TOPLAM</td><td>${b}</td><td>${t}</td><td>${Math.max(0, b - t)}</td><td>%${yuzde(t, b)}</td></tr>`);
    const disi = s.seans_disi.length ? `<h3>Seans dışı öğrenciler</h3>` + tablo(["Kademe", "Sayı"],
      s.seans_disi.map(x => `<tr><td>${kd(x.kademe)}</td><td>${x.sayi}</td></tr>`).join("")) : "";
    const derslik = s.derslikler.length ? tablo(["Kademe", "Açılan sınıf", "Açılmayan sınıf", "Öğrenci", "Sınıflar"],
      s.derslikler.map(d => `<tr><td><b>${kd(d.kademe)}</b></td><td>${d.acilan}</td><td>${d.acilmayan}</td><td>${d.ogrenci}</td>
        <td class="sol">${adListe(d.acilan_adlar, "acik")}${adListe(d.kapali_adlar, "kapali")}</td></tr>`).join("")) : `<p class="alt">Derslik girilmedi.</p>`;
    return `<div class="kart"><div class="seans-baslik"><span class="saat">🕘 ${esc(s.saat)} SEANSI</span>
        <a class="btn" href="#/seans/${s.id}">👥 Öğrenci listesi (${s.ogrenci_sayisi + s.disi_ogrenci_sayisi})</a></div>
      <div class="izgara g2"><div><h3>Başvuru ve katılım</h3>${kademe}${disi}</div><div><h3>Derslik durumu</h3>${derslik}</div></div></div>`;
  }).join("");
  $("#gorunum").innerHTML = `<h1>Veriler · ${esc(yilAd(yil))}</h1>
    <p class="alt">Bu ekran yalnızca görüntüleme içindir.</p>
    ${kartlar || `<div class="kart bos">Bu yıl için henüz veri girilmedi.</div>`}`;
}

async function ogrencileriGoster(id) {
  const s = seansBul(id);
  if (!s) { $("#gorunum").innerHTML = `<div class="kart bos">Seans bulunamadı. <a href="#/giris">Geri dön</a></div>`; return; }
  const liste = await api(`/api/seanslar/${id}/ogrenciler`);
  $("#gorunum").innerHTML = `<p><a href="#/giris">← Verilere dön</a></p>
    <h1>🕘 ${esc(s.saat)} SEANSI · Öğrenci listesi</h1>
    <div class="kart" style="overflow:auto">${liste.length ? `<table>
      <tr><th>#</th><th>Kademe</th><th>Sınıf</th><th class="sol">Ad Soyad</th><th>TC Kimlik No</th><th>Telefon</th><th>Seans dışı</th></tr>
      ${liste.map((o, i) => `<tr><td>${i + 1}</td><td>${kd(o.kademe)}</td><td>${esc(o.sinif)}</td><td class="sol">${esc(o.ad_soyad)}</td>
        <td>${esc(o.tc)}</td><td>${esc(o.telefon)}</td><td>${o.seans_disi ? "Evet" : ""}</td></tr>`).join("")}</table>` : "Bu seans için öğrenci listesi yok."}</div>`;
}

/* ============================================================ 3) RAPOR */
function hesapla() {
  const ses = seanslar.map(s => {
    const b = toplam(s.kademeler, k => k.basvuru), t = toplam(s.kademeler, k => k.katilim);
    const kademeSet = new Set(s.kademeler.map(k => k.kademe));
    const ders = s.derslikler.filter(d => kademeSet.has(d.kademe) || d.acilan || d.acilmayan || d.ogrenci || d.acilan_adlar || d.kapali_adlar)
      .sort((a, c) => a.kademe - c.kademe);
    return { s, b, t, ders, disi: toplam(s.seans_disi, x => x.sayi) };
  });
  const B = toplam(ses, x => x.b), T = toplam(ses, x => x.t);
  const kademe = KADEMELER.map(k => {
    let b = 0, t = 0, n = 0;
    seanslar.forEach(s => s.kademeler.filter(x => x.kademe === k).forEach(x => { b += x.basvuru; t += x.katilim; n++; }));
    const disi = toplam(seanslar.flatMap(s => s.seans_disi.filter(x => x.kademe === k)), x => x.sayi);
    return { k, b, t, n, disi };
  }).filter(x => x.n > 0);
  return { ses, B, T, kademe, disi: toplam(ses, x => x.disi) };
}

function cubukGrafik(canvasId, etiketler, katilim, basvuru) {
  grafikCiz($(canvasId), {
    type: "bar",
    data: { labels: etiketler, datasets: [
      { label: "Katılım", data: katilim, backgroundColor: MAVI },
      { label: "Başvuru", data: basvuru, backgroundColor: KIRMIZI }] },
    options: { responsive: true, maintainAspectRatio: false, layout: { padding: { top: 18 } }, plugins: { legend: { position: "bottom" } },
      scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } },
    plugins: [etiketEklenti()],
  });
}

/* Sınıflar "4A:24, 4B:22" biçiminde saklanır (ad:öğrenci sayısı; sayı yoksa yalnızca ad). */
const sinifAyir = metin => String(metin || "").split(/[,;\s]+/).filter(Boolean).map(p => {
  const [ad, n] = p.split(":");
  return { ad, n: n ? +n : null };
});
const sinifBirlestir = liste => liste.map(x => (x.n == null ? x.ad : `${x.ad}:${x.n}`)).join(", ");
const sinifAdlari = metin => sinifAyir(metin).map(x => x.ad).join(", ");
const adListe = (metin, sinif) => sinifAyir(metin).map(x =>
  sinif === "acik" && x.n != null
    ? `<span class="dersl ${sinif} ipuclu" tabindex="0" data-ipucu="${esc(x.ad)}: ${x.n} öğrenci">${esc(x.ad)}</span>`
    : `<span class="dersl ${sinif}">${esc(x.ad)}</span>`).join("");

function raporGoster() {
  const el = $("#gorunum");
  if (!seanslar.length) { el.innerHTML = `<div class="kart bos">${esc(yilAd(yil))} için rapor oluşturulacak veri yok. </div>`; return; }
  const H = hesapla();
  const kalan = Math.max(0, H.B - H.T);

  const dersSatir = H.ses.map(x => {
    const satirlar = x.ders.map(d => {
      const var_ = d.acilan + d.acilmayan > 0;
      return `<tr><td class="sol"><b>${kd(d.kademe)}</b></td>
        <td>${var_ ? `<span class="rozet ok">${d.acilan}</span>` : "–"}</td>
        <td>${var_ ? `<span class="rozet ${d.acilmayan ? "uyari" : "ok"}">${d.acilmayan}</span>` : "–"}</td>
        <td><b>${d.ogrenci}</b></td>
        <td>${d.acilan > 0 ? Math.round(d.ogrenci / d.acilan * 10) / 10 : "–"}</td>
        <td class="sol">${var_ ? `${kd(d.kademe)}'larda <b>${d.acilan}</b> sınıf açıldı, <b>${d.acilmayan}</b> sınıf açılmadı.` : '<span class="alt">Derslik girilmedi</span>'}<br>
          ${adListe(d.acilan_adlar, "acik")}${adListe(d.kapali_adlar, "kapali")}</td></tr>`;
    }).join("");
    const topA = toplam(x.ders, d => d.acilan), topK = toplam(x.ders, d => d.acilmayan), topO = toplam(x.ders, d => d.ogrenci);
    return `<div class="kart"><h2>🕘 ${esc(x.s.saat)} seansı — ${topA} sınıf açıldı, ${topK} sınıf açılmadı, açılan sınıflarda ${topO} öğrenci</h2>
      <table><tr><th class="sol">Kademe</th><th>Açılan sınıf</th><th>Açılmayan sınıf</th><th>Açılan sınıflardaki öğrenci</th><th>Sınıf ort.</th><th class="sol">Sınıf ayrıntısı</th></tr>${satirlar}</table></div>`;
  }).join("");

  el.innerHTML = `
    <div class="rapor-baslik">
      <img src="/static/logo.png" alt="Sınav Koleji Eryaman">
      <div><div class="yil">${esc(yilAdBuyuk(yil))}</div><h1>BURSLULUK DEĞERLENDİRME RAPORU</h1></div>
    </div>
    <div class="satir yazdir-gizle" style="justify-content:space-between">
      <p class="alt" style="margin:0">${seanslar.length} seans · ${H.kademe.length} kademe</p>
      <div class="satir"><a class="btn" href="#/giris">${YONETICI ? "← Veri girişi" : "← Verileri gör"}</a><button class="ana" onclick="window.print()">🖨 Yazdır / PDF</button></div>
    </div>

    <div class="ozet" style="margin-top:14px">
      <div class="k vurgu"><b>${H.T}</b><span>Katılan öğrenci</span></div>
      <div class="k"><b>${H.B}</b><span>Toplam başvuru</span></div>
      <div class="k"><b>${kalan}</b><span>Katılmayan öğrenci</span></div>
      <div class="k"><b>%${yuzde(H.T, H.B)}</b><span>Genel katılım oranı</span></div>
      <div class="k"><b>${H.disi}</b><span>Seans dışı öğrenci</span></div>
    </div>
    <p class="alt">⚠ Seans dışı öğrenciler katılım ve başvuru toplamlarına dahil değildir.</p>

    <h2>1 · Seans bazlı değerlendirme</h2>
    <div class="izgara g2">
      <div class="kart"><div class="grafik"><canvas id="gSeans"></canvas></div></div>
      <div class="kart"><div class="grafik"><canvas id="gPasta"></canvas></div></div>
    </div>
    <div class="kart"><table>
      <tr><th>Seans</th><th>Katılan</th><th>Başvuru</th><th>Katılmayan</th><th>Katılım oranı</th></tr>
      ${H.ses.map(x => `<tr><td><b>${esc(x.s.saat)}</b></td><td>${x.t}</td><td>${x.b}</td><td>${Math.max(0, x.b - x.t)}</td>
        <td><div class="satir" style="flex-wrap:nowrap;justify-content:center"><div class="cubuk"><i style="width:${yuzde(x.t, x.b)}%"></i></div><b>%${yuzde(x.t, x.b)}</b></div></td></tr>`).join("")}
      <tr class="toplam"><td>GENEL TOPLAM</td><td>${H.T}</td><td>${H.B}</td><td>${kalan}</td><td>%${yuzde(H.T, H.B)}</td></tr></table></div>

    <h2>2 · Seans ve kademe bazlı katılım / başvuru</h2>
    <div class="izgara g2">
      ${H.ses.map(x => `<div class="kart"><h2>${esc(x.s.saat)} seansı</h2><div class="grafik kucuk"><canvas id="gs-${x.s.id}"></canvas></div>
        <table style="margin-top:10px"><tr><th>Kademe</th><th>Katılım</th><th>Başvuru</th><th>Oran</th></tr>
        ${x.s.kademeler.map(k => `<tr><td>${kd(k.kademe)}</td><td>${k.katilim}</td><td>${k.basvuru}</td><td>%${yuzde(k.katilim, k.basvuru)}</td></tr>`).join("")}
        <tr class="toplam"><td>Toplam</td><td>${x.t}</td><td>${x.b}</td><td>%${yuzde(x.t, x.b)}</td></tr></table></div>`).join("")}
    </div>

    <h2>3 · Sınıf (kademe) bazlı genel katılım</h2>
    <div class="izgara g2">
      <div class="kart"><div class="grafik"><canvas id="gKademe"></canvas></div></div>
      <div class="kart"><table><tr><th>Kademe</th><th>Katılım</th><th>Başvuru</th><th>Katılmayan</th><th>Oran</th><th>Seans dışı</th></tr>
        ${H.kademe.map(x => `<tr><td><b>${kd(x.k)}</b></td><td>${x.t}</td><td>${x.b}</td><td>${Math.max(0, x.b - x.t)}</td><td>%${yuzde(x.t, x.b)}</td><td>${x.disi || "–"}</td></tr>`).join("")}
        <tr class="toplam"><td>Toplam</td><td>${H.T}</td><td>${H.B}</td><td>${kalan}</td><td>%${yuzde(H.T, H.B)}</td><td>${H.disi}</td></tr></table></div>
    </div>
    <div class="izgara g4" id="kademeKartlari">
      ${H.kademe.map(x => `<div class="kart"><h2>${kd(x.k)}</h2><div class="grafik kucuk"><canvas id="gk-${x.k}"></canvas></div></div>`).join("")}
    </div>

    <h2>4 · Seanslardaki açılan / açılmayan sınıflar</h2>
    ${dersSatir}`;

  cubukGrafik("#gSeans", H.ses.map(x => x.s.saat), H.ses.map(x => x.t), H.ses.map(x => x.b));
  grafikCiz($("#gPasta"), {
    type: "pie",
    data: { labels: ["Katılan öğrenci", "Katılmayan öğrenci"], datasets: [{ data: [H.T, kalan], backgroundColor: [MAVI, KIRMIZI] }] },
    options: { responsive: true, maintainAspectRatio: false,
      plugins: { legend: { position: "bottom" }, title: { display: true, text: "Genel katılım oranları" },
        tooltip: { callbacks: { label: c => `${c.label}: ${c.raw} (%${yuzde(c.raw, H.B)})` } } } },
    plugins: [{ id: "yuzde", afterDatasetsDraw(c) {
      const x = c.ctx; x.save(); x.font = "700 13px system-ui"; x.fillStyle = "#fff"; x.textAlign = "center";
      c.getDatasetMeta(0).data.forEach((a, i) => { const p = a.tooltipPosition(); if (c.data.datasets[0].data[i] > 0) x.fillText(`%${yuzde(c.data.datasets[0].data[i], H.B)}`, p.x, p.y); });
      x.restore();
    } }],
  });
  H.ses.forEach(x => cubukGrafik(`#gs-${x.s.id}`, x.s.kademeler.map(k => kd(k.kademe)), x.s.kademeler.map(k => k.katilim), x.s.kademeler.map(k => k.basvuru)));
  cubukGrafik("#gKademe", H.kademe.map(x => kd(x.k)), H.kademe.map(x => x.t), H.kademe.map(x => x.b));
  H.kademe.forEach(x => grafikCiz($(`#gk-${x.k}`), {
    type: "doughnut",
    data: { labels: ["Katılan", "Katılmayan"], datasets: [{ data: [x.t, Math.max(0, x.b - x.t)], backgroundColor: [MAVI, KIRMIZI] }] },
    options: { responsive: true, maintainAspectRatio: false, cutout: "60%",
      plugins: { legend: { position: "bottom" }, title: { display: true, text: `Katılım %${yuzde(x.t, x.b)} (${x.t}/${x.b})` } } },
  }));
}

/* ============================================================ yönlendirme */
async function yonlendir() {
  grafikTemizle();
  if (!location.hash) { location.hash = "#/ana"; return; }
  const h = location.hash;
  document.querySelectorAll("nav a").forEach(a => a.classList.toggle("aktif", h.startsWith("#/" + a.dataset.nav)));
  $("#yilSec").innerHTML = yilSecenek(yil);
  try { await yukle(); } catch (e) { toast(e.message); }
  if (h.startsWith("#/giris")) { if (yilKontrol()) (YONETICI ? girisGoster : verileriGoster)(); }
  else if (h.startsWith("#/rapor")) { if (yilKontrol()) raporGoster(); }
  else if (h.startsWith("#/seans/")) { if (yilKontrol()) (YONETICI ? seansDetayGoster : ogrencileriGoster)(+h.split("/")[2]); }
  else await anaGoster();
  window.scrollTo(0, 0);
}
/* ------------------------------------------------------------ yönetici girişi / çıkışı */
$("#girisDugme").onclick = async () => {
  if (!YONETICI) { $("#girisForm").hidden = !$("#girisForm").hidden; return; }
  await api("/api/cikis", "POST"); location.reload();
};
if (!YONETICI) $("#girisForm").onsubmit = async e => {
  e.preventDefault();
  try {
    await api("/api/giris", "POST", { kullanici: $("#girisAd").value, sifre: $("#girisSifre").value });
    location.reload();
  } catch (er) { $("#girisMesaj").textContent = er.message; }
};

$("#yilSec").onchange = e => yilDegistir(e.target.value);
window.addEventListener("hashchange", yonlendir);
yonlendir();
