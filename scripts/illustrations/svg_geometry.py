"""Bounding boxes of SVG elements, from their own geometry. Stdlib only.

A box is (x0, y0, x1, y1) in the user units of the drawing, so the root of a drawing gives boxes in
its viewBox units. The box is the geometry only: strokes are not added, so it is the centre line of
a stroke. Every value is exact up to floating point, except an arc. An arc is split into cubic
Bezier curves of at most a quarter turn, and that approximation is within 0.03 per cent of the
radius.

Supported: path (M L H V C S Q T A Z, absolute and relative, with implicit repeats and compact
numbers), rect, circle, ellipse, line, polyline, polygon, and transform lists of translate, scale,
rotate, matrix, skewX and skewY on any element. Other elements have no geometry and give None.
"""

from __future__ import annotations

import math
import re
from collections.abc import Iterable, Sequence
from typing import Final
from xml.etree.ElementTree import Element

Box = tuple[float, float, float, float]
# a b c d e f, as in SVG matrix(a b c d e f): x' = a*x + c*y + e, y' = b*x + d*y + f
Matrix = tuple[float, float, float, float, float, float]
Point = tuple[float, float]
Segment = tuple[Point, Point] | tuple[Point, Point, Point, Point]

IDENTITY: Final[Matrix] = (1.0, 0.0, 0.0, 1.0, 0.0, 0.0)
SVG_NS: Final = "{http://www.w3.org/2000/svg}"
NUMBER_RE: Final = re.compile(r"[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?")
SEPARATOR_RE: Final = re.compile(r"[\s,]*")
COMMANDS: Final = frozenset("MmLlHhVvCcSsQqTtAaZz")
ARG_COUNTS: Final = {"M": 2, "L": 2, "H": 1, "V": 1, "C": 6, "S": 4, "Q": 4, "T": 2, "A": 7, "Z": 0}
TRANSFORM_RE: Final = re.compile(r"\s*([A-Za-z]+)\s*\(([^)]*)\)\s*,?")


class GeometryError(ValueError):
    """The geometry of an element cannot be read. The message says which element and why."""


def mul(first: Matrix, second: Matrix) -> Matrix:
    """The product first x second: apply `second` to a point, then `first`."""
    a1, b1, c1, d1, e1, f1 = first
    a2, b2, c2, d2, e2, f2 = second
    return (
        a1 * a2 + c1 * b2,
        b1 * a2 + d1 * b2,
        a1 * c2 + c1 * d2,
        b1 * c2 + d1 * d2,
        a1 * e2 + c1 * f2 + e1,
        b1 * e2 + d1 * f2 + f1,
    )


def apply(matrix: Matrix, x: float, y: float) -> Point:
    a, b, c, d, e, f = matrix
    return (a * x + c * y + e, b * x + d * y + f)


def _numbers(text: str, where: str) -> list[float]:
    values: list[float] = []
    pos = 0
    text = text.strip()
    while pos < len(text):
        match = SEPARATOR_RE.match(text, pos)
        pos = match.end() if match else pos
        if pos >= len(text):
            break
        number = NUMBER_RE.match(text, pos)
        if number is None:
            raise GeometryError(f"{where}: {text[pos : pos + 12]!r} is not a number")
        values.append(float(number.group()))
        pos = number.end()
    return values


def parse_transform(text: str | None, where: str = "transform") -> Matrix:
    """The matrix of a transform attribute. Functions apply left to right, as the SVG spec says."""
    if text is None or not text.strip():
        return IDENTITY
    matrix = IDENTITY
    pos = 0
    stripped = text.strip()
    while pos < len(stripped):
        match = TRANSFORM_RE.match(stripped, pos)
        if match is None or match.end() == pos:
            raise GeometryError(f"{where}: cannot read {stripped[pos : pos + 20]!r}")
        pos = match.end()
        name, args = match.group(1), _numbers(match.group(2), where)
        matrix = mul(matrix, _function(name, args, where))
    return matrix


