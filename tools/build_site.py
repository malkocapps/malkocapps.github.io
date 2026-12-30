#!/usr/bin/env python3
"""Site derleme adımı: iki dilli kaynaklardan tek dilli sayfalar üretir.

Kaynaklar tools/src/ içindedir (ör. tools/src/heybe/index.tpl) ve İngilizce ile Türkçe
metni yan yana içerir (lang="en" / lang="tr"). Yayınlanan her sayfada yalnızca kendi
dilinin metni kalır: iki dil birden kalırsa Google /tr/ sayfalarını İngilizcenin
kopyası sayıp dizine eklemez.

Bu betik:
  * kök klasördeki İngilizce sayfaları ve tr/ klasörünü baştan üretir,
  * hreflang etiketlerini, yerel font önyüklemesini ve gecikmeli görsel yüklemeyi ekler,
  * üst şeritteki cümleyi kayan yazıya çevirir, stil ve betik adreslerine sürüm ekler,
  * MORE listesindeki sayfaların diğer dillerini (de/, es/, fr/, ar/) tools/i18n/ içindeki
    çevirilerle baştan üretir,
  * sitemap.xml dosyasını tüm dillerle yazar.

Üretilen .html dosyaları elle düzenlenmez. tools/src/ içindeki kaynağı değiştirdikten
sonra çalıştırın:
    python3 tools/build_site.py
"""
import hashlib
import os
import posixpath
import re
import shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "tools", "src")
SITE = "https://www.malkocapps.com"

