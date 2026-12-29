#!/usr/bin/env python3
"""Malkoç Apps admin paneli için verileri toplar ve şifreler.

GitHub Actions'ta sabah ve akşam çalışır (.github/workflows/stats.yml).
Kaynaklar:
  * App Store Connect API  -> günlük satış/indirme özeti (SALES / SUMMARY / DAILY)
  * Analytics Reports API  -> App Store'da görülme ve ürün sayfasına girme (günlük)
  * iTunes Lookup API      -> App Store puanı ve puan sayısı (herkese açık)
  * App Store RSS          -> son kullanıcı yorumları (herkese açık)
  * GoatCounter API        -> site ziyaretçi istatistikleri
  * ExchangeRate-API       -> güncel kurlar (paneldeki yaklaşık TL karşılıkları için)

Çıktı: admin/data.enc.json. İçerik AES-256-GCM ile şifrelenir; anahtar
ADMIN_PASSWORD'den PBKDF2-SHA256 ile türetilir. Depo herkese açık olduğu için
düz veri asla diske/loga yazılmaz.

Ortam değişkenleri (GitHub Secrets):
  ADMIN_PASSWORD            (zorunlu) panel şifresi
  ADMIN_PASSWORD_OLD        (yalnızca şifre değiştirilirken) bir önceki panel şifresi. Önceki veri bununla
                            açılır ve yeni şifreyle yeniden yazılır; sonra bu değer silinebilir.
  ASC_ISSUER_ID, ASC_KEY_ID, ASC_PRIVATE_KEY, ASC_VENDOR_NUMBER  (App Store verisi için)
  ASC_ADMIN_KEY_ID, ASC_ADMIN_PRIVATE_KEY  (günlük işte YOK. Yalnızca yeni bir uygulama eklendiğinde,
                            görüntülenme raporlarını bir kez başlatmak için Admin rolü gerekir; o gün iş
                            akışına geçici olarak eklenir, raporlar açılınca kaldırılır.)
  GOATCOUNTER_TOKEN         (site istatistikleri için)

Şifre değişimi: önceki dosya ne ADMIN_PASSWORD ne de ADMIN_PASSWORD_OLD ile açılabiliyorsa betik hiçbir
şey yazmadan hata koduyla durur; böylece birikmiş geçmiş veri yanlışlıkla silinmez.
"""
import base64, csv, datetime as dt, gzip, io, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request

from fetch_versions import strip_claims  # aynı klasördeki yardımcı; yalnızca standart kitaplık kullanır

APPS = {  # Apple ID -> (anahtar, ad)
    "6760704475": ("fluent-speak", "Fluent Speak AI"),
    "6826683851": ("minises", "MiniSes"),
    "6824279128": ("heybe", "Heybe"),
    "6830566861": ("goz-kulak", "Göz Kulak"),
    "6834295057": ("kadroya", "Kadroya"),
}
OUT = os.environ.get("ADMIN_DATA_PATH", os.path.join(os.path.dirname(__file__), "..", "admin", "data.enc.json"))
# Herkese açık sitenin haritası için ŞİFRESİZ küçük dosya: sadece ülke kodları,
# kıta sayısı ve harita noktaları. İndirme adedi / kazanç ASLA buraya yazılmaz.
PUBLIC_OUT = os.environ.get("PUBLIC_DATA_PATH", os.path.join(os.path.dirname(__file__), "..", "assets", "public-stats.json"))
GEO = os.path.join(os.path.dirname(__file__), "geo.json")
GC_SITE = "https://malkocapps.goatcounter.com"
PBKDF2_ITER = 310_000
BACKFILL_DAYS = 365      # Apple günlük raporları ~1 yıl saklar
ROW_LEN = 12             # parse_sales_tsv satırındaki alan sayısı
RECHECK_DAYS = 4         # son günler geç gelebilir; tekrar sorgula
UA = "malkocapps-admin/1.0"


def log(*a):
    print(*a, file=sys.stderr, flush=True)


# ---------------------------------------------------------------- şifreleme
def _key(password: str, salt: bytes, iterations: int) -> bytes:
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
    return PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=iterations).derive(password.encode())


