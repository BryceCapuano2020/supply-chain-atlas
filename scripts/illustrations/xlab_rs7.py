#!/usr/bin/env python3
"""Generate the X-LAB RS7 exploded-view illustration and its findings JSON.

Writes (repo-relative):
  data/products/xlab-rs7/illustration.svg
  research/xlab-rs7/findings/illustration.json

Stdlib only and deterministic. Run from anywhere:
  python3 scripts/illustrations/xlab_rs7.py

With --check nothing is written. The output is regenerated in memory and compared with the
committed SVG, the committed findings JSON and the illustration block and node hotspots of the
committed bundle. Any difference exits 1, so a hand edit to one of the generated files is caught.

Geometry is authored in millimetres, y up, ground at y = 0. Every drawn element
carries its own bounding box, so the exploded layout is checked on the same
geometry that is drawn. Explode offsets are per group, in viewBox units, and the
assembled bike is centred in the viewBox.
"""

import argparse
import json
import math
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
SVG_OUT = ROOT / "data/products/xlab-rs7/illustration.svg"
JSON_OUT = ROOT / "research/xlab-rs7/findings/illustration.json"
BUNDLE_OUT = ROOT / "data/products/xlab-rs7/bundle.json"

W, H = 1400, 800  # viewBox
K = 0.5  # viewBox units per millimetre
CX, CY = 87.5, 488.8  # assembled bike centre in mm (maps to the viewBox centre)

INK, ORANGE, PAPER, GREY, LINE = "#24221e", "#b64f2c", "#f4f0e8", "#77736b", "#dcd6cb"
# The three stroke weights, in viewBox units. Outlines and details use only these.
# Tubes, bars and stems are strokes sized to their real diameter instead.
HAIR, MID, HEAVY = 0.6, 1.2, 2.4

NODES = [
    "frame",
    "fork",
    "cockpit",
    "seatpost",
    "rear_derailleur",
    "front_derailleur",
    "shifters",
    "brakes",
    "cassette",
    "crankset",
    "bottom_bracket",
    "rotors",
    "chain",
    "wheelset",
    "tires",
    "saddle",
]


# ---- coordinate helpers --------------------------------------------------------


def X(x):
    return W / 2 + (x - CX) * K


def Y(y):
    return H / 2 - (y - CY) * K


def n(v):
    s = f"{v:.2f}".rstrip("0").rstrip(".")
    return "0" if s in ("", "-0") else s


def xy(p):
    return f"{n(X(p[0]))} {n(Y(p[1]))}"


def U(mm):
    return mm * K


def pad(sw):
    """Half of a stroke width given in viewBox units, expressed in mm."""
    return sw / (2 * K)


def at(c, r, ang):
    a = math.radians(ang)
    return (c[0] + r * math.cos(a), c[1] + r * math.sin(a))


def along(o, d, t):
    return (o[0] + t * d[0], o[1] + t * d[1])


class El:
    __slots__ = ("svg", "box")

    def __init__(self, svg, box):
        self.svg = svg
        self.box = box  # (x0, y0, x1, y1) in mm, y up


def bbox(pts, p=0.0):
    xs = [q[0] for q in pts]
    ys = [q[1] for q in pts]
    return (min(xs) - p, min(ys) - p, max(xs) + p, max(ys) + p)


def merge(boxes):
    return (
        min(b[0] for b in boxes),
        min(b[1] for b in boxes),
        max(b[2] for b in boxes),
        max(b[3] for b in boxes),
    )


def paint(fill, stroke=None, sw=None, dash=None):
    s = f' fill="{fill}"'
    if stroke:
        s += f' stroke="{stroke}" stroke-width="{n(sw)}"'
        if dash:
            s += f' stroke-dasharray="{dash}"'
    return s


# ---- primitives (sw in viewBox units) ----------------------------------------------


def circle(c, r, fill="none", stroke=None, sw=None, dash=None):
    p = pad(sw) if stroke else 0.0
    svg = f'<circle cx="{n(X(c[0]))}" cy="{n(Y(c[1]))}" r="{n(U(r))}"{paint(fill, stroke, sw, dash)}/>'
    return El(svg, (c[0] - r - p, c[1] - r - p, c[0] + r + p, c[1] + r + p))


