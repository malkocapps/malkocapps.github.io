#!/usr/bin/env python3
"""Site App Store ile uyumlu mu? Haftada bir GitHub Actions'ta çalışır (.github/workflows/store-check.yml).

Siteyi DEĞİŞTİRMEZ; yalnızca farkları bulur ve haber verir. İki tür karşılaştırma yapar:

  1. Doğrudan: sitedeki bilgi bugünkü mağazayla aynı mı
     * dil sayısı ("18 dil"), rakamlı ifadeler ("16 konuşma dünyası", "7 gün ücretsiz deneme"; bkz. CLAIMS)
     * sitede yazan fiyatlar (bkz. PRICE_PAGES)
     * assets/store/ içindeki ekran görüntüleri ve simgeler hâlâ mağazada mı
  2. Son incelemeden beri mağazada ne değişti (tools/store_baseline.json ile karşılaştırılır)
     * yeni sürüm ve notu, ad, alt başlık, açıklama satırları, diller, uygulama içi fiyatlar, iOS alt sınırı, yaş sınırı

Fark varsa depoda "magaza-farki" etiketli tek bir kayıt (issue) açar ve depo sahibini etiketler; GitHub e-posta
gönderir. Kayıt açıkken yalnızca yeni bir fark çıkarsa yorum yazar. Bütün farklar giderilince kaydı kendisi kapatır.
Mağazanın bir bölümü okunamazsa fark uydurmaz ve "giderildi" demez; iş başarısız görünür, GitHub bunu da haber verir.
Kaydı sahibi kapatırsa "baktım, sitede değişiklik gerekmiyor" sayılır; aynı farklar bir daha bildirilmez.

Site mağazaya göre güncellendikten sonra başlangıç kaydı yenilenir ve site değişikliğiyle birlikte gönderilir:
    python3 tools/store_check.py --onayla              (bütün uygulamalar)
    python3 tools/store_check.py --onayla heybe        (yalnızca biri)
Elle bakmak için (kayıt açmaz):
    MOD=kuru python3 tools/store_check.py

Gerekli paket: Pillow (yalnızca görsel karşılaştırması için).
"""
import datetime as dt, glob, gzip, hashlib, io, json, os, re, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor

from PIL import Image, ImageChops

import fetch_versions
from site_watch import TR, api, log

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASELINE = os.path.join(ROOT, "tools", "store_baseline.json")
SHOTS = os.path.join(ROOT, "assets", "store")
LABEL = "magaza-farki"
BOT = "github-actions[bot]"

APPS = {  # sitedeki anahtar -> (Apple ID, ad, görsel dosyalarının öneki)
    "fluent-speak": ("6760704475", "Akıcı Konuş AI", "ak_"),
    "heybe": ("6824279128", "Heybe", "hb_"),
    "goz-kulak": ("6830566861", "Göz Kulak", "gk_"),
    "minises": ("6826683851", "MiniSes", "ms_"),
    "kadroya": ("6834295057", "Kadroya", "kd_"),
}
STORES = {  # sitenin dili -> lookup parametreleri; tr ve en metinler, hepsi görseller için
    "tr": "country=tr&lang=tr_tr", "en": "country=us", "de": "country=de", "es": "country=es", "fr": "country=fr",
    "ar": "country=ae&lang=ar",
}
PAGES = {"tr": "https://apps.apple.com/tr/app/id%s?l=tr", "en": "https://apps.apple.com/us/app/id%s?l=en-US"}

# Mağazada karşılığı olmayan İngilizce görseller (MiniSes'in mağaza sayfası yalnızca Türkçedir).
SITE_ONLY = re.compile(r"^ms_iphone_\d+_en\.webp$")
# Aynı görselin yeniden sıkıştırılmış hali en çok 26 çıktı, yazısı değişmiş görsel en az 47 (28 Ara 2026 ölçümü).
SAME_IMAGE = 36

