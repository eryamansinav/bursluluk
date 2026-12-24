# Bursluluk Değerlendirme Raporu – Sınav Koleji Eryaman (localhost)

## Kurulum ve çalıştırma
    pip install -r requirements.txt
    python app.py
Tarayıcıda açın:  http://localhost:5000   (internet gerekmez; veriler `analiz.db` dosyasında saklanır)

## Kullanım
1. **Ana Sayfa / üstteki liste** → "Yıl seçiniz": 2025-2026, 2026-2027 … Eğitim Öğretim Yılı seçin.
   Veri girişi ve rapor seçilen yılın verileriyle çalışır; her yılın verisi ayrı tutulur.
2. **Veri Girişi** → "Yeni seans": saati (09.00) yazın, kademeleri seçin. Her seans kartında hücrelere yazın:
   kademe başvuru + katılım, seans dışı öğrenci sayıları ve **derslik durumu**
   (kademe başına açılan sınıf, açılmayan sınıf, açılan sınıflardaki öğrenci sayısı; sınıf adları isteğe bağlı).
3. **Öğrenci listesi** → hücre hücre tablo (Kademe · Sınıf · Ad Soyad · TC · Telefon · Seans dışı).
   Enter alt satıra geçer; Excel'den kopyalanan satırlar herhangi bir hücreye yapıştırılabilir. Excel olarak indirilebilir.
4. **Rapor Oluştur** → seçili yılın "Bursluluk Değerlendirme Raporu"; Yazdır/PDF düğmesi vardır.
5. **Ana Sayfa → Yıllar arası değerlendirme** → yıllara göre genel katılım ve sınıf (kademe) bazlı katılım karşılaştırması.

Not: Yıl bilgisi olmayan eski kayıtlar ilk açılışta otomatik olarak **2025-2026** yılına atanır.
Yedek için `analiz.db` dosyasını kopyalayın.
