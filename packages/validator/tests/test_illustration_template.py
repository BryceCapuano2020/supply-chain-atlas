# ruff: noqa: E501  (the mutation tests hold SVG fixtures, which are long on purpose)
"""The illustration standard: the geometry module, the generic checker, the template and item 001.

The checker and the geometry module live in scripts/illustrations/ and are loaded by path. Each mutation test
copies the template into a temporary repository, changes one thing, and checks that the checker names the
problem with a code and a message a person can act on. The last tests run the checker on the committed item 001
and compare its boxes with the generator's.
"""

from __future__ import annotations

import importlib.util
import json
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from types import ModuleType
from typing import Any

import pytest

REPO = Path(__file__).resolve().parents[3]
ILLUSTRATIONS = REPO / "scripts" / "illustrations"
if str(ILLUSTRATIONS) not in sys.path:
    sys.path.insert(0, str(ILLUSTRATIONS))


def _load(name: str) -> ModuleType:
    spec = importlib.util.spec_from_file_location(
        f"illustrations_{name}", ILLUSTRATIONS / f"{name}.py"
    )
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


geometry = _load("svg_geometry")
checker = _load("check_illustration")
TEMPLATE = (ILLUSTRATIONS / "template.svg").read_text(encoding="utf-8")
TOKENS = (REPO / "apps" / "web" / "src" / "styles" / "tokens.css").read_text(encoding="utf-8")
ITEM = "demo"
SVG_NS = 'xmlns="http://www.w3.org/2000/svg"'


def element(xml: str) -> ET.Element:
    return ET.fromstring(xml)


def box_of(xml: str, parent: Any = geometry.IDENTITY) -> Any:
    return geometry.element_box(element(xml), parent)


def assert_box(
    actual: Any, expected: tuple[float, float, float, float], tolerance: float = 1e-6
) -> None:
    assert actual is not None, "no box"
    for got, want in zip(actual, expected, strict=True):
        assert abs(got - want) <= tolerance, f"{actual} != {expected}"


# ---- the geometry module ------------------------------------------------------------------------