# sayfa -> (yayın yolu, Türkçe açıklama)
PAGES = {
    "index.html": ("/", "Malkoç Apps; Akıcı Konuş AI, MiniSes, Heybe, Göz Kulak ve Kadroya'yı geliştiren bağımsız bir iOS uygulama stüdyosudur."),
    "fluent-speak/index.html": ("/fluent-speak/", "Kekemelikle yaşayanlar için günlük yol arkadaşı. Nefesini sakinleştir, ritmini bul ve gerçek konuşmaları kişisel AI koçla prova et."),
    "heybe/index.html": ("/heybe/", "iPhone'unda arşivleri aç, önizle ve oluştur. Sen göndermedikçe dosyaların cihazından çıkmaz."),
    "goz-kulak/index.html": ("/goz-kulak/", "Ayrı yaşayan aileler için gönül rahatlığı. Anne babanızın ilacını aldığını bilin, gerektiğinde onlara hızla yardım ulaştırın."),
    "minises/index.html": ("/minises/", "Çocukların kelimeleri söyleyerek oynadığı sesli oyunlar: pasif ekran süresi yerine konuşma ve dikkat pratiği."),
    "kadroya/index.html": ("/kadroya/", "KPSS, AGS, ALES ve DGS'ye kişisel günlük plan ve iPhone'unda gizlice çalışan bir AI hoca ile hazırlan."),
    "goz-kulak/legal.html": ("/goz-kulak/legal.html", "Göz Kulak gizlilik politikası, KVKK aydınlatma metni, kullanım koşulları, tıbbi uyarı ve destek."),
    "heybe/legal.html": ("/heybe/legal.html", "Heybe gizlilik politikası, kullanım koşulları ve destek."),
    "minises/legal.html": ("/minises/legal.html", "MiniSes gizlilik politikası, tıbbi uyarı ve destek."),
    "kadroya/legal.html": ("/kadroya/legal.html", "Kadroya gizlilik politikası, KVKK aydınlatma metni, kullanım koşulları ve abonelik koşulları."),
    "privacy.html": ("/privacy.html", "Malkoç Apps uygulamalarının verilerinizi nasıl işlediği."),
    "support.html": ("/support.html", "Malkoç Apps uygulamaları için yardım ve iletişim."),
    "deck.html": ("/deck.html", "Malkoç Apps sunumunu isteyin: uygulamalarımız, dünyadaki erişimimiz, gelir modelimiz ve iş birliği seçenekleri."),
    "press.html": ("/press.html", "Malkoç Apps basın kiti: künye, logolar, uygulama simgeleri ve ekran görüntüleri."),
    "guides/index.html": ("/guides/", "Malkoç Apps rehberleri: iPhone'da RAR açma, şifreli arşiv, KPSS çalışma planı ve daha fazlası için kısa, pratik anlatımlar."),
    "guides/kpss-ags-ales-dgs-2027-dates.html": ("/guides/kpss-ags-ales-dgs-2027-dates.html", "2027 KPSS A Grubu, AGS, ALES ve DGS için başvuru, sınav ve sonuç tarihleri tek tabloda; hangi sınava ne zaman başlaman gerektiği ve örnek çalışma planı."),
    "guides/open-word-pdf-files-iphone.html": ("/guides/open-word-pdf-files-iphone.html", "WhatsApp'tan ya da e-postayla gelen Word ve PDF dosyasını iPhone'da açma, düzenleme, imzalama ve Word'ü PDF'e, PDF'i Word'e çevirme. Adım adım."),
    "guides/my-child-stutters-what-to-do.html": ("/guides/my-child-stutters-what-to-do.html", "Çocuğun kekeliyorsa evde neler yapabilirsin, hangi sözlerden kaçınmalısın ve ne zaman dil ve konuşma terapistine gitmelisin? Anne babalar için rehber."),
    "guides/open-rar-7z-files-iphone.html": ("/guides/open-rar-7z-files-iphone.html", "iPhone'un Dosyalar uygulaması ZIP'i açar ama RAR ve 7z'yi açamaz. Bu dosyaları doğrudan iPhone'unda nasıl açacağını adım adım anlatıyoruz."),
    "guides/password-protect-files-iphone.html": ("/guides/password-protect-files-iphone.html", "Dosyalar uygulaması dosyaları sıkıştırabilir ama şifre ekleyemez. Paylaşmadan önce iPhone'da dosyaları şifreyle nasıl kilitleyeceğini anlatıyoruz."),
    "guides/phone-calls-when-you-stutter.html": ("/guides/phone-calls-when-you-stutter.html", "Kekemelikte telefon görüşmelerini daha az stresli hale getirmenin pratik yolları: hazırlık, nefes, tempo ve prova."),
    "guides/track-parents-medication-from-afar.html": ("/guides/track-parents-medication-from-afar.html", "Ayrı yaşadığın yaşlı anne babanın ilaçlarını zamanında almasını, onların onayıyla takip etmenin basit yolları."),
    "guides/screen-time-into-speaking-practice.html": ("/guides/screen-time-into-speaking-practice.html", "Çocuğun ekran süresini daha aktif hale getirmek isteyen ebeveynler için kısa, oyunlu konuşma ve dikkat fikirleri."),
    "guides/kpss-study-plan-iphone.html": ("/guides/kpss-study-plan-iphone.html", "iPhone'unda kısa pratik oturumlarıyla KPSS'ye hazırlanmak için basit ve gerçekçi bir günlük rutin."),
    "terms.html": ("/terms.html", "Malkoç Apps web sitesi ve iOS uygulamaları için kullanım koşulları."),
    "about.html": ("/about.html", "Malkoç Apps'in hikâyesi: gündelik ihtiyaçlardan doğan beş iOS uygulaması ve Temmuz 2026'dan bugüne gerçek tarihlerle kilometre taşları."),
    "updates.html": ("/updates.html", "Malkoç Apps uygulamalarının bütün sürüm notları: Akıcı Konuş AI, Heybe, Göz Kulak, MiniSes ve Kadroya, doğrudan App Store'dan."),
}
# İngilizce ve Türkçe dışında dilleri de olan sayfalar: kaynak dosya -> diller.
# Her dil /<dil>/<yol> adresinde yayınlanır; metinler tools/i18n/<klasör>.json içindedir.
MORE = {
    "index.html": ["de", "es", "fr", "ar"],
    "fluent-speak/index.html": ["de", "es", "fr", "ar"],
    "heybe/index.html": ["de", "es", "fr", "ar"],
}
# Mağazada her dilde ayrı ekran görüntüsü olan uygulamalar (dosya adı öneki). Bunların görseli eksikse derleme durur;
# diğer uygulamaların o dilde mağaza görseli yoktur, sayfada İngilizce mağazadaki görsel kalır.
LOCAL_SHOTS = ("ak_",)
LANG_NAMES = {"en": "English", "tr": "Türkçe", "de": "Deutsch", "es": "Español", "fr": "Français", "ar": "العربية"}
OG_LOCALE = {"de": "de_DE", "es": "es_ES", "fr": "fr_FR", "ar": "ar_AR"}
RTL = {"ar"}

