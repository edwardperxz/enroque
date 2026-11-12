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
Toda la cadena termina en la misma sala (reflexiones tempranas + cola difusa
dependiente de la frecuencia), micrófono con leve filtrado y tono de sala muy
bajo, como en una grabación de campo. Varias tomas por sonido para el
round-robin (nunca suena dos veces idéntico).
"""
import json
import os
import subprocess

import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt, sosfiltfilt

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
    n = max(3, int(ms / 1000 * SR))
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

def make_room(rng, rt_low=0.42, rt_high=0.2, dur=0.7):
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
    tail = (noise_l * env_l * 1.3 + noise_h * env_h * 0.6)
    fade_in = np.clip((t - 0.012) / 0.02, 0, 1)
    tail *= fade_in
    tail[:start] = 0
    # relación directo/reverberante de un micro cercano (~-13 dB de cola, ~-10 dB tempranas)
    ir *= np.sqrt(0.1 / (np.sum(ir ** 2) + 1e-12))
    ir += tail * np.sqrt(0.05 / (np.sum(tail ** 2) + 1e-12))
    ir[0] = 1.0  # sonido directo
    return ir


ROOM_RNG = np.random.default_rng(7)
ROOM = make_room(ROOM_RNG)
MIC_HP = butter(2, 55, btype='high', fs=SR, output='sos')
MIC_LP = butter(1, 15500, btype='low', fs=SR, output='sos')


def record(dry, rng, wet=1.0, tone_db=-64, tail=0.35):
    """Pasa la fuente por la sala, el micro y añade tono de sala."""
    dry = dry / (np.max(np.abs(dry)) + 1e-12) * 0.5
    dry = np.concatenate([np.zeros(int(0.003 * SR)), dry, np.zeros(int(tail * SR))])
    room = ROOM.copy()
    room[1:] *= wet
    y = fftconvolve(dry, room)[: len(dry)]
    y = sosfilt(MIC_HP, y)
    y = sosfilt(MIC_LP, y)
    # suavísima saturación de preamplificador
    y = np.tanh(y * 1.1) / 1.1
    return y, tone_db


def short_rms(y, win=0.05):
    n = int(win * SR)
    c = np.convolve(y ** 2, np.ones(n) / n, mode='same')
    return np.sqrt(np.max(c))


def finish(y, rng, target_db, tone_db=-64, min_tail_db=-62, ceiling_db=-3.0):
    # sonoridad: RMS máximo en 50 ms al objetivo, sin pasar del techo de pico
    y = y / (short_rms(y) + 1e-12) * db(target_db)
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
    hiss = bp(rng.standard_normal(n), 2200 * bright, 7800, order=4) * vel ** 0.9 * rough * 0.55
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
    c = contact(ms, rng, rough=0.3)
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
    f0 = 2900 if not tock_ else 2500
    y = np.zeros(int(0.06 * SR))
    for k, (at, a) in enumerate([(0.0, 1.0), (0.0022, 0.55)]):  # áncora: dos impactos
        c = contact(0.12, rng, rough=0.3)
        f, tau, amp = wood_modes(f0, f0 * 2.6, 9, 0.004, rng, tilt=0.2)
        s = strike(c, modal(f, tau, amp, 0.05, rng)) * a
        i = int(at * SR)
        m = min(len(s), len(y) - i)
        y[i:i + m] += s[:m]
    case = strike(contact(0.5, rng), modal(*wood_modes(500, 1600, 10, 0.05, rng), 0.05, rng))
    y[: len(case)] += 0.3 * case
    return y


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
    ms = 3.2 - 1.2 * vel  # golpe más fuerte = contacto más corto y más brillante
    y = strike(contact(ms, rng, rough=0.04), modal(f, tt, a, dur, rng, phase_rand=False))
    knock_ = strike(contact(0.8, rng), modal(*wood_modes(400, 2500, 8, 0.05, rng), 0.04, rng)) * 0.05
    y[: len(knock_)] += knock_
    return y * vel


# ───────────────────────────── el banco ─────────────────────────────

def s_move(rng):
    y = np.zeros(1)
    lead = rng.uniform(0.0, 1.0) < 0.5
    if lead:
        y = place(y, piece_slide(rng, rng.uniform(0.05, 0.09), rng.uniform(0.02, 0.04)), 0)
        at = rng.uniform(0.045, 0.07)
    else:
        at = 0.0
    y = place(y, tock(rng, force=rng.uniform(0.85, 1.0), felt=rng.uniform(0.6, 1.1)), at)
    # la pieza se asienta (balanceo)
    y = place(y, tock(rng, force=rng.uniform(0.08, 0.16), felt=1.4, piece=0.2), at + rng.uniform(0.009, 0.016))
    return y, -17.0


def s_capture(rng):
    y = np.zeros(1)
    y = place(y, clack(rng, force=1.0), 0)
    y = place(y, piece_slide(rng, 0.06, 0.03), 0.03)
    y = place(y, tock(rng, force=1.1, felt=0.7), rng.uniform(0.085, 0.11))
    y = place(y, tock(rng, force=0.12, felt=1.4, piece=0.2), 0.11)
    return y, -15.0


def s_king(rng):
    y = np.zeros(1)
    y = place(y, clack(rng, force=1.0), 0)
    # el rey cae: rebotes que se aceleran y el traqueteo al rodar
    at, f = 0.12, 1.0
    for k in range(7):
        y = place(y, tock(rng, force=f, felt=0.5 + 0.1 * k, piece=0.8, size=1.15), at)
        at += 0.09 * (0.68 ** k) + 0.006
        f *= 0.62
    roll_n = int(0.35 * SR)
    tt = np.linspace(0, 1, roll_n)
    rattle = np.zeros(roll_n)
    idx = np.where(rng.uniform(0, 1, roll_n) < (1 - tt) * 0.004)[0]
    rattle[idx] = rng.uniform(0.2, 1, len(idx))
    rattle = fftconvolve(rattle, board_ir(rng, 0.1))[:roll_n] * 0.12 * (1 - tt)
    y = place(y, rattle, at)
    y = place(y, knock(rng, force=0.35), 0.12)
    return y, -13.0


def s_card_draw(rng):
    d = rng.uniform(0.17, 0.24)
    y = card_friction(rng, d, lambda u: np.sin(np.pi * np.clip(u * 1.1, 0, 1)) ** 1.3, level=0.5)
    y = place(y, card_flutter(rng, 0.05, 3) * 0.5, d * 0.75)
    y = place(y, card_slap(rng, force=0.35, table=0.5), d + rng.uniform(0.02, 0.04))
    return y, -22.0


def s_special(rng):
    d = rng.uniform(0.11, 0.15)
    y = card_friction(rng, d, lambda u: u ** 0.6 * (1 - u) ** 0.2, level=0.45)
    y = place(y, card_slap(rng, force=1.0, table=1.0), d)
    return y, -18.0


def s_wild_draw(rng):
    y = card_friction(rng, 0.16, lambda u: np.sin(np.pi * u) ** 1.2, level=0.45)
    y = place(y, card_flutter(rng, 0.11, 6) * 0.8, 0.12)
    y = place(y, card_friction(rng, 0.09, lambda u: np.sin(np.pi * u), level=0.25, bright=1.4), 0.2)
    y = place(y, card_slap(rng, force=0.45, table=0.6), 0.29)
    return y, -20.0


def s_wild_apply(rng):
    y = card_friction(rng, 0.1, lambda u: u ** 0.5, level=0.45)
    y = place(y, card_slap(rng, force=1.0, table=1.2), 0.1)
    y = place(y, tock(rng, force=1.0, felt=0.6, size=1.15), 0.26)
    y = place(y, tock(rng, force=0.14, felt=1.4, piece=0.2), 0.272)
    return y, -16.0


def s_wild_deck(rng):
    return riffle(rng, cards=rng.integers(18, 26), dur=rng.uniform(0.26, 0.34)), -24.0


def s_button(rng):
    y = mech_click(rng, 2400, 8200, 0.16)
    rel = mech_click(rng, 2900, 9000, 0.12) * 0.28
    y = place(y, rel, rng.uniform(0.055, 0.075))
    return y, -28.0


def s_copy(rng):
    y = mech_click(rng, 2000, 7000, 0.2, ring=0.035, ring_f=rng.uniform(3900, 4600))
    y = place(y, mech_click(rng, 2600, 8000, 0.15, ring=0.02, ring_f=rng.uniform(4800, 5400)) * 0.75, rng.uniform(0.1, 0.13))
    return y, -25.0


def s_joined(rng):
    return desk_bell(rng, f0=rng.uniform(2280, 2420), force=1.0), -21.0


def s_check(rng):
    y = knock(rng, force=1.0)
    y = place(y, knock(rng, force=0.78), rng.uniform(0.15, 0.18))
    return y, -16.0


def s_timer(rng):
    y = np.zeros(1)
    for k in range(4):
        y = place(y, clock_tick(rng, tock_=bool(k % 2)) * (0.85 + 0.15 * (k % 2 == 0)), k * 0.165)
    return y, -24.0


def s_block(rng):
    y = thud(rng, 1.0)
    y = place(y, thud(rng, 0.35), rng.uniform(0.07, 0.09))
    return y, -19.0


def chord(rng, notes, times, vels, dur=2.6):
    y = np.zeros(int(dur * SR))
    for n, at, v in zip(notes, times, vels):
        y = place(y, marimba(rng, n, v), at + rng.normal(0, 0.004))
    return y


def s_victory(rng):
    # Re mayor ascendente y acorde final redoblado suavemente
    notes = [62, 66, 69, 74, 78, 81]
    times = [0, 0.11, 0.22, 0.33, 0.47, 0.47]
    vels = [0.75, 0.78, 0.82, 0.95, 0.7, 0.62]
    y = chord(rng, notes, times, vels, 3.0)
    for k, at in enumerate([0.62, 0.7, 0.78]):
        y = place(y, marimba(rng, [74, 78, 81][k], 0.32), at)
    return y, -16.0


def s_defeat(rng):
    notes = [69, 65, 62, 57]
    times = [0, 0.26, 0.52, 0.86]
    vels = [0.62, 0.56, 0.52, 0.6]
    y = chord(rng, notes, times, vels, 3.0)
    y = place(y, marimba(rng, 45, 0.45), 0.86)
    return y, -18.0


def s_draw(rng):
    y = chord(rng, [60, 67], [0, 0.012], [0.6, 0.55], 2.4)
    y = place(y, chord(rng, [60, 67], [0, 0.01], [0.32, 0.3], 2.0), 0.42)
    return y, -19.0


BANK = {
    'move': (s_move, 6, 0.2),
    'capture': (s_capture, 4, 0.25),
    'king-capture': (s_king, 2, 0.4),
    'card-draw': (s_card_draw, 4, 0.2),
    'special-card': (s_special, 3, 0.25),
    'wild-draw': (s_wild_draw, 2, 0.25),
    'wild-apply': (s_wild_apply, 2, 0.3),
    'wild-deck': (s_wild_deck, 2, 0.2),
    'button-click': (s_button, 4, 0.12),
    'copy-code': (s_copy, 2, 0.15),
    'opponent-joined': (s_joined, 2, 0.4),
    'check': (s_check, 2, 0.3),
    'timer-warning': (s_timer, 1, 0.2),
    'block': (s_block, 3, 0.15),
    'victory': (s_victory, 1, 0.6),
    'defeat': (s_defeat, 1, 0.6),
    'draw': (s_draw, 1, 0.6),
}


def write_wav(path, y):
    import wave
    pcm = np.clip(y, -1, 1)
    pcm = (pcm * 32767).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def main():
    manifest = {}
    seed = 1000
    for name, (fn, takes, tail) in BANK.items():
        files = []
        for k in range(takes):
            rng = np.random.default_rng(seed)
            seed += 17
            dry, peak = fn(rng)
            y, tone = record(dry, rng, tail=tail)
            y = finish(y, rng, peak, tone)
            base = f'{name}-{k + 1}'
            wav = os.path.join(WAV, base + '.wav')
            write_wav(wav, y)
            mp3 = os.path.join(OUT, base + '.mp3')
            subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-ac', '1', '-ar', '48000',
                            '-codec:a', 'libmp3lame', '-b:a', '112k', mp3], check=True)
            files.append(base + '.mp3')
            print(f'{base:22s} {len(y) / SR:5.2f}s  peak {20 * np.log10(np.max(np.abs(y))):6.1f} dBFS  '
                  f'rms {20 * np.log10(np.sqrt(np.mean(y ** 2))):6.1f}')
        manifest[name] = files
    with open(os.path.join(OUT, 'manifest.json'), 'w') as f:
        json.dump(manifest, f, indent=2)


if __name__ == '__main__':
    main()
