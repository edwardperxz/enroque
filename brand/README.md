# ENROQUE · Carpeta de Identidad Visual

Manual de marca vivo del juego. **Abrir `brandbook.html` en el navegador** para ver la guía completa e interactiva (logos, paleta, tipografía, aplicaciones y reglas de uso).

## Contenido

| Archivo | Qué es |
|---|---|
| `brandbook.html` | Guía de marca interactiva (abrir en navegador). Fuente de verdad visual. |
| `tokens.css` | Design tokens (colores, tipografía, radius, sombras, movimiento). Fuente de los `:root` de `src/index.css`. |
| `logo-principal.svg` | **Logo oficial aprobado**: caballo de ajedrez con melena de 4 cartas del juego, como recorte con transparencia real (raster PNG embebido en SVG, sin fondo). |
| `assets/logo-1024.png` | Raster oficial 1024×1024 con canal alfa (para tamaños fijos, OG images, etc.). |
| `favicon.svg` | Favicon oficial: el recorte rasterizado a 128px embebido en SVG; legible a 16px. |
| `wordmark.svg` | **Wordmark oficial** "UNO CHESS" para superficies oscuras (UNO amarillo + CHESS crema, outline y sombra dura indigo). Recorte raster embebido con transparencia real. |
| `wordmark-cream.svg` | Wordmark oficial para superficies crema (UNO rojo `#E6262C` + CHESS azul `#0376B7`). Misma pieza, solo cambia el relleno; los dos colores son los de los botones "Crear sala" y "Unirse" de la tarjeta. |
| `assets/wordmark-831.png`, `assets/wordmark-cream-831.png` | Los mismos rasters sueltos (831×224, alfa real) para usos fuera de la web. |
| `preview/` | Renders PNG de verificación + páginas de prueba. |

## Estado del wordmark

El wordmark aprobado (26/09/2026) se generó con IA a partir del prompt de marca —Lilita One, una sola línea, arco leve hacia arriba, outline y sombra dura— y llegó como `preview/ref/wordmark.svg` (export de Canva de 3,9 MB: capa RGB + máscara de luminancia + manifiesto C2PA).

Para llevarlo a producción se compuso la capa RGB con su máscara para obtener **transparencia real**, se recortó al arte, se ajustaron los tres colores a los tokens oficiales (`--color-cream`, `--color-uno-yellow`, `--color-outline`) y se cuantizó a 64 colores: **3,9 MB → ~26 KB**. El resultado vive en `wordmark.svg` / `wordmark-cream.svg` y está copiado en `public/` para la app.

En el frontend se usa con la clase `.wordmark-img` (`src/index.css`); el alto lo fija cada contexto y el ancho sale solo del aspect-ratio **831×224 (3,71:1)**. La clase tipográfica `.brand-wordmark` (Lilita One) se conserva únicamente como fallback para contextos sin imagen.

| Contexto | Clase | Alto | Ancho resultante | Variante |
|---|---|---|---|---|
| Tarjeta de sala (hero) | `.room-wordmark` | 54px (42px en ≤640px) | 200px (156px) | crema |
| Header de partida | `.header-wordmark` | 28px | 104px | oscura |
| Pantalla de carga | `.loading-wordmark` | 34px | 126px | oscura |

**Tamaño mínimo: 96px de ancho.** Por debajo, el outline se come el contrarrelieve de las letras. Nunca fijar `width` y `height` a la vez: se deforma.

### Assets sociales

`public/og-image.png` (1200×630, caballo + wordmark sobre fondo noche) y `public/apple-touch-icon.png` (180×180, fondo noche sólido porque iOS aplana el canal alfa). Ambos están enlazados desde `index.html`.

### Regenerar todo

```bash
python scripts/build-brand-assets.py   # desde la raíz, requiere Pillow
```

Reconstruye los dos wordmark (SVG en `public/` y `brand/`, PNG en `brand/assets/`), la OG image y el apple-touch-icon a partir de `preview/ref/wordmark.svg`. **No editar los SVG generados a mano**: llevan el raster embebido en base64.

## Sobre el logo oficial

- El arte aprobado llegó como `preview/ref/Logo.svg` (SVG con raster embebido y fondo de damero *horneado en píxeles*, no transparencia). Se limpió a `logo-principal.svg`: **misma imagen, fondo transparente real**, sin metadatos C2PA ni capa de damero.
- Es un recorte raster dentro de un contenedor SVG: escala bien hasta ~1024px pero **no son trazados vectoriales editables**. Si se necesitan vectores puros (serigrafía, cortes), se traza a partir de este archivo, que queda como fuente de verdad visual.

## Secciones del brandbook

`01` Logo · `02` Wordmark · `03` Paleta · `04` Tipografía · `05` Espaciado y forma · `06` Iconografía · `07` Movimiento · `08` Aplicaciones · `09` Accesibilidad · `10` Voz y tono · `11` Reglas de uso · `12` Assets

## Sistema en 30 segundos

- **Colores:** los 4 del juego muestreados del arte oficial (`#E6262C`, `#0376B7`, `#FED906`, `#04946A`) + violeta wild `#845EF7` + neutros nocturnos (`#1E1B33`, `#30304A`, `#34344E`) + crema del caballo `#FCEDD6` y su sombra `#E7D5B4`.
- **Estilo:** cartoon bold — outline grueso `#1B1830`, sombras duras tipo sticker (`0 5px 0`), radius 12–28px, colores planos (sin gradientes en cartas).
- **Tipografía:** `Lilita One` (display) + `Nunito` (UI), ambas Google Fonts.
- **Personaje:** el caballo de ajedrez crema con outline oscuro es la mascota de la marca.

## Tokens y CSS

`src/index.css` importa `brand/tokens.css` y usa las mismas variables `--color-*`. Los dos archivos están sincronizados: los valores de `:root` en `index.css` son idénticos a los de `tokens.css`. La tabla de equivalencias (antes → ahora) está al final de `tokens.css`.