# Türkçe uygulama sayfasındaki rakam = Türkçe mağaza açıklamasındaki rakam. Metinler küçük harfe çevrilip aranır.
CLAIMS = {
    "fluent-speak": [
        ("Ücretsiz deneme (gün)", r"(\d+) gün ücretsiz", r"(\d+) gün(?:lük)? ücretsiz"),
        ("Yol haritasındaki adım", r"(\d+) adımlı yol", r"(\d+) aşamalı yol"),
        ("İleri Program modülü", r"(\d+) modül,", r"(\d+) modül ve"),
        ("İleri Program çalışması", r"modül, (\d+) çalışma", r"modül ve (\d+) çalışma"),
    ],
    "goz-kulak": [
        ("Ücretsiz deneme (gün)", r"(\d+) gün ücretsiz", r"(\d+) gün ücretsiz"),
        ("Davet kodu hanesi", r"(\d+) haneli davet", r"(\d+) haneli davet"),
    ],
    "minises": [
        ("Ücretsiz deneme (gün)", r"(\d+) gün ücretsiz", r"(\d+) gün ücretsiz"),
        ("Konuşma dünyası", r"(\d+) konuşma dünyası", r"(\d+) konuşma dünyası"),
        ("Kelime ve ses", r"([\d.]+)['’]den fazla kelime", r"([\d.]+)['’]den fazla kelime"),
        ("Ücretsiz günlük oyun", r"günde (\d+) oyun", r"günde (\d+) oyun"),
        ("Rozet", r"(\d+) rozet", r"(\d+) rozet"),
        ("Yaş aralığı", r"(\d+-\d+) yaş", r"(\d+-\d+) yaş"),
    ],
    "kadroya": [
        ("Soru sayısı", r"([\d.]+)['’]den fazla (?:çözümlü )?soru", r"([\d.]+)['’]den fazla özgün soru"),
        ("Ücretsiz günlük soru", r"her gün (\d+) soru", r"her gün (\d+) soru"),
        ("AGS denemesi (soru)", r"ags (\d+)", r"ags (\d+) soru"),
        ("KPSS denemesi (soru)", r"kpss (\d+) soru|kpss (\d+),", r"kpss (\d+) soru"),
        ("ALES ve DGS denemesi (soru)", r"ales ve dgs (\d+)", r"ales ve dgs (\d+)"),
    ],
}
PRICE_PAGES = {"kadroya": "tr/kadroya/legal.html"}   # fiyatın sitede açıkça yazdığı sayfalar
LANG_COUNT = re.compile(r"(\d+)\s+(?:dil(?:de)?\b|languages\b|Sprachen\b|idiomas\b|langues\b|لغة)")
SHARED = "ortak"   # birden çok uygulamayı anan sayfalar (ana sayfa, Hikâyemiz, basın kiti)
# Sürüm notunda bunlardan biri geçen cümle sitede bir şey değiştirmez.
ROUTINE = re.compile(r"hata düzeltme|küçük iyileştirme|performans iyileştirme|bug fix|minor improvement", re.I)


# --- okuma ---------------------------------------------------------------------------------------------------------

skipped = []   # bu çalışmada okunamayanlar; doluysa karşılaştırma eksiktir


def skip(text):
    log("  ! " + text)
    skipped.append(text)


def get(url, tries=3):
    """Gövde; sayfa yoksa (404) boş, okunamazsa None."""
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": fetch_versions.UA})
            with urllib.request.urlopen(req, timeout=60) as r:
                body = r.read()
            return gzip.decompress(body) if body[:2] == b"\x1f\x8b" else body   # Apple bazen istenmeden sıkıştırır
        except Exception as e:
            if getattr(e, "code", 0) == 404:
                return b""
            log("  deneme %d/%d: %s (%s)" % (i + 1, tries, url[:110], type(e).__name__))
            if i < tries - 1:
                time.sleep(10)
    return None