KNOWN_BOXES = [
    ("rect", f'<rect {SVG_NS} x="10" y="20" width="30" height="40"/>', (10, 20, 40, 60)),
    ("circle", f'<circle {SVG_NS} cx="0" cy="0" r="5"/>', (-5, -5, 5, 5)),
    ("ellipse", f'<ellipse {SVG_NS} cx="0" cy="0" rx="3" ry="4"/>', (-3, -4, 3, 4)),
    ("ellipse rotated 90", f'<ellipse {SVG_NS} cx="0" cy="0" rx="3" ry="4" transform="rotate(90)"/>', (-4, -3, 4, 3)),
    ("line", f'<line {SVG_NS} x1="0" y1="0" x2="3" y2="4"/>', (0, 0, 3, 4)),
    ("polyline", f'<polyline {SVG_NS} points="0,0 10,5 4,-3"/>', (0, -3, 10, 5)),
    ("polygon", f'<polygon {SVG_NS} points="0 0 10 5 4 -3"/>', (0, -3, 10, 5)),
    ("path M H V Z", f'<path {SVG_NS} d="M0 0 H10 V5 Z"/>', (0, 0, 10, 5)),
    ("path relative", f'<path {SVG_NS} d="m0 0 l10 0 l0 5 z"/>', (0, 0, 10, 5)),
    ("cubic", f'<path {SVG_NS} d="M0 0 C0 10 10 10 10 0"/>', (0, 0, 10, 7.5)),
    ("quadratic", f'<path {SVG_NS} d="M0 0 Q5 10 10 0"/>', (0, 0, 10, 5)),
    ("smooth cubic S", f'<path {SVG_NS} d="M0 0 C0 10 10 10 10 0 S 20 -10 20 0"/>', (0, -7.5, 20, 7.5)),
    ("smooth quadratic T", f'<path {SVG_NS} d="M0 0 Q5 10 10 0 T 20 0"/>', (0, -5, 20, 5)),
    ("arc, half turn", f'<path {SVG_NS} d="M0 0 A10 10 0 0 1 20 0"/>', (0, -10, 20, 0)),
    ("arc, whole circle", f'<path {SVG_NS} d="M0 0 A5 5 0 1 0 10 0 A5 5 0 1 0 0 0"/>', (0, -5, 10, 5)),
    ("translate", f'<g {SVG_NS} transform="translate(10,20)"><circle cx="0" cy="0" r="5"/></g>', (5, 15, 15, 25)),
    ("scale", f'<g {SVG_NS} transform="scale(2)"><rect x="1" y="1" width="2" height="2"/></g>', (2, 2, 6, 6)),
    ("rotate", f'<rect {SVG_NS} x="0" y="0" width="10" height="20" transform="rotate(90)"/>', (-20, 0, 0, 10)),
    ("rotate about a point", f'<line {SVG_NS} x1="0" y1="0" x2="10" y2="0" transform="rotate(90 5 0)"/>', (5, -5, 5, 5)),
    ("matrix", f'<ellipse {SVG_NS} cx="0" cy="0" rx="3" ry="4" transform="matrix(1 0 0 1 5 5)"/>', (2, 1, 8, 9)),
    ("skewX", f'<g {SVG_NS} transform="skewX(45)"><rect x="0" y="0" width="1" height="1"/></g>', (0, 0, 2, 1)),
    ("translate then scale", f'<g {SVG_NS} transform="translate(1 2) scale(2)"><rect x="0" y="0" width="1" height="1"/></g>', (1, 2, 3, 4)),
    ("scale then translate", f'<g {SVG_NS} transform="scale(2) translate(1 2)"><rect x="0" y="0" width="1" height="1"/></g>', (2, 4, 4, 6)),
    ("nested groups", f'<g {SVG_NS} transform="translate(10 0)"><g transform="scale(2)"><rect x="1" y="1" width="1" height="1"/></g></g>', (12, 2, 14, 4)),
]  # fmt: skip


@pytest.mark.parametrize(("name", "xml", "expected"), KNOWN_BOXES, ids=[k[0] for k in KNOWN_BOXES])
def test_known_boxes(name: str, xml: str, expected: tuple[float, float, float, float]) -> None:
    tolerance = 1e-3 if "arc" in name else 1e-6
    assert_box(box_of(xml), expected, tolerance)


def test_an_empty_or_zero_size_shape_has_no_box() -> None:
    assert box_of(f'<rect {SVG_NS} x="0" y="0" width="0" height="5"/>') is None
    assert box_of(f'<circle {SVG_NS} cx="0" cy="0" r="0"/>') is None
    assert box_of(f"<g {SVG_NS}/>") is None


def test_a_quarter_arc_is_within_a_tight_tolerance() -> None:
    # A quarter circle of radius 100 from (100, 0) to (0, 100), centred on the origin.
    segments = geometry.parse_path("M100 0 A100 100 0 0 1 0 100")
    box = geometry.path_box("M100 0 A100 100 0 0 1 0 100")
    assert segments and box is not None
    assert abs(box[0] - 0) < 0.05 and abs(box[1] - 0) < 0.05 and abs(box[2] - 100) < 0.05
    assert abs(box[3] - 100) < 0.05


@pytest.mark.parametrize(
    "path",
    ["L 5 5", "M 5", "M0 0 X 1 1", "M0 0 A1 1 0 2 0 5 5", "M0 0 L 1 x"],
)
def test_a_malformed_path_is_a_geometry_error(path: str) -> None:
    with pytest.raises(geometry.GeometryError):
        geometry.path_box(path)


def test_a_transform_the_module_does_not_know_is_a_geometry_error() -> None:
    with pytest.raises(geometry.GeometryError, match="not supported"):
        geometry.parse_transform("perspective(10)")


def test_a_transform_with_the_wrong_number_of_values_is_a_geometry_error() -> None:
    with pytest.raises(geometry.GeometryError, match="takes"):
        geometry.parse_transform("matrix(1 0 0)")


