#!/usr/bin/env python3
"""Uygulama sayfalarındaki "iPhone'unla tara" QR kodlarını üretir (assets/qr/<uygulama>.svg).

Kod, sayfadaki App Store rozetiyle aynı adrese gider. Yeni uygulama eklenince APPS'e satır ekleyip
yeniden çalıştırın. Gerekli paket: pip install segno

Kullanım:
    python3 tools/make_qr.py
"""
import os

import segno

APPS = {  # sitedeki anahtar -> Apple ID
    "fluent-speak": "6760704475",
    "heybe": "6824279128",
    "goz-kulak": "6830566861",
    "minises": "6826683851",
    "kadroya": "6834295057",
}
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "qr")


def main():
    os.makedirs(OUT, exist_ok=True)
    for key, aid in APPS.items():
        qr = segno.make("https://apps.apple.com/app/id" + aid, error="m", micro=False)
        # Koyu modüller her temada beyaz zemin üzerinde kalır; kenar boşluğu 4 modül (standart)
        qr.save(os.path.join(OUT, key + ".svg"), kind="svg", scale=1, border=4, dark="#0c1530", light="#ffffff",
                xmldecl=False, svgns=True, nl=False, omitsize=True)
        print(key, qr.designator)


if __name__ == "__main__":
    main()