# Yazı tipi bağlantısı olan ama Türkçe kopyası olmayan sayfalar
EXTRA = ["404.html"]

GFONTS = re.compile(
    r'<link rel="preconnect" href="https://fonts\.googleapis\.com">'
    r'<link rel="preconnect" href="https://fonts\.gstatic\.com" crossorigin>\s*'
    r'<link rel="stylesheet" href="https://fonts\.googleapis\.com/css2[^"]*">'
)
FONT_FILE = "assets/fonts/plus-jakarta-sans-latin-wght-normal.woff2"


def up(depth):
    return "../" * depth


def fonts(html, prefix):
    pre = '<link rel="preload" href="%s%s" as="font" type="font/woff2" crossorigin>' % (prefix, FONT_FILE)
    return GFONTS.sub(pre, html)


def versioned(html):
    """Ortak stil ve betik adreslerine içeriklerinden türeyen bir sürüm ekler (v5.css?v=1a2b3c4d). Dosya değişince adres de
    değişir: tarayıcı yeni sayfayı önbelleğindeki eski stil ya da betikle açmaz."""
    def fix(m):
        with open(os.path.join(ROOT, "assets", m.group(2)), "rb") as f:
            return '%s%s?v=%s"' % (m.group(1), m.group(2), hashlib.sha256(f.read()).hexdigest()[:8])

    return re.sub(r'((?:src|href)="[^"]*assets/)(v5\.css|v5\.js|extra\.js)(?:\?v=\w+)?"', fix, html)


def moving_line(html):
    """Üst şeritteki cümleyi kayan yazıya çevirir (görünümü v5.css, .tb-line). " · " ile ayrılan parçalar <b> olur ve cümle
    iki kez yazılır: biri soldan çıkarken öteki sağdan girer. Ekran okuyucu ikinci kopyayı okumaz."""
    def fix(m):
        one = re.sub(
            r'(<span lang="\w+">)([^<]*)',
            lambda s: s.group(1) + " ".join("<b>%s</b>" % p for p in s.group(2).split(" · ")),
            m.group(1),
        )
        return '<span class="tb-l"><span class="tb-line"><span>%s</span><span aria-hidden="true">%s</span></span></span>' % (one, one)

    html = re.sub(r'<span class="tb-l">((?:<span lang="\w+">[^<]*</span>)+)</span>', fix, html)
    if html.count('<span class="tb-line">') != 1:
        raise SystemExit("Üst şeritteki cümle bulunamadı: " + re.search(r"<title>([^<]*)", html).group(1))
    return html


def hreflang(html, path, more=()):
    html = re.sub(r'<link rel="alternate" hreflang="[^"]*" href="[^"]*">', "", html)
    tags = (
        '<link rel="alternate" hreflang="en" href="{s}{p}">'
        '<link rel="alternate" hreflang="tr" href="{s}/tr{p}">'
        + "".join('<link rel="alternate" hreflang="%s" href="{s}/%s{p}">' % (l, l) for l in more)
        + '<link rel="alternate" hreflang="x-default" href="{s}{p}">'
    ).format(s=SITE, p=path)
    return re.sub(r'(<link rel="canonical" href="[^"]*">)', r"\1" + tags, html, count=1)


def lazy(html, lang):
    """Hero dışındaki tüm görseller ve hero'daki diğer dile ait görseller gecikmeli yüklenir.
    Gizli (display:none) ve gecikmeli görseller hiç indirilmez."""
    m = re.search(r'<section class="hero".*?(</article>|</section>)', html, re.S)
    h0, h1 = (m.start(), m.end()) if m else (0, 0)
    other = "tr" if lang == "en" else "en"

    def fix(mo):
        tag = mo.group(0)
        tag = re.sub(r' loading=(?:"lazy"|lazy)', "", tag)
        in_hero = h0 <= mo.start() < h1
        if in_hero and not re.search(r'\blang="?%s\b' % other, tag):
            return tag
        return tag.replace("<img ", '<img loading="lazy" ', 1)

    return re.sub(r"<img [^>]*>", fix, html)