# ---- building an item in a temporary repository -------------------------------------------------


def write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def template_bundle() -> dict[str, Any]:
    nodes: list[dict[str, Any]] = [
        {
            "id": node,
            "label": node.title(),
            "kind": "component",
            "category": "fixture",
            "chain_tier": 1,
            "claim_ids": [],
        }
        for node in ("frame", "fork", "wheel")
    ]
    nodes.append({"id": "demo", "label": "Demo", "kind": "product", "category": "fixture", "chain_tier": 0, "claim_ids": []})  # fmt: skip
    return {
        "id": ITEM,
        "illustration": {"asset": "illustration.svg", "view_box": [600, 400], "parts": []},
        "nodes": nodes,
    }


def merge_like_the_gate(root: Path) -> None:
    """What merge_findings.py does with the findings: copies the parts, view box and hotspots into the bundle."""
    findings = json.loads(
        (root / "research" / ITEM / "findings" / "illustration.json").read_text(encoding="utf-8")
    )
    bundle_path = root / "data" / "products" / ITEM / "bundle.json"
    bundle = json.loads(bundle_path.read_text(encoding="utf-8"))
    bundle["illustration"] = {
        "asset": findings["asset"],
        "view_box": findings["view_box"],
        "parts": findings["parts"],
    }
    for node in bundle["nodes"]:
        if node["id"] in findings["hotspots"]:
            node["hotspot"] = findings["hotspots"][node["id"]]
    bundle_path.write_text(json.dumps(bundle, indent=2) + "\n", encoding="utf-8")


def build_item(root: Path, svg: str = TEMPLATE) -> Path:
    """An item with the template drawing, its findings written by the checker and merged like the gate does."""
    write(root / "apps" / "web" / "src" / "styles" / "tokens.css", TOKENS)
    write(root / "data" / "products" / ITEM / "illustration.svg", svg)
    write(root / "data" / "products" / ITEM / "bundle.json", json.dumps(template_bundle()))
    (root / "research" / ITEM / "findings").mkdir(parents=True, exist_ok=True)
    errors = [f for f in checker.run(root, ITEM, "write") if f.severity == "error"]
    assert not errors, errors
    merge_like_the_gate(root)
    return root


def codes(root: Path, mode: str = "validate") -> dict[str, list[str]]:
    """The findings of one run, grouped by severity, as code and message."""
    grouped: dict[str, list[str]] = {"error": [], "warning": []}
    for finding in checker.run(root, ITEM, mode):
        grouped.setdefault(finding.severity, []).append(f"{finding.code}: {finding.message}")
    return grouped


def error_codes(root: Path, mode: str = "validate") -> list[str]:
    return [line.split(":", 1)[0] for line in codes(root, mode)["error"]]


def test_the_template_passes_validation_and_the_check(tmp_path: Path) -> None:
    root = build_item(tmp_path)
    assert codes(root) == {"error": [], "warning": []}
    assert codes(root, "check") == {"error": [], "warning": []}


def test_the_template_has_three_parts_for_three_nodes(tmp_path: Path) -> None:
    root = build_item(tmp_path)
    findings = json.loads(
        (root / "research" / ITEM / "findings" / "illustration.json").read_text(encoding="utf-8")
    )
    assert [part["group_id"] for part in findings["parts"]] == [
        "part-frame",
        "part-fork",
        "part-wheel",
    ]
    assert set(findings["hotspots"]) == {"frame", "fork", "wheel"}


def test_writing_the_findings_twice_gives_the_same_file(tmp_path: Path) -> None:
    root = build_item(tmp_path)
    path = root / "research" / ITEM / "findings" / "illustration.json"
    before = path.read_text(encoding="utf-8")
    assert all(f.severity != "error" for f in checker.run(root, ITEM, "write"))
    assert path.read_text(encoding="utf-8") == before


def mutate(old: str, new: str, count: int = 1) -> str:
    assert TEMPLATE.count(old) >= 1, f"the template has no {old!r}"
    return TEMPLATE.replace(old, new, count)