def lookup(params):
    """{Apple ID: kayıt}; okunamazsa None. Eksik uygulama olursa bir kez daha sorar."""
    out, ids = None, [a[0] for a in APPS.values()]
    for i in range(2):
        body = get("https://itunes.apple.com/lookup?id=%s&%s" % (",".join(ids), params))
        try:
            rows = json.loads(body)["results"]
        except Exception:
            rows = None
        if rows is not None:
            out = dict(out or {}, **{str(r.get("trackId")): r for r in rows})
            if set(ids) <= set(out):
                break
        if i == 0:
            time.sleep(10)
    return out


def store_page(url):
    """Mağaza sayfasındaki alt başlık ve uygulama içi satın almalar; okunamazsa None. Apple ara sıra boş sayfa döndürür."""
    for i in range(3):
        try:
            body = get(url).decode("utf-8", "replace")
            data = json.loads(re.search(r'<script[^>]*id="serialized-server-data"[^>]*>(.*?)</script>', body, re.S).group(1))["data"][0]["data"]
            iap = {p["leadingText"].strip(): p["trailingText"].strip()
                   for a in data["shelfMapping"]["information"]["items"] for p in a.get("items") or []
                   if p.get("$kind") == "textPair" and re.search(r"[₺$]", p.get("trailingText") or "")}
            return {"subtitle": (data["lockup"].get("subtitle") or "").strip(), "iap": iap}
        except Exception:
            if i < 2:
                time.sleep(10)
    skip("mağaza sayfası çözümlenemedi: " + url)
    return None


def read_store():
    """(ham kayıtlar, durumlar, mağazada olmayanlar). durumlar[uygulama] = başlangıç kaydıyla karşılaştırılan bilgiler."""
    raw, states, gone = {lang: lookup(p) for lang, p in STORES.items()}, {}, []
    for lang, rows in raw.items():
        if rows is None:
            skip("mağaza okunamadı: " + lang)
    if not raw["tr"] or not raw["en"]:
        return raw, states, gone
    for key, (aid, name, _) in APPS.items():
        tr, en = raw["tr"].get(aid), raw["en"].get(aid)
        if not tr or not en:   # yalnızca mağaza sayfası da yoksa "kaldırılmış" denir
            if get(PAGES["en" if tr else "tr"] % aid) == b"":
                gone.append(key)
            else:
                skip(name + " mağaza yanıtında yoktu")
            continue
        s = {
            "version": tr["version"], "languages": sorted(tr["languageCodesISO2A"]), "price": tr.get("price"),
            "minimum_os": tr["minimumOsVersion"], "age": tr["contentAdvisoryRating"], "ipad": bool(tr["ipadScreenshotUrls"]),
        }
        for lang, r in (("tr", tr), ("en", en)):
            page = store_page(PAGES[lang] % aid)
            s["name_" + lang] = r["trackName"].strip()
            s["text_" + lang] = lines(r["description"])
            s["subtitle_" + lang] = page["subtitle"] if page else None   # None = bu sefer okunamadı
            if lang == "tr":
                s["iap"] = page["iap"] if page else None
            time.sleep(1)
        states[key] = s
    return raw, states, gone


def lines(text):
    return [re.sub(r"\s+", " ", x).strip() for x in (text or "").split("\n") if x.strip()]


def lower(text):
    return text.replace("İ", "i").replace("I", "ı").lower()


def page_text(path):
    """Yayınlanan sayfanın görünen metni."""
    t = open(os.path.join(ROOT, path), encoding="utf-8").read()
    t = re.sub(r"<(script|style|svg)\b.*?</\1>", " ", t, flags=re.S)
    t = re.sub(r"<[^>]+>", " ", t).replace("&nbsp;", " ").replace("&#39;", "'").replace("&amp;", "&")
    return re.sub(r"\s+", " ", t)


# --- karşılaştırma -------------------------------------------------------------------------------------------------

def numbers(pattern, text):
    return {next(g for g in m.groups() if g) for m in re.finditer(pattern, lower(text))}