def encrypt(obj, password: str, salt: bytes = None) -> dict:
    """salt verilirse yeniden kullanılır: şifre aynı kaldıkça anahtar da aynı kalır. Panel bu sayede
    tarayıcıda şifrenin kendisini değil, yalnızca dışa aktarılamayan anahtarı saklar. IV her yazımda yenidir."""
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    salt, iv = salt or os.urandom(16), os.urandom(12)
    raw = gzip.compress(json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode(), mtime=0)
    ct = AESGCM(_key(password, salt, PBKDF2_ITER)).encrypt(iv, raw, None)
    b = lambda x: base64.b64encode(x).decode()
    return {"v": 1, "kdf": "PBKDF2-SHA256", "iter": PBKDF2_ITER, "salt": b(salt), "iv": b(iv), "ct": b(ct)}


def decrypt(env: dict, password: str):
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    d = lambda k: base64.b64decode(env[k])
    raw = AESGCM(_key(password, d("salt"), int(env["iter"]))).decrypt(d("iv"), d("ct"), None)
    return json.loads(gzip.decompress(raw))


def load_previous(path, password, old_password=""):
    """Önceki şifreli veriyi açar ve (veri, salt) döndürür.
    Dosya yoksa ({}, None). Geçerli şifreyle açıldıysa salt da döner (yeniden kullanılır).
    Yalnızca eski şifreyle açıldıysa salt None olur (yeni şifreyle yeni salt üretilir).
    Hiçbiriyle açılamıyorsa (None, None): çağıran, birikmiş veriyi silmemek için yazmadan durur."""
    if not os.path.exists(path):
        return {}, None
    try:
        with open(path) as f:
            env = json.load(f)
    except (OSError, ValueError):
        return None, None
    for pw, current in ((password, True), (old_password, False)):
        if not pw:
            continue
        try:
            data = decrypt(env, pw)
        except Exception:
            continue
        if not isinstance(data, dict):
            return None, None
        if current:
            return data, (base64.b64decode(env["salt"]) if int(env.get("iter", 0)) == PBKDF2_ITER else None)
        log("Önceki veri eski şifreyle (ADMIN_PASSWORD_OLD) açıldı; yeni şifreyle yeniden yazılıyor.")
        return data, None
    return None, None


# ---------------------------------------------------------------- HTTP
def http(url, headers=None, retries=3, data=None):
    """(status, body_bytes) döndürür; ağ hatalarında tekrar dener."""
    h = {"User-Agent": UA, **(headers or {})}
    for i in range(retries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=h, data=data), timeout=60) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and i < retries - 1:
                time.sleep(5 * (i + 1)); continue
            return e.code, e.read()
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            if i == retries - 1:
                log(f"  ! ağ hatası: {urllib.parse.urlsplit(url).netloc}: {e}")
                return 0, b""
            time.sleep(5 * (i + 1))


# ---------------------------------------------------------------- App Store Connect
def asc_token(prefix="ASC"):
    import jwt  # PyJWT
    key = os.environ[prefix + "_PRIVATE_KEY"].replace("\\n", "\n").strip()
    now = int(time.time())
    return jwt.encode({"iss": os.environ["ASC_ISSUER_ID"], "iat": now, "exp": now + 1100, "aud": "appstoreconnect-v1"},
                      key, algorithm="ES256", headers={"kid": os.environ[prefix + "_KEY_ID"].strip(), "typ": "JWT"})


def kind_of(ptype: str) -> str:
    p = ptype.upper()
    if p == "IA3":
        return "restore"  # eski satın almayı geri yükleme; yeni satış değil
    if p.startswith("IA") or p.startswith("FI"):
        return "iap"
    if p in ("3", "3F", "3T", "F3"):
        return "redownload"
    if p.startswith("7") or p == "F7":
        return "update"
    if p.startswith("1") or p == "F1":
        return "download"
    return "other"


def parse_sales_tsv(text: str):
    """Özet satış raporunu satır listesine çevirir:
    [tarih, uygulama_id, ülke, tür, adet, gelir, gelir_para_birimi, sku, parent_sku,
     ürün, müşterinin_ödediği, müşteri_para_birimi]
    İadelerde adet, gelir ve ödenen tutar eksi olur."""
    rows = []
    for r in csv.DictReader(io.StringIO(text), delimiter="\t"):
        if not r.get("Units"):
            continue
        b = r.get("Begin Date", "")
        try:
            day = dt.datetime.strptime(b, "%m/%d/%Y").date().isoformat()
        except ValueError:
            day = b
        units = int(float(r["Units"]))
        # Birim tutarlar iadede eksi gelebilir; işareti her zaman adet belirler
        proceeds = round(abs(float(r.get("Developer Proceeds") or 0)) * units, 4)
        paid = round(abs(float(r.get("Customer Price") or 0)) * units, 4)
        rows.append([day, r.get("Apple Identifier", ""), r.get("Country Code", ""), kind_of(r.get("Product Type Identifier", "")),
                     units, proceeds, r.get("Currency of Proceeds", ""), r.get("SKU", ""), (r.get("Parent Identifier") or "").strip(),
                     r.get("Title", ""), paid, r.get("Customer Currency", "")])
    return rows