def re_drop(svg: str, opening: str) -> str:
    """The template without the group that starts with `opening`."""
    start = svg.index(opening)
    end = svg.index("</g>", start) + len("</g>")
    return svg[:start] + svg[end:]


MUTATIONS = [
    ("a script element", mutate('<g id="ground">', '<g id="ground"><script>alert(1)</script>'), "forbidden_element"),
    ("text", mutate('<g id="ground">', '<g id="ground"><text x="1" y="20">Frame</text>'), "text"),
    ("a foreign object", mutate('<g id="ground">', '<g id="ground"><foreignObject/>'), "forbidden_element"),
    ("an image", mutate('<g id="ground">', '<g id="ground"><image href="x.png"/>'), "forbidden_element"),
    ("an event handler", mutate("<svg xmlns", '<svg onload="x()" xmlns'), "forbidden_attribute"),
    ("an external href", mutate('<circle cx="170" cy="300" r="5"', '<circle href="http://x.example/" cx="170" cy="300" r="5"'), "forbidden_attribute"),  # noqa: E501
    ("an inline style", mutate('<circle cx="170" cy="300" r="5"', '<circle style="fill:red" cx="170" cy="300" r="5"'), "forbidden_attribute"),  # noqa: E501
    ("a url reference", mutate('fill="#dcd6cb" fill-opacity', 'fill="url(#x)" fill-opacity'), "url_reference"),
    ("a colour that is not a token", mutate("#b64f2c", "#ff0000"), "colour"),
    ("a named colour", mutate("#24221e\" stroke-width=\"6\"", "red\" stroke-width=\"6\""), "colour"),
    ("a stroke between the weights", mutate('stroke-width="2.4" stroke-linejoin', 'stroke-width="1.8" stroke-linejoin'), "stroke_weight"),  # noqa: E501
    ("a stroke with no width", mutate('<circle cx="170" cy="300" r="50" fill="none" stroke="#24221e" stroke-width="2.4"/>', '<circle cx="170" cy="300" r="50" fill="none" stroke="#24221e"/>'), "stroke_weight"),  # noqa: E501
    ("a shape with no fill", mutate('<circle cx="170" cy="300" r="5" fill="#24221e"/>', '<circle cx="170" cy="300" r="5"/>'), "fill_missing"),  # noqa: E501
    ("a line with no stroke", mutate('<line x1="390" y1="280" x2="430" y2="130" stroke="#24221e" stroke-width="6" stroke-linecap="round"/>', '<line x1="390" y1="280" x2="430" y2="130"/>'), "stroke_missing"),  # noqa: E501
    ("an opacity above one", mutate('fill-opacity="0.7"', 'fill-opacity="1.7"'), "opacity"),
    ("the wrong view box", mutate('viewBox="0 0 600 400"', 'viewBox="0 0 600 300"'), "view_box_mismatch"),
    ("a view box that does not start at zero", mutate('viewBox="0 0 600 400"', 'viewBox="10 0 600 400"'), "view_box"),
    ("a shape at the root", TEMPLATE.replace("</svg>", '<rect x="0" y="0" width="5" height="5" fill="#24221e"/></svg>'), "root_child"),  # noqa: E501
    ("a part with no node", mutate('<g id="part-fork" data-node-id="fork">', '<g id="part-fork">'), "group_id"),
    ("a part whose id names another node", mutate('<g id="part-fork" data-node-id="fork">', '<g id="part-fork" data-node-id="frame">'), "part_node"),  # noqa: E501
    ("a part with no group in the drawing", re_drop(TEMPLATE, '<g id="part-wheel"'), "bundle_part_missing"),
    ("a drawn part the bundle does not list", TEMPLATE.replace("</svg>", '<g id="part-hub" data-node-id="frame"><circle cx="50" cy="50" r="5" fill="#24221e"/></g></svg>'), "drawn_part_not_in_bundle"),  # noqa: E501
    ("a duplicate id", mutate('id="part-fork"', 'id="part-frame"'), "duplicate_id"),
    ("the ground with a node", mutate('<g id="ground">', '<g id="ground" data-node-id="frame">'), "group_id"),
    ("a part outside the view box", mutate('M130 280 L270 150 L390 280 Z', 'M930 280 L970 150 L990 280 Z'), "outside_view_box"),  # noqa: E501
    ("an unknown attribute", mutate('<g id="part-wheel" data-node-id="wheel">', '<g id="part-wheel" data-node-id="wheel" class="x">'), "forbidden_attribute"),
]  # fmt: skip


