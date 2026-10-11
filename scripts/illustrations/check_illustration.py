"""Check an item's illustration against docs/ILLUSTRATIONS.md, and propose its findings.

Stdlib only. For an item <id> it reads data/products/<id>/illustration.svg, its bundle.json
and research/<id>/findings/illustration.json, and reports each finding as an error or a warning.

Validate (the default): the drawing against the standard (no text, scripts or external
references; colours from the design tokens; the three stroke weights; one part group per bundle
part, named and marked as the standard says); the bundle's parts and view box against the drawing;
the findings file against the bundle; and the geometry, with every part and every exploded part
inside the view box. Exit 1 on any error.

--check also compares the findings file with the proposal, within TOLERANCE, so a drawing that
changed without its findings is caught. An item whose findings come from its own generator is not
compared, because that generator's --check does it (GENERATOR_OWNED).

--write writes the proposal to research/<id>/findings/illustration.json. Then merge_findings.py
copies the parts and hotspots into the bundle.

The proposal: each part moves radially from the centre of the assembled drawing, by the largest
factor (at most MAX_EXPLODE) that keeps every exploded part inside the view box and keeps apart each
pair that is apart at rest, unless the drawing declares the pair with data-allow-overlap. A node's
hotspot is the centre of its parts, pushed apart from the other hotspots to at least MIN_SPACING
per cent.

Usage:
  python3 scripts/illustrations/check_illustration.py <id>
  python3 scripts/illustrations/check_illustration.py --check <id>
  python3 scripts/illustrations/check_illustration.py --check --all
  python3 scripts/illustrations/check_illustration.py --write <id>
"""

from __future__ import annotations

import argparse
import json
import math
import re
import sys
import xml.etree.ElementTree as ET
from collections.abc import Iterator
from pathlib import Path
from typing import Any, NamedTuple

# Run as a file, with or without -I, the script searches its own folder for svg_geometry.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from svg_geometry import Box, centre, element_box, union  # noqa: E402

REPO_ROOT = Path(__file__).resolve().parents[2]
TOKENS = Path("apps/web/src/styles/tokens.css")
# The three stroke weights, in view box units. A stroke wider than HEAVY is a tube or a bar, drawn
# at its real diameter. Any other width is an error.
HAIRLINE, LINE_WEIGHT, HEAVY = 0.6, 1.2, 2.4
WEIGHTS = (HAIRLINE, LINE_WEIGHT, HEAVY)
# A grey that the first item's drawing uses. It is not a token, so it is a warning, and new drawings
# use the muted token instead.
LEGACY_COLOURS = {"#77736b": "not a design token; a new drawing uses the muted token (#67635b)"}
ELEMENTS = frozenset({"g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon"})
SHAPES = frozenset({"path", "rect", "circle", "ellipse", "polyline", "polygon"})
ATTRIBUTES = frozenset(
    {
        "id",
        "data-node-id",
        "data-allow-overlap",
        "viewBox",
        "role",
        "aria-labelledby",
        "aria-label",
        "d",
        "points",
        "x",
        "y",
        "width",
        "height",
        "rx",
        "ry",
        "cx",
        "cy",
        "r",
        "x1",
        "y1",
        "x2",
        "y2",
        "fill",
        "fill-opacity",
        "fill-rule",
        "stroke",
        "stroke-width",
        "stroke-linecap",
        "stroke-linejoin",
        "stroke-miterlimit",
        "stroke-dasharray",
        "stroke-opacity",
        "opacity",
        "transform",
    }
)
FORBIDDEN_ATTRIBUTES = frozenset({"style", "class", "href", "xlink:href", "xml:base"})
OPACITY_ATTRIBUTES = ("fill-opacity", "stroke-opacity", "opacity")
VIEW_BOX_RE = re.compile(r"^\s*([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)\s*$")
COLOUR_RE = re.compile(r"--color-([a-z-]+):\s*(#[0-9a-fA-F]{6})\s*;")
HEX_RE = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$")
GROUP_ID_RE = re.compile(r"^[A-Za-z][A-Za-z0-9_-]*$")
TOLERANCE = 0.5
MAX_EXPLODE = 1.0
MIN_SPACING = 3.0
STAGGER = 60.0
EDGE = 1e-6
# Items whose findings come from their own generator. Their findings are checked by that generator's
# --check.
GENERATOR_OWNED = {"xlab-rs7": "scripts/illustrations/xlab_rs7.py"}