def fetch_sales_day(day: dt.date, token: str):
    """(durum, satırlar). durum: ok | empty | pending | error"""
    last = None
    for version in ("1_1", "1_0"):
        q = urllib.parse.urlencode({"filter[frequency]": "DAILY", "filter[reportType]": "SALES", "filter[reportSubType]": "SUMMARY",
                                    "filter[vendorNumber]": os.environ["ASC_VENDOR_NUMBER"], "filter[reportDate]": day.isoformat(),
                                    "filter[version]": version})
        st, body = http("https://api.appstoreconnect.apple.com/v1/salesReports?" + q,
                        {"Authorization": "Bearer " + token, "Accept": "application/a-gzip"})
        if st == 200:
            return "ok", parse_sales_tsv(gzip.decompress(body).decode("utf-8", "replace"))
        detail = ""
        try:
            detail = json.loads(body)["errors"][0].get("detail", "")
        except Exception:
            pass
        last = (st, detail)
        if st == 404:
            # "There were no sales for the date specified" -> o gün satış yok
            if "no sales" in detail.lower():
                return "empty", []
            return "pending", []
        if st == 400 and "version" in detail.lower():
            continue  # diğer sürümü dene
        break
    log(f"  ! {day}: HTTP {last[0]} {last[1][:160]}")
    if last[0] in (401, 403):
        raise SystemExit("App Store Connect anahtarı reddedildi (401/403). Issuer ID, Key ID, .p8 ve anahtar rolünü kontrol edin.")
    return "error", []


def update_sales(prev: dict) -> dict:
    sales = prev.get("sales") or {"days": {}, "rows": []}
    done = sales["days"]  # gün -> "ok" | "empty"
    rows = [r for r in sales["rows"]]
    # Ürün adı ve ödenen tutar eklenmeden önce kaydedilen günler bir kez yeniden sorgulanır
    old = {r[0] for r in rows if len(r) < ROW_LEN}
    today = dt.datetime.now(dt.timezone.utc).date()
    token, tok_t = asc_token(), time.time()
    fetched = 0
    for back in range(BACKFILL_DAYS, 0, -1):
        day = today - dt.timedelta(days=back)
        key = day.isoformat()
        if key in done and key not in old and back > RECHECK_DAYS:
            continue
        if time.time() - tok_t > 900:
            token, tok_t = asc_token(), time.time()
        status, new = fetch_sales_day(day, token)
        fetched += 1
        if status in ("ok", "empty"):
            rows = [r for r in rows if r[0] != key] + new
            done[key] = status
        if fetched % 50 == 0:
            log(f"  {fetched} gün sorgulandı")
    log(f"  satış: {fetched} gün sorgulandı, toplam {len(done)} gün kayıtlı")
    return {"days": dict(sorted(done.items())), "rows": sorted(rows)}


# ---------------------------------------------------------------- App Store görüntülenmeleri
ASC = "https://api.appstoreconnect.apple.com"
ENGAGEMENT = "App Store Discovery and Engagement Standard"
PAGES = {"product page", "store sheet"}


def request_view_reports(requests):
    """Admin anahtarıyla her uygulama için rapor isteği açar: ONE_TIME_SNAPSHOT geçmişi, ONGOING her günü getirir."""
    token = asc_token("ASC_ADMIN")
    for aid, (_, name) in APPS.items():
        for kind in ("ONE_TIME_SNAPSHOT", "ONGOING"):
            if (requests.get(aid) or {}).get(kind):
                continue
            body = json.dumps({"data": {"type": "analyticsReportRequests", "attributes": {"accessType": kind},
                                        "relationships": {"app": {"data": {"type": "apps", "id": aid}}}}}).encode()
            st, res = http(ASC + "/v1/analyticsReportRequests", {"Authorization": "Bearer " + token, "Content-Type": "application/json"}, data=body)
            if st == 201:
                requests.setdefault(aid, {})[kind] = json.loads(res)["data"]["id"]
            log(f"  rapor isteği {name} {kind}: " + {201: "açıldı", 409: "zaten var"}.get(st, f"HTTP {st}"))
        if len(requests.get(aid) or {}) < 2:   # daha önce açılmış isteklerin kimliği Admin anahtarıyla okunur
            st, found = asc_list(f"/v1/apps/{aid}/analyticsReportRequests?limit=50", token)
            for x in found:
                if not x["attributes"].get("stoppedDueToInactivity"):
                    requests.setdefault(aid, {}).setdefault(x["attributes"].get("accessType"), x["id"])