@pytest.mark.parametrize(("name", "svg", "code"), MUTATIONS, ids=[m[0] for m in MUTATIONS])
def test_a_mutated_drawing_fails_with_a_clear_message(
    tmp_path: Path, name: str, svg: str, code: str
) -> None:
    # The item is merged from the template first, so its bundle lists the three parts. Then the drawing is changed.
    build_item(tmp_path)
    write(tmp_path / "data" / "products" / ITEM / "illustration.svg", svg)
    found = checker.run(tmp_path, ITEM, "validate")
    matching = [f for f in found if f.code == code and f.severity == "error"]
    assert matching, f"{name}: expected an error {code}, got {[f.code for f in found]}"
    assert all(f.message and len(f.message) > 20 for f in matching), name


def test_a_legacy_grey_is_a_warning_not_an_error(tmp_path: Path) -> None:
    svg = mutate("#67635b", "#77736b")
    root = build_item(tmp_path, svg)
    grouped = codes(root)
    assert grouped["error"] == []
    assert any(line.startswith("legacy_colour") for line in grouped["warning"])


def test_a_drawing_changed_without_its_findings_fails_the_check(tmp_path: Path) -> None:
    root = build_item(tmp_path)
    write(
        root / "data" / "products" / ITEM / "illustration.svg",
        mutate('cx="170" cy="300" r="50"', 'cx="230" cy="300" r="50"'),
    )
    assert "proposal_mismatch" in error_codes(root, "check")


def test_a_hand_edited_hotspot_fails_the_bundle_comparison(tmp_path: Path) -> None:
    root = build_item(tmp_path)
    path = root / "research" / ITEM / "findings" / "illustration.json"
    findings = json.loads(path.read_text(encoding="utf-8"))
    findings["hotspots"]["wheel"]["x"] = 5.0
    path.write_text(json.dumps(findings), encoding="utf-8")
    assert "findings_mismatch" in error_codes(root)


def test_a_part_without_a_hotspot_is_an_error(tmp_path: Path) -> None:
    root = build_item(tmp_path)
    path = root / "research" / ITEM / "findings" / "illustration.json"
    findings = json.loads(path.read_text(encoding="utf-8"))
    del findings["hotspots"]["fork"]
    path.write_text(json.dumps(findings), encoding="utf-8")
    assert "findings_mismatch" in error_codes(root)


def test_an_undeclared_overlap_when_exploded_is_a_warning(tmp_path: Path) -> None:
    root = build_item(tmp_path)
    path = root / "data" / "products" / ITEM / "bundle.json"
    bundle = json.loads(path.read_text(encoding="utf-8"))
    # Put the fork's explode on top of the frame, so their exploded boxes overlap, and no pair is declared.
    fork = next(p for p in bundle["illustration"]["parts"] if p["group_id"] == "part-fork")
    frame = next(p for p in bundle["illustration"]["parts"] if p["group_id"] == "part-frame")
    frame["explode"] = {"dx": 0.0, "dy": 0.0}
    fork["explode"] = {"dx": -150.0, "dy": -0.0}
    path.write_text(json.dumps(bundle), encoding="utf-8")
    assert any(line.startswith("exploded_overlap") for line in codes(root)["warning"])


def test_a_declared_overlap_is_not_reported(tmp_path: Path) -> None:
    svg = mutate(
        '<g id="part-fork" data-node-id="fork">',
        '<g id="part-fork" data-node-id="fork" data-allow-overlap="part-frame">',
    )  # noqa: E501
    root = build_item(tmp_path, svg)
    assert codes(root)["warning"] == []