def _circle_d(c, r):
    x, y, R = X(c[0]), Y(c[1]), U(r)
    return f"M{n(x - R)} {n(y)}a{n(R)} {n(R)} 0 1 0 {n(2 * R)} 0a{n(R)} {n(R)} 0 1 0 {n(-2 * R)} 0Z"


def ring(c, r_out, r_in, fill, stroke=None, sw=None):
    p = pad(sw) if stroke else 0.0
    d = _circle_d(c, r_out) + _circle_d(c, r_in)
    svg = f'<path d="{d}" fill-rule="evenodd"{paint(fill, stroke, sw)}/>'
    return El(svg, (c[0] - r_out - p, c[1] - r_out - p, c[0] + r_out + p, c[1] + r_out + p))


def seg(a, b, stroke, sw):
    svg = (
        f'<line x1="{n(X(a[0]))}" y1="{n(Y(a[1]))}" x2="{n(X(b[0]))}" y2="{n(Y(b[1]))}"'
        f' stroke="{stroke}" stroke-width="{n(sw)}" stroke-linecap="round"/>'
    )
    return El(svg, bbox([a, b], pad(sw)))


def poly(pts, fill, stroke=None, sw=None):
    svg = (
        f'<polygon points="{" ".join(xy(q) for q in pts)}"{paint(fill, stroke, sw)}'
        f' stroke-linejoin="round"/>'
    )
    return El(svg, bbox(pts, pad(sw) if stroke else 0.0))


def path(d, pts, fill="none", stroke=None, sw=None, cap=False, dash=None):
    extra = ' stroke-linecap="round"' if cap else ""
    svg = f'<path d="{d}"{paint(fill, stroke, sw, dash)} stroke-linejoin="round"{extra}/>'
    return El(svg, bbox(pts, pad(sw) if stroke else 0.0))


def rect_pts(c, length, width, ang):
    a = math.radians(ang)
    ux, uy = math.cos(a), math.sin(a)
    vx, vy = -uy, ux
    hl, hw = length / 2, width / 2
    cx, cy = c
    return [
        (cx + ux * hl + vx * hw, cy + uy * hl + vy * hw),
        (cx - ux * hl + vx * hw, cy - uy * hl + vy * hw),
        (cx - ux * hl - vx * hw, cy - uy * hl - vy * hw),
        (cx + ux * hl - vx * hw, cy + uy * hl - vy * hw),
    ]


def rect(c, length, width, ang, fill, stroke=None, sw=None):
    return poly(rect_pts(c, length, width, ang), fill, stroke, sw)


def group(els):
    return El("".join(e.svg for e in els), merge([e.box for e in els]))


def tube_layers(specs):
    """Orange tubes (a, b, width_mm) with an ink outline of weight MID."""
    halos = [seg(a, b, INK, U(w) + 2 * MID) for a, b, w in specs]
    bodies = [seg(a, b, ORANGE, U(w)) for a, b, w in specs]
    svg = (
        '<g fill="none">' + "".join(e.svg for e in halos) + "</g>"
        '<g fill="none">' + "".join(e.svg for e in bodies) + "</g>"
    )
    return El(svg, merge([e.box for e in halos]))


def hull_belt(circles):
    """Outer tangent loop around pulley circles (cx, cy, r in mm). Returns SVG path data."""
    samples = []
    for idx, (cx, cy, r) in enumerate(circles):
        for k in range(720):
            a = 2 * math.pi * k / 720
            samples.append((cx + r * math.cos(a), cy + r * math.sin(a), idx))
    pts = sorted(samples, key=lambda p: (p[0], p[1]))

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

    lower: list[Any] = []
    for p in pts:
        while len(lower) >= 2 and cross(lower[-2], lower[-1], p) <= 0:
            lower.pop()
        lower.append(p)
    upper: list[Any] = []
    for p in reversed(pts):
        while len(upper) >= 2 and cross(upper[-2], upper[-1], p) <= 0:
            upper.pop()
        upper.append(p)
    hull = lower[:-1] + upper[:-1]
    runs: list[Any] = []
    for p in hull:
        if not runs or runs[-1] != p[2]:
            runs.append(p[2])
    while len(runs) > 1 and runs[0] == runs[-1]:
        runs.pop()
    m = len(runs)
    assert m >= 2 and len(set(runs)) == m, runs

    def ext(i, j):
        c1, c2 = circles[i], circles[j]
        dx, dy = c2[0] - c1[0], c2[1] - c1[1]
        lh = math.hypot(dx, dy)
        ex, ey = dx / lh, dy / lh
        nrx, nry = ey, -ex
        al = (c1[2] - c2[2]) / lh
        be = math.sqrt(1 - al * al)
        nx, ny = al * ex + be * nrx, al * ey + be * nry
        return ((c1[0] + c1[2] * nx, c1[1] + c1[2] * ny), (c2[0] + c2[2] * nx, c2[1] + c2[2] * ny))

    edges = [ext(runs[k], runs[(k + 1) % m]) for k in range(m)]
    d = f"M{xy(edges[m - 1][1])}"
    for k in range(m):
        ci = circles[runs[k]]
        pin = edges[k - 1][1]
        pout = edges[k][0]
        a_in = math.atan2(pin[1] - ci[1], pin[0] - ci[0])
        a_out = math.atan2(pout[1] - ci[1], pout[0] - ci[0])
        delta = (a_out - a_in) % (2 * math.pi)
        large = 1 if delta > math.pi else 0
        d += f"A{n(U(ci[2]))} {n(U(ci[2]))} 0 {large} 0 {xy(pout)}"
        if k < m - 1:
            d += f"L{xy(edges[k][1])}"
    return d + "Z"