def asc_list(path, token):
    """Sayfalı listeyi sonuna kadar okur; hata olursa (durum, okunanlar) döner."""
    url, out = ASC + path, []
    while url:
        st, body = http(url, {"Authorization": "Bearer " + token})
        if st != 200:
            return st, out
        page = json.loads(body)
        out += page.get("data", [])
        url = (page.get("links") or {}).get("next")
    return 200, out


def parse_engagement_tsv(text):
    """{gün: {(ülke, kaynak): [görülme, gören kişi, sayfa açılışı, sayfaya giren kişi, Al'a basan kişi, zaten yüklü olan kişi]}}"""
    days = {}
    for r in csv.DictReader(io.StringIO(text), delimiter="\t"):
        event, page, act = ((r.get(k) or "").strip().lower() for k in ("Event", "Page Type", "Engagement Type"))
        n, u = int(float(r.get("Counts") or 0)), int(float(r.get("Unique Counts") or 0))
        if event == "impression":
            add = [n, u, 0, 0, 0, 0]
        elif event == "page view" and page in PAGES:
            add = [0, 0, n, u, 0, 0]
        elif event == "tap" and page in PAGES and act == "get":
            add = [0, 0, 0, 0, u, 0]
        elif event == "tap" and page in PAGES and act in ("open", "update", "redownload"):
            add = [0, 0, 0, 0, 0, u]
        else:
            continue
        cell = days.setdefault(r.get("Date", ""), {}).setdefault((r.get("Territory", ""), r.get("Source Type", "")), [0] * 6)
        for i, v in enumerate(add):
            cell[i] += v
    return days


def update_views(prev):
    """Günlük görüntülenme raporlarını birleştirir. Satır: [gün, uygulama_id, ülke, kaynak, + parse_engagement_tsv'deki 6 sayı].
    Aynı günü birden çok rapor içerirse Apple'ın kuralı gereği en yeni işlenme tarihli olan geçerlidir."""
    v = json.loads(json.dumps(prev or {"requests": {}, "days": {}, "seen": [], "rows": []}))
    if os.environ.get("ASC_ADMIN_KEY_ID") and os.environ.get("ASC_ADMIN_PRIVATE_KEY"):
        request_view_reports(v["requests"])
    token, seen, new = asc_token(), set(v["seen"]), 0
    live = set()
    for aid, (_, name) in APPS.items():
        ids = list((v["requests"].get(aid) or {}).values())
        if not ids:
            st, found = asc_list(f"/v1/apps/{aid}/analyticsReportRequests?limit=50", token)
            ids = [x["id"] for x in found]
            if st != 200:
                log(f"  ! {name} rapor istekleri okunamadı: HTTP {st}")
        jobs = []
        for rid in ids:
            st, reports = asc_list(f"/v1/analyticsReportRequests/{rid}/reports?filter[category]=APP_STORE_ENGAGEMENT&limit=200", token)
            if st != 200:
                log(f"  ! {name} raporları okunamadı: HTTP {st}")
            for rep in reports:
                if rep["attributes"].get("name") == ENGAGEMENT:
                    st, inst = asc_list(f"/v1/analyticsReports/{rep['id']}/instances?filter[granularity]=DAILY&limit=200", token)
                    jobs += [(i["attributes"]["processingDate"], i["id"]) for i in inst]
        live |= {i for _, i in jobs}
        done = v["days"].setdefault(aid, {})
        for processed, iid in sorted(jobs):
            if iid in seen:
                continue
            st, segs = asc_list(f"/v1/analyticsReportInstances/{iid}/segments?limit=200", token)
            merged, ok = {}, st == 200
            for s in segs:
                st, body = http(s["attributes"]["url"])   # imzalı adres; anahtar gönderilmez
                if st != 200:
                    ok = False
                    break
                try:
                    body = gzip.decompress(body)
                except OSError:
                    pass   # sıkıştırılmamış gelirse olduğu gibi okunur
                for d, cells in parse_engagement_tsv(body.decode("utf-8", "replace")).items():
                    for k, nums in cells.items():
                        c = merged.setdefault(d, {}).setdefault(k, [0] * 6)
                        for i, x in enumerate(nums):
                            c[i] += x
            if not ok:
                log(f"  ! {name} {processed}: rapor indirilemedi, sonraki çalışmada yeniden denenecek")
                continue
            fresh = {d for d in merged if done.get(d, "") <= processed}
            v["rows"] = [r for r in v["rows"] if not (r[1] == aid and r[0] in fresh)]
            for d in fresh:
                done[d] = processed
                v["rows"] += [[d, aid, cc, src, *nums] for (cc, src), nums in merged[d].items()]
            seen.add(iid)
            new += 1
    v["seen"] = sorted(seen & live) if live else sorted(seen)
    v["rows"].sort()
    log(f"  görüntülenme: {new} yeni rapor, {len({d for a in v['days'].values() for d in a})} gün kayıtlı")
    return v