def check_claims(key, state):
    site, store = page_text("tr/%s/index.html" % key), "\n".join(state["text_tr"])
    for label, on_site, in_store in CLAIMS.get(key, []):
        a, b = numbers(on_site, site), numbers(in_store, store)
        if not a:
            log("  not: %s, \"%s\" sitede bulunamadı; CLAIMS güncellenmeli" % (key, label))
        elif not b:
            yield "%s: sitede **%s** yazıyor, mağaza açıklamasında artık geçmiyor" % (label, ", ".join(sorted(a)))
        elif a != b:
            yield "%s: sitede **%s**, mağazada **%s**" % (label, ", ".join(sorted(a)), ", ".join(sorted(b)))


def check_language_counts(states):
    """Uygulamanın kendi sayfasında dil sayısı birebir tutmalı; ortak sayfalardaki her sayı bir uygulamanınki olmalı."""
    count = {k: str(len(s["languages"])) for k, s in states.items()}
    for path in sorted(glob.glob(os.path.join(ROOT, "**", "*.html"), recursive=True)):
        rel = os.path.relpath(path, ROOT)
        on_page = set(LANG_COUNT.findall(page_text(rel)))
        key = next((k for k in APPS if k in rel.split(os.sep)), SHARED)
        if key in count and on_page - {count[key]}:
            yield key, "Dil sayısı: `%s` sayfasında **%s**, mağazada **%s**" % (rel, ", ".join(sorted(on_page)), count[key])
        elif key == SHARED and len(count) == len(APPS) and on_page - set(count.values()):
            yield key, "Dil sayısı: `%s` sayfasında **%s** yazıyor, hiçbir uygulamanın dil sayısı bu değil" % (rel, ", ".join(sorted(on_page - set(count.values()))))


def check_prices(key, state):
    if key in PRICE_PAGES and state["iap"]:
        text = page_text(PRICE_PAGES[key])
        for name, price in state["iap"].items():
            if price.replace("₺", "").strip() + " TL" not in text:
                yield "Fiyat: mağazada %s **%s**, `%s` sayfasında bu fiyat yok" % (name, price, PRICE_PAGES[key])


def pixels(blob):
    return Image.open(io.BytesIO(blob)).convert("RGB").resize((240, 500), Image.Resampling.LANCZOS)


def difference(a, b):
    """İki görselin en farklı bölgesindeki ortalama renk farkı (0-255). Bölge bölge bakınca değişen tek bir başlık da görünür."""
    d = ImageChops.difference(a, b).convert("L", (1 / 3, 1 / 3, 1 / 3, 0))
    return d.resize((20, 40), Image.Resampling.BOX).getextrema()[1]


def check_images(key, raw):
    """Sitedeki görsellerden mağazada artık olmayanlar. Bir mağaza ya da görsel okunamazsa bu uygulama atlanır."""
    aid, app, prefix = APPS[key]
    if None in raw.values():
        return
    store = []
    for lang, rows in raw.items():
        r = rows.get(aid)
        if not r:   # Heybe Fransa mağazasında yok; o dilde sitede ayrı görsel de yoksa sorun değildir
            if glob.glob(os.path.join(SHOTS, "%s*_%s.webp" % (prefix, lang))):
                skip("%s, %s mağazasında bulunamadı; görselleri karşılaştırılmadı" % (app, lang))
                return
            continue
        store += (r.get("screenshotUrls") or []) + (r.get("ipadScreenshotUrls") or []) + [r["artworkUrl512"]]
    with ThreadPoolExecutor(8) as pool:
        blobs = list(pool.map(lambda u: get(re.sub(r"/[^/]+$", "/600x900bb.jpg", u)), dict.fromkeys(store)))
    if not all(blobs):
        skip(app + " mağaza görselleri indirilemedi; karşılaştırılmadı")
        return
    current = [pixels(b) for b in blobs]
    for path in sorted(glob.glob(os.path.join(SHOTS, prefix + "*.webp"))):
        name = os.path.basename(path)
        if SITE_ONLY.match(name):
            continue
        mine = pixels(open(path, "rb").read())
        best = min(difference(mine, c) for c in current)
        if best > SAME_IMAGE:
            log("  %s: en yakın mağaza görseliyle fark %d" % (name, best))
            yield "Ekran görüntüsü: `%s` mağazada artık yok ya da değişmiş" % name


