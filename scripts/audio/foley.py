"""
ENROQUE · banco de sonidos Foley

Sin osciladores "de sintetizador": cada sonido se modela a partir de su fuente
física (síntesis modal y de fricción) y se "graba" en una sala pequeña:
  · Madera: modos del tablero y de la pieza (boj lastrado) con amortiguamiento
    proporcional a la frecuencia (factor de pérdida de la madera).
  · Cartulina: fricción con micro-adherencias (stick-slip), aleteo y golpe de
    aire contra la mesa.
  · Mecanismos: bolígrafo, interruptor, escape de reloj, timbre de recepción.
  · Final de partida: marimba (barras afinadas 1 : 4 : 10 con resonador).
Carácter "cozy": golpes blandos (fieltro, lana), agudos redondeados, cadena
limpia sin saturación y un techo de pico de -10 dBFS.
Toda la cadena termina en la misma sala (reflexiones tempranas + cola difusa
dependiente de la frecuencia), micrófono con leve filtrado y tono de sala muy
bajo, como en una grabación de campo. Varias tomas por sonido para el
round-robin (nunca suena dos veces idéntico).
"""
import json
import os
import subprocess

import numpy as np
from scipy.signal import butter, fftconvolve, istft, resample_poly, sosfilt, stft

SR = 48000
OUT = os.path.join(os.path.dirname(__file__), 'out')
WAV = os.path.join(OUT, 'wav')
os.makedirs(WAV, exist_ok=True)


# ───────────────────────────── utilidades ─────────────────────────────

def t_axis(dur):
    return np.arange(int(dur * SR)) / SR


def bp(x, lo, hi, order=2):
    sos = butter(order, [lo, hi], btype='band', fs=SR, output='sos')
    return sosfilt(sos, x)


def lp(x, f, order=2):
    return sosfilt(butter(order, f, btype='low', fs=SR, output='sos'), x)


def hp(x, f, order=2):
    return sosfilt(butter(order, f, btype='high', fs=SR, output='sos'), x)


def place(buf, x, at):
    """Suma x en buf desde el instante at (s), ampliando si hace falta."""
    i = max(0, int(at * SR))
    need = i + len(x)
    if need > len(buf):
        buf = np.concatenate([buf, np.zeros(need - len(buf))])
    buf[i:i + len(x)] += x
    return buf


def pink(n, rng):
    """Ruido rosa (1/f) por filtrado espectral."""
    w = rng.standard_normal(n)
    f = np.fft.rfft(w)
    k = np.arange(len(f))
    k[0] = 1
    f /= np.sqrt(k)
    p = np.fft.irfft(f, n)
    return p / (np.std(p) + 1e-12)


def db(x):
    return 10 ** (x / 20)


# ───────────────────────────── excitaciones ─────────────────────────────

def contact(ms, rng, rough=0.08):
    """Pulso de contacto (Hertz ≈ medio seno). Más corto = material más duro."""
    n = max(3, int(ms * SOFT / 1000 * SR))
    p = np.sin(np.pi * np.arange(n) / n) ** 1.5
    p += rough * rng.standard_normal(n) * p  # rugosidad de la superficie
    return p


# ───────────────────────────── resonadores ─────────────────────────────

def modal(freqs, taus, amps, dur, rng, phase_rand=True):
    """Respuesta al impulso de un cuerpo como suma de modos amortiguados."""
    t = t_axis(dur)
    ir = np.zeros_like(t)
    for f, tau, a in zip(freqs, taus, amps):
        if f >= SR / 2.2:
            continue
        ph = rng.uniform(0, 2 * np.pi) if phase_rand else 0
        ir += a * np.exp(-t / tau) * np.sin(2 * np.pi * f * t + ph)
    return ir


def wood_modes(f_lo, f_hi, n, eta, rng, tilt=0.5):
    """Modos de una pieza de madera: densidad creciente con f, pérdida η."""
    u = np.sort(rng.uniform(0, 1, n))
    freqs = f_lo * (f_hi / f_lo) ** (u ** 0.85)
    freqs *= 1 + rng.normal(0, 0.015, n)
    taus = 1.0 / (np.pi * freqs * eta * rng.uniform(0.8, 1.25, n))
    amps = (freqs / f_lo) ** (-tilt) * rng.uniform(0.35, 1.0, n)
    return freqs, taus, amps


def mix(*xs):
    n = max(len(x) for x in xs)
    out = np.zeros(n)
    for x in xs:
        out[: len(x)] += x
    return out


def strike(exc, ir):
    return fftconvolve(exc, ir)[: len(ir) + len(exc)]


# ───────────────────────────── sala y micrófono ─────────────────────────────