def fetch_rates(prev):
    """1 ABD dolarının diğer para birimlerindeki karşılığı. Alınamazsa önceki kurlar kalır."""
    st, body = http("https://open.er-api.com/v6/latest/USD")
    try:
        r = json.loads(body) if st == 200 else {}
    except ValueError:
        r = {}
    if r.get("result") != "success" or not (r.get("rates") or {}).get("TRY"):
        log(f"  ! kurlar alınamadı (HTTP {st}); önceki kurlar kullanılıyor")
        return prev
    return {"date": dt.datetime.fromtimestamp(r["time_last_update_unix"], dt.timezone.utc).date().isoformat(), "usd": r["rates"]}


# ---------------------------------------------------------------- herkese açık App Store verisi
EN_CC = ["us", "gb", "ca", "au", "nz", "ie"]
STORE_LANG = {"tr": "tr_tr", "us": "en_us"}   # sürüm notu bu dilde istenir


def store_order(rows, limit=40):
    """Sorgulanacak mağazalar: önce TR ve ABD (sitedeki puan, yorum ve sürüm notları bunlardan gelir),
    sonra diğer İngilizce mağazalar, sonra en çok indirilen ülkeler. Alfabetik kesmek TR ve ABD'yi dışarıda bırakıyordu."""
    n = {}
    for r in rows:
        if r[2]:
            n[r[2].lower()] = n.get(r[2].lower(), 0) + (r[4] if r[3] == "download" else 0)
    first = ["tr", "us"] + [c for c in EN_CC[1:] if c in n]
    return (first + sorted((c for c in n if c not in first), key=lambda c: (-n[c], c)))[:limit]


def fetch_ratings(countries):
    out = {}
    for cc in countries:
        lang = f"&lang={STORE_LANG[cc]}" if cc in STORE_LANG else ""
        st, body = http(f"https://itunes.apple.com/lookup?id={','.join(APPS)}&country={cc}{lang}")
        if st != 200:
            log(f"  ! App Store {cc}: HTTP {st}")
            continue
        for r in json.loads(body).get("results", []):
            aid = str(r.get("trackId"))
            if aid in APPS:
                out.setdefault(aid, {})[cc] = {"avg": r.get("averageUserRating"), "count": r.get("userRatingCount"),
                                                 "version": r.get("version"), "released": r.get("currentVersionReleaseDate"),
                                                 "notes": (r.get("releaseNotes") or "")[:1500]}
        time.sleep(0.5)
    return out


# Apple'ın yorum akışı ara sıra bir uygulama için boş liste döndürür (HTTP 200, yorum yok);
# aynı adresin başka yazılışları o sırada dolu gelir. Sırayla denenir.
REVIEW_FEEDS = ("page=1/id={aid}/sortby=mostrecent", "id={aid}/sortby=mostrecent", "id={aid}")


def review_entries(cc, aid, forms=REVIEW_FEEDS):
    for form in forms:
        st, body = http(f"https://itunes.apple.com/{cc}/rss/customerreviews/{form.format(aid=aid)}/json")
        time.sleep(0.5)
        if st != 200:
            continue
        try:
            entries = json.loads(body).get("feed", {}).get("entry", [])
        except ValueError:
            continue
        if isinstance(entries, dict):
            entries = [entries]
        entries = [e for e in entries if "im:rating" in e]
        if entries:
            return entries
    return []


