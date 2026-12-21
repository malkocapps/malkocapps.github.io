#!/usr/bin/env python3
"""Site derleme adımı: İngilizce kaynak sayfalardan /tr/ kopyalarını üretir.

Kaynak sayfalar (index.html, uygulama sayfaları, privacy/support/terms) iki dili
birlikte içerir; dil CSS ile gizlenir. Google sadece İngilizceyi gördüğü için her
sayfanın Türkçe sürümü /tr/ altında ayrı bir adreste yayınlanır.

Bu betik:
  * kaynak sayfalara hreflang etiketlerini, yerel font önyüklemesini ve
    gecikmeli görsel yüklemeyi ekler (tekrar çalıştırılabilir),
  * tr/ klasörünü baştan üretir,
  * sitemap.xml dosyasını iki dilli yazar.

Kaynak sayfalardan birini değiştirdikten sonra çalıştırın:
    python3 tools/build_site.py
"""
import os
import re
import shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = "https://www.malkocapps.com"

# kaynak dosya -> (yayın yolu, Türkçe açıklama)
PAGES = {
    "index.html": ("/", "Malkoç Apps; Akıcı Konuş AI, MiniSes, Heybe, Göz Kulak ve Kadroya'yı geliştiren bağımsız bir iOS uygulama stüdyosudur."),
    "fluent-speak/index.html": ("/fluent-speak/", "Kekemelikle yaşayanlar için günlük yol arkadaşı. Nefesini sakinleştir, ritmini bul ve gerçek konuşmaları kişisel AI koçla prova et."),
    "heybe/index.html": ("/heybe/", "iPhone'unda arşivleri aç, önizle ve oluştur. Sen göndermedikçe dosyaların cihazından çıkmaz."),
    "goz-kulak/index.html": ("/goz-kulak/", "Ayrı yaşayan aileler için gönül rahatlığı. Anne babanızın ilacını aldığını bilin, gerektiğinde onlara hızla yardım ulaştırın."),
    "minises/index.html": ("/minises/", "Çocukların kelimeleri söyleyerek oynadığı sesli oyunlar: pasif ekran süresi yerine konuşma ve dikkat pratiği."),
    "kadroya/index.html": ("/kadroya/", "KPSS'ye odaklı pratik ve iPhone'unda gizlice çalışan bir AI hoca ile hazırlan."),
    "goz-kulak/legal.html": ("/goz-kulak/legal.html", "Göz Kulak gizlilik politikası, KVKK aydınlatma metni, kullanım koşulları, tıbbi uyarı ve destek."),
    "heybe/legal.html": ("/heybe/legal.html", "Heybe gizlilik politikası, kullanım koşulları ve destek."),
    "minises/legal.html": ("/minises/legal.html", "MiniSes gizlilik politikası, tıbbi uyarı ve destek."),
    "kadroya/legal.html": ("/kadroya/legal.html", "Kadroya gizlilik politikası, KVKK aydınlatma metni, kullanım koşulları ve abonelik koşulları."),
    "privacy.html": ("/privacy.html", "Malkoç Apps uygulamalarının verilerinizi nasıl işlediği."),
    "support.html": ("/support.html", "Malkoç Apps uygulamaları için yardım ve iletişim."),
    "press.html": ("/press.html", "Malkoç Apps basın kiti: künye, logolar, uygulama simgeleri ve ekran görüntüleri."),
    "guides/index.html": ("/guides/", "Malkoç Apps rehberleri: iPhone'da RAR açma, şifreli arşiv, KPSS çalışma planı ve daha fazlası için kısa, pratik anlatımlar."),
    "guides/open-rar-7z-files-iphone.html": ("/guides/open-rar-7z-files-iphone.html", "iPhone'un Dosyalar uygulaması ZIP'i açar ama RAR ve 7z'yi açamaz. Bu dosyaları doğrudan iPhone'unda nasıl açacağını adım adım anlatıyoruz."),
    "guides/password-protect-files-iphone.html": ("/guides/password-protect-files-iphone.html", "Dosyalar uygulaması dosyaları sıkıştırabilir ama şifre ekleyemez. Paylaşmadan önce iPhone'da dosyaları şifreyle nasıl kilitleyeceğini anlatıyoruz."),
    "guides/phone-calls-when-you-stutter.html": ("/guides/phone-calls-when-you-stutter.html", "Kekemelikte telefon görüşmelerini daha az stresli hale getirmenin pratik yolları: hazırlık, nefes, tempo ve prova."),
    "guides/track-parents-medication-from-afar.html": ("/guides/track-parents-medication-from-afar.html", "Ayrı yaşadığın yaşlı anne babanın ilaçlarını zamanında almasını, onların onayıyla takip etmenin basit yolları."),
    "guides/screen-time-into-speaking-practice.html": ("/guides/screen-time-into-speaking-practice.html", "Çocuğun ekran süresini daha aktif hale getirmek isteyen ebeveynler için kısa, oyunlu konuşma ve dikkat fikirleri."),
    "guides/kpss-study-plan-iphone.html": ("/guides/kpss-study-plan-iphone.html", "iPhone'unda kısa pratik oturumlarıyla KPSS'ye hazırlanmak için basit ve gerçekçi bir günlük rutin."),
    "terms.html": ("/terms.html", "Malkoç Apps web sitesi ve iOS uygulamaları için kullanım koşulları."),
}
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


