#!/usr/bin/env python3
"""Site ayakta mı? Yarım saatte bir GitHub Actions'ta çalışır (.github/workflows/uptime.yml).

Baktıkları:
  * www.malkocapps.com'da birkaç sayfa açılıyor mu (her biri en çok 3 kez denenir)
  * malkocapps.com (www'siz) siteye yönleniyor mu
  * güvenlik sertifikasının bitmesine kaç gün kaldı
  * günlük veri güncellemesi (admin/data.enc.json) en son ne zaman kaydedildi

Sorun varsa depoda "site-uyarisi" etiketli bir kayıt (issue) açar ve depo sahibini etiketler; GitHub
sahibine e-posta gönderir. Kayıt zaten açıksa yenisini açmaz. Sorun geçince kaydı kendisi kapatır.

Ortam: GITHUB_TOKEN, GITHUB_REPOSITORY, GITHUB_REPOSITORY_OWNER (Actions verir).
MOD: "normal" | "kuru" (yalnızca yazar, kayıt açmaz) | "deneme" (uyarının ulaştığını görmek için sahte arıza)
Yalnızca standart kitaplık kullanır.
"""
import datetime as dt, json, os, socket, ssl, sys, time, urllib.error, urllib.request

HOST = "www.malkocapps.com"
PAGES = [("/", b"Malko"), ("/tr/", b"Malko"), ("/fluent-speak/", b"Fluent Speak"), ("/assets/v5.css", b"font-face")]
APEX = "https://malkocapps.com/"
DATA_FILE, DATA_MAX_HOURS = "admin/data.enc.json", 50   # günlük iş 24 saatte bir çalışır; iki kaçırılan gün uyarıdır
CERT_MIN_DAYS = 10
LABEL = "site-uyarisi"
UA = "malkocapps-site-watch (+https://www.malkocapps.com)"
TRIES, WAIT, TIMEOUT = 3, 25, 20
TR = dt.timezone(dt.timedelta(hours=3))   # Türkiye yıl boyu UTC+3


def log(*a):
    print(*a, flush=True)


def fetch(url):
    """(durum, son_adres, gövde). Ağ hatasında durum 0, gövde hata adıdır."""
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=TIMEOUT) as r:
            return r.status, r.geturl(), r.read()
    except urllib.error.HTTPError as e:
        return e.code, url, b""
    except Exception as e:
        return 0, url, type(e).__name__.encode()


def check_page(url, marker, final_prefix=None):
    """Sorun yoksa None, varsa kısa açıklama. Geçici aksaklık uyarı olmasın diye birkaç kez dener."""
    why = ""
    for i in range(TRIES):
        st, final, body = fetch(url)
        if st == 200 and marker in body and (not final_prefix or final.startswith(final_prefix)):
            return None
        if st == 200 and final_prefix and not final.startswith(final_prefix):
            why = "beklenmeyen adrese gitti: " + final
        elif st == 200:
            why = "açıldı ama içerik beklenen gibi değil"
        elif st:
            why = "HTTP %d" % st
        else:
            why = "bağlanılamadı (%s)" % body.decode("ascii", "replace")
        log("  deneme %d/%d: %s -> %s" % (i + 1, TRIES, url, why))
        if i < TRIES - 1:
            time.sleep(WAIT)
    return "%s açılmadı (%d denemede: %s)" % (url, TRIES, why)


def check_cert():
    try:
        with socket.create_connection((HOST, 443), timeout=TIMEOUT) as s, ssl.create_default_context().wrap_socket(s, server_hostname=HOST) as t:
            days = (ssl.cert_time_to_seconds(t.getpeercert()["notAfter"]) - time.time()) / 86400
    except ssl.SSLCertVerificationError as e:
        return "Güvenlik sertifikası geçersiz görünüyor (%s)" % e.verify_message
    except Exception as e:
        log("  sertifika okunamadı (%s); sayfa kontrolü zaten bağlantıyı deniyor" % type(e).__name__)
        return None
    log("  sertifikanın bitmesine %d gün var" % days)
    return None if days >= CERT_MIN_DAYS else "Güvenlik sertifikasının bitmesine %d gün kaldı; kendiliğinden yenilenmemiş" % days