# ---- frame geometry (mm) -----------------------------------------------------------

BB = (0.0, 266.0)
RA = (-405.0, 336.0)  # rear axle
FA = (580.0, 336.0)  # front axle
U_ST = (-math.cos(math.radians(73.5)), math.sin(math.radians(73.5)))  # seat tube direction
D_HT = (-math.cos(math.radians(72.5)), math.sin(math.radians(72.5)))  # head tube direction
N_FWD = (math.sin(math.radians(72.5)), math.cos(math.radians(72.5)))
S0 = (FA[0] - 45 * N_FWD[0], FA[1] - 45 * N_FWD[1])


def S(t):
    return (S0[0] + t * D_HT[0], S0[1] + t * D_HT[1])


ST = along(BB, U_ST, 560)  # seat tube top
TT_J = S(496)  # top tube meets head tube
DT_J = S(420)  # down tube meets head tube
SS_J = along(BB, U_ST, 500)  # seat stay meets seat tube
HT_B, HT_T = S(372), S(512)
STEER_T = S(545)
POST_TOP = along(BB, U_ST, 690)
TH_REAR, TH_FRONT = 62.0, 112.0  # caliper positions around each hub, degrees

FRAME_TUBES = [
    (HT_B, HT_T, 42),
    (BB, DT_J, 46),
    (ST, TT_J, 36),
    (BB, ST, 31),
    (RA, SS_J, 16),
    (BB, RA, 20),
]

# ---- wheel and drivetrain constants -------------------------------------------------

R_TIRE_OUT, R_TIRE_IN, R_RIM_OUT, R_RIM_IN = 336.0, 311.0, 311.0, 296.0
N_SPOKES = 24
RD_SCALE = 1.35


def rd(p):
    """Rear derailleur points, scaled about its knuckle at (-430, 300)."""
    return (-430 + (p[0] + 430) * RD_SCALE, 300 + (p[1] - 300) * RD_SCALE)


UJ, LJ = rd((-450.0, 300.0)), rd((-440.0, 262.0))  # jockey wheels
M_TOP, K_TOP, K_BOT, M_BOT = (
    rd((-412.0, 330.0)),
    rd((-438.0, 304.0)),
    rd((-428.0, 284.0)),
    rd((-402.0, 310.0)),
)
CHAIN_CIRCLES = [(BB, 109.0), (RA, 40.7), (UJ, 15.0), (LJ, 15.0)]


# ---- part builders -----------------------------------------------------------------


def hex_pts(c, r):
    return [at(c, r, 60 * k) for k in range(6)]


def g_wheelset(c):
    els = [ring(c, R_RIM_OUT, R_RIM_IN, LINE, GREY, HAIR)]
    rf = 22.0
    lam = math.sqrt(R_RIM_IN**2 - rf**2)
    for i in range(N_SPOKES):
        a = 2 * math.pi * i / N_SPOKES
        T = (c[0] + rf * math.cos(a), c[1] + rf * math.sin(a))
        t = (-math.sin(a), math.cos(a))
        Q = (T[0] + lam * t[0], T[1] + lam * t[1])
        els.append(seg(T, Q, GREY, HAIR))
    # thru-axle hub: body, hex axle end, centre pin
    els += [
        circle(c, 10, fill=INK),
        poly(hex_pts(c, 6.0), PAPER, INK, HAIR),
        circle(c, 2.0, fill=INK),
    ]
    return group(els)