KEEP_DAYS = 14   # akışta görünmeyen yorum en çok bu kadar gün korunur (silinmiş yorum sitede kalmasın)


def fetch_reviews(countries, per_app=20, ratings=None, prev=None):
    """ratings verilirse akışın diğer yazılışları yalnızca uygulamanın oy aldığı ülkelerde denenir.
    Akış bir ülke için boş gelirse o ülkenin önceki çalışmada görülen yorumları (prev) KEEP_DAYS gün korunur;
    Apple'ın akışı aynı gün içinde bile bir dolu bir boş geldiği için yorumlar sitede gidip gelmesin."""
    today = dt.date.today()
    out, kept = {}, 0
    for aid in APPS:
        old = (prev or {}).get(aid) or []
        items = []
        for cc in countries:
            voted = ratings is None or ((ratings.get(aid) or {}).get(cc) or {}).get("count")
            got = [{"cc": cc, "rating": int(e["im:rating"]["label"]), "title": e.get("title", {}).get("label", ""),
                    "text": e.get("content", {}).get("label", "")[:600], "author": e.get("author", {}).get("name", {}).get("label", ""),
                    "version": e.get("im:version", {}).get("label", ""), "date": e.get("updated", {}).get("label", ""),
                    "seen": today.isoformat()}
                   for e in review_entries(cc, aid, REVIEW_FEEDS if voted else REVIEW_FEEDS[:1])]
            if not got:
                for o in old:
                    if o.get("cc") != cc:
                        continue
                    o.setdefault("seen", today.isoformat())
                    try:
                        age = (today - dt.date.fromisoformat(o["seen"])).days
                    except ValueError:
                        age = KEEP_DAYS + 1
                    if age <= KEEP_DAYS:
                        got.append(o)
                kept += bool(got)
            items += got
        items.sort(key=lambda x: x["date"], reverse=True)
        out[aid] = items[:per_app]
    if kept:
        log(f"  yorum akışı boş geldi, önceki yorumlar korundu: {kept} uygulama/ülke")
    return out


# Herkese açık sitede gösterilecek puan (kullanıcı kararı, 17 Ara 2026): sadece ortalaması 4+ olan
# uygulamada yıldız. Değerlendirme ADEDİ yazılmaz.
# Yorum alıntısı herkese açık dosyaya YAZILMAZ (26 Ara 2026): seçilmiş yorum yayınlamak Ticari Reklam ve
# Haksız Ticari Uygulamalar Yönetmeliği md. 28/B'nin 1 Ağustos 2026'da değişen haline uymayabilir.
# Yorumların tamamı App Store'dadır; panel (şifreli dosya) yorumları göstermeye devam eder.
MIN_RATINGS = 3          # tek bir oyla "5,0" iddia etmemek için alt sınır


def is_turkish(text):
    """Özel adlar dışındaki harflerin en az %2'si ç, ğ, ı, ö, ş, ü ise metin Türkçedir."""
    for name in ("Akıcı Konuş", "Göz Kulak", "Malkoç", "Türkiye"):
        text = text.replace(name, "")
    letters = [ch for ch in text if ch.isalpha()]
    return bool(letters) and sum(ch in "çğıöşüÇĞİÖŞÜ" for ch in letters) >= len(letters) * 0.02


def public_reviews(ratings):
    stars = {}
    for aid, by_cc in (ratings or {}).items():
        tot = sum((v.get("count") or 0) for v in by_cc.values())
        if aid not in APPS or tot < MIN_RATINGS:
            continue
        avg = sum((v.get("avg") or 0) * (v.get("count") or 0) for v in by_cc.values()) / tot
        if avg >= 4.0:
            stars[APPS[aid][0]] = round(avg, 1)
    # Yenilikler: App Store'daki son sürüm notları (ABD mağazası = İngilizce, TR mağazası = Türkçe)
    news = {}
    for aid, by_cc in (ratings or {}).items():
        if aid not in APPS:
            continue
        us, tr = by_cc.get("us") or {}, by_cc.get("tr") or {}
        base = tr if tr.get("version") else us
        if not base.get("version"):
            continue
        # sağlık beyanı gibi okunabilecek madde sitede gösterilmez (fetch_versions.py ile aynı kural)
        en_txt = strip_claims(us.get("notes") or "").strip() if us.get("version") == base.get("version") else ""
        tr_txt = strip_claims(tr.get("notes") or "").strip()
        # Her sayfada kendi dili: notu yalnızca Türkçe olan uygulamanın kutusu İngilizce sayfada çıkmaz (ve tersi)
        news[APPS[aid][0]] = {"v": base.get("version"), "d": (base.get("released") or "")[:10],
                              "en": "" if is_turkish(en_txt) else en_txt,
                              "tr": tr_txt if is_turkish(tr_txt) else ""}
    return {"ratings": stars, "whatsnew": news}