def api(method, path, body=None):
    """(durum, json). GitHub REST."""
    req = urllib.request.Request("https://api.github.com" + path, method=method,
                                 data=None if body is None else json.dumps(body).encode(),
                                 headers={"Authorization": "Bearer " + os.environ["GITHUB_TOKEN"], "Accept": "application/vnd.github+json",
                                          "X-GitHub-Api-Version": "2022-11-28", "User-Agent": UA, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        return e.code, None
    except Exception as e:
        log("  ! GitHub'a ulaşılamadı: " + type(e).__name__)
        return 0, None


def check_data(repo):
    st, commits = api("GET", "/repos/%s/commits?path=%s&per_page=1" % (repo, DATA_FILE))
    if st != 200 or not commits:
        log("  veri dosyasının tarihi okunamadı (HTTP %s); bu yüzden uyarı açılmaz" % st)
        return None
    when = dt.datetime.fromisoformat(commits[0]["commit"]["committer"]["date"].replace("Z", "+00:00"))
    hours = (dt.datetime.now(dt.timezone.utc) - when).total_seconds() / 3600
    log("  veri dosyası %d saat önce güncellendi" % hours)
    if hours <= DATA_MAX_HOURS:
        return None
    return ("Günlük veri güncellemesi %d saattir çalışmadı (son kayıt %s). Paneldeki sayılar eski kalıyor. "
            "Bakılacak yer: Actions sekmesinde \"Admin verilerini güncelle\" işi." % (hours, when.astimezone(TR).strftime("%d.%m.%Y %H:%M")))


def main():
    mode = (os.environ.get("MOD") or "normal").strip().lower()
    repo, owner = os.environ.get("GITHUB_REPOSITORY", ""), os.environ.get("GITHUB_REPOSITORY_OWNER", "")
    now = dt.datetime.now(TR).strftime("%d.%m.%Y %H:%M")
    problems = []
    log("Sayfalar...")
    for path, marker in PAGES:
        problems.append(check_page("https://%s%s" % (HOST, path), marker))
    problems.append(check_page(APEX, b"Malko", "https://%s/" % HOST))
    log("Sertifika...")
    problems.append(check_cert())
    if repo and os.environ.get("GITHUB_TOKEN"):
        log("Günlük veri...")
        problems.append(check_data(repo))
    problems = [p for p in problems if p]
    test = mode == "deneme"
    if test:
        problems = ["Bu bir denemedir. Sitede sorun yok; uyarının sana ulaşıp ulaşmadığını görmek için açıldı."]
    log("Sonuç (%s): %s" % (mode, "; ".join(problems) if problems else "sorun yok"))
    if mode == "kuru" or not (repo and os.environ.get("GITHUB_TOKEN")):
        return 0

    st, found = api("GET", "/repos/%s/issues?state=open&labels=%s&per_page=20" % (repo, LABEL))
    if st != 200:
        log("! Açık uyarılar okunamadı (HTTP %s)" % st)
        return 1
    found = [i for i in found if "pull_request" not in i]
    if problems and not found:
        api("POST", "/repos/%s/labels" % repo, {"name": LABEL, "color": "d93f0b", "description": "Otomatik site kontrolünün açtığı uyarı"})   # varsa 422 döner, sorun değil
        title = "Deneme: site uyarısı çalışıyor" if test else "Site uyarısı: " + problems[0][:90]
        body = ("@%s bilgin olsun.\n\n" % owner if owner else "") + "Otomatik kontrol %s (İstanbul saati) itibarıyla şunu buldu:\n\n" % now
        body += "\n".join("- " + p for p in problems)
        body += ("\n\nBu kayıt bir sonraki kontrolde kendiliğinden kapanır." if test else
                 "\n\nNe yapmalı:\n1. Siteyi telefonunda aç. Açılıyorsa geçici bir aksaklıktır; sorun geçince bu kayıt kendiliğinden kapanır.\n"
                 "2. Açılmıyorsa https://www.githubstatus.com adresinde GitHub Pages arızası var mı bak.\n"
                 "3. Orada sorun yoksa alan adının süresini ve DNS ayarını Squarespace hesabından kontrol et.")
        st, made = api("POST", "/repos/%s/issues" % repo, {"title": title, "body": body, "labels": [LABEL]})
        log("Uyarı kaydı açıldı: #%s" % made["number"] if st == 201 else "! Uyarı kaydı açılamadı (HTTP %s)" % st)
        return 0 if st == 201 else 1
    if problems:
        log("Uyarı kaydı zaten açık (#%s); yenisi açılmadı." % found[0]["number"])
        return 0
    bad = 0
    for i in found:
        note = "Deneme tamamlandı" if i["title"].startswith("Deneme") else "Sorun geçti"
        api("POST", "/repos/%s/issues/%d/comments" % (repo, i["number"]), {"body": "%s (%s, İstanbul saati). Kayıt kendiliğinden kapatıldı." % (note, now)})
        st, _ = api("PATCH", "/repos/%s/issues/%d" % (repo, i["number"]), {"state": "closed", "state_reason": "completed"})
        log("Uyarı kaydı kapatıldı: #%s" % i["number"] if st == 200 else "! Kayıt kapatılamadı (HTTP %s)" % st)
        bad += st != 200
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