def g_tyre(c):
    return group(
        [
            ring(c, R_TIRE_OUT, R_TIRE_IN, INK),
            circle(c, 324, stroke=GREY, sw=HAIR),  # sidewall line
            rect((c[0], c[1] + 307), 22, 4.5, 90, GREY),  # valve stem at the top of the rim
        ]
    )


def g_rotor(c):
    els = [ring(c, 80, 68, GREY, INK, MID), circle(c, 40, stroke=GREY, sw=HAIR)]
    for k in range(6):
        els.append(circle(at(c, 54, 30 + 60 * k), 7.5, stroke=INK, sw=HAIR))  # cut-out windows
    for k in range(6):
        els.append(circle(at(c, 24, 60 * k), 2.6, fill=INK))  # bolt holes
    return group(els)


def g_cassette(c):
    els = [ring(c, r, r - 2.0, INK) for r in (22.4, 28.5, 36.7, 42.8, 50.9, 57.0)]
    els.append(circle(c, 65.2, stroke=INK, sw=MID, dash="3 2.4"))  # lockring
    els.append(circle(c, 17.5, fill=PAPER, stroke=INK, sw=MID))  # spider body
    return group(els)


def g_caliper(c, th):
    cc = at(c, 84, th)
    tang = th + 90
    return group(
        [
            rect(cc, 46, 24, tang, PAPER, INK, MID),
            rect(at(c, 76, th), 30, 4, tang, INK),  # pads straddling the disc
            circle(at(cc, 14, tang), 2.2, fill=INK),  # flat-mount bolts
            circle(at(cc, -14, tang), 2.2, fill=INK),
        ]
    )


def g_frame():
    dots = [
        circle(along(BB, (DT_J[0] - BB[0], DT_J[1] - BB[1]), f), 3.2, fill=INK)
        for f in (0.42, 0.62)
    ]
    cups = [rect(HT_T, 50, 7, 17.5, INK), rect(HT_B, 50, 7, 17.5, INK)]
    return group([tube_layers(FRAME_TUBES)] + dots + cups)


def g_fork():
    return group(
        [
            tube_layers([(HT_T, STEER_T, 30), (S(356), S(386), 42), (S(362), FA, 24)]),
            rect(FA, 16, 14, 0, INK),
        ]
    )


def g_seatpost():
    return group([seg(ST, POST_TOP, INK, U(27))])


def g_saddle():
    A = (POST_TOP[0] - 4, POST_TOP[1] + 14)

    def q(x, y):
        return (A[0] + x, A[1] + y)

    a, b, c_, d_, e, f, g, h, i, j, k, l, m_, o = (
        q(-132, 4),
        q(-140, 20),
        q(-128, 34),
        q(-96, 36),
        q(50, 34),
        q(96, 34),
        q(124, 26),
        q(128, 12),
        q(131, 2),
        q(124, -2),
        q(112, -2),
        q(-112, -2),
        q(-124, -2),
        q(-130, -1),
    )
    d = (
        f"M{xy(a)}C{xy(b)} {xy(c_)} {xy(d_)}L{xy(e)}C{xy(f)} {xy(g)} {xy(h)}"
        f"C{xy(i)} {xy(j)} {xy(k)}L{xy(l)}C{xy(m_)} {xy(o)} {xy(a)}Z"
    )
    shell_pts = [a, b, c_, d_, e, f, g, h, i, j, k, l, m_, o]
    clamp_c = (POST_TOP[0], POST_TOP[1] + 9)
    return group(
        [
            rect(clamp_c, 36, 10, 0, INK),
            seg(q(-62, -7), q(64, -7), GREY, MID),  # rails
            seg(q(-62, -12), q(64, -12), GREY, MID),
            path(d, shell_pts, fill=INK),
            seg(q(-70, 27), q(40, 27), PAPER, HAIR),  # top stitch line
        ]
    )


def g_bottom_bracket():
    return group([circle(BB, 16, fill=PAPER, stroke=INK, sw=MID), circle(BB, 5, fill=INK)])