class Finding(NamedTuple):
    severity: str
    code: str
    message: str


class Part(NamedTuple):
    group: str
    node: str
    element: ET.Element
    box: Box | None
    allow: frozenset[str]


def _local(tag: str) -> str:
    return tag.split("}", 1)[-1]


def _error(code: str, message: str) -> Finding:
    return Finding("error", code, message)


def _warning(code: str, message: str) -> Finding:
    return Finding("warning", code, message)


def palette(tokens: Path) -> dict[str, str]:
    """The colour tokens in tokens.css, from hex to name. The palette is that file, not a copy."""
    text = tokens.read_text(encoding="utf-8")
    return {value.lower(): name for name, value in COLOUR_RE.findall(text)}


def _colour_findings(
    value: str, where: str, colours: dict[str, str], legacy: dict[str, int]
) -> list[Finding]:
    if value == "none":
        return []
    if "url(" in value:
        return [
            _error("url_reference", f"{where} refers to {value}; an illustration has no references")
        ]
    if not HEX_RE.match(value):
        return [_error("colour", f"{where} is {value!r}; use a design token from tokens.css")]
    full = value.lower()
    if len(full) == 4:
        full = "#" + "".join(ch * 2 for ch in full[1:])
    if full in LEGACY_COLOURS:
        legacy[full] = legacy.get(full, 0) + 1
        return []
    if full in colours:
        return []
    return [_error("colour", f"{where} is {full}, which is not a colour token in tokens.css")]


def _effective(value: str | None, inherited: str | None) -> str | None:
    return value if value is not None else inherited


def _check_element(
    element: ET.Element,
    where: str,
    colours: dict[str, str],
    legacy: dict[str, int],
    findings: list[Finding],
) -> None:
    for name, value in element.attrib.items():
        if name.startswith("on"):
            findings.append(
                _error("forbidden_attribute", f"{where} has the event attribute {name}")
            )
        elif name in FORBIDDEN_ATTRIBUTES:
            findings.append(
                _error("forbidden_attribute", f"{where} has {name}, which is not allowed")
            )
        elif name not in ATTRIBUTES:
            findings.append(
                _error(
                    "attribute",
                    f"{where} has the attribute {name}, which the standard does not list",
                )
            )
        if "url(" in value or "javascript:" in value:
            findings.append(
                _error("url_reference", f"{where} has {name}={value!r}, an external reference")
            )
        if name in ("fill", "stroke"):
            findings.extend(_colour_findings(value, f"{where} {name}", colours, legacy))
        if name in OPACITY_ATTRIBUTES:
            try:
                number = float(value)
            except ValueError:
                number = -1.0
            if not 0.0 <= number <= 1.0:
                findings.append(
                    _error("opacity", f"{where} {name} is {value!r}; it must be from 0 to 1")
                )


def _walk_standard(
    element: ET.Element,
    where: str,
    colours: dict[str, str],
    legacy: dict[str, int],
    findings: list[Finding],
    fill: str | None,
    stroke: str | None,
    width: str | None,
) -> None:
    """Element checks, then the effective fill, stroke and stroke width each shape is drawn with."""
    tag = _local(element.tag)
    if tag not in ELEMENTS:
        if tag in ("text", "tspan", "textPath"):
            findings.append(_error("text", f"{where} is <{tag}>; an illustration holds no text"))
        else:
            findings.append(
                _error(
                    "forbidden_element", f"{where} is <{tag}>, which the standard does not allow"
                )
            )
        return
    _check_element(element, where, colours, legacy, findings)
    fill = _effective(element.get("fill"), fill)
    stroke = _effective(element.get("stroke"), stroke)
    width = _effective(element.get("stroke-width"), width)
    if tag in SHAPES or tag == "line":
        drawn = stroke not in (None, "none")
        if tag == "line" and not drawn:
            findings.append(
                _error("stroke_missing", f"{where} is a line with no stroke, so it is invisible")
            )
        if tag in SHAPES and fill is None and not drawn:
            findings.append(
                _error(
                    "fill_missing",
                    f"{where} has no fill (black by default) and no stroke; set fill",
                )
            )
        if tag in SHAPES and fill is None and drawn:
            findings.append(
                _error("fill_missing", f'{where} has no fill; set fill="none" for an outline')
            )
        if drawn:
            weight = float(width) if width is not None else 1.0
            if weight <= 0 or (weight not in WEIGHTS and weight <= HEAVY):
                findings.append(
                    _error(
                        "stroke_weight",
                        f"{where} is drawn with stroke-width {weight:g}; the weights are "
                        f"{', '.join(f'{w:g}' for w in WEIGHTS)}, or above {HEAVY:g} for a tube",
                    )
                )
    for child in element:
        _walk_standard(
            child, f"{where}/{_local(child.tag)}", colours, legacy, findings, fill, stroke, width
        )