# ---------------------------------------------------------------- GoatCounter
def fetch_goatcounter(token: str, days=90):
    end = dt.datetime.now(dt.timezone.utc).date()
    start = end - dt.timedelta(days=days - 1)
    q = f"start={start.isoformat()}&end={end.isoformat()}"
    h = {"Authorization": "Bearer " + token, "Content-Type": "application/json"}

    def get(path, extra=""):
        st, body = http(f"{GC_SITE}/api/v0/{path}?{q}{extra}", h)
        if st == 404:  # GoatCounter ara sıra geçici 404 veriyor; bir kez daha dene
            time.sleep(5)
            st, body = http(f"{GC_SITE}/api/v0/{path}?{q}{extra}", h)
        if st != 200:
            log(f"  ! GoatCounter {path}: HTTP {st}")
            return None
        return json.loads(body)

    out = {"start": start.isoformat(), "end": end.isoformat()}
    h_ = get("stats/hits", "&limit=100")
    hits = (h_ or {}).get("hits", [])
    # App Store tıklamaları GoatCounter'da "olay" olarak durur; ziyaret sayılarına karışmasın
    pages, events = [x for x in hits if not x.get("event")], [x for x in hits if x.get("event")]
    ev_days = daily_sum(events)
    t = get("stats/total")
    if t:
        out["total"] = (t.get("total") or 0) - (t.get("total_events") or 0)
        out["daily"] = [[s["day"], max(0, (s.get("daily") or 0) - ev_days.get(s["day"], 0))] for s in t.get("stats", [])]
    if h_:
        out["pages"] = [[x.get("path"), x.get("title"), x.get("count")] for x in pages]
        out["clicks"] = store_clicks(events)
        # Yalnızca satır sayıları: bu günlük herkese açık, ziyaret sayısı yazılmaz
        log(f"  sayfa satırı: {len(pages)}, olay satırı: {len(events)}, App Store tıklama satırı: {len(out['clicks'])}")
        if "daily" not in out:
            # stats/total bazı sürümlerde 404 dönüyor; günlük toplamı sayfa bazlı veriden hesapla
            out["daily"] = sorted(daily_sum(pages).items())
            out["total"] = sum(x.get("count") or 0 for x in pages)
    # Ülke, kaynak vb. listeleri de yalnızca sayfalardan gelsin
    only = "&include_paths=" + ",".join(str(x["path_id"]) for x in pages) if pages and events and not h_.get("more") else ""
    for page in ("locations", "toprefs", "browsers", "systems", "sizes", "languages"):
        r = get(f"stats/{page}", "&limit=30" + only) or (only and get(f"stats/{page}", "&limit=30"))
        if r:
            out[page] = [[x.get("id"), x.get("name"), x.get("count")] for x in r.get("stats", [])]
    return out


def daily_sum(hits):
    days = {}
    for x in hits:
        for st in x.get("stats") or []:
            days[st["day"]] = days.get(st["day"], 0) + (st.get("daily") or 0)
    return days


def store_clicks(events):
    """assets/v5.js'in gönderdiği app-store/<uygulama>/<yer> olayları: [uygulama, yer, [[gün, kişi], ...]]"""
    out = []
    for x in events:
        m = re.fullmatch(r"app-store/([a-z-]+)/([a-z]+)", x.get("path") or "")
        if m:
            out.append([m.group(1), m.group(2), [[s["day"], s["daily"]] for s in x.get("stats") or [] if s.get("daily")]])
    return out