def g_crankset():
    els = [
        circle(BB, 105, stroke=INK, sw=HEAVY, dash="1.5 1.1"),  # big ring teeth
        circle(BB, 99, stroke=GREY, sw=MID),
        circle(BB, 73, stroke=INK, sw=HAIR, dash="1.5 1.1"),  # small ring teeth
        circle(BB, 68, stroke=GREY, sw=MID),
    ]
    for k in range(5):
        a = 90 + 72 * k
        els.append(rect(at(BB, 62.5, a), 73, 9, a, GREY))  # spider arms
    els.append(circle(BB, 26, fill=GREY))
    ca = math.radians(-30)
    v = (math.cos(ca), math.sin(ca))
    nrm = (-v[1], v[0])
    E = (BB[0] + 172.5 * v[0], BB[1] + 172.5 * v[1])
    els.append(
        poly(
            [
                (BB[0] + 8 * nrm[0], BB[1] + 8 * nrm[1]),
                (E[0] + 5.5 * nrm[0], E[1] + 5.5 * nrm[1]),
                (E[0] - 5.5 * nrm[0], E[1] - 5.5 * nrm[1]),
                (BB[0] - 8 * nrm[0], BB[1] - 8 * nrm[1]),
            ],
            INK,
        )
    )
    els.append(rect(E, 96, 16, 0, INK))  # pedal
    els.append(seg((E[0] - 36, E[1] + 3), (E[0] + 36, E[1] + 3), GREY, HAIR))
    els.append(circle(E, 4, fill=GREY))
    return group(els)


def g_chain():
    circles = [(c[0], c[1], r) for c, r in CHAIN_CIRCLES]
    pts = []
    for c, r in CHAIN_CIRCLES:
        pts += [(c[0] - r, c[1] - r), (c[0] + r, c[1] + r)]
    d = hull_belt(circles)
    band = path(d, pts, stroke=INK, sw=HEAVY)
    links = path(d, pts, stroke=PAPER, sw=HAIR, dash="1.4 1.6")
    return group([band, links])


def g_rear_derailleur():
    els = [
        seg(K_BOT, UJ, INK, U(7)),
        seg(K_BOT, LJ, INK, U(7)),
        poly([M_TOP, K_TOP, K_BOT, M_BOT], PAPER, INK, MID),
    ]
    els += [circle(q, 3.6, fill=INK) for q in (M_TOP, K_TOP, K_BOT, M_BOT)]
    for j in (UJ, LJ):
        els += [circle(j, 12.5, fill=PAPER, stroke=INK, sw=MID), circle(j, 3.0, fill=INK)]
    return group(els)


def g_front_derailleur():
    fc = along(BB, U_ST, 88)
    ang = math.degrees(math.atan2(U_ST[1], U_ST[0]))
    return group(
        [
            seg(fc, (-32.0, 352.0), INK, U(7)),
            rect(fc, 22, 36, ang, INK),
            rect((-37.0, 374.0), 58, 4.5, 90, INK),
            rect((-27.0, 374.0), 58, 4.5, 90, INK),
            rect((-32.0, 351.0), 15, 5, 0, INK),
        ]
    )


def g_cockpit():
    bar_pts = [
        (478, 850),
        (540, 850),
        (568, 822),
        (566, 780),
        (564, 748),
        (548, 722),
        (522, 718),
        (506, 728),
    ]
    bar_d = (
        "M"
        + xy(bar_pts[0])
        + "C"
        + xy(bar_pts[1])
        + " "
        + xy(bar_pts[2])
        + " "
        + xy(bar_pts[3])
        + "C"
        + xy(bar_pts[4])
        + " "
        + xy(bar_pts[5])
        + " "
        + xy(bar_pts[6])
        + "L"
        + xy(bar_pts[7])
    )
    return group(
        [
            seg(STEER_T, (470.0, 852.0), INK, U(28)),  # steerer and stem
            rect((484.0, 852.0), 40, 10, 90, INK),  # stem face plate
            path(bar_d, bar_pts, stroke=INK, sw=U(18), cap=True),  # drop bar
            rect((511.0, 851.0), 60, 19, 0, GREY, INK, HAIR),  # hoods on the bar top
        ]
    )


def g_shifters():
    return group(
        [
            rect((512.0, 868.0), 60, 22, 0, PAPER, INK, MID),  # shifter body on the hood
            seg((504.0, 866.0), (484.0, 818.0), INK, U(6)),  # brake lever
            seg((520.0, 866.0), (546.0, 824.0), INK, U(6)),  # shift lever
            circle((504.0, 866.0), 3.2, fill=INK),
            circle((520.0, 866.0), 3.2, fill=INK),
        ]
    )