def _ids(root: ET.Element) -> Iterator[str]:
    for element in root.iter():
        value = element.get("id")
        if value is not None:
            yield value


def standard(
    root: ET.Element, colours: dict[str, str]
) -> tuple[list[Finding], list[Part], tuple[float, float]]:
    """The drawing against the standard: its findings, its parts in order and its view box."""
    findings: list[Finding] = []
    if _local(root.tag) != "svg":
        return [_error("root", "the root element is not <svg>")], [], (0.0, 0.0)
    match = VIEW_BOX_RE.match(root.get("viewBox", ""))
    if match is None:
        return (
            [_error("view_box", 'the root has no viewBox of the form "0 0 width height"')],
            [],
            (0.0, 0.0),
        )
    if float(match.group(1)) != 0 or float(match.group(2)) != 0:
        findings.append(_error("view_box", "the viewBox must start at 0 0"))
    width, height = float(match.group(3)), float(match.group(4))
    if width <= 0 or height <= 0:
        findings.append(_error("view_box", "the viewBox width and height must be positive"))

    legacy: dict[str, int] = {}
    _check_element(root, "the root <svg>", colours, legacy, findings)
    seen: set[str] = set()
    for identifier in _ids(root):
        if identifier in seen:
            findings.append(_error("duplicate_id", f"the id {identifier!r} is used more than once"))
        seen.add(identifier)

    parts: list[Part] = []
    for position, child in enumerate(root):
        where = f"root child {position} <{_local(child.tag)}>"
        if _local(child.tag) in ("title", "desc") and position == 0:
            continue
        if _local(child.tag) != "g":
            findings.append(
                _error("root_child", f"{where} is not a group; every drawn part is a <g>")
            )
            continue
        group_id: str | None = child.get("id")
        if group_id == "ground":
            if child.get("data-node-id") is not None:
                findings.append(_error("group_id", "the ground group carries no data-node-id"))
        elif group_id is None or not group_id.startswith("part-"):
            findings.append(
                _error(
                    "group_id",
                    f'{where} has id {group_id!r}; a top-level group is "ground" or "part-..."',
                )
            )
            continue
        else:
            node = child.get("data-node-id")
            if node is None:
                findings.append(_error("group_id", f"{group_id} has no data-node-id"))
                continue
            if group_id != f"part-{node}" and not group_id.startswith(f"part-{node}-"):
                findings.append(
                    _error(
                        "part_node",
                        f"{group_id} names node {node}; the id must start with part-{node}",
                    )
                )
            allow = frozenset(
                name for name in re.split(r"[\s,]+", child.get("data-allow-overlap", "")) if name
            )
            parts.append(Part(group_id, node, child, None, allow))
        _walk_standard(child, group_id or "ground", colours, legacy, findings, None, None, None)
    for colour, count in sorted(legacy.items()):
        note = LEGACY_COLOURS[colour]
        findings.append(_warning("legacy_colour", f"{colour} is used {count} time(s): {note}"))
    boxed = [p._replace(box=element_box(p.element)) for p in parts]
    return findings, boxed, (width, height)