def set_html_tag(html, lang, alt, more=()):
    fixed = ' data-fixed="tr"' if lang == "tr" else ""
    # data-more: tarayıcısı bu dillerden biri olan ziyaretçi İngilizce adresten kendi diline gider (v5.js)
    extra = ' data-more="%s"' % ",".join(more) if more and lang == "en" else ""
    return re.sub(
        r"<html[^>]*>",
        '<html lang="%s" data-lang="%s"%s data-alt="%s"%s>' % (lang, lang, fixed, alt, extra),
        html,
        count=1,
    )


VOID = {"img", "br", "meta", "link", "input", "source", "hr"}


def only_lang(html, lang):
    """Diğer dilin (en/tr) öğelerini içeriğiyle birlikte sayfadan çıkarır."""
    other = "tr" if lang == "en" else "en"
    html = re.sub(r'<meta name="title-%s" content="[^"]*">' % other, "", html)
    is_other = re.compile(r'\slang="?%s"?(?=[\s/>])' % other)
    out, pos = [], 0
    for m in re.finditer(r"<([a-zA-Z][\w-]*)\b[^>]*>", html):
        name = m.group(1).lower()
        if m.start() < pos or name == "html" or not is_other.search(m.group(0)):
            continue
        end = m.end()
        if name not in VOID:
            depth = 1
            for t in re.compile(r"<(/?)%s\b[^>]*>" % name, re.I).finditer(html, m.end()):
                depth += -1 if t.group(1) else 1
                if not depth:
                    end = t.end()
                    break
            else:
                raise SystemExit("Kapanmayan etiket: " + m.group(0))
        out.append(html[pos:m.start()])
        pos = end
    return "".join(out) + html[pos:]


def meta(html, name, value, attr="name"):
    return re.sub(
        r'(<meta %s="%s" content=")[^"]*(")' % (attr, re.escape(name)),
        lambda m: m.group(1) + value + m.group(2),
        html,
    )


# Paylaşım görseli değişen uygulamada adresin sonuna sürüm eklenir: görseli adresine göre saklayan
# uygulamalar (mesajlaşma, sosyal medya) eskisini göstermeye devam etmesin.
OG_VER = {"fluent-speak": 2, "heybe": 2}


def og_image(html, src, lang):
    """Uygulama klasöründeki sayfalar kendi paylaşım görselini kullanır (assets/og/<uygulama>-<dil>.jpg)."""
    key = src.split("/")[0] if "/" in src else None
    if not key or not os.path.exists(os.path.join(ROOT, "assets", "og", "%s-%s.jpg" % (key, lang))):
        return html
    ver = "?v=%d" % OG_VER[key] if key in OG_VER else ""
    return meta(html, "og:image", "%s/assets/og/%s-%s.jpg%s" % (SITE, key, lang, ver), "property")


def faq_jsonld(html, lang):
    """SSS bölümünü Google'ın anladığı FAQPage verisi olarak <head>'e ekler (sayfanın dilinde)."""
    import html as H
    import json
    html = re.sub(r'<script type="application/ld\+json" data-faq>.*?</script>\n?', "", html, flags=re.S)
    m = re.search(r'<div class="faq reveal">(.*?)</div>', html, re.S)
    if not m:
        return html
    pick = lambda frag: H.unescape(re.sub(r"<[^>]+>", "", re.search(r'<span lang="%s">(.*?)</span>(?=<span lang|$)' % lang, frag, re.S).group(1))).strip()
    qa = []
    for q, a in re.findall(r"<summary>(.*?)</summary><p>(.*?)</p>", m.group(1), re.S):
        qa.append({"@type": "Question", "name": pick(q), "acceptedAnswer": {"@type": "Answer", "text": pick(a)}})
    data = {"@context": "https://schema.org", "@type": "FAQPage", "inLanguage": lang, "mainEntity": qa}
    tag = '<script type="application/ld+json" data-faq>%s</script>' % json.dumps(data, ensure_ascii=False)
    return html.replace("</head>", tag + "\n</head>", 1)