# (group id, node id, builder), in drawing order (back to front)
GROUPS = [
    ("wheelset-rear", "wheelset", lambda: g_wheelset(RA)),
    ("tires-rear", "tires", lambda: g_tyre(RA)),
    ("rotors-rear", "rotors", lambda: g_rotor(RA)),
    ("cassette", "cassette", lambda: g_cassette(RA)),
    ("brakes-rear", "brakes", lambda: g_caliper(RA, TH_REAR)),
    ("wheelset-front", "wheelset", lambda: g_wheelset(FA)),
    ("tires-front", "tires", lambda: g_tyre(FA)),
    ("rotors-front", "rotors", lambda: g_rotor(FA)),
    ("brakes-front", "brakes", lambda: g_caliper(FA, TH_FRONT)),
    ("frame", "frame", g_frame),
    ("fork", "fork", g_fork),
    ("seatpost", "seatpost", g_seatpost),
    ("saddle", "saddle", g_saddle),
    ("bottom_bracket", "bottom_bracket", g_bottom_bracket),
    ("crankset", "crankset", g_crankset),
    ("chain", "chain", g_chain),
    ("rear_derailleur", "rear_derailleur", g_rear_derailleur),
    ("front_derailleur", "front_derailleur", g_front_derailleur),
    ("cockpit", "cockpit", g_cockpit),
    ("shifters", "shifters", g_shifters),
]

# Exploded offsets in mm, y up, per group. Rear wheel left, front wheel right; tyres pulled
# further out than rims; rotors and cassette offset from their hubs along the axle axis;
# fork forward and down; cockpit and shifters up and forward; saddle and seatpost up;
# crankset, bottom bracket and chain down; derailleurs and rear caliper in the clear column
# between the rear tyre and the frame; front caliper above the front wheel.
EXPLODE_MM = {
    "frame": (0, 0),
    "fork": (100, -200),
    "cockpit": (120, 160),
    "shifters": (200, 230),
    "seatpost": (0, 110),
    "saddle": (0, 200),
    "rear_derailleur": (-45, 0),
    "front_derailleur": (-449, -180),
    "chain": (-200, -430),
    "bottom_bracket": (150, -400),
    "crankset": (150, -400),
    "brakes-rear": (-110, 0),
    "brakes-front": (100, 300),
    "wheelset-rear": (-450, 0),
    "tires-rear": (-520, 0),
    "rotors-rear": (-510, 0),
    "cassette": (-570, 0),
    "wheelset-front": (470, 0),
    "tires-front": (530, 0),
    "rotors-front": (530, 0),
}

# Pairs whose exploded boxes may overlap, with the reason. Each must really overlap (checked).
WHITELIST = {
    (
        "tires-rear",
        "wheelset-rear",
    ): "tyre is seated on its rim and pulled out past it, so the two annuli are concentric and their boxes overlap by design",
    (
        "rotors-rear",
        "wheelset-rear",
    ): "rear disc sits on the rear hub inside the rim; it is offset along the axle axis within the wheel footprint",
    (
        "cassette",
        "wheelset-rear",
    ): "cassette is offset along the rear axle axis within the wheel footprint",
    ("rotors-rear", "tires-rear"): "rear disc is inside the rear tyre footprint (same wheel)",
    ("cassette", "tires-rear"): "cassette is inside the rear tyre footprint (same wheel)",
    (
        "cassette",
        "rotors-rear",
    ): "cassette and rear disc are both offset from the rear hub along the same axis",
    (
        "tires-front",
        "wheelset-front",
    ): "tyre is seated on its rim and pulled out past it, so the two annuli are concentric and their boxes overlap by design",
    (
        "rotors-front",
        "wheelset-front",
    ): "front disc sits on the front hub inside the rim; it is offset along the axle axis within the wheel footprint",
    ("rotors-front", "tires-front"): "front disc is inside the front tyre footprint (same wheel)",
    (
        "bottom_bracket",
        "crankset",
    ): "bottom bracket spindle is the crankset's centre and moves with the spider",
}


def build_parts():
    out = []
    for gid, node, make in GROUPS:
        el = make()
        out.append({"gid": gid, "node": node, "svg": el.svg, "box": el.box})
    return out