def coverage(parts: list[Part], bundle: dict[str, Any], size: tuple[float, float]) -> list[Finding]:
    findings: list[Finding] = []
    illustration = bundle.get("illustration", {})
    view_box = illustration.get("view_box")
    if (
        isinstance(view_box, list)
        and len(view_box) == 2
        and (float(view_box[0]), float(view_box[1])) != size
    ):
        findings.append(
            _error(
                "view_box_mismatch",
                f"the bundle's view_box {view_box} is not the drawing's viewBox",
            )
        )
    drawn = {part.group: part for part in parts}
    bundled: set[str] = set()
    for index, entry in enumerate(illustration.get("parts", [])):
        group, node = entry.get("group_id"), entry.get("node_id")
        bundled.add(str(group))
        part = drawn.get(str(group))
        if part is None:
            findings.append(
                _error(
                    "bundle_part_missing",
                    f"bundle part {index} ({group}) has no group in the drawing",
                )
            )
        elif part.node != node:
            findings.append(
                _error(
                    "part_node_mismatch",
                    f"group {group} is node {part.node}; the bundle says {node}",
                )
            )
    for part in parts:
        if part.group not in bundled:
            findings.append(
                _error(
                    "drawn_part_not_in_bundle", f"group {part.group} is not a part in the bundle"
                )
            )
    return findings


def findings_match(bundle: dict[str, Any], findings: dict[str, Any]) -> list[Finding]:
    """The findings file against the bundle it was merged into. A mismatch means a stale merge."""
    found: list[Finding] = []
    block = bundle.get("illustration", {})
    if findings.get("asset") != block.get("asset"):
        found.append(
            _error(
                "findings_mismatch",
                "the findings' asset differs from the bundle's illustration.asset",
            )
        )
    if findings.get("view_box") != block.get("view_box"):
        found.append(
            _error("findings_mismatch", "the findings' view_box differs from the bundle's")
        )
    if findings.get("parts") != block.get("parts"):
        found.append(
            _error(
                "findings_mismatch",
                "the findings' parts differ from the bundle's illustration.parts",
            )
        )
    nodes = {node["id"]: node for node in bundle.get("nodes", [])}
    spots = findings.get("hotspots", {})
    for node_id, spot in spots.items():
        if node_id not in nodes:
            found.append(
                _error(
                    "findings_mismatch", f"a hotspot names node {node_id}, which the bundle lacks"
                )
            )
        elif nodes[node_id].get("hotspot") != spot:
            found.append(
                _error("findings_mismatch", f"the hotspot of {node_id} differs from the bundle's")
            )
    drawn = {part["node_id"] for part in block.get("parts", [])}
    for node_id in sorted(drawn):
        if node_id not in spots:
            found.append(
                _error(
                    "findings_mismatch", f"node {node_id} has a part but no hotspot in the findings"
                )
            )
    unknown = sorted(set(findings) - {"asset", "view_box", "parts", "hotspots"})
    for key in unknown:
        found.append(
            _warning(
                "findings_key", f"the findings file has the key {key!r}, which the merge ignores"
            )
        )
    return found


def _inside(box: Box, width: float, height: float) -> bool:
    return (
        box[0] >= -EDGE and box[1] >= -EDGE and box[2] <= width + EDGE and box[3] <= height + EDGE
    )


def _overlaps(a: Box, b: Box) -> bool:
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


def _moved(box: Box, dx: float, dy: float) -> Box:
    return (box[0] + dx, box[1] + dy, box[2] + dx, box[3] + dy)


def geometry(
    parts: list[Part], explode: dict[str, tuple[float, float]], size: tuple[float, float]
) -> list[Finding]:
    """Parts inside the view box, at rest and exploded. Undeclared overlaps when exploded warn."""
    width, height = size
    findings: list[Finding] = []
    boxed = [part for part in parts if part.box is not None]
    for part in parts:
        if part.box is None:
            findings.append(_error("empty_part", f"group {part.group} has no geometry"))
    for part in boxed:
        assert part.box is not None
        if not _inside(part.box, width, height):
            findings.append(
                _error("outside_view_box", f"group {part.group} lies outside the view box at rest")
            )
        dx, dy = explode.get(part.group, (0.0, 0.0))
        if not _inside(_moved(part.box, dx, dy), width, height):
            findings.append(
                _error("exploded_outside", f"group {part.group} leaves the view box when exploded")
            )
    for i, a in enumerate(boxed):
        for b in boxed[i + 1 :]:
            assert a.box is not None and b.box is not None
            if _overlaps(a.box, b.box):
                continue
            if b.group in a.allow or a.group in b.allow:
                continue
            ax, ay = explode.get(a.group, (0.0, 0.0))
            bx, by = explode.get(b.group, (0.0, 0.0))
            if _overlaps(_moved(a.box, ax, ay), _moved(b.box, bx, by)):
                findings.append(
                    _warning(
                        "exploded_overlap",
                        f"{a.group} and {b.group} overlap when exploded; declare the pair "
                        "with data-allow-overlap",
                    )
                )
    return findings