def make_room(rng, rt_low=0.48, rt_high=0.16, dur=0.8):
    """Sala pequeña con muebles: reflexiones tempranas + cola difusa."""
    t = t_axis(dur)
    n = len(t)
    ir = np.zeros(n)
    # reflexiones tempranas (mesa, paredes cercanas, techo)
    for d, a in [(0.0021, 0.42), (0.0047, 0.3), (0.0073, 0.24), (0.0109, 0.2),
                 (0.0138, 0.16), (0.0171, 0.13), (0.0219, 0.1), (0.0263, 0.08)]:
        i = int((d + rng.uniform(-0.0006, 0.0006)) * SR)
        ir[i] += a * rng.choice([-1, 1])
    ir = lp(ir, 6500)
    # cola difusa, decae más rápido en agudos
    start = int(0.012 * SR)
    noise_l = lp(rng.standard_normal(n), 900)
    noise_h = hp(rng.standard_normal(n), 900)
    env_l = np.exp(-6.91 * t / rt_low)
    env_h = np.exp(-6.91 * t / rt_high)
    tail = (noise_l * env_l * 1.4 + noise_h * env_h * 0.4)
    fade_in = np.clip((t - 0.012) / 0.02, 0, 1)
    tail *= fade_in
    tail[:start] = 0
    # relación directo/reverberante de un micro cercano (~-13 dB de cola, ~-10 dB tempranas)
    ir *= np.sqrt(0.1 / (np.sum(ir ** 2) + 1e-12))
    ir += tail * np.sqrt(0.05 / (np.sum(tail ** 2) + 1e-12))
    ir[0] = 1.0  # sonido directo
    return ir


COZY_DB = 6.0      # todo el banco 6 dB por debajo: ambiente tranquilo, nada que asuste
SOFT = 1.45        # contactos más largos = golpes más blandos y redondos

ROOM_RNG = np.random.default_rng(7)
ROOM = make_room(ROOM_RNG)
MIC_HP = butter(2, 55, btype='high', fs=SR, output='sos')
# micro cálido: agudos suavemente redondeados, un poco de cuerpo en medios-graves
MIC_LP = butter(2, 9000, btype='low', fs=SR, output='sos')


def record(dry, rng, wet=1.0, tone_db=-64, tail=0.35):
    """Pasa la fuente por la sala, el micro y añade tono de sala."""
    dry = dry / (np.max(np.abs(dry)) + 1e-12) * 0.5
    dry = np.concatenate([np.zeros(int(0.002 * SR)), dry, np.zeros(int(tail * SR))])
    room = ROOM.copy()
    room[1:] *= wet
    y = fftconvolve(dry, room)[: len(dry)]
    y = sosfilt(MIC_HP, y)
    y = sosfilt(MIC_LP, y)
    # cadena limpia: sin saturación ni compresión
    return y, tone_db


def short_rms(y, win=0.05):
    n = int(win * SR)
    c = np.convolve(y ** 2, np.ones(n) / n, mode='same')
    return np.sqrt(np.max(c))