def _function(name: str, args: list[float], where: str) -> Matrix:
    def need(counts: Iterable[int]) -> None:
        if len(args) not in set(counts):
            raise GeometryError(
                f"{where}: {name}() takes {sorted(set(counts))} numbers, not {len(args)}"
            )

    if name == "translate":
        need((1, 2))
        return (1.0, 0.0, 0.0, 1.0, args[0], args[1] if len(args) == 2 else 0.0)
    if name == "scale":
        need((1, 2))
        sy = args[1] if len(args) == 2 else args[0]
        return (args[0], 0.0, 0.0, sy, 0.0, 0.0)
    if name == "rotate":
        need((1, 3))
        angle = math.radians(args[0])
        cos, sin = math.cos(angle), math.sin(angle)
        rotation = (cos, sin, -sin, cos, 0.0, 0.0)
        if len(args) == 1:
            return rotation
        cx, cy = args[1], args[2]
        return mul(mul((1.0, 0.0, 0.0, 1.0, cx, cy), rotation), (1.0, 0.0, 0.0, 1.0, -cx, -cy))
    if name == "matrix":
        need((6,))
        return (args[0], args[1], args[2], args[3], args[4], args[5])
    if name == "skewX":
        need((1,))
        return (1.0, 0.0, math.tan(math.radians(args[0])), 1.0, 0.0, 0.0)
    if name == "skewY":
        need((1,))
        return (1.0, math.tan(math.radians(args[0])), 0.0, 1.0, 0.0, 0.0)
    raise GeometryError(f"{where}: transform function {name}() is not supported")


def _cubic_extent(p0: float, p1: float, p2: float, p3: float) -> tuple[float, float]:
    """The lowest and highest value of a one-dimensional cubic Bezier between its end points."""
    values = [p0, p3]
    a = (p1 - p0) - 2 * (p2 - p1) + (p3 - p2)
    b = -2 * (p1 - p0) + 2 * (p2 - p1)
    c = p1 - p0
    roots: list[float] = []
    if abs(a) < 1e-12:
        if abs(b) > 1e-12:
            roots.append(-c / b)
    else:
        disc = b * b - 4 * a * c
        if disc >= 0:
            root = math.sqrt(disc)
            roots.extend([(-b + root) / (2 * a), (-b - root) / (2 * a)])
    for t in roots:
        if 0.0 < t < 1.0:
            u = 1.0 - t
            values.append(u**3 * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t**3 * p3)
    return min(values), max(values)


def _cubic_box(p0: Point, p1: Point, p2: Point, p3: Point) -> Box:
    x0, x1 = _cubic_extent(p0[0], p1[0], p2[0], p3[0])
    y0, y1 = _cubic_extent(p0[1], p1[1], p2[1], p3[1])
    return (x0, y0, x1, y1)


def _points_box(points: Sequence[Point]) -> Box:
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    return (min(xs), min(ys), max(xs), max(ys))


def _arc_to_cubics(
    start: Point,
    rx: float,
    ry: float,
    angle_deg: float,
    large: bool,
    sweep: bool,
    end: Point,
) -> list[Segment]:
    """An SVG elliptical arc as cubic Bezier segments (SVG implementation notes F.6.5 and F.6.6)."""
    (x1, y1), (x2, y2) = start, end
    if (x1, y1) == (x2, y2):
        return []
    rx, ry = abs(rx), abs(ry)
    if rx == 0 or ry == 0:
        return [(start, end)]
    phi = math.radians(angle_deg)
    cos_phi, sin_phi = math.cos(phi), math.sin(phi)
    dx, dy = (x1 - x2) / 2, (y1 - y2) / 2
    x1p = cos_phi * dx + sin_phi * dy
    y1p = -sin_phi * dx + cos_phi * dy
    lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry)
    if lam > 1:
        rx *= math.sqrt(lam)
        ry *= math.sqrt(lam)
    numerator = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p
    denominator = rx * rx * y1p * y1p + ry * ry * x1p * x1p
    coefficient = math.sqrt(max(0.0, numerator / denominator)) if denominator else 0.0
    if large == sweep:
        coefficient = -coefficient
    cxp = coefficient * rx * y1p / ry
    cyp = -coefficient * ry * x1p / rx
    cx = cos_phi * cxp - sin_phi * cyp + (x1 + x2) / 2
    cy = sin_phi * cxp + cos_phi * cyp + (y1 + y2) / 2

    def angle(ux: float, uy: float, vx: float, vy: float) -> float:
        return math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)

    ux, uy = (x1p - cxp) / rx, (y1p - cyp) / ry
    vx, vy = (-x1p - cxp) / rx, (-y1p - cyp) / ry
    theta1 = angle(1.0, 0.0, ux, uy)
    delta = angle(ux, uy, vx, vy)
    if not sweep and delta > 0:
        delta -= 2 * math.pi
    elif sweep and delta < 0:
        delta += 2 * math.pi

    pieces = max(1, math.ceil(abs(delta) / (math.pi / 2) - 1e-9))
    step = delta / pieces
    k = 4.0 / 3.0 * math.tan(step / 4)

    def point(t: float) -> Point:
        return (
            cx + rx * cos_phi * math.cos(t) - ry * sin_phi * math.sin(t),
            cy + rx * sin_phi * math.cos(t) + ry * cos_phi * math.sin(t),
        )

    def tangent(t: float) -> Point:
        return (
            -rx * cos_phi * math.sin(t) - ry * sin_phi * math.cos(t),
            -rx * sin_phi * math.sin(t) + ry * cos_phi * math.cos(t),
        )

    segments: list[Segment] = []
    current = start
    for index in range(pieces):
        t1 = theta1 + index * step
        t2 = t1 + step
        p0 = current if index == 0 else point(t1)
        p3 = end if index == pieces - 1 else point(t2)
        d1, d2 = tangent(t1), tangent(t2)
        c1 = (p0[0] + k * d1[0], p0[1] + k * d1[1])
        c2 = (p3[0] - k * d2[0], p3[1] - k * d2[1])
        segments.append((p0, c1, c2, p3))
        current = p3
    return segments