def _explode_offsets(parts: list[Part], factor: float) -> dict[str, tuple[float, float]]:
    """Each part's radial offset at this factor. Parts that share a centre are staggered along their
    common direction, so concentric parts such as a rim and its tyre separate as well."""
    boxed = [part for part in parts if part.box is not None]
    centre_point = centre(union(p.box for p in boxed if p.box is not None) or (0.0, 0.0, 0.0, 0.0))
    clusters: dict[tuple[int, int], list[Part]] = {}
    for part in boxed:
        assert part.box is not None
        cx, cy = centre(part.box)
        clusters.setdefault((round(cx * 2), round(cy * 2)), []).append(part)
    offsets: dict[str, tuple[float, float]] = {}
    for members in clusters.values():
        for index, part in enumerate(members):
            assert part.box is not None
            cx, cy = centre(part.box)
            vx, vy = cx - centre_point[0], cy - centre_point[1]
            length = math.hypot(vx, vy)
            ux, uy = (vx / length, vy / length) if length > EDGE else (1.0, 0.0)
            stagger = (
                (index - (len(members) - 1) / 2) * STAGGER * factor if len(members) > 1 else 0.0
            )
            offsets[part.group] = (
                round(vx * factor + ux * stagger, 1) + 0.0,
                round(vy * factor + uy * stagger, 1) + 0.0,
            )
    return offsets


def _feasible(
    parts: list[Part], offsets: dict[str, tuple[float, float]], size: tuple[float, float]
) -> bool:
    boxed = [part for part in parts if part.box is not None]
    for part in boxed:
        assert part.box is not None
        dx, dy = offsets.get(part.group, (0.0, 0.0))
        if not _inside(_moved(part.box, dx, dy), *size):
            return False
    for i, a in enumerate(boxed):
        for b in boxed[i + 1 :]:
            assert a.box is not None and b.box is not None
            if _overlaps(a.box, b.box) or b.group in a.allow or a.group in b.allow:
                continue
            ax, ay = offsets.get(a.group, (0.0, 0.0))
            bx, by = offsets.get(b.group, (0.0, 0.0))
            if _overlaps(_moved(a.box, ax, ay), _moved(b.box, bx, by)):
                return False
    return True


def propose_explode(parts: list[Part], size: tuple[float, float]) -> dict[str, tuple[float, float]]:
    """The largest radial explode, up to MAX_EXPLODE, that stays feasible. Zero always is."""
    best = 0.0
    if _feasible(parts, _explode_offsets(parts, MAX_EXPLODE), size):
        best = MAX_EXPLODE
    else:
        low, high = 0.0, MAX_EXPLODE
        for _ in range(40):
            mid = (low + high) / 2
            if _feasible(parts, _explode_offsets(parts, mid), size):
                low = mid
            else:
                high = mid
        best = low
    offsets = _explode_offsets(parts, best)
    while not _feasible(parts, offsets, size) and best > 0:
        best = round(best * 0.99, 6)
        offsets = _explode_offsets(parts, best)
    return offsets


def propose_hotspots(
    parts: list[Part], size: tuple[float, float]
) -> dict[str, tuple[float, float]]:
    """Each node's hotspot, in per cent of the view box, pushed apart to at least MIN_SPACING."""
    width, height = size
    largest: dict[str, Box] = {}
    for part in parts:
        if part.box is None:
            continue
        box = part.box
        best = largest.get(part.node)
        if best is None or (box[2] - box[0]) * (box[3] - box[1]) > (best[2] - best[0]) * (
            best[3] - best[1]
        ):
            largest[part.node] = box
    spots: dict[str, list[float]] = {}
    for node in sorted(largest):
        cx, cy = centre(largest[node])
        spots[node] = [cx / width * 100, cy / height * 100]
    names = sorted(spots)
    for _ in range(1000):
        moved = False
        for i, a in enumerate(names):
            for b in names[i + 1 :]:
                dx = spots[b][0] - spots[a][0]
                dy = spots[b][1] - spots[a][1]
                distance = math.hypot(dx, dy)
                if distance >= MIN_SPACING:
                    continue
                if distance == 0:
                    dx, dy, distance = 1.0, 0.0, 1.0
                push = (MIN_SPACING - distance) / 2 + EDGE
                ux, uy = dx / distance, dy / distance
                spots[a] = [
                    min(100.0, max(0.0, spots[a][0] - push * ux)),
                    min(100.0, max(0.0, spots[a][1] - push * uy)),
                ]
                spots[b] = [
                    min(100.0, max(0.0, spots[b][0] + push * ux)),
                    min(100.0, max(0.0, spots[b][1] + push * uy)),
                ]
                moved = True
        if not moved:
            break
    return {name: (round(x, 1) + 0.0, round(y, 1) + 0.0) for name, (x, y) in spots.items()}