def newer_notes(key, since, state, raw):
    """Başlangıç kaydından sonra çıkan sürümler: [(sürüm, not)]."""
    old = fetch_versions.version_key(since)
    notes = {}
    try:
        for r in json.load(open(os.path.join(ROOT, "assets", "versions.json"), encoding="utf-8"))["apps"].get(key, []):
            notes[r["v"]] = r.get("tr") or r.get("en") or ""
    except Exception as e:
        log("  not: versions.json okunamadı (%s)" % type(e).__name__)
    notes[state["version"]] = raw["tr"][APPS[key][0]].get("releaseNotes") or notes.get(state["version"], "")
    return [(v, notes[v]) for v in sorted(notes, key=fetch_versions.version_key) if fetch_versions.version_key(v) > old]


def check_changes(key, old, new, raw):
    if fetch_versions.version_key(new["version"]) < fetch_versions.version_key(old["version"]):   # Apple yeni sürümden sonra bir süre eski kaydı döndürebilir
        skip("%s için mağaza eski kaydı döndürdü (%s)" % (APPS[key][1], new["version"]))
        return
    for v, note in newer_notes(key, old["version"], new, raw):
        useful = [" ".join(x for x in re.split(r"(?<=[.!])\s+", line) if not ROUTINE.search(x)) for line in lines(note)]
        useful = [x for x in useful if x]
        if any(not x.endswith(":") for x in useful):   # yalnızca "Bu sürümde:" gibi bir başlık kaldıysa bildirilmez
            yield "Yeni sürüm **%s**. Notu:\n%s" % (v, "\n".join("  > " + short(x) for x in useful))
    for field, label in (("name_tr", "Ad (Türkçe)"), ("name_en", "Ad (İngilizce)"), ("subtitle_tr", "Alt başlık (Türkçe)"),
                         ("subtitle_en", "Alt başlık (İngilizce)"), ("minimum_os", "Gereken en düşük iOS"), ("age", "Yaş sınırı"),
                         ("price", "İndirme fiyatı"), ("ipad", "iPad desteği")):
        a, b = old.get(field), new[field]
        if a is not None and b is not None and a != b:
            word = lambda x: ("var" if x else "yok") if isinstance(x, bool) else x
            yield "%s: **%s** iken **%s** oldu" % (label, word(a), word(b))
    added, gone = set(new["languages"]) - set(old["languages"]), set(old["languages"]) - set(new["languages"])
    if added or gone:
        yield "Diller: " + "; ".join(t % ", ".join(sorted(x)) for t, x in (("eklendi: %s", added), ("çıkarıldı: %s", gone)) if x)
    a, b = old.get("iap"), new["iap"]
    if a is not None and b is not None and key not in PRICE_PAGES:
        for name in sorted(set(a) | set(b)):
            if a.get(name) != b.get(name):
                yield "Uygulama içi satın alma, %s: **%s** iken **%s** oldu" % (name, a.get(name, "yok"), b.get(name, "yok"))
    for lang, label in (("tr", "Türkçe"), ("en", "İngilizce")):
        a, b = old["text_" + lang], new["text_" + lang]
        for x in b:
            if x not in a:
                yield "Açıklamaya eklendi (%s): %s" % (label, short(x))
        for x in a:
            if x not in b:
                yield "Açıklamadan çıktı (%s): %s" % (label, short(x))


def short(text, limit=300):
    text = text.replace("@", "@\u200b")   # mağaza metnindeki bir "@ad" kimseyi etiketlemesin
    return text if len(text) <= limit else text[:limit].rsplit(None, 1)[0] + "…"


