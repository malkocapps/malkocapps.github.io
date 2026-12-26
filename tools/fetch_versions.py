#!/usr/bin/env python3
"""Uygulamaların App Store'daki sürüm geçmişini assets/versions.json dosyasına yazar.

Kaynak herkese açık App Store sayfasıdır (apps.apple.com): her sürümün numarası, yayın tarihi ve
"Yenilikler" notu. Türkçe not TR mağazasından, İngilizce not ABD mağazasından alınır; not o dilde
yazılmamışsa o dilde boş kalır (site her sayfada yalnızca kendi dilini gösterir).

Sayfa okunamazsa önceki dosyadaki kayıtlar korunur; Apple'ın artık listelemediği eski sürümler de
silinmez. Dosyada indirme, satış ya da kazanç bilgisi YOKTUR.

Sağlık beyanı gibi okunabilecek maddeler ("terapi planı" gibi) dosyaya yazılmaz: bkz. strip_claims.

Kullanım (her gün .github/workflows/stats.yml çalıştırır):
    python3 tools/fetch_versions.py
"""
import datetime as dt, json, os, re, sys, time, urllib.request

APPS = {  # Apple ID -> sitedeki anahtar
    "6760704475": "fluent-speak",
    "6826683851": "minises",
    "6824279128": "heybe",
    "6830566861": "goz-kulak",
    "6834295057": "kadroya",
}
OUT = os.environ.get("VERSIONS_PATH", os.path.join(os.path.dirname(__file__), "..", "assets", "versions.json"))
STORES = (("tr", "tr"), ("us", "en-US"))  # (mağaza, sayfa dili)
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15"
MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
MAX_NOTE = 900
# Sağlık beyanı gibi okunabilecek sözler. Uygulamalar tedavi ya da tıbbi cihaz değildir; sitede böyle bir
# izlenim verilmez. Eski sürüm notlarında bu sözlerden biri geçen madde çıkarılır, yeniden yazılmaz.
CLAIM = re.compile(
    r"terapi|tedavi|\btherap|\btreat(?:s|ed|ing|ment|ments)?\b|bilimsel|\bscientific|klinik|\bclinical"
    r"|\bcur(?:e|es|ed|ing)\b|\bheal(?:s|ed|ing)?\b",
    re.I,
)


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read().decode("utf-8", "replace")


def is_turkish(text):
    """Özel adlar dışındaki harflerin en az %2'si ç, ğ, ı, ö, ş, ü ise metin Türkçedir (fetch_stats.py ile aynı kural)."""
    for name in ("Akıcı Konuş", "Göz Kulak", "Malkoç", "Türkiye"):
        text = text.replace(name, "")
    letters = [ch for ch in text if ch.isalpha()]
    return bool(letters) and sum(ch in "çğıöşüÇĞİÖŞÜ" for ch in letters) >= len(letters) * 0.02


def strip_claims(text):
    """Sağlık beyanı gibi okunabilecek söz geçen maddeyi nottan çıkarır; kalan maddeler olduğu gibi kalır.
    Madde = bir satır; tek satıra "a • b • c" diye yazılmış notta yalnızca ilgili parça çıkar."""
    kept = []
    for line in (text or "").split("\n"):
        if CLAIM.search(line):
            parts = [p for p in re.split(r"\s+(?=•)", line) if not CLAIM.search(p)]
            if not parts:
                continue
            line = " ".join(parts)
        kept.append(line)
    return "\n".join(kept)


def clean(text):
    text = strip_claims(text)
    text = re.sub(r"[ \t]+\n", "\n", (text or "").strip())
    text = re.sub(r"\n{3,}", "\n\n", text)
    if len(text) > MAX_NOTE:
        text = text[:MAX_NOTE].rsplit(None, 1)[0] + "…"
    return text


def parse_history(html):
    """App Store sayfasındaki gömülü veriden [(sürüm, tarih, not)] listesi. Yapı değişirse boş liste döner."""
    m = re.search(r'<script[^>]*id="serialized-server-data"[^>]*>(.*?)</script>', html, re.S)
    if not m:
        return []
    hits = []

    def walk(o):
        if isinstance(o, dict):
            if o.get("page") == "versionHistory" and isinstance(o.get("pageData"), dict):
                hits.append(o["pageData"])
            for v in o.values():
                walk(v)
        elif isinstance(o, list):
            for v in o:
                walk(v)

    walk(json.loads(m.group(1)))
    out = []
    for shelf in (hits[0].get("shelves") if hits else None) or []:
        for it in shelf.get("items") or []:
            ver = (it.get("primarySubtitle") or "").strip()
            d = re.match(r"\w{3} (\w{3}) (\d{2}) (\d{4}) ", it.get("secondarySubtitle") or "")
            if not ver or not d or d.group(1) not in MONTHS:
                continue
            day = "%s-%02d-%s" % (d.group(3), MONTHS.index(d.group(1)) + 1, d.group(2))
            out.append((ver, day, clean(it.get("text"))))
    return out


def version_key(v):
    return [int(x) if x.isdigit() else 0 for x in re.split(r"[.\s]+", v.strip()) if x != ""]


def merge(prev_rows, by_store):
    """Önceki kayıtlar + mağazalardan okunanlar -> sürüme göre tek liste (yeniden eskiye)."""
    rows = {r["v"]: dict(r, tr=clean(r.get("tr")), en=clean(r.get("en"))) for r in prev_rows or []}
    for cc, items in by_store.items():
        for ver, day, note in items or []:
            r = rows.setdefault(ver, {"v": ver, "d": day, "tr": "", "en": ""})
            r["d"] = day
            if not note:
                continue
            if is_turkish(note):
                if cc == "tr" or not r["tr"]:
                    r["tr"] = note
            elif cc == "us" or not r["en"]:
                r["en"] = note
    return sorted(rows.values(), key=lambda r: (r["d"], version_key(r["v"])), reverse=True)


def main():
    prev = {}
    if os.path.exists(OUT):
        try:
            prev = json.load(open(OUT, encoding="utf-8"))
        except Exception:
            log("Önceki versions.json okunamadı; sıfırdan başlanıyor.")
    apps, released = {}, dict(prev.get("released") or {})
    for aid, key in APPS.items():
        by_store = {}
        for cc, lang in STORES:
            try:
                by_store[cc] = parse_history(get(f"https://apps.apple.com/{cc}/app/id{aid}?l={lang}"))
            except Exception as e:
                log(f"  ! {key} {cc}: sayfa okunamadı ({type(e).__name__})")
            time.sleep(1)
        apps[key] = merge((prev.get("apps") or {}).get(key), by_store)
        log(f"{key}: {len(apps[key])} sürüm")
    try:  # uygulamaların ilk yayın tarihi
        for r in json.loads(get(f"https://itunes.apple.com/lookup?id={','.join(APPS)}&country=tr")).get("results", []):
            if str(r.get("trackId")) in APPS and r.get("releaseDate"):
                released[APPS[str(r["trackId"])]] = r["releaseDate"][:10]
    except Exception as e:
        log(f"  ! ilk yayın tarihleri okunamadı ({type(e).__name__})")
    if not any(apps.values()):
        log("Hiç sürüm okunamadı; dosya değiştirilmedi.")
        return 0
    data = {"apps": apps, "released": released}
    if data == {k: prev.get(k) for k in ("apps", "released")}:
        log("Değişiklik yok.")
        return 0
    data = {"updated": dt.datetime.now(dt.timezone.utc).date().isoformat(), **data}
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    log("Yazıldı: " + os.path.abspath(OUT))
    return 0


if __name__ == "__main__":
    sys.exit(main())