def proposal(parts: list[Part], size: tuple[float, float], asset: str) -> dict[str, Any]:
    offsets = propose_explode(parts, size)
    spots = propose_hotspots(parts, size)
    return {
        "asset": asset,
        "view_box": [round(size[0], 6) + 0.0, round(size[1], 6) + 0.0],
        "parts": [
            {
                "node_id": part.node,
                "group_id": part.group,
                "explode": {
                    "dx": offsets.get(part.group, (0.0, 0.0))[0],
                    "dy": offsets.get(part.group, (0.0, 0.0))[1],
                },
            }
            for part in parts
            if part.box is not None
        ],
        "hotspots": {node: {"x": x, "y": y} for node, (x, y) in sorted(spots.items())},
    }


def compare(proposed: dict[str, Any], committed: dict[str, Any]) -> list[Finding]:
    """The committed findings against the proposal, within TOLERANCE on every number."""
    found: list[Finding] = []
    if (
        committed.get("asset") != proposed["asset"]
        or committed.get("view_box") != proposed["view_box"]
    ):
        found.append(_error("proposal_mismatch", "the asset or view_box differs from the drawing"))
    want = {part["group_id"]: part for part in proposed["parts"]}
    have = {part.get("group_id"): part for part in committed.get("parts", [])}
    for group in sorted(set(want) | set(have), key=str):
        if group not in have or group not in want:
            found.append(
                _error(
                    "proposal_mismatch",
                    f"group {group} is in the drawing or the findings, not both",
                )
            )
            continue
        a, b = want[group], have[group]
        if a["node_id"] != b.get("node_id"):
            found.append(
                _error(
                    "proposal_mismatch",
                    f"group {group} is node {b.get('node_id')}, the drawing says {a['node_id']}",
                )
            )
        for axis in ("dx", "dy"):
            if abs(float(b["explode"][axis]) - float(a["explode"][axis])) > TOLERANCE:
                found.append(
                    _error(
                        "proposal_mismatch",
                        f"group {group} explode {axis} is {b['explode'][axis]}; "
                        f"the drawing gives {a['explode'][axis]}",
                    )
                )
    spots_want, spots_have = proposed["hotspots"], committed.get("hotspots", {})
    for node in sorted(set(spots_want) | set(spots_have)):
        if node not in spots_want or node not in spots_have:
            found.append(
                _error(
                    "proposal_mismatch",
                    f"hotspot {node} is in the drawing or the findings, not both",
                )
            )
            continue
        for axis in ("x", "y"):
            if abs(float(spots_have[node][axis]) - float(spots_want[node][axis])) > TOLERANCE:
                found.append(
                    _error("proposal_mismatch", f"hotspot {node} {axis} differs from the drawing")
                )
    return found


def _paths(root: Path, item: str) -> tuple[Path, Path, Path]:
    return (
        root / "data" / "products" / item / "illustration.svg",
        root / "data" / "products" / item / "bundle.json",
        root / "research" / item / "findings" / "illustration.json",
    )


def _read_json(path: Path) -> dict[str, Any]:
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError(f"{path} is not a JSON object")
    return data