# Ekran okuyucuların okuduğu düğme adları (görünmez metin) Türkçe sayfada Türkçe olur
ARIA_TR = {"Support us": "Destek ol", "Request our deck": "Sunumu iste", "Menu": "Menü", "Previous": "Önceki", "Next": "Sonraki",
           "Contents": "İçindekiler", "World map": "Dünya haritası", "Fluent Speak AI": "Akıcı Konuş AI"}


def jsonld_tr(html, title):
    """Sayfanın kendisini anlatan veriyi (Article, BreadcrumbList, MobileApplication) Türkçe sürüme çevirir. İngilizce adres ve
    başlıkla kalırsa Google /tr/ sayfasını İngilizcenin kopyası sayabilir. Kurum ve site kayıtları (Organization, WebSite) ortaktır."""
    import html as H
    import json

    def tr_url(u):
        return SITE + "/tr" + u[len(SITE):] if u.startswith(SITE + "/") and not u.startswith(SITE + "/tr/") else u

    name = H.unescape(title.split(" · ")[0])  # JSON içinde &#x27; çözülmez, düz yazı ister

    def fix(m):
        d = json.loads(m.group(1))
        for x in d.get("@graph", [d]):
            if x.get("@type") == "Article":
                x["headline"], x["inLanguage"] = name, "tr"
                x["url"], x["mainEntityOfPage"] = tr_url(x["url"]), tr_url(x["mainEntityOfPage"])
            elif x.get("@type") == "BreadcrumbList":
                items = x["itemListElement"]
                for i in items:
                    i["item"], i["name"] = tr_url(i["item"]), {"Guides": "Rehberler"}.get(i["name"], i["name"])
                items[-1]["name"] = name
            elif x.get("@type") == "MobileApplication":
                x["url"], x["inLanguage"] = tr_url(x["url"]), "tr"
                x["name"] = {"Fluent Speak AI": "Akıcı Konuş AI"}.get(x["name"], x["name"])
        return '<script type="application/ld+json">%s</script>' % json.dumps(d, ensure_ascii=False)

    return re.sub(r'<script type="application/ld\+json">(.*?)</script>', fix, html, flags=re.S)


def to_tr(html, path, desc):
    title_tr = re.search(r'<meta name="title-tr" content="([^"]*)"', html).group(1)
    html = re.sub(r"<title>[^<]*</title>", "<title>%s</title>" % title_tr, html, count=1)
    html = meta(html, "description", desc)
    html = meta(html, "og:title", title_tr, "property")
    html = meta(html, "og:description", desc, "property")
    html = meta(html, "og:locale", "tr_TR", "property")
    html = meta(html, "og:locale:alternate", "en_US", "property")
    html = re.sub(r'(<link rel="canonical" href=")[^"]*', r"\g<1>%s/tr%s" % (SITE, path), html, count=1)
    html = meta(html, "og:url", "%s/tr%s" % (SITE, path), "property")
    for en, tr in ARIA_TR.items():
        html = html.replace('aria-label="%s"' % en, 'aria-label="%s"' % tr)
    html = html.replace('alt="Fluent Speak AI"', 'alt="Akıcı Konuş AI"')
    html = jsonld_tr(html, title_tr)
    # yerel varlık yolları bir klasör daha yukarıda
    html = re.sub(r'((?:src|href)=")((?:\.\./)*assets/)', r"\1../\2", html)
    return html


def page_langs(html, path, more, cur=None, note=""):
    """Sayfanın diğer dillerdeki sürümlerine bağlantı satırı (<p class="faqmore pagelangs">).
    İngilizce ve Türkçe sayfada üstteki EN/TR düğmesi olduğu için yalnızca ek diller listelenir."""
    langs = list(more) if cur is None else [l for l in ["en", "tr"] + list(more) if l != cur]
    links = " · ".join(
        '<a href="%s%s" hreflang="%s" lang="%s">%s</a>' % ("" if l == "en" else "/" + l, path, l, l, LANG_NAMES[l])
        for l in langs
    )
    label = '<span lang="en">This page in other languages:</span><span lang="tr">Bu sayfa başka dillerde:</span>'
    tail = '<br><span class="pagenote">%s</span>' % note if note else ""
    block = '<p class="faqmore pagelangs">%s %s%s</p>' % (label, links, tail)
    if not re.search(r'<p class="faqmore pagelangs">.*?</p>', html, re.S):
        raise SystemExit('Kaynak sayfada <p class="faqmore pagelangs"></p> satırı yok: ' + path)
    return re.sub(r'<p class="faqmore pagelangs">.*?</p>', lambda m: block, html, count=1, flags=re.S)