def find_all(raw, states, gone, baseline):
    """{uygulama: [fark, ...]}"""
    found = {k: [] for k in (*APPS, SHARED)}
    for key, (_, name, _) in APPS.items():
        log(name + "...")
        if key in gone:
            found[key].append("Uygulama App Store'da bulunamadı (Türkiye ya da ABD mağazası)")
        if key not in states:
            continue
        found[key] += check_claims(key, states[key])
        found[key] += check_prices(key, states[key])
        found[key] += check_images(key, raw)
        if key in baseline:
            found[key] += check_changes(key, baseline[key], states[key], raw)
        else:
            log("  not: başlangıç kaydı yok; değişiklikler karşılaştırılmadı")
    for key, text in check_language_counts(states):
        found[key].append(text)
    return {k: list(dict.fromkeys(v)) for k, v in found.items() if v}


# --- haber verme ---------------------------------------------------------------------------------------------------

def mark(key, text):
    """Farkın kimliği. Görselde sitedeki dosyanın içeriği de sayılır: dosya yenilenip sonra yine eskirse yeni farktır."""
    m = re.match(r"Ekran görüntüsü: `([^`]+)`", text)
    if m:
        text += hashlib.sha256(open(os.path.join(SHOTS, m.group(1)), "rb").read()).hexdigest()
    return hashlib.sha256(("%s|%s" % (key, text)).encode()).hexdigest()[:12]


def marks_in(body):
    m = re.search(r"<!-- farklar: ([0-9a-f ]*) -->", body or "")
    return set(m.group(1).split()) if m else set()


def title_of(key):
    return APPS[key][1] if key in APPS else "Ortak sayfalar"


def report(found):
    out = []
    for key, items in found.items():
        out.append("### " + title_of(key))
        if key in APPS:
            out.append("Sitede: https://www.malkocapps.com/tr/%s/ · Mağazada: https://apps.apple.com/tr/app/id%s" % (key, APPS[key][0]))
        out.append("")
        out += ["- " + x for x in items]
        out.append("")
    return "\n".join(out)


def clip(text, limit=55000):   # GitHub sınırı 65.536 karakter
    return text if len(text) <= limit else text[:limit].rsplit("\n", 1)[0] + "\n\n(Liste uzun olduğu için burada kesildi; tamamı işin günlüğünde.)"


