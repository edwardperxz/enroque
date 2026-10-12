#!/usr/bin/env python
"""Regenera los assets de marca derivados del wordmark aprobado.

Entrada  : brand/preview/ref/wordmark.svg  (export de Canva: capa RGB + mascara
           de luminancia + manifiesto C2PA, ~3,9 MB, sin transparencia real)
Salidas  : public/wordmark.svg, public/wordmark-cream.svg   (+ copia en brand/)
           brand/assets/wordmark-831.png, brand/assets/wordmark-cream-831.png
           public/og-image.png          (1200x630, tarjeta social)
           public/apple-touch-icon.png  (180x180, fondo solido: iOS aplana el alfa)

Uso: python scripts/build-brand-assets.py   (desde la raiz del repo)
Requiere Pillow.
"""
import base64
import io
import re
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC_SVG = ROOT / 'brand' / 'preview' / 'ref' / 'wordmark.svg'
LOGO = ROOT / 'public' / 'logo-1024.png'

NIGHT = (30, 27, 51, 255)  # --color-night

# Colores muestreados en el arte -> tokens oficiales de tokens.css
TO_BRAND = [
    ((247, 232, 203), (252, 237, 214)),  # crema    -> --color-cream
    ((252, 207, 4),   (254, 217, 6)),    # amarillo -> --color-card-yellow
    ((46, 41, 71),    (27, 24, 48)),     # outline  -> --color-outline
]

# Variante para superficies crema: rojo primario, azul secundario, mismo outline.
# El azul es el de .room-btn-secondary ("Unirse"): amarra el wordmark al color de
# accion de la tarjeta. Un relleno oscuro no sirve: se empasta con su propio outline.
TO_CREAM = [
    ((247, 232, 203), (3, 118, 183)),    # crema    -> --color-card-blue
    ((252, 207, 4),   (230, 38, 44)),    # amarillo -> --color-card-red
    ((46, 41, 71),    (27, 24, 48)),     # outline  -> --color-outline
]

SVG_TEMPLATE = """<?xml version="1.0" encoding="UTF-8"?>
<!-- ENROQUE · WORDMARK {label} (oficial) -->
<!-- Generado por scripts/build-brand-assets.py a partir de brand/preview/ref/wordmark.svg
     (export de Canva): se compone la capa RGB con su mascara de luminancia para obtener
     transparencia real, se recorta, se ajustan los 3 colores a los tokens de marca y se
     cuantiza a 64 colores. Se descartan el manifiesto C2PA y la capa vacia del export
     original (3,9 MB -> ~26 KB). No editar a mano: reejecutar el script. -->
<!-- Nota: es un recorte raster embebido (PNG base64), no vectores editables. -->
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" aria-label="ENROQUE">
  <title>ENROQUE</title>
  <image x="0" y="0" width="{w}" height="{h}" href="data:image/png;base64,{b64}"/>
</svg>
"""


def extract_layers(svg_path):
    """Devuelve (capa RGB, mascara de luminancia) del export de Canva.

    El export trae tres PNG embebidos: una capa vacia de 2048x2048, la mascara y
    el arte. Nos quedamos con los dos que comparten tamano: mascara y arte.
    """
    svg = svg_path.read_text(encoding='utf-8')
    blobs = [Image.open(io.BytesIO(base64.b64decode(m)))
             for m in re.findall(r'base64,([A-Za-z0-9+/=]+)', svg)]
    mask = next(b for b in blobs if b.mode in ('L', 'LA', 'P') or b.size != (2048, 2048))
    art = next(b for b in blobs if b.size == mask.size and b is not mask)
    return art.convert('RGB'), mask.convert('L')


def remap(im, anchors):
    """Desplaza cada pixel hacia el token mas cercano con pesos de distancia
    inversa, para no romper el antialiasing de los bordes."""
    out = im.copy()
    px = out.load()
    w, h = out.size
    cache = {}
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            hit = cache.get((r, g, b))
            if hit is None:
                ws = dr = dg = db = 0.0
                for (sr, sg, sb), (tr, tg, tb) in anchors:
                    d2 = (r - sr) ** 2 + (g - sg) ** 2 + (b - sb) ** 2
                    wgt = 1.0 / (d2 + 64.0) ** 1.5
                    ws += wgt
                    dr += wgt * (tr - sr)
                    dg += wgt * (tg - sg)
                    db += wgt * (tb - sb)
                hit = tuple(min(255, max(0, round(c + d / ws)))
                            for c, d in ((r, dr), (g, dg), (b, db)))
                cache[(r, g, b)] = hit
            px[x, y] = hit + (a,)
    return out


def write_wordmark(im, svg_name, png_name, label):
    quant = im.quantize(colors=64, method=Image.FASTOCTREE)
    buf = io.BytesIO()
    quant.save(buf, format='PNG', optimize=True)
    data = buf.getvalue()
    svg = SVG_TEMPLATE.format(label=label, w=im.width, h=im.height,
                              b64=base64.b64encode(data).decode())
    for folder in ('public', 'brand'):
        (ROOT / folder / svg_name).write_text(svg, encoding='utf-8')
    (ROOT / 'brand' / 'assets' / png_name).write_bytes(data)
    print(f'  {svg_name:22} {len(svg) // 1024} KB')


def scaled(im, height):
    return im.resize((round(height * im.width / im.height), height), Image.LANCZOS)


def write_social(wordmark):
    logo = Image.open(LOGO).convert('RGBA')

    icon = Image.new('RGBA', (180, 180), NIGHT)
    l = scaled(logo, 150)
    icon.alpha_composite(l, ((180 - l.width) // 2, (180 - l.height) // 2))
    icon.convert('RGB').save(ROOT / 'public' / 'apple-touch-icon.png', optimize=True)

    og = Image.new('RGBA', (1200, 630), NIGHT)
    l, w = scaled(logo, 320), scaled(wordmark, 126)
    top = (630 - (l.height + 24 + w.height)) // 2
    og.alpha_composite(l, ((1200 - l.width) // 2, top))
    og.alpha_composite(w, ((1200 - w.width) // 2, top + l.height + 24))
    og.convert('RGB').save(ROOT / 'public' / 'og-image.png', optimize=True)
    print('  og-image.png / apple-touch-icon.png')


def main():
    if not SRC_SVG.exists():
        sys.exit(f'No encuentro el arte fuente: {SRC_SVG}')

    art, mask = extract_layers(SRC_SVG)
    im = art.copy()
    im.putalpha(mask)
    im = im.crop(im.getbbox())
    print(f'Arte recortado: {im.width}x{im.height}')

    dark = remap(im, TO_BRAND)
    cream = remap(im, TO_CREAM)
    write_wordmark(dark, 'wordmark.svg', 'wordmark-831.png', 'sobre superficies oscuras')
    write_wordmark(cream, 'wordmark-cream.svg', 'wordmark-cream-831.png', 'sobre superficies crema')
    write_social(dark)


if __name__ == '__main__':
    main()