def parse_path(d: str, where: str = "path") -> list[Segment]:
    """The path as absolute line and cubic segments, with arcs and quadratics converted."""
    segments: list[Segment] = []
    pos = 0
    command: str | None = None
    current: Point = (0.0, 0.0)
    start: Point = (0.0, 0.0)
    last_type = ""
    last_control: Point = (0.0, 0.0)
    n = len(d)
    while True:
        pos = SEPARATOR_RE.match(d, pos).end()  # type: ignore[union-attr]
        if pos >= n:
            break
        char = d[pos]
        if char.isalpha():
            if char not in COMMANDS:
                raise GeometryError(f"{where}: unknown command {char!r} at {pos}")
            if command is None and char not in "Mm":
                raise GeometryError(f"{where}: the path must start with a moveto, not {char!r}")
            command = char
            pos += 1
            if command in "Zz":
                if current != start:
                    segments.append((current, start))
                current = start
                last_type = "Z"
                continue
        else:
            if command is None:
                raise GeometryError(f"{where}: the path must start with a moveto")
            if command in "Zz":
                raise GeometryError(f"{where}: a number follows z at {pos}")
            if command == "M":
                command = "L"
            elif command == "m":
                command = "l"
        upper = command.upper()
        count = ARG_COUNTS[upper]
        args: list[float] = []
        for index in range(count):
            pos = SEPARATOR_RE.match(d, pos).end()  # type: ignore[union-attr]
            if upper == "A" and index in (3, 4):
                if pos >= n or d[pos] not in "01":
                    raise GeometryError(f"{where}: an arc flag must be 0 or 1 at {pos}")
                args.append(float(d[pos]))
                pos += 1
                continue
            number = NUMBER_RE.match(d, pos)
            if number is None:
                raise GeometryError(f"{where}: {command} needs {count} numbers at {pos}")
            args.append(float(number.group()))
            pos = number.end()
        relative = command.islower()
        ox, oy = current if relative else (0.0, 0.0)

        if upper == "M":
            current = (args[0] + ox, args[1] + oy)
            start = current
            last_type = "M"
            continue
        if upper == "L":
            end = (args[0] + ox, args[1] + oy)
            segments.append((current, end))
            current = end
            last_type = "L"
        elif upper == "H":
            end = (args[0] + (current[0] - 0.0 if relative else 0.0), current[1])
            segments.append((current, end))
            current = end
            last_type = "L"
        elif upper == "V":
            end = (current[0], args[0] + (current[1] - 0.0 if relative else 0.0))
            segments.append((current, end))
            current = end
            last_type = "L"
        elif upper == "C":
            c1 = (args[0] + ox, args[1] + oy)
            c2 = (args[2] + ox, args[3] + oy)
            end = (args[4] + ox, args[5] + oy)
            segments.append((current, c1, c2, end))
            current, last_control, last_type = end, c2, "C"
        elif upper == "S":
            if last_type in ("C", "S"):
                c1 = (2 * current[0] - last_control[0], 2 * current[1] - last_control[1])
            else:
                c1 = current
            c2 = (args[0] + ox, args[1] + oy)
            end = (args[2] + ox, args[3] + oy)
            segments.append((current, c1, c2, end))
            current, last_control, last_type = end, c2, "S"
        elif upper in ("Q", "T"):
            if upper == "Q":
                q = (args[0] + ox, args[1] + oy)
                end = (args[2] + ox, args[3] + oy)
            else:
                if last_type in ("Q", "T"):
                    q = (2 * current[0] - last_control[0], 2 * current[1] - last_control[1])
                else:
                    q = current
                end = (args[0] + ox, args[1] + oy)
            c1 = (
                current[0] + 2 / 3 * (q[0] - current[0]),
                current[1] + 2 / 3 * (q[1] - current[1]),
            )
            c2 = (end[0] + 2 / 3 * (q[0] - end[0]), end[1] + 2 / 3 * (q[1] - end[1]))
            segments.append((current, c1, c2, end))
            current, last_control, last_type = end, q, upper
        elif upper == "A":
            end = (args[5] + ox, args[6] + oy)
            segments.extend(
                _arc_to_cubics(current, args[0], args[1], args[2], args[3] == 1, args[4] == 1, end)
            )
            current = end
            last_type = "A"
        else:  # pragma: no cover - ARG_COUNTS covers every command letter
            raise GeometryError(f"{where}: unsupported command {command}")
    return segments