def test_the_proposal_moves_concentric_parts_apart(tmp_path: Path) -> None:
    svg = TEMPLATE.replace(
        '<g id="part-wheel" data-node-id="wheel">',
        '<g id="part-wheel-hub" data-node-id="wheel"><circle cx="170" cy="300" r="20" fill="none" stroke="#24221e" stroke-width="2.4"/></g><g id="part-wheel" data-node-id="wheel">',  # noqa: E501
    )
    write(tmp_path / "apps" / "web" / "src" / "styles" / "tokens.css", TOKENS)
    write(tmp_path / "data" / "products" / ITEM / "illustration.svg", svg)
    write(tmp_path / "data" / "products" / ITEM / "bundle.json", json.dumps(template_bundle()))
    (tmp_path / "research" / ITEM / "findings").mkdir(parents=True, exist_ok=True)
    checker.run(tmp_path, ITEM, "write")
    findings = json.loads(
        (tmp_path / "research" / ITEM / "findings" / "illustration.json").read_text(
            encoding="utf-8"
        )
    )
    offsets = {
        part["group_id"]: (part["explode"]["dx"], part["explode"]["dy"])
        for part in findings["parts"]
    }
    assert offsets["part-wheel-hub"] != offsets["part-wheel"]


def test_the_checker_runs_from_the_command_line(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root = build_item(tmp_path)
    assert checker.main(["--root", str(root), "--check", ITEM]) == 0
    assert "ok (0 error(s)" in capsys.readouterr().out
    assert checker.main(["--root", str(root), "--check", "missing-item"]) == 1


def test_the_palette_is_read_from_the_design_tokens(tmp_path: Path) -> None:
    tokens = tmp_path / "tokens.css"
    write(tokens, TOKENS)
    colours = checker.palette(tokens)
    assert colours["#24221e"] == "ink"
    assert colours["#b64f2c"] == "accent"
    assert "#77736b" not in colours


# ---- item 001 --------------------------------------------------------------------------------------


def test_item_001_passes_the_generic_checker() -> None:
    found = checker.run(REPO, "xlab-rs7", "validate")
    assert [f for f in found if f.severity == "error"] == []
    assert any(f.code == "legacy_colour" for f in found)


def test_item_001_boxes_agree_loosely_with_the_generator() -> None:
    generator = _load_generator()
    tokens = REPO / "apps" / "web" / "src" / "styles" / "tokens.css"
    root = ET.parse(REPO / "data" / "products" / "xlab-rs7" / "illustration.svg").getroot()
    _, parts, _ = checker.standard(root, checker.palette(tokens))
    drawn = {part.group: part.box for part in parts}
    assert len(drawn) == 20
    for part in generator.build_parts():
        group = f"part-{part['gid']}"
        expected = generator.units_box(part["box"])
        got = drawn[group]
        assert got is not None, group
        group_element = next(top for top in root if top.get("id") == group)
        widest = max(float(el.get("stroke-width", 0)) for el in group_element.iter())
        # The generator pads each box outward by half the widest stroke, as its own helpers do. Measured on the
        # committed drawing, every side is within that, except where a curve's control points extend the box:
        # then it is larger by up to three units. Each side must hold the geometry and stay close to it.
        paddings = (
            got[0] - expected[0],
            got[1] - expected[1],
            expected[2] - got[2],
            expected[3] - got[3],
        )
        for padding in paddings:
            assert -0.5 <= padding <= widest / 2 + 3.0, (group, padding, got, expected)


_GENERATOR: ModuleType | None = None


def _load_generator() -> Any:
    global _GENERATOR
    if _GENERATOR is None:
        _GENERATOR = _load_by_path("xlab_rs7", ILLUSTRATIONS / "xlab_rs7.py")
    return _GENERATOR


def _load_by_path(name: str, path: Path) -> ModuleType:
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module