def notify(found, repo, owner, now, complete=True):
    base = "/repos/%s/issues" % repo
    st, rows = api("GET", base + "?state=all&labels=%s&per_page=100" % LABEL)
    if st != 200:
        log("! Eski kayıtlar okunamadı (HTTP %s)" % st)
        return 1
    rows = [i for i in rows if "pull_request" not in i and i["user"]["login"] == BOT]
    is_open = [i for i in rows if i["state"] == "open"]
    seen = set().union(*[marks_in(i["body"]) for i in rows if i["state"] == "closed"])
    found = {k: [x for x in v if mark(k, x) not in seen] for k, v in found.items()}
    found = {k: v for k, v in found.items() if v}
    ids = {mark(k, x) for k, v in found.items() for x in v}
    ping = "@%s " % owner if owner else ""

    if not found:
        if is_open and not complete:
            log("Karşılaştırma eksik kaldı; açık kayda dokunulmadı.")
            return 0
        bad = 0
        for i in is_open:   # işaretler silinir: aynı fark ileride yeniden çıkarsa yine haber verilsin
            api("POST", "%s/%d/comments" % (base, i["number"]), {"body": "Farkların hepsi giderildi (%s). Kayıt kendiliğinden kapatıldı." % now})
            st, _ = api("PATCH", "%s/%d" % (base, i["number"]), {"state": "closed", "state_reason": "completed", "body": re.sub(r"\n*<!-- farklar: .*? -->", "", i["body"] or "")})
            bad += st != 200
        log("Bildirilecek yeni fark yok.")
        return 1 if bad else 0

    names = ", ".join(title_of(k) for k in found)
    title = "Site ile App Store arasında fark var: " + names
    body = ping + "haftalık karşılaştırma (%s, İstanbul saati) şunları buldu. Site değiştirilmedi.\n\n" % now
    body += "" if complete else "Bu hafta mağazanın bir bölümü okunamadı; liste eksik olabilir.\n\n"
    body += clip(report(found))
    body += ("\n---\nNe yapmalı:\n- Siteyi güncellemek için projede \"mağaza farklarını siteye işle\" yaz.\n"
             "- Sitede değişiklik gerekmiyorsa bu kaydı kapat (Close issue); aynı farklar bir daha bildirilmez.\n"
             "\n<!-- farklar: %s -->" % " ".join(sorted(ids)))
    if is_open:
        i = is_open[0]
        before = marks_in(i["body"])
        fresh = {k: [x for x in v if mark(k, x) not in before] for k, v in found.items()}
        fresh = {k: v for k, v in fresh.items() if v}
        if not complete:   # eksik listeyle eski liste silinmez, yalnızca yeni farkların işareti eklenir
            title, body = i["title"], re.sub(r"<!-- farklar: .*? -->", "<!-- farklar: %s -->" % " ".join(sorted(ids | before)), i["body"])
        st, _ = api("PATCH", "%s/%d" % (base, i["number"]), {"title": title, "body": body})
        if st == 200 and fresh:
            st, _ = api("POST", "%s/%d/comments" % (base, i["number"]), {"body": ping + "yeni farklar var (%s):\n\n" % now + clip(report(fresh))})
            st = 200 if st == 201 else st
        log("Açık kayıt güncellendi: #%s, yeni fark: %d (HTTP %s)" % (i["number"], sum(map(len, fresh.values())), st))
        return 0 if st == 200 else 1
    api("POST", "/repos/%s/labels" % repo, {"name": LABEL, "color": "1d76db", "description": "Site ile App Store arasındaki farklar"})   # varsa 422 döner, sorun değil
    st, made = api("POST", base, {"title": title, "body": body, "labels": [LABEL]})
    log("Kayıt açıldı: #%s" % made["number"] if st == 201 else "! Kayıt açılamadı (HTTP %s)" % st)
    return 0 if st == 201 else 1


def approve(states, baseline, keys):
    for key in keys or list(APPS):
        if key not in APPS:
            sys.exit("Bilinmeyen uygulama: %s (%s)" % (key, ", ".join(APPS)))
        if key not in states:
            sys.exit("%s mağazadan okunamadı; başlangıç kaydı değiştirilmedi" % key)
        old = baseline.get(key) or {}
        baseline[key] = {f: old.get(f) if v is None else v for f, v in states[key].items()}   # okunamayan alan eski haliyle kalır
    with open(BASELINE, "w", encoding="utf-8") as f:
        json.dump(baseline, f, ensure_ascii=False, indent=1, sort_keys=True)
        f.write("\n")
    log("Başlangıç kaydı yazıldı: " + ", ".join(keys or APPS))
    return 0


def main():
    args = sys.argv[1:]
    if args and args[0] != "--onayla":
        sys.exit(__doc__)
    baseline = json.load(open(BASELINE, encoding="utf-8")) if os.path.exists(BASELINE) else {}
    raw, states, gone = read_store()
    if not states:
        log("! App Store okunamadı; karşılaştırma yapılmadı")
        return 1   # iş başarısız görünür, GitHub e-posta gönderir
    if args:
        return approve(states, baseline, args[1:])
    found = find_all(raw, states, gone, baseline)
    log("\n" + (report(found) if found else "Fark yok."))
    bad, repo = 0, os.environ.get("GITHUB_REPOSITORY", "")
    if (os.environ.get("MOD") or "normal").strip().lower() != "kuru" and repo and os.environ.get("GITHUB_TOKEN"):
        bad = notify(found, repo, os.environ.get("GITHUB_REPOSITORY_OWNER", ""), dt.datetime.now(TR).strftime("%d.%m.%Y %H:%M"), not skipped)
    if skipped:
        log("! Karşılaştırma eksik kaldı:\n  " + "\n  ".join(skipped))
    return 1 if bad or skipped else 0


if __name__ == "__main__":
    sys.exit(main())