SPAN_TAG = re.compile(r"<(/?)span\b[^>]*>")


def sub_spans(html, lang, fn):
    """<span lang="..."> öğelerini (içlerinde başka span olsa da) fn(iç metin) sonucuyla değiştirir."""
    out, pos = [], 0
    for m in re.finditer(r'<span lang="%s">' % lang, html):
        if m.start() < pos:
            continue
        depth = 1
        for t in SPAN_TAG.finditer(html, m.end()):
            depth += -1 if t.group(1) else 1
            if not depth:
                out.append(html[pos:m.start()])
                out.append(fn(html[m.end():t.start()]))
                pos = t.end()
                break
        else:
            raise SystemExit("Kapanmayan span: " + html[m.start():m.start() + 80])
    return "".join(out) + html[pos:]


def localized(lang):
    """Bu dilde sürümü olan sayfaların yolları, ör. {"/", "/fluent-speak/", "/heybe/"}."""
    return {PAGES[s][0] for s, ls in MORE.items() if lang in ls}


def relink(html, path, lang):
    """Sayfa /<dil>/<yol> adresinde yayınlanır: göreli bağlantılar yeni konuma göre yeniden yazılır.
    Bu dilde sürümü olan sayfalara giden bağlantılar dilde kalır, diğerleri İngilizce siteye gider."""
    here = posixpath.dirname(path) or "/"
    new_here = "/" + lang + (here if here != "/" else "")
    loc = localized(lang)

    def fix(m):
        url = m.group(2)
        if not url or re.match(r"(?:[a-z][a-z0-9+.-]*:|/|#|\?)", url, re.I):
            return m.group(0)
        target, tail = re.match(r"([^?#]*)(.*)", url, re.S).groups()
        absu = posixpath.normpath(posixpath.join(here, target))
        if target.endswith("/") and absu != "/":
            absu += "/"
        if absu in loc:
            absu = "/" + lang + absu
        rel = posixpath.relpath(absu, new_here)
        if absu.endswith("/") and not rel.endswith("/"):
            rel += "/"
        return '%s="%s%s"' % (m.group(1), rel, tail)

    return re.sub(r'\b(src|href)="([^"]*)"', fix, html)