def units_box(box):
    x0, y0, x1, y1 = box
    return (X(x0), Y(y1), X(x1), Y(y0))


def hotspot_anchors():
    """Percent anchors are mm points in the assembled state, chosen per node (see report)."""
    return {
        "frame": (205.0, 494.5),
        "fork": (504.0, 502.0),
        "cockpit": (560.0, 790.0),
        "seatpost": (-180.0, 870.0),
        "saddle": (-200.0, 958.0),
        "rear_derailleur": (-440.0, 280.0),
        "front_derailleur": (-32.0, 374.0),
        "shifters": (520.0, 866.0),
        "brakes": at(FA, 84, TH_FRONT),
        "cassette": RA,
        "crankset": (56.0, 209.0),
        "bottom_bracket": BB,
        "rotors": FA,
        "chain": (-220.0, 202.0),
        "wheelset": at(FA, 303, 50),
        "tires": at(RA, 323, 130),
    }


def check_layout(parts):
    """Assert the assembled bike is centred, the exploded boxes fit the viewBox, and overlaps
    are limited to WHITELIST. Returns the explode table (viewBox units) and the exploded boxes."""
    by_gid = {p["gid"]: p for p in parts}
    assert set(EXPLODE_MM) == set(by_gid), set(EXPLODE_MM) ^ set(by_gid)

    assembled = merge([p["box"] for p in parts])
    cx, cy = (assembled[0] + assembled[2]) / 2, (assembled[1] + assembled[3]) / 2
    assert abs(cx - CX) < 0.5 and abs(cy - CY) < 0.5, (cx, cy)

    explode = {}
    for p in parts:
        dx, dy = EXPLODE_MM[p["gid"]]
        dxu = round(dx * K, 1) + 0.0
        dyu = round(-dy * K, 1) + 0.0
        explode[p["gid"]] = (dxu, dyu)
        x0, y0, x1, y1 = units_box(p["box"])
        p["ebox"] = (x0 + dxu, y0 + dyu, x1 + dxu, y1 + dyu)
        ex0, ey0, ex1, ey1 = p["ebox"]
        assert ex0 >= 0 and ex1 <= W and ey0 >= 0 and ey1 <= H, (p["gid"], p["ebox"])

    used, bad = set(), []
    for i, a in enumerate(parts):
        for b in parts[i + 1 :]:
            ax0, ay0, ax1, ay1 = a["ebox"]
            bx0, by0, bx1, by1 = b["ebox"]
            if ax0 < bx1 and bx0 < ax1 and ay0 < by1 and by0 < ay1:
                key = tuple(sorted((a["gid"], b["gid"])))
                if key in WHITELIST:
                    used.add(key)
                else:
                    bad.append(key)
    assert not bad, f"unlisted exploded overlaps: {bad}"
    stale = [k for k in WHITELIST if k not in used]
    assert not stale, f"whitelist entries that do not overlap (remove them): {stale}"
    return explode, used


def check_hotspots(anchors):
    pct = {}
    for node in NODES:
        x, y = anchors[node]
        pct[node] = {"x": round(X(x) / W * 100, 1) + 0.0, "y": round(Y(y) / H * 100, 1) + 0.0}
    items = list(pct.items())
    min_d = math.inf
    pair = ("", "")
    for i, (na, a) in enumerate(items):
        for nb, b in items[i + 1 :]:
            d = math.hypot(a["x"] - b["x"], a["y"] - b["y"])
            if d < min_d:
                min_d, pair = d, (na, nb)
    assert min_d >= 3.0, f"hotspots too close: {pair} {min_d:.2f}"
    return pct, min_d, pair


def write_svg(parts, explode):
    ground_y = Y(0.0) + 6
    lines = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" role="img" aria-labelledby="rs7-title">',
        '<title id="rs7-title">X-LAB RS7 road bike, exploded into its parts</title>',
        f'<g id="ground"><ellipse cx="{n(X(CX))}" cy="{n(ground_y)}" rx="{n(U(1655) / 2 + 10)}" ry="8" '
        f'fill="{LINE}" fill-opacity="0.7"/></g>',
    ]
    for p in parts:
        lines.append(f'<g id="part-{p["gid"]}" data-node-id="{p["node"]}">{p["svg"]}</g>')
    lines.append("</svg>")
    return "\n".join(lines) + "\n"