# ---------------------------------------------------------------- herkese açık özet
def public_summary(sales, days=365):
    """Son `days` günde en az bir ilk indirme olan ülkeler. Sayı/kazanç içermez."""
    rows = (sales or {}).get("rows") or []
    if not rows:
        return None
    last = max(r[0] for r in rows)
    since = (dt.date.fromisoformat(last) - dt.timedelta(days=days - 1)).isoformat()
    ccs = sorted({r[2].upper() for r in rows if r[0] >= since and r[3] == "download" and r[4] > 0 and r[2]})
    geo = json.load(open(GEO))["c"]
    pts, conts = [], set()
    for cc in ccs:
        g = geo.get(cc)
        if not g:
            continue
        lat, lon, ct = g
        conts.add(ct)
        # Ana sayfadaki haritanın izdüşümü (viewBox 1440x600)
        pts.append([cc, round((lon + 180) * 4), round(350.5 - lat * 4.1667)])
    return {"updated": last, "days": days, "countries": len(ccs), "continents": len(conts), "points": pts}


# ---------------------------------------------------------------- ana akış
def main():
    password = os.environ.get("ADMIN_PASSWORD", "")
    if len(password) < 10:
        log("ADMIN_PASSWORD tanımlı değil ya da 10 karakterden kısa; hiçbir şey yazılmadı.")
        return 0
    prev, salt = load_previous(OUT, password, os.environ.get("ADMIN_PASSWORD_OLD", ""))
    if prev is None:
        log("Önceki veri bu şifreyle açılamadı. Birikmiş veri silinmesin diye hiçbir şey yazılmadı. "
            "Şifre değiştiyse eski şifreyi ADMIN_PASSWORD_OLD adıyla ekleyip işi yeniden çalıştırın. "
            "Veriyi bilerek sıfırlamak için admin/data.enc.json dosyasını silin.")
        return 1

    data = {"generated_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
            "apps": {k: {"key": v[0], "name": v[1]} for k, v in APPS.items()}, "sources": {}}

    if all(os.environ.get(k) for k in ("ASC_ISSUER_ID", "ASC_KEY_ID", "ASC_PRIVATE_KEY", "ASC_VENDOR_NUMBER")):
        log("App Store Connect satış raporları...")
        data["sales"] = update_sales(prev)
        data["sources"]["sales"] = "ok"
    else:
        data["sales"] = prev.get("sales")
        data["sources"]["sales"] = "missing-secrets"
        log("App Store Connect bilgileri eksik; satış verisi atlandı.")

    data["fx"] = fetch_rates(prev.get("fx"))

    data["views"] = prev.get("views")
    if data["sources"]["sales"] == "ok":
        log("App Store görüntülenmeleri...")
        try:
            data["views"] = update_views(prev.get("views"))
        except Exception as e:  # görüntülenme alınamasa da günün geri kalanı güncellensin
            log(f"  ! görüntülenme verisi alınamadı ({type(e).__name__}); önceki veri korundu")

    countries = store_order((data.get("sales") or {}).get("rows", []))
    log(f"Puanlar ({len(countries)} ülke) ve yorumlar...")
    data["ratings"] = fetch_ratings(countries) or prev.get("ratings")
    data["reviews"] = fetch_reviews(countries[:12], ratings=data["ratings"], prev=prev.get("reviews")) or prev.get("reviews")
    data["sources"]["ratings"] = "ok"
    missing = [v[1] for k, v in APPS.items() if not {"tr", "us"} <= set((data["ratings"] or {}).get(k, {}))]
    if missing:
        log(f"  ! TR/ABD mağaza verisi alınamadı: {', '.join(missing)}")

    if os.environ.get("GOATCOUNTER_TOKEN"):
        log("GoatCounter...")
        data["site"] = fetch_goatcounter(os.environ["GOATCOUNTER_TOKEN"])
        data["sources"]["site"] = "ok"
    else:
        data["site"] = prev.get("site")
        data["sources"]["site"] = "missing-secrets"

    os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
    with open(OUT, "w") as f:
        json.dump(encrypt(data, password, salt), f)
    log("Tamam: " + os.path.abspath(OUT))

    pub = public_summary(data.get("sales"))
    if pub:
        pub.update(public_reviews(data.get("ratings")))
        with open(PUBLIC_OUT, "w") as f:
            json.dump(pub, f, separators=(",", ":"))
        log(f"Herkese açık özet: {pub['countries']} ülke, {pub['continents']} kıta, {len(pub['ratings'])} puan -> {os.path.abspath(PUBLIC_OUT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