def to_lang(html, src, path, lang, more):
    """İngilizce kaynak sayfadan tek dilli (de, es, fr, ar...) sürüm üretir.
    Metinler tools/i18n/<klasör>.json dosyasından gelir; eksik çeviri varsa derleme durur."""
    import html as H
    import json
    key = src.split("/")[0] if "/" in src else "home"
    i18n = os.path.join(ROOT, "tools", "i18n")
    data = json.load(open(os.path.join(i18n, key + ".json"), encoding="utf-8"))
    # Ortak metinler (menü, alt bilgi, uygulama adları) her dosyada yinelenmez: sayfanın kendi dosyasında
    # olmayan metin diğer dosyalardan alınır.
    T = {}
    for fn in sorted(os.listdir(i18n)):
        if fn.endswith(".json") and fn != key + ".json":
            T.update(json.load(open(os.path.join(i18n, fn), encoding="utf-8"))["text"])
    T.update(data["text"])
    M = data["meta"]
    missing = []

    def tr(en):
        if en in T and T[en].get(lang):
            return T[en][lang]
        missing.append(en)
        return en

    # Puan/yorum ve "Yenilikler" verisi yalnızca İngilizce ve Türkçe: bu sayfalarda yer almaz
    html = re.sub(r'<section class="sec revsec".*?</section>\n*', "", html, flags=re.S)
    # Rehberler yalnızca İngilizce ve Türkçe: ana sayfadaki rehber bölümü bu sayfalarda yer almaz
    html = re.sub(r'<section class="sec guidesec".*?</section>\n*', "", html, flags=re.S)
    html = re.sub(r'<div class="wn reveal" data-wn="[^"]*" hidden></div>\n?', "", html)
    html = page_langs(html, path, more, lang, M["note"][lang])
    # Türkçe metin ve görseller çıkar, İngilizce metnin yerine çeviri gelir
    html = sub_spans(html, "tr", lambda inner: "")
    html = re.sub(r'<img [^>]*\blang="?tr"?[ >][^>]*>|<img [^>]*\blang="?tr"?>', "", html)
    html = sub_spans(html, "en", lambda inner: '<span lang="%s">%s</span>' % (lang, tr(inner)))
    # haritadaki ülke adları (SVG metni)
    html = re.sub(r'<tspan lang="tr">[^<]*</tspan>', "", html)
    html = re.sub(r'<tspan lang="en">([^<]*)</tspan>', lambda m: '<tspan lang="%s">%s</tspan>' % (lang, tr(m.group(1))), html)
    # yalnızca bu dilde gösterilecek kısa not (ör. uygulama o ülkenin mağazasında yoksa)
    note = M.get("hero_note", {}).get(lang)
    html = html.replace("<!--snote-->", '<p class="snote">%s</p>' % note if note else "")

    def img(mo):
        tag = mo.group(0)
        srcm = re.search(r'src="([^"]*)"', tag)
        rel = srcm.group(1)
        local = os.path.join(ROOT, rel.replace("../", ""))
        base, ext = os.path.splitext(local)
        if base.endswith("-en"):  # App Store rozeti: Apple o dilde vermiyorsa İngilizcesi kalır
            cand = base[:-3] + "-" + lang + ext
            if os.path.exists(cand):
                rel = rel[: -len("-en" + ext)] + "-" + lang + ext
                w, h = re.search(r'<svg[^>]*\bwidth="([\d.]+)"[^>]*\bheight="([\d.]+)"', open(cand, encoding="utf-8").read()).groups()
                tag = re.sub(r' width="\d+"', ' width="%d"' % round(float(w) / float(h) * 48), tag)
        else:  # ekran görüntüsü: <ad>_<dil>.<uzantı>; o dilde mağaza görseli olmayan uygulamada İngilizcesi kalır
            cand = base + "_" + lang + ext
            if os.path.exists(cand):
                rel = rel[: -len(ext)] + "_" + lang + ext
            elif os.path.basename(base).startswith(LOCAL_SHOTS):
                raise SystemExit("Görsel yok: " + cand)
        tag = tag.replace(srcm.group(0), 'src="%s"' % rel)
        tag = re.sub(r'\blang="?en"?', 'lang="%s"' % lang, tag)
        altm = re.search(r'alt="([^"]+)"', tag)
        if altm:
            tag = tag.replace(altm.group(0), 'alt="%s"' % H.escape(tr(H.unescape(altm.group(1))), quote=True))
        return tag

    html = re.sub(r'<img [^>]*\blang="?en"?[ >][^>]*>|<img [^>]*\blang="?en"?>', img, html)
    html = re.sub(
        r'aria-label="([^"]*)"',
        lambda m: 'aria-label="%s"' % H.escape(T[m.group(1)][lang], quote=True) if m.group(1) in T else m.group(0),
        html,
    )
    if missing:
        raise SystemExit("tools/i18n/%s.json içinde %s çevirisi eksik:\n  %s" % (key, lang, "\n  ".join(sorted(set(missing)))))

    title, desc = M["title"][lang], M["description"][lang]
    html = re.sub(r"<title>[^<]*</title>", "<title>%s</title>" % title, html, count=1)
    html = re.sub(r'<meta name="title-(?:en|tr)" content="[^"]*">', "", html)
    html = meta(html, "description", desc)
    html = meta(html, "og:title", title, "property")
    html = meta(html, "og:description", desc, "property")
    html = meta(html, "og:locale", OG_LOCALE[lang], "property")
    html = meta(html, "og:locale:alternate", "en_US", "property")
    url = "%s/%s%s" % (SITE, lang, path)
    html = re.sub(r'(<link rel="canonical" href=")[^"]*', r"\g<1>" + url, html, count=1)
    html = meta(html, "og:url", url, "property")

    def app_ld(mo):
        d = json.loads(mo.group(1))
        if d.get("@type") != "MobileApplication":
            return mo.group(0)
        d["name"], d["url"], d["inLanguage"] = M["name"][lang], url, lang
        return '<script type="application/ld+json">%s</script>' % json.dumps(d, ensure_ascii=False)

    html = re.sub(r'<script type="application/ld\+json">(.*?)</script>', app_ld, html, flags=re.S)
    # dil düğmeleri: bu dil + İngilizce ve Türkçe sürüme geçiş
    html = re.sub(
        r'<div class="lang">.*?</div>',
        '<div class="lang"><button data-l="%s">%s</button><button data-l="en" data-href="%s">EN</button>'
        '<button data-l="tr" data-href="/tr%s">TR</button></div>' % (lang, lang.upper(), path, path),
        html,
        count=1,
        flags=re.S,
    )
    html = relink(html, path, lang)
    rtl = ' dir="rtl"' if lang in RTL else ""
    if rtl:  # "@malkocapps" sağdan sola metinde "malkocapps@" görünmesin
        html = re.sub(r">(@[\w.]+)<", r"><bdi>\1</bdi><", html)
    html = re.sub(r"<html[^>]*>", '<html lang="%s"%s data-lang="%s" data-fixed="%s">' % (lang, rtl, lang, lang), html, count=1)
    return html