def _transform_segment(segment: Segment, matrix: Matrix) -> Segment:
    if len(segment) == 2:
        return (apply(matrix, *segment[0]), apply(matrix, *segment[1]))
    return tuple(apply(matrix, *point) for point in segment)  # type: ignore[return-value]


def path_box(d: str, matrix: Matrix = IDENTITY, where: str = "path") -> Box | None:
    segments = [_transform_segment(s, matrix) for s in parse_path(d, where)]
    if not segments:
        return None
    boxes: list[Box] = []
    for segment in segments:
        if len(segment) == 2:
            boxes.append(_points_box(segment))
        else:
            boxes.append(_cubic_box(*segment))
    return union(boxes)


def _numbers_attr(element: Element, name: str, default: float = 0.0) -> float:
    raw = element.get(name)
    if raw is None:
        return default
    values = _numbers(raw, f"{element.tag}@{name}")
    if len(values) != 1:
        raise GeometryError(f"{element.tag}@{name} must be one number, not {raw!r}")
    return values[0]


def _points(element: Element) -> list[Point]:
    values = _numbers(element.get("points", ""), f"{element.tag}@points")
    if len(values) % 2:
        raise GeometryError(f"{element.tag}@points has an odd number of values")
    return [(values[i], values[i + 1]) for i in range(0, len(values), 2)]


def shape_box(element: Element, matrix: Matrix) -> Box | None:
    """The box of one shape under the matrix, which already includes the element's own transform."""
    tag = _local(element.tag)
    if tag == "rect":
        x = _numbers_attr(element, "x")
        y = _numbers_attr(element, "y")
        width = _numbers_attr(element, "width")
        height = _numbers_attr(element, "height")
        if width <= 0 or height <= 0:
            return None
        corners = [(x, y), (x + width, y), (x + width, y + height), (x, y + height)]
        return _points_box([apply(matrix, *corner) for corner in corners])
    if tag in ("circle", "ellipse"):
        cx = _numbers_attr(element, "cx")
        cy = _numbers_attr(element, "cy")
        if tag == "circle":
            rx = ry = _numbers_attr(element, "r")
        else:
            rx = _numbers_attr(element, "rx")
            ry = _numbers_attr(element, "ry")
        if rx <= 0 or ry <= 0:
            return None
        a, b, c, d = matrix[:4]
        centre_x, centre_y = apply(matrix, cx, cy)
        half_x = math.hypot(a * rx, c * ry)
        half_y = math.hypot(b * rx, d * ry)
        return (centre_x - half_x, centre_y - half_y, centre_x + half_x, centre_y + half_y)
    if tag == "line":
        ends = [
            (_numbers_attr(element, "x1"), _numbers_attr(element, "y1")),
            (_numbers_attr(element, "x2"), _numbers_attr(element, "y2")),
        ]
        return _points_box([apply(matrix, *end) for end in ends])
    if tag in ("polyline", "polygon"):
        points = _points(element)
        if not points:
            return None
        return _points_box([apply(matrix, *point) for point in points])
    if tag == "path":
        return path_box(element.get("d", ""), matrix, where="path")
    return None


def element_box(element: Element, parent: Matrix = IDENTITY) -> Box | None:
    """The box of an element and everything in it, under its parent's transform. None when empty."""
    matrix = mul(parent, parse_transform(element.get("transform"), _local(element.tag)))
    tag = _local(element.tag)
    if tag in ("g", "svg"):
        return union([box for child in element if (box := element_box(child, matrix)) is not None])
    return shape_box(element, matrix)


def union(boxes: Iterable[Box]) -> Box | None:
    items = list(boxes)
    if not items:
        return None
    return (
        min(b[0] for b in items),
        min(b[1] for b in items),
        max(b[2] for b in items),
        max(b[3] for b in items),
    )


def centre(box: Box) -> Point:
    return ((box[0] + box[2]) / 2, (box[1] + box[3]) / 2)


def _local(tag: str) -> str:
    return tag.split("}", 1)[-1]