def finish(y, rng, target_db, tone_db=-66, min_tail_db=-64, ceiling_db=-10.0):
    # sonoridad: RMS máximo en 50 ms al objetivo, sin pasar del techo de pico
    y = y / (short_rms(y) + 1e-12) * db(target_db - COZY_DB)
    pk = np.max(np.abs(y))
    if pk > db(ceiling_db):
        y *= db(ceiling_db) / pk
    # recorte de la cola cuando cae bajo el umbral
    env = np.abs(y)
    win = int(0.01 * SR)
    sm = np.convolve(env, np.ones(win) / win, mode='same')
    above = np.where(sm > db(min_tail_db))[0]
    end = min(len(y), (above[-1] if len(above) else len(y)) + int(0.03 * SR))
    y = y[:end]
    # tono de sala (grabación de campo) muy bajo, con fundidos
    tone = lp(pink(len(y), rng), 5000) * db(tone_db)
    y = y + tone
    fi = int(0.004 * SR)
    fo = min(int(0.06 * SR), len(y) // 3)
    y[:fi] *= np.linspace(0, 1, fi)
    y[-fo:] *= np.linspace(1, 0, fo) ** 2
    return y


# ───────────────────────────── fuentes: madera ─────────────────────────────

def board_ir(rng, dur=0.3, eta=0.042, f_lo=240):
    # tablero apoyado en la mesa: los modos graves quedan muy amortiguados
    f, tau, a = wood_modes(f_lo, 5200, 34, eta, rng, tilt=0.32)
    tau = np.where(f < 400, tau * 0.55, tau)
    return modal(f, tau, a, dur, rng)


def piece_ir(rng, dur=0.12, size=1.0):
    """Pieza de boj: modos agudos y algo más resonantes que el tablero."""
    f, tau, a = wood_modes(1500 / size, 9000 / size, 14, 0.012, rng, tilt=0.3)
    return modal(f, tau, a, dur, rng)


def tock(rng, force=1.0, felt=1.0, piece=0.45, board=1.0, size=1.0):
    """Pieza que se apoya en el tablero (base con fieltro)."""
    c_board = contact(0.7 + 1.1 * felt, rng)        # fieltro alarga el contacto
    c_piece = contact(0.3 + 0.15 * felt, rng, rough=0.15)
    y = mix(board * strike(c_board, board_ir(rng)), piece * strike(c_piece, piece_ir(rng, size=size)) * 0.9)
    # chasquido del canto (aire comprimido bajo la base)
    puff = lp(rng.standard_normal(int(0.004 * SR)), 2500) * np.hanning(int(0.004 * SR)) * 0.25
    y[: len(puff)] += puff
    return y * force


def piece_slide(rng, dur=0.09, level=0.035):
    """Roce corto de fieltro sobre madera antes de apoyar."""
    n = int(dur * SR)
    tt = np.linspace(0, 1, n)
    vel = np.sin(np.pi * tt) ** 1.2
    x = bp(rng.standard_normal(n), 250, 2600) * vel
    return x * level


def clack(rng, force=1.0):
    """Pieza contra pieza: madera dura sin fieltro."""
    c = contact(0.25, rng, rough=0.2)
    y = mix(strike(c, piece_ir(rng, dur=0.1)), 0.8 * strike(c, piece_ir(rng, dur=0.1, size=1.25)),
            0.25 * strike(contact(0.6, rng), board_ir(rng, dur=0.2)))
    return y * force


def knock(rng, force=1.0):
    """Nudillo sobre una mesa maciza."""
    f, tau, a = wood_modes(85, 1800, 26, 0.045, rng, tilt=0.7)
    table = modal(f, tau, a, 0.4, rng)
    y = strike(contact(3.2, rng, rough=0.05), table)
    bone = strike(contact(0.5, rng), modal(*wood_modes(900, 3500, 8, 0.03, rng), 0.05, rng))
    y[: len(bone)] += 0.18 * bone
    return y * force


def thud(rng, force=1.0):
    """Golpe ahogado (dedo/fieltro) — movimiento no permitido."""
    f, tau, a = wood_modes(70, 900, 18, 0.07, rng, tilt=0.9)
    y = strike(contact(6.5, rng, rough=0.02), modal(f, tau, a, 0.25, rng))
    return lp(y, 1400) * force


# ───────────────────────────── fuentes: cartulina ─────────────────────────────

def card_friction(rng, dur, vel_curve, level=1.0, bright=1.0):
    """Cartulina plastificada deslizando: fricción + micro-adherencias."""
    n = int(dur * SR)
    tt = np.linspace(0, 1, n)
    vel = vel_curve(tt)
    # textura irregular: la presión del dedo nunca es constante
    rough = 1 + 0.7 * lp(rng.standard_normal(n), 35) / 0.05
    rough = np.clip(rough / (np.std(rough) * 2 + 1e-9), 0.15, 2.0)
    hiss = bp(rng.standard_normal(n), 1800 * bright, 6000, order=4) * vel ** 0.9 * rough * 0.4
    body = bp(rng.standard_normal(n), 400, 1800) * vel ** 1.4 * 0.45
    # stick-slip: microclics cuya densidad sigue a la velocidad
    grains = np.zeros(n)
    rate = 900 * vel
    p = rate / SR
    hits = rng.uniform(0, 1, n) < p
    idx = np.where(hits)[0]
    grains[idx] = rng.uniform(0.3, 1, len(idx)) * rng.choice([-1, 1], len(idx))
    # cada microclic excita una zona distinta de la carta: sin tonos fijos
    out = np.zeros(n)
    banks = [modal(*wood_modes(2000, 8000, 5, 0.09, rng, tilt=0.2), 0.003, rng) for _ in range(10)]
    for i in idx:
        g = banks[rng.integers(len(banks))] * grains[i]
        m = min(len(g), n - i)
        out[i:i + m] += g[:m]
    grains = lp(out, 9000) * 0.5
    whoosh = lp(rng.standard_normal(n), 500) * vel ** 2 * 0.35
    return (hiss + body + grains + whoosh) * level


def card_slap(rng, force=1.0, table=1.0):
    """Carta que cae plana sobre la mesa: golpe de aire + mesa."""
    n = int(0.012 * SR)
    env = np.exp(-np.arange(n) / (0.0018 * SR))
    air = bp(rng.standard_normal(n), 350, 5200) * env
    card_body = strike(contact(0.4, rng), modal(*wood_modes(500, 2600, 10, 0.08, rng, tilt=0.4), 0.06, rng))
    tbl = strike(contact(1.8, rng), modal(*wood_modes(90, 700, 16, 0.05, rng, tilt=0.6), 0.25, rng))
    y = np.zeros(len(tbl))
    y[: len(air)] += air * 1.0
    y[: len(card_body)] += card_body * 0.5
    y += tbl * 0.55 * table
    return y * force


def card_flutter(rng, dur=0.07, flaps=4):
    """Aleteo del canto al dar la vuelta a la carta."""
    y = np.zeros(int(dur * SR) + 400)
    for k in range(flaps):
        at = (k / flaps) * dur * rng.uniform(0.9, 1.1)
        n = int(0.003 * SR)
        click = bp(rng.standard_normal(n), 900, 6000) * np.hanning(n) * (1 - 0.15 * k)
        i = int(at * SR)
        y[i:i + n] += click[: len(y) - i]
    return y


def riffle(rng, cards=22, dur=0.32):
    """Pequeño barajado: cantos que se sueltan uno tras otro."""
    y = np.zeros(int((dur + 0.05) * SR))
    times = np.cumsum(rng.uniform(0.6, 1.4, cards))
    times = times / times[-1] * dur
    times = dur * (times / dur) ** 1.25  # acelera al final
    irs = [modal(*wood_modes(1600, 7000, 5, 0.05, rng, tilt=0.2), 0.005, rng) for _ in range(cards)]
    for k, at in enumerate(times):
        ir = irs[k]
        n = int(0.0012 * SR)
        e = rng.standard_normal(n) * np.hanning(n)
        s = lp(fftconvolve(e, ir)[: n + len(ir)], 7500) * rng.uniform(0.5, 1.0)
        i = int(at * SR)
        m = min(len(s), len(y) - i)
        y[i:i + m] += s[:m]
    fr = card_friction(rng, dur, lambda u: np.sin(np.pi * u) ** 0.8, level=0.08)
    y[: len(fr)] += fr
    return y


# ───────────────────────────── fuentes: mecanismos y metal ─────────────────────────────

def mech_click(rng, f_lo=2200, f_hi=7800, ms=0.18, ring=0.0, ring_f=4300):
    f_lo, f_hi = f_lo * 0.7, min(f_hi * 0.7, 5200)
    ring_f *= 0.75
    c = contact(ms, rng, rough=0.15)
    f, tau, a = wood_modes(f_lo, f_hi, 12, 0.02, rng, tilt=0.15)
    y = strike(c, modal(f, tau, a, 0.03, rng))
    # cuerpo de plástico
    body = strike(contact(0.5, rng), modal(*wood_modes(600, 2200, 8, 0.06, rng), 0.03, rng))
    y = mix(y, 0.35 * body)
    if ring:
        tt = t_axis(0.09)
        spring = np.sin(2 * np.pi * ring_f * tt) * np.exp(-tt / 0.03) * ring
        y = np.concatenate([y, np.zeros(max(0, len(spring) - len(y)))])
        y[: len(spring)] += spring
    return y


def clock_tick(rng, tock_=False):
    f0 = 2100 if not tock_ else 1850
    y = np.zeros(int(0.06 * SR))
    for k, (at, a) in enumerate([(0.0, 1.0), (0.0022, 0.55)]):  # áncora: dos impactos
        c = contact(0.12, rng, rough=0.3)
        f, tau, amp = wood_modes(f0, f0 * 2.6, 9, 0.004, rng, tilt=0.2)
        s = strike(c, modal(f, tau, amp, 0.05, rng)) * a
        i = int(at * SR)
        m = min(len(s), len(y) - i)
        y[i:i + m] += s[:m]
    case = strike(contact(0.5, rng), modal(*wood_modes(500, 1600, 10, 0.05, rng), 0.05, rng))
    y[: len(case)] += 0.5 * case
    return lp(y, 4500)


def desk_bell(rng, f0=2350, force=1.0, dur=1.6):
    """Timbre de mostrador: parciales inarmónicos en dobletes (batimiento)."""
    ratios = [1.0, 1.52, 2.42, 2.98, 3.9, 4.82, 5.95]
    taus = [1.1, 0.75, 0.5, 0.38, 0.22, 0.15, 0.1]
    amps = [1.0, 0.55, 0.42, 0.3, 0.18, 0.12, 0.08]
    f, tt, a = [], [], []
    for r, tau, am in zip(ratios, taus, amps):
        split = rng.uniform(0.6, 2.4)  # Hz de separación del doblete
        for s in (-0.5, 0.5):
            f.append(f0 * r + s * split)
            tt.append(tau * rng.uniform(0.9, 1.1))
            a.append(am * 0.5)
    y = strike(contact(0.18, rng, rough=0.1), modal(f, tt, a, dur, rng))
    hammer = mech_click(rng, 3000, 9000, 0.1) * 0.12
    y[: len(hammer)] += hammer
    return y * force


# ───────────────────────────── marimba ─────────────────────────────

def midi(n):
    return 440 * 2 ** ((n - 69) / 12)


def marimba(rng, note, vel=1.0, dur=2.2):
    f0 = midi(note) * 2 ** (rng.normal(0, 3) / 1200)
    low = np.clip((84 - note) / 36, 0, 1)
    tau1 = 0.35 + 0.9 * low
    partials = [(1.0, tau1, 1.0), (3.98, 0.12 + 0.1 * low, 0.32), (9.1, 0.035, 0.12), (15.2, 0.015, 0.04)]
    f = [f0 * r for r, _, _ in partials]
    tt = [tau for _, tau, _ in partials]
    a = [am for _, _, am in partials]
    # el resonador añade un poco de cuerpo a la fundamental
    f.append(f0 * 1.002)
    tt.append(tau1 * 1.4)
    a.append(0.25)
    ms = 3.6 - 1.0 * vel  # baqueta de lana: golpe redondo
    y = strike(contact(ms, rng, rough=0.04), modal(f, tt, a, dur, rng, phase_rand=False))
    knock_ = strike(contact(0.8, rng), modal(*wood_modes(400, 2500, 8, 0.05, rng), 0.04, rng)) * 0.05
    y[: len(knock_)] += knock_
    return y * vel



# ═════════════════════════════ fuentes nuevas ═════════════════════════════

def norm(x):
    return x / (np.max(np.abs(x)) + 1e-12)


def pitch(x, factor):
    """Cambio de velocidad (tono y duración), como bajar una toma real."""
    up, down = int(round(1000 / factor)), 1000
    return resample_poly(x, up, down)


def make_hall(rng, rt=1.6, dur=2.4):
    """Sala grande solo para los endulzantes (envío de reverberación)."""
    t = t_axis(dur)
    n = len(t)
    nl = lp(rng.standard_normal(n), 1200) * np.exp(-6.91 * t / rt)
    nh = hp(rng.standard_normal(n), 1200) * np.exp(-6.91 * t / (rt * 0.5))
    ir = (nl * 1.2 + nh * 0.5) * np.clip((t - 0.02) / 0.04, 0, 1)
    return ir / (np.sqrt(np.sum(ir ** 2)) + 1e-12)


HALL = make_hall(np.random.default_rng(11))


def hall(x, amount):
    return mix(x, fftconvolve(x, HALL)[: len(x) + len(HALL)] * amount * np.max(np.abs(x)) / (np.max(np.abs(fftconvolve(x, HALL))) + 1e-12))


def shaped_noise(rng, dur, center_fn, width_oct, amp_fn, nper=1024):
    """Ruido con banda móvil (aire en movimiento, fricción que cambia de velocidad)."""
    n = int(dur * SR)
    x = rng.standard_normal(n + nper)
    f, tt, Z = stft(x, SR, nperseg=nper)
    u = np.clip(tt / dur, 0, 1)
    fc = center_fn(u)[None, :]
    lf = np.log2(np.maximum(f, 20))[:, None]
    mask = np.exp(-0.5 * ((lf - np.log2(fc)) / width_oct) ** 2) * amp_fn(u)[None, :]
    _, y = istft(Z * mask, SR, nperseg=nper)
    return y[:n]


def whoosh(rng, dur=0.45, lo=220, hi=2400, level=1.0):
    """Paso de aire: el pico de velocidad sube y baja el brillo."""
    v = lambda u: np.sin(np.pi * u) ** 2
    y = shaped_noise(rng, dur, lambda u: lo + (hi - lo) * v(u), 1.1, lambda u: v(u) ** 1.3)
    y += shaped_noise(rng, dur, lambda u: 120 + 260 * v(u), 0.8, lambda u: v(u) ** 2) * 0.6
    return y * level


def board_turn(rng, dur=0.5):
    """El tablero gira sobre la mesa: roce grave con micro-agarres de madera."""
    v = lambda u: np.sin(np.pi * u) ** 1.5
    y = shaped_noise(rng, dur, lambda u: 160 + 280 * v(u), 0.9, lambda u: v(u))
    n = len(y)
    grains = np.zeros(n)
    idx = np.where(rng.uniform(0, 1, n) < v(np.linspace(0, 1, n)) * 0.0016)[0]
    grains[idx] = rng.uniform(0.3, 1, len(idx))
    grains = fftconvolve(grains, board_ir(rng, 0.06))[:n] * 0.35
    return y + grains


def topple(rng, size=1.2, force=1.0, bounces=6, roll=0.3):
    """Pieza volcada: golpe, rebotes cada vez más rápidos y rodadura."""
    y = np.zeros(1)
    at, f = 0.0, force
    for k in range(bounces):
        y = place(y, tock(rng, force=f, felt=0.35 + 0.12 * k, piece=0.9, size=size), at)
        at += 0.085 * (0.66 ** k) + 0.005
        f *= 0.58
    if roll:
        n = int(roll * SR)
        tt = np.linspace(0, 1, n)
        r = np.zeros(n)
        idx = np.where(rng.uniform(0, 1, n) < (1 - tt) ** 1.5 * 0.0035)[0]
        r[idx] = rng.uniform(0.2, 1, len(idx))
        r = fftconvolve(r, board_ir(rng, 0.08))[:n] * 0.1 * force * (1 - tt)
        r += shaped_noise(rng, roll, lambda u: 500 + 0 * u, 1.0, lambda u: (1 - u) ** 2) * 0.012 * force
        y = place(y, r, at)
    return y


def lift(rng, level=0.06):
    """La base de fieltro se despega del tablero."""
    n = int(0.012 * SR)
    return bp(rng.standard_normal(n), 300, 2500) * np.hanning(n) * level


def chess_clock(rng, force=1.0):
    """Pulsador del reloj de ajedrez: botón, disparo del mecanismo y caja hueca."""
    y = mech_click(rng, 1500, 5200, 0.35) * 0.4                       # botón baja
    trip = mech_click(rng, 2600, 8500, 0.12, ring=0.05, ring_f=rng.uniform(3300, 3800))
    y = place(y, trip, 0.011)                                          # disparo metálico
    box = strike(contact(1.2, rng), modal(*wood_modes(170, 900, 14, 0.035, rng, tilt=0.5), 0.2, rng))
    y = place(y, box * 0.9, 0.011)                                     # caja de madera
    y = place(y, mech_click(rng, 2000, 6000, 0.2) * 0.15, 0.05)        # rebote del pulsador
    return y * force


def hand_bell(rng, f0=1980, dur=1.0, force=1.0):
    """Campanilla de latón pequeña, golpe seco (sostenida en la mano)."""
    ratios = [1.0, 2.01, 2.43, 3.02, 4.17, 5.37]
    taus = [0.32, 0.2, 0.14, 0.09, 0.05, 0.03]
    amps = [1.0, 0.45, 0.5, 0.25, 0.15, 0.08]
    f, tt, a = [], [], []
    for r, tau, am in zip(ratios, taus, amps):
        sp = rng.uniform(0.8, 3.0)
        for s in (-0.5, 0.5):
            f.append(f0 * r + s * sp)
            tt.append(tau * rng.uniform(0.9, 1.1))
            a.append(am / 2)
    return strike(contact(0.2, rng, rough=0.1), modal(f, tt, a, dur, rng)) * force


CHIME_NOTES = [74, 76, 79, 81, 84, 86, 88]  # pentatónica media, más dulce


def chimes(rng, strikes=8, spread=0.7, level=1.0, dur=2.4):
    """Carillón de tubos de aluminio movido por la mano: parciales 1 : 2.76 : 5.40 : 8.93."""
    y = np.zeros(int(dur * SR))
    ts = np.sort(rng.uniform(0, spread, strikes) ** 1.3 / spread ** 0.3)
    for k, at in enumerate(ts):
        f0 = midi(rng.choice(CHIME_NOTES)) * 2 ** (rng.normal(0, 4) / 1200)
        fs, tt, a = [], [], []
        for r, tau, am in [(1, 1.8, 1.0), (2.76, 0.7, 0.45), (5.4, 0.25, 0.2), (8.93, 0.1, 0.08)]:
            sp = rng.uniform(0.5, 1.8)
            for s in (-0.5, 0.5):
                fs.append(f0 * r + s * sp)
                tt.append(tau)
                a.append(am / 2)
        hit = strike(contact(0.15, rng), modal(fs, tt, a, dur - at, rng)) * rng.uniform(0.35, 1.0)
        y = place(y, hit, at)
    return y[: int(dur * SR)] * level


def clip_snap(rng):
    """Pinza de portapapeles que se cierra sobre el papel."""
    y = mech_click(rng, 1800, 7000, 0.1, ring=0.04, ring_f=rng.uniform(2700, 3200))
    plate = strike(contact(0.12, rng), modal(*wood_modes(1300, 6500, 10, 0.006, rng, tilt=0.3), 0.12, rng))
    y = mix(y, plate * 0.45)
    board = strike(contact(0.9, rng), modal(*wood_modes(220, 1100, 12, 0.05, rng, tilt=0.5), 0.12, rng))
    y = mix(y, board * 0.7)
    paper = shaped_noise(rng, 0.03, lambda u: 3500 + 0 * u, 1.2, lambda u: (1 - u) ** 3) * 0.08
    return mix(y, paper)


def clap(rng, res_f, res_q, level=1.0, soft=1.0):
    """Una palmada: soplo de aire entre las palmas + resonancia de la cavidad."""
    n = int(0.03 * SR)
    t = np.arange(n) / SR
    env = (1 - np.exp(-t / 0.0004)) * np.exp(-t / (0.006 * soft))
    x = rng.standard_normal(n) * env
    lo, hi = res_f / (1 + 1 / res_q), res_f * (1 + 1 / res_q)
    y = bp(x, lo, hi) * 1.6 + bp(x, 600, 6000 / soft) * 0.5
    return y * level


def applause(rng, dur=2.2, people=14, level=1.0):
    """Aplauso de un grupo pequeño: cada persona con su ritmo y su timbre."""
    y = np.zeros(int((dur + 0.1) * SR))
    for p in range(people):
        res_f, res_q = rng.uniform(800, 2300), rng.uniform(2.5, 6)
        rate = rng.uniform(3.6, 5.2)
        gain = rng.uniform(0.3, 1.0)
        far = rng.uniform(0, 1) < 0.4
        start = rng.uniform(0.0, 0.35)
        stop = dur - rng.uniform(0.0, 0.9)
        t = start
        while t < stop:
            u = t / dur
            env = min(1, (t - start) / 0.25 + 0.3) * (1 - max(0, u - 0.55) / 0.45) ** 1.3
            c = clap(rng, res_f * rng.uniform(0.96, 1.04), res_q, gain * env * rng.uniform(0.8, 1.1))
            if far:
                c = lp(c, 2600) * 0.6
            y = place(y, c, t)
            t += 1 / rate * rng.uniform(0.88, 1.12)
    return y * level


def handshake(rng):
    """Dos manos que se encuentran: roce de manga + palmada sorda + apretón."""
    y = lp(shaped_noise(rng, 0.22, lambda u: 700 + 500 * u, 0.9, lambda u: np.sin(np.pi * u) ** 2), 2800, 4) * 0.12
    pat = lp(clap(rng, 520, 2.0, 1.0, soft=2.4), 1800)
    y = place(y, pat, 0.17)
    y = place(y, lp(clap(rng, 480, 2.0, 0.45, soft=2.6), 1500), 0.33)
    y = place(y, shaped_noise(rng, 0.18, lambda u: 700 + 0 * u, 1.0, lambda u: np.sin(np.pi * u)) * 0.05, 0.2)
    return y


def wobble(rng, taps=3, force=0.3):
    """La pieza se balancea y vuelve a su sitio."""
    y = np.zeros(1)
    at = 0.0
    for k in range(taps):
        y = place(y, tock(rng, force=force * (0.7 ** k), felt=1.2, piece=0.3), at)
        at += 0.045 * (0.8 ** k)
    return y


def card_flick(rng, level=1.0):
    """La carta se curva al voltearla y se suelta con un chasquido."""
    y = card_flutter(rng, 0.045, 3) * 0.6
    n = int(0.006 * SR)
    snap = bp(rng.standard_normal(n), 1200, 7000) * np.exp(-np.arange(n) / (0.0012 * SR))
    return place(y, snap * 1.2, 0.045) * level


# ═════════════════════════════ el banco ═════════════════════════════
# Cada sonido cuenta lo que pasa en la mesa. Devuelven (señal seca, sonoridad objetivo, sala).

def s_move(rng):
    """Jugada: la pieza roza el fieltro y se apoya con un toc limpio."""
    # el golpe tiene que coincidir con la jugada: solo un roce mínimo delante
    at = rng.uniform(0.012, 0.02)
    y = piece_slide(rng, 0.03, rng.uniform(0.01, 0.018))
    y = place(y, tock(rng, force=1.0, felt=rng.uniform(0.55, 0.85), piece=0.6), at)
    y = place(y, tock(rng, force=rng.uniform(0.06, 0.1), felt=1.4, piece=0.2), at + rng.uniform(0.01, 0.016))
    return y, -16.5, 0.55


def s_capture(rng):
    """Captura: choque seco pieza contra pieza, la víctima vuelca y sale, y la atacante ocupa la casilla."""
    y = clack(rng, force=1.0)
    victim = topple(rng, size=1.0, force=0.42, bounces=3, roll=0.12)
    y = place(y, victim, 0.03)
    y = place(y, tock(rng, force=1.05, felt=0.55, piece=0.7), rng.uniform(0.17, 0.2))
    return y, -14.5, 0.6


def s_king(rng):
    """Cae el rey: choque fuerte, el rey se desploma y un golpe grave sobre la mesa lo subraya."""
    y = clack(rng, force=1.0)
    y = place(y, clack(rng, force=0.5), 0.004)
    y = place(y, topple(rng, size=1.3, force=1.0, bounces=7, roll=0.35), 0.1)
    boom = lp(pitch(knock(rng, 1.0), 0.45), 600)                  # nudillo grave, bajado de tono
    y = place(y, hall(boom * 0.5, 0.4), 0.1)
    return y, -12.5, 0.8


def s_check(rng):
    """Jaque: la pieza se apoya con firmeza y una campanilla de latón avisa."""
    y = tock(rng, force=1.0, felt=0.4, piece=0.8)
    y = place(y, lp(hand_bell(rng, f0=rng.uniform(1480, 1560), force=0.22), 5000), 0.03)
    return y, -15.5, 0.6


def s_block(rng):
    """Jugada no válida: la pieza choca sorda, se tambalea y vuelve a su sitio."""
    y = thud(rng, 1.0)
    y = place(y, wobble(rng, 3, 0.35), 0.05)
    return y, -19.0, 0.4


def s_card_draw(rng):
    """Robo (carta de número): sale del mazo, se voltea y queda boca arriba."""
    d = rng.uniform(0.12, 0.16)
    y = card_friction(rng, d, lambda u: np.sin(np.pi * np.clip(u * 1.15, 0, 1)) ** 1.3, level=0.5)
    y = place(y, card_flick(rng, 0.55), d * 0.8)
    y = place(y, card_slap(rng, force=0.28, table=0.4), d + 0.075)
    return y, -21.0, 0.5


def s_special(rng):
    """Carta especial genérica: se juega con un golpe firme sobre la mesa."""
    d = rng.uniform(0.09, 0.12)
    y = card_friction(rng, d, lambda u: u ** 0.6, level=0.4)
    y = place(y, card_slap(rng, force=1.0, table=1.0), d)
    return y, -17.5, 0.55


def s_reverse(rng):
    """Reverse: carta al centro y el tablero gira — los bandos se intercambian."""
    y = card_slap(rng, force=0.8, table=0.8)
    y = place(y, board_turn(rng, 0.55) * 0.5, 0.06)
    y = place(y, whoosh(rng, 0.5, 200, 2100, 0.55), 0.06)
    y = place(y, tock(rng, force=0.5, felt=1.2, piece=0.1, board=1.2), 0.6)   # el tablero se asienta
    return y, -17.0, 0.6


def s_skip(rng):
    """Skip: carta sobre la mesa y el reloj de ajedrez pasa el turno al rival."""
    y = card_slap(rng, force=0.75, table=0.7)
    y = place(y, chess_clock(rng, 1.0), rng.uniform(0.17, 0.2))
    return y, -16.5, 0.55


def s_draw_two(rng):
    """+2: carta jugada y dos piezas recuperadas vuelven al tablero, una tras otra."""
    y = card_slap(rng, force=0.75, table=0.7)
    at = 0.2
    for k in range(2):
        y = place(y, piece_slide(rng, 0.05, 0.02), at - 0.045)
        y = place(y, tock(rng, force=0.95, felt=0.7, piece=0.6, size=1.0 - 0.08 * k), at)
        at += rng.uniform(0.15, 0.18)
    return y, -16.5, 0.55


def s_wild_draw(rng):
    """Sale un Wild: se voltea con decisión y un carillón delata que es especial."""
    y = card_friction(rng, 0.13, lambda u: np.sin(np.pi * u) ** 1.2, level=0.45)
    y = place(y, card_flick(rng, 0.9), 0.11)
    y = place(y, card_slap(rng, force=0.45, table=0.5), 0.2)
    y = place(y, hall(chimes(rng, strikes=7, spread=0.55, level=0.32), 0.35), 0.13)
    return y, -18.5, 0.55


def s_wild_apply(rng):
    """El Wild salva al rey: golpe de carta, la pieza captora sale despedida y el rey vuelve."""
    y = card_slap(rng, force=1.0, table=1.2)
    y = place(y, clack(rng, 0.85), 0.12)
    y = place(y, topple(rng, size=1.0, force=0.35, bounces=3, roll=0.1), 0.15)
    y = place(y, tock(rng, force=1.1, felt=0.5, piece=0.8, size=1.3), 0.36)
    boom = lp(pitch(knock(rng, 1.0), 0.5), 700)
    y = place(y, hall(boom * 0.35, 0.35), 0.36)
    y = place(y, hall(chimes(rng, strikes=10, spread=0.7, level=0.35), 0.45), 0.37)
    return y, -14.0, 0.6


def s_wild_deck(rng):
    return lp(riffle(rng, cards=rng.integers(18, 26), dur=rng.uniform(0.26, 0.34)), 5000, 4), -24.0, 0.5


def s_button(rng):
    """Botón de la interfaz: pulsación corta y suave, casi seca."""
    y = mech_click(rng, 1900, 6500, 0.22) * 0.9
    y = place(y, mech_click(rng, 2400, 7000, 0.15) * 0.2, rng.uniform(0.045, 0.06))
    return y, -29.0, 0.25


def s_copy(rng):
    """Copiar el código: la pinza del portapapeles se cierra sobre la hoja."""
    return clip_snap(rng), -24.0, 0.45


def s_joined(rng):
    """Llega el rival: timbre de mostrador."""
    y = lp(desk_bell(rng, f0=rng.uniform(1560, 1640), force=1.0), 6000)
    return y, -21.0, 0.6


def s_timer(rng):
    """Poco tiempo: el reloj de ajedrez marca cada vez más rápido."""
    y = np.zeros(1)
    at, gap = 0.0, 0.22
    for k in range(6):
        y = place(y, clock_tick(rng, tock_=bool(k % 2)) * (0.75 + 0.05 * k), at)
        at += gap
        gap *= 0.86
    return y, -22.5, 0.5


def chord(rng, notes, times, vels, dur=2.6):
    y = np.zeros(int(dur * SR))
    for n, at, v in zip(notes, times, vels):
        y = place(y, marimba(rng, n, v), max(0, at + rng.normal(0, 0.004)))
    return y


def s_victory(rng):
    """Victoria: floreo de marimba que se abre, carillón y un aplauso cercano."""
    notes = [62, 66, 69, 74, 78, 81, 86]
    times = [0, 0.08, 0.16, 0.24, 0.4, 0.4, 0.4]
    vels = [0.65, 0.7, 0.75, 0.9, 0.75, 0.68, 0.5]
    y = norm(hall(chord(rng, notes, times, vels, 3.2), 0.25))
    y = place(y, lp(norm(hall(applause(rng, 2.4, people=9), 0.3)), 4500) * 0.24, 0.3)
    y = place(y, norm(hall(chimes(rng, 6, 0.5), 0.4)) * 0.22, 0.42)
    return y, -16.0, 0.7


def s_defeat(rng):
    """Derrota: el rey se tumba despacio (se rinde) y la marimba baja en menor."""
    y = tock(rng, force=0.25, felt=1.1, piece=0.4, size=1.3)                  # el rey se inclina...
    y = place(y, tock(rng, force=0.18, felt=1.2, piece=0.4, size=1.3), 0.2)   # ...vuelve...
    y = place(y, topple(rng, size=1.3, force=0.85, bounces=4, roll=0.3), 0.42)
    y = place(y, hall(chord(rng, [64, 60, 57, 45], [0, 0.32, 0.66, 0.66], [0.5, 0.45, 0.48, 0.35], 2.8), 0.3), 0.9)
    return y, -18.0, 0.6


def s_draw(rng):
    """Tablas: apretón de manos y dos notas neutras."""
    y = norm(handshake(rng)) * 0.9
    y = place(y, norm(hall(chord(rng, [60, 67], [0, 0.015], [0.5, 0.45], 2.4), 0.3)) * 0.8, 0.42)
    return y, -19.0, 0.55


BANK = {
    'move': (s_move, 6, 0.2),
    'capture': (s_capture, 4, 0.25),
    'king-capture': (s_king, 2, 0.5),
    'check': (s_check, 2, 0.4),
    'block': (s_block, 3, 0.15),
    'card-draw': (s_card_draw, 4, 0.2),
    'special-card': (s_special, 3, 0.25),
    'reverse': (s_reverse, 2, 0.3),
    'skip': (s_skip, 2, 0.3),
    'draw-two': (s_draw_two, 2, 0.3),
    'wild-draw': (s_wild_draw, 2, 0.4),
    'wild-apply': (s_wild_apply, 2, 0.5),
    'wild-deck': (s_wild_deck, 2, 0.2),
    'button-click': (s_button, 4, 0.1),
    'copy-code': (s_copy, 2, 0.15),
    'opponent-joined': (s_joined, 2, 0.4),
    'timer-warning': (s_timer, 1, 0.2),
    'victory': (s_victory, 1, 0.6),
    'defeat': (s_defeat, 1, 0.6),
    'draw': (s_draw, 1, 0.6),
}


def write_wav(path, y):
    import wave
    pcm = (np.clip(y, -1, 1) * 32767).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def main():
    import shutil
    shutil.rmtree(OUT, ignore_errors=True)
    os.makedirs(WAV, exist_ok=True)
    manifest = {}
    seed = 2000
    for name, (fn, takes, tail) in BANK.items():
        files = []
        for k in range(takes):
            rng = np.random.default_rng(seed)
            seed += 17
            dry, target, wet = fn(rng)
            y, tone = record(dry, rng, wet=wet, tail=tail)
            y = finish(y, rng, target, tone)
            base = f'{name}-{k + 1}'
            wav = os.path.join(WAV, base + '.wav')
            write_wav(wav, y)
            subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-ac', '1', '-ar', '48000',
                            '-codec:a', 'libmp3lame', '-b:a', '112k', os.path.join(OUT, base + '.mp3')], check=True)
            files.append(base + '.mp3')
            print(f'{base:22s} {len(y) / SR:5.2f}s  peak {20 * np.log10(np.max(np.abs(y))):6.1f}  '
                  f'rms50 {20 * np.log10(short_rms(y)):6.1f}')
        manifest[name] = files
    with open(os.path.join(OUT, 'manifest.json'), 'w') as f:
        json.dump(manifest, f, indent=2)


if __name__ == '__main__':
    main()