def hreflang(html, path):
    html = re.sub(r'<link rel="alternate" hreflang="[^"]*" href="[^"]*">', "", html)
    tags = (
        '<link rel="alternate" hreflang="en" href="{s}{p}">'
        '<link rel="alternate" hreflang="tr" href="{s}/tr{p}">'
        '<link rel="alternate" hreflang="x-default" href="{s}{p}">'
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


def set_html_tag(html, lang, alt):
    fixed = ' data-fixed="tr"' if lang == "tr" else ""
    return re.sub(
        r"<html[^>]*>",
        '<html lang="%s" data-lang="%s"%s data-alt="%s">' % (lang, lang, fixed, alt),
        html,
        count=1,
    )


def meta(html, name, value, attr="name"):
    return re.sub(
        r'(<meta %s="%s" content=")[^"]*(")' % (attr, re.escape(name)),
        lambda m: m.group(1) + value + m.group(2),
        html,
    )


def og_image(html, src, lang):
    """Uygulama klasöründeki sayfalar kendi paylaşım görselini kullanır (assets/og/<uygulama>-<dil>.jpg)."""
    key = src.split("/")[0] if "/" in src else None
    if not key or not os.path.exists(os.path.join(ROOT, "assets", "og", "%s-%s.jpg" % (key, lang))):
        return html
    return meta(html, "og:image", "%s/assets/og/%s-%s.jpg" % (SITE, key, lang), "property")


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
ARIA_TR = {"Support us": "Destek ol", "Menu": "Menü", "Previous": "Önceki", "Next": "Sonraki",
           "Contents": "İçindekiler", "World map": "Dünya haritası", "Fluent Speak AI": "Akıcı Konuş AI"}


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
    # yerel varlık yolları bir klasör daha yukarıda
    html = re.sub(r'((?:src|href)=")((?:\.\./)*assets/)', r"\1../\2", html)
    return html


def main():
    trdir = os.path.join(ROOT, "tr")
    if os.path.isdir(trdir):
        shutil.rmtree(trdir)
    for src, (path, desc) in PAGES.items():
        fp = os.path.join(ROOT, src)
        depth = src.count("/")
        html = open(fp, encoding="utf-8").read()
        html = fonts(html, up(depth))
        html = hreflang(html, path)
        en = set_html_tag(lazy(html, "en"), "en", "/tr" + path)
        en = faq_jsonld(og_image(en, src, "en"), "en")
        open(fp, "w", encoding="utf-8").write(en)

        tr = to_tr(set_html_tag(lazy(html, "tr"), "tr", path), path, desc)
        tr = faq_jsonld(og_image(tr, src, "tr"), "tr")
        out = os.path.join(trdir, src)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        open(out, "w", encoding="utf-8").write(tr)

    for src in EXTRA:
        fp = os.path.join(ROOT, src)
        html = open(fp, encoding="utf-8").read()
        open(fp, "w", encoding="utf-8").write(fonts(html, "/"))  # 404 her adreste açılır, mutlak yol

    rows = []
    for path, _ in PAGES.values():
        for loc in (SITE + path, SITE + "/tr" + path):
            rows.append(
                "  <url><loc>%s</loc>"
                '<xhtml:link rel="alternate" hreflang="en" href="%s%s"/>'
                '<xhtml:link rel="alternate" hreflang="tr" href="%s/tr%s"/>'
                '<xhtml:link rel="alternate" hreflang="x-default" href="%s%s"/></url>'
                % (loc, SITE, path, SITE, path, SITE, path)
            )
    open(os.path.join(ROOT, "sitemap.xml"), "w", encoding="utf-8").write(
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n'
        + "\n".join(rows)
        + "\n</urlset>\n"
    )


if __name__ == "__main__":
    main()