def main():
    trdir = os.path.join(ROOT, "tr")
    for d in [trdir] + [os.path.join(ROOT, l) for ls in MORE.values() for l in ls]:
        if os.path.isdir(d):
            shutil.rmtree(d)
    for src, (path, desc) in PAGES.items():
        fp = os.path.join(SRC, src[: -len(".html")] + ".tpl")
        depth = src.count("/")
        html = open(fp, encoding="utf-8").read()
        more = MORE.get(src, [])
        html = versioned(fonts(html, up(depth)))
        html = hreflang(html, path, more)
        if more:
            html = page_langs(html, path, more)
        base = html  # diğer diller için kaynak (not yer tutucusuyla)
        html = html.replace("<!--snote-->", "")
        en = set_html_tag(lazy(html, "en"), "en", "/tr" + path, more)
        en = faq_jsonld(og_image(en, src, "en"), "en")
        out = os.path.join(ROOT, src)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        open(out, "w", encoding="utf-8").write(moving_line(only_lang(en, "en")))

        tr = to_tr(set_html_tag(lazy(html, "tr"), "tr", path), path, desc)
        tr = faq_jsonld(og_image(tr, src, "tr"), "tr")
        out = os.path.join(trdir, src)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        open(out, "w", encoding="utf-8").write(moving_line(only_lang(tr, "tr")))

        for lang in more:
            x = lazy(to_lang(base, src, path, lang, more), lang)
            x = faq_jsonld(og_image(x, src, lang), lang)
            out = os.path.join(ROOT, lang, src)
            os.makedirs(os.path.dirname(out), exist_ok=True)
            open(out, "w", encoding="utf-8").write(moving_line(x))

    for src in EXTRA:
        fp = os.path.join(ROOT, src)
        html = open(fp, encoding="utf-8").read()
        open(fp, "w", encoding="utf-8").write(moving_line(versioned(fonts(html, "/"))))  # 404 her adreste açılır, mutlak yol

    rows = []
    for src, (path, _) in PAGES.items():
        more = MORE.get(src, [])
        alts = "".join('<xhtml:link rel="alternate" hreflang="%s" href="%s/%s%s"/>' % (l, SITE, l, path) for l in more)
        for loc in [SITE + path, SITE + "/tr" + path] + [SITE + "/" + l + path for l in more]:
            rows.append(
                "  <url><loc>%s</loc>"
                '<xhtml:link rel="alternate" hreflang="en" href="%s%s"/>'
                '<xhtml:link rel="alternate" hreflang="tr" href="%s/tr%s"/>'
                "%s"
                '<xhtml:link rel="alternate" hreflang="x-default" href="%s%s"/></url>'
                % (loc, SITE, path, SITE, path, alts, SITE, path)
            )
    open(os.path.join(ROOT, "sitemap.xml"), "w", encoding="utf-8").write(
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
        + "\n".join(rows)
        + "\n</urlset>\n"
    )


if __name__ == "__main__":
    main()
