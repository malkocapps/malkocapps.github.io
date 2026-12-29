# Yönetim paneli

`https://www.malkocapps.com/admin/` adresindeki panel, `admin/data.enc.json` dosyasındaki şifreli verileri tarayıcıda çözer.
Veriyi her sabah ve her akşam `.github/workflows/stats.yml` iş akışı `tools/fetch_stats.py` ile toplar.

GitHub → Settings → Secrets and variables → Actions altında gereken gizli değerler:

| Ad | Ne |
|---|---|
| `ADMIN_PASSWORD` | Panel şifresi (en az 10 karakter) |
| `ASC_ISSUER_ID` | App Store Connect → Entegrasyonlar sayfasındaki Issuer ID |
| `ASC_KEY_ID` | API anahtarının Key ID'si |
| `ASC_PRIVATE_KEY` | İndirilen `.p8` dosyasının tüm içeriği |
| `ASC_VENDOR_NUMBER` | Ödemeler ve Finansal Raporlar sayfasındaki vendor numarası |
| `ASC_ADMIN_KEY_ID`, `ASC_ADMIN_PRIVATE_KEY` | Yalnızca bir kez: Admin rollü anahtar, görüntülenme raporlarını başlatır. “açıldı” kayıtlarından sonra anahtar iptal edilip ikisi silinebilir; yeni uygulama eklenince yeniden gerekir |
| `GOATCOUNTER_TOKEN` | GoatCounter → kullanıcı menüsü → API, "Read statistics" izinli anahtar |

Paneldeki “App Store'a geçenler”, `assets/v5.js`'in App Store bağlantısına tıklanınca GoatCounter'a gönderdiği `app-store/<uygulama>/<yer>` olaylarıdır.
Yeni uygulama eklerken Apple ID'sini oradaki `STORE` listesine de ekleyin.

TL karşılıkları `open.er-api.com` kurlarıyla yaklaşık hesaplanır; bu kaynağı kullanırken paneldeki “Rates By Exchange Rate API” bağlantısı kalmalı.

“Dünden bugüne” sekmesi (`#gunluk`) seçilen günü bir önceki takvim günüyle karşılaştırır. Apple raporu henüz gelmemiş gün 0 sayılmaz, gösterilmez; sabah çalışmasında en yeni satış günü genellikle iki gün öncesidir.