def run(root: Path, item: str, mode: str) -> list[Finding]:
    """Check one item in the mode named: validate, check or write. Returns every finding.

    --write needs only a drawing that meets the standard, so it works before the item is merged.
    Validation and the check need the bundle as well."""
    svg_path, bundle_path, findings_path = _paths(root, item)
    if not svg_path.is_file():
        return [
            _error(
                "missing",
                f"{svg_path} is missing. Copy the drawing there (a new item's scaffold holds the "
                f"template at data/products/{item}/illustration.svg), then run --write {item}",
            )
        ]
    tokens = root / TOKENS
    if not tokens.is_file():
        return [_error("missing", f"{tokens} is missing, so the palette cannot be read")]
    try:
        root_el = ET.parse(svg_path).getroot()
    except ET.ParseError as exc:
        return [_error("unreadable", f"cannot parse {svg_path}: {exc}")]
    found, parts, size = standard(root_el, palette(tokens))

    if mode == "write":
        if any(f.severity == "error" for f in found):
            return found
        asset = "illustration.svg"
        if bundle_path.is_file():
            asset = str(_read_json(bundle_path).get("illustration", {}).get("asset", asset))
        write_findings(findings_path, proposal(parts, size, asset))
        return found + [Finding("note", "written", f"wrote {findings_path}")]

    if not bundle_path.is_file():
        return found + [
            _error(
                "missing",
                f"{bundle_path} is missing: --check compares the drawing with the merged bundle. "
                f"Run python3 -I scripts/merge_findings.py --product {item}, then --check again",
            )
        ]
    try:
        bundle = _read_json(bundle_path)
    except (ValueError, OSError) as exc:
        return found + [_error("unreadable", f"cannot read {bundle_path}: {exc}")]
    found += coverage(parts, bundle, size)
    asset = str(bundle.get("illustration", {}).get("asset", "illustration.svg"))
    explode: dict[str, tuple[float, float]] = {}
    for entry in bundle.get("illustration", {}).get("parts", []):
        if isinstance(entry, dict) and isinstance(entry.get("explode"), dict):
            explode[str(entry.get("group_id"))] = (
                float(entry["explode"].get("dx", 0)),
                float(entry["explode"].get("dy", 0)),
            )
    found += geometry(parts, explode, size)

    if not findings_path.is_file():
        return found + [
            _error(
                "missing",
                f"{findings_path} is missing. Run "
                "python3 scripts/illustrations/check_illustration.py "
                f"--write {item}, then python3 -I scripts/merge_findings.py --product {item}",
            )
        ]
    try:
        committed = _read_json(findings_path)
    except (ValueError, OSError) as exc:
        return found + [_error("unreadable", f"cannot read {findings_path}: {exc}")]
    found += findings_match(bundle, committed)
    if mode == "check":
        if item in GENERATOR_OWNED:
            found.append(
                Finding(
                    "note",
                    "generator",
                    f"findings come from {GENERATOR_OWNED[item]}, whose --check compares them",
                )
            )
        else:
            found += compare(proposal(parts, size, asset), committed)
    return found


def write_findings(path: Path, document: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(document, indent=2) + "\n", encoding="utf-8")


def items(root: Path) -> list[str]:
    return sorted(path.parent.name for path in (root / "data" / "products").glob("*/bundle.json"))


def report(item: str, found: list[Finding]) -> int:
    errors = [f for f in found if f.severity == "error"]
    warnings = [f for f in found if f.severity == "warning"]
    for finding in found:
        stream = sys.stderr if finding.severity == "error" else sys.stdout
        print(f"{finding.severity}: {item}: {finding.code}: {finding.message}", file=stream)
    status = "ok" if not errors else "FAILED"
    print(f"illustration {item}: {status} ({len(errors)} error(s), {len(warnings)} warning(s))")
    return 1 if errors else 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0] if __doc__ else "")
    group = parser.add_mutually_exclusive_group()
    group.add_argument(
        "--check", action="store_true", help="also compare the findings with the proposal"
    )
    group.add_argument(
        "--write", action="store_true", help="write the proposal to the findings file"
    )
    parser.add_argument("--all", action="store_true", help="every item in data/products/")
    parser.add_argument("item", nargs="?", help="the item's id, as in its address")
    parser.add_argument("--root", type=Path, default=REPO_ROOT, help=argparse.SUPPRESS)
    args = parser.parse_args(argv)
    root = args.root.resolve()
    if args.write and (args.all or not args.item):
        parser.error("--write takes one item id")
    if not args.all and not args.item:
        parser.error("name an item id, or pass --all")
    mode = "write" if args.write else "check" if args.check else "validate"
    targets = items(root) if args.all else [args.item]
    status = 0
    for item in targets:
        status |= report(item, run(root, item, mode))
    return status


if __name__ == "__main__":
    sys.exit(main())