def validate_svg(text, group_ids):
    root = ET.fromstring(text)
    forbidden = {"script", "style", "image", "foreignObject"}
    tags = {el.tag.split("}")[-1] for el in root.iter()}
    assert not (tags & forbidden), tags & forbidden
    ids = [el.get("id") for el in root.iter() if el.get("id")]
    assert len(ids) == len(set(ids)), "duplicate ids"
    nodes_seen = set()
    gids = []
    for el in root.iter():
        if el.get("data-node-id") is not None:
            assert el.get("data-node-id") in NODES, el.get("data-node-id")
            nodes_seen.add(el.get("data-node-id"))
            gids.append(el.get("id"))
    assert nodes_seen == set(NODES), set(NODES) - nodes_seen
    assert sorted(g or "" for g in gids) == sorted(group_ids), "group ids differ from parts"
    assert root.get("viewBox") == f"0 0 {W} {H}"


def render():
    parts = build_parts()
    anchors = hotspot_anchors()
    explode, used = check_layout(parts)
    hotspots, min_d, pair = check_hotspots(anchors)
    assert len(parts) == 20 and len({p["node"] for p in parts}) == 16

    svg = write_svg(parts, explode)
    validate_svg(svg, [f"part-{p['gid']}" for p in parts])

    findings = {
        "asset": "illustration.svg",
        "view_box": [W, H],
        "parts": [
            {
                "node_id": p["node"],
                "group_id": f"part-{p['gid']}",
                "explode": {"dx": explode[p["gid"]][0], "dy": explode[p["gid"]][1]},
            }
            for p in parts
        ],
        "hotspots": hotspots,
    }
    return svg, json.dumps(findings, indent=2) + "\n", (parts, used, min_d, pair)


def _label(path):
    try:
        return path.relative_to(ROOT).as_posix()
    except ValueError:
        return path.name


def check(svg, findings_text, svg_path, json_path, bundle_path):
    """Compare the regenerated files with the committed ones. Returns the list of differences."""
    problems = []
    if not svg_path.is_file() or svg_path.read_text(encoding="utf-8") != svg:
        problems.append(f"{_label(svg_path)} differs from the generator")
    if not json_path.is_file() or json_path.read_text(encoding="utf-8") != findings_text:
        problems.append(f"{_label(json_path)} differs from the generator")
    if not bundle_path.is_file():
        problems.append(f"{_label(bundle_path)} is missing")
        return problems
    findings = json.loads(findings_text)
    bundle = json.loads(bundle_path.read_text(encoding="utf-8"))
    block = bundle.get("illustration", {})
    expected_block = {
        "asset": findings["asset"],
        "view_box": findings["view_box"],
        "parts": findings["parts"],
    }
    if block != expected_block:
        problems.append(f"{_label(bundle_path)} illustration block differs")
    # The generator owns the hotspots it lists. The bundle may carry others from the base (bike).
    committed_spots = {n["id"]: n["hotspot"] for n in bundle.get("nodes", []) if "hotspot" in n}
    if any(committed_spots.get(node) != spot for node, spot in findings["hotspots"].items()):
        problems.append(f"{_label(bundle_path)} node hotspots differ")
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--check",
        action="store_true",
        help="regenerate in memory and exit 1 if a committed file differs; write nothing",
    )
    args = parser.parse_args(argv)

    svg, findings_text, (parts, used, min_d, pair) = render()
    if args.check:
        problems = check(svg, findings_text, SVG_OUT, JSON_OUT, BUNDLE_OUT)
        for problem in problems:
            print(f"error: {problem}", file=sys.stderr)
        if problems:
            print("illustration check failed: run python3 scripts/illustrations/xlab_rs7.py")
            return 1
        print(f"illustration check ok: {len(parts)} groups match the committed SVG, JSON, bundle")
        return 0

    SVG_OUT.write_text(svg, encoding="utf-8")
    JSON_OUT.write_text(findings_text, encoding="utf-8")

    print(f"wrote {SVG_OUT.relative_to(ROOT)}")
    print(f"wrote {JSON_OUT.relative_to(ROOT)}")
    print(f"viewBox {W} {H}; {len(parts)} groups; whitelisted overlaps {len(used)}")
    print(f"closest hotspots {pair[0]}/{pair[1]} at {min_d:.1f}%")
    return 0


if __name__ == "__main__":
    sys.exit(main())
