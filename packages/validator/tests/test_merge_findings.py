"""scripts/merge_findings.py on a tiny synthetic product built in a temporary repository.

The fixture is fully fictional. It covers the merge itself, each base patch op, the failure modes
the script must refuse, source de-duplication, reciprocal conflicts, raw verification present and
absent, and --check in both directions. Every run passes the repository root explicitly, so nothing
is written under the real research/ or data/ folders.
"""

from __future__ import annotations

import copy
import hashlib
import json
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from tests.support import load_script

merge = load_script("merge_findings")

PRODUCT = "synth"
BASE_TEXT = "Synthetic Bike, Demo Frame"
MAKER_TEXT = "Maker A builds the frame range."
NEWS_TEXT = "Aluminum alloys are common in bicycle frames."
MAKER_QUOTE = "Maker A builds the frame range"
MAKER_URL = "https://maker.example.test/frame"


def sha(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def write_json(path: Path, doc: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def base_document(product: str = PRODUCT) -> dict[str, Any]:
    return {
        "schema_version": "2.0",
        "id": product,
        "title": "Synthetic bike",
        "subtitle": "A test fixture",
        "researched_at": "2026-10-10T00:00:00Z",
        "product_scope": "A synthetic bike used only to test the merge.",
        "hero_node_ids": ["frame"],
        "illustration": {"asset": "ignored.svg", "view_box": [1, 1], "parts": []},
        "sources": [
            {
                "id": "base-src",
                "title": "Base shop page",
                "publisher": "Base Shop",
                "url": "https://shop.example.test/bike",
                "kind": "retailer",
                "retrieved_at": "2026-10-10T01:00:00Z",
            }
        ],
        "snapshots": [
            {
                "id": "base-snap",
                "source_id": "base-src",
                "original_url": "https://shop.example.test/bike",
                "capture_method": "direct_http_capture",
                "retrieved_at": "2026-10-10T01:00:00Z",
                "content": BASE_TEXT,
                "sha256": sha(BASE_TEXT),
            }
        ],
        "nodes": [
            {
                "id": "bike",
                "label": "Synthetic bike",
                "kind": "product",
                "category": "road_bike",
                "chain_tier": 0,
                "claim_ids": ["base-claim"],
            }
        ],
        "claims": [
            {
                "id": "base-claim",
                "subject_id": "bike",
                "predicate": "listed_as",
                "value": "Demo Frame",
                "statement": "The shop lists the synthetic bike with a demo frame.",
                "status": "documented",
                "scope": "published_build",
                "tier": "cited",
                "citations": [
                    {
                        "source_id": "base-src",
                        "snapshot_id": "base-snap",
                        "locator": "Listing, title",
                        "quote": BASE_TEXT,
                    }
                ],
                "premise_claim_ids": [],
                "conflicts_with": [],
            }
        ],
        "edges": [],
        "places": [],
        "processes": [],
        "routes": [],
        "chapters": [],
        "gaps": [],
    }


def findings_document(product: str = PRODUCT) -> dict[str, Any]:
    return {
        "sources": [
            {
                "id": "src-maker",
                "title": "Maker catalogue",
                "publisher": "Maker A",
                "url": MAKER_URL,
                "kind": "manufacturer",
                "retrieved_at": "2026-10-10T02:00:00Z",
            },
            {
                "id": "src-news",
                "title": "Trade news",
                "publisher": "Trade Desk",
                "url": "https://news.example.test/alloys",
                "kind": "industry_reporting",
                "retrieved_at": "2026-10-10T02:00:00Z",
            },
        ],
        "snapshots": [
            {
                "id": "snap-maker",
                "source_id": "src-maker",
                "original_url": MAKER_URL,
                "capture_method": "direct_http_capture",
                "retrieved_at": "2026-10-10T02:00:00Z",
                "content": MAKER_TEXT,
                "sha256": sha(MAKER_TEXT),
                "raw_text_path": f"research/{product}/raw/maker.txt",
            },
            {
                "id": "snap-news",
                "source_id": "src-news",
                "original_url": "https://news.example.test/alloys",
                "capture_method": "direct_http_capture",
                "retrieved_at": "2026-10-10T02:00:00Z",
                "content": NEWS_TEXT,
                "sha256": sha(NEWS_TEXT),
                "raw_text_path": f"research/{product}/raw/news.txt",
            },
        ],
        "nodes": [
            {
                "id": "frame",
                "label": "Frame",
                "kind": "component",
                "category": "frame",
                "chain_tier": 1,
                "claim_ids": [],
            },
            {
                "id": "maker",
                "label": "Maker A",
                "kind": "actor",
                "registry": "local",
                "registry_reason": "A maker of the synthetic repository, with no record.",
                "category": "maker",
                "chain_tier": 2,
                "claim_ids": [],
            },
            {
                "id": "alloy",
                "label": "Aluminum",
                "kind": "material",
                "category": "material",
                "chain_tier": 3,
                "claim_ids": [],
            },
        ],
        "claims": [
            {
                "id": "c-maker",
                "subject_id": "maker",
                "predicate": "operates",
                "value": "Maker A",
                "statement": "Maker A is the named maker of the frame range.",
                "status": "manufacturer_claim",
                "scope": "company_context",
                "tier": "cited",
                "citations": [
                    {
                        "source_id": "src-maker",
                        "snapshot_id": "snap-maker",
                        "locator": "Catalogue, opening line",
                        "quote": MAKER_QUOTE,
                    }
                ],
                "premise_claim_ids": [],
                "conflicts_with": [],
            },
            {
                "id": "c-frame",
                "subject_id": "frame",
                "predicate": "made_by",
                "value": "Maker A",
                "statement": "The synthetic frame is listed as made by Maker A.",
                "status": "manufacturer_claim",
                "scope": "published_build",
                "tier": "cited",
                "citations": [
                    {
                        "source_id": "src-maker",
                        "snapshot_id": "snap-maker",
                        "locator": "Catalogue, opening line",
                        "quote": MAKER_QUOTE,
                    }
                ],
                "premise_claim_ids": [],
                "conflicts_with": [],
            },
            {
                "id": "c-alloy",
                "subject_id": "alloy",
                "predicate": "material",
                "value": "Aluminum",
                "statement": "Aluminum alloys are common in bicycle frames across the industry.",
                "status": "industry_typical",
                "scope": "industry_context",
                "tier": "probable",
                "citations": [
                    {
                        "source_id": "src-news",
                        "snapshot_id": "snap-news",
                        "locator": "Article, first paragraph",
                        "quote": "Aluminum alloys are common in bicycle frames",
                    }
                ],
                "premise_claim_ids": [],
                "conflicts_with": [],
            },
        ],
        "edges": [
            {
                "id": "e-maker-frame",
                "source": "maker",
                "target": "frame",
                "relationship": "makes",
                "claim_ids": ["c-frame"],
            },
            {
                "id": "e-alloy-frame",
                "source": "alloy",
                "target": "frame",
                "relationship": "material_for",
                "claim_ids": ["c-alloy"],
            },
            {
                "id": "e-frame-bike",
                "source": "frame",
                "target": "bike",
                "relationship": "part_of",
                "claim_ids": ["c-frame"],
            },
        ],
        "places": [],
        "processes": [],
        "routes": [],
        "gaps": [
            {
                "id": "g-frame",
                "title": "Who welded this frame?",
                "description": "No source names the plant that welded this frame.",
                "node_ids": ["frame"],
            }
        ],
    }


def meta_document() -> dict[str, Any]:
    """A valid meta.json: the catalog fields, and a lead claim for the one hero node."""
    return {
        "number": 7,
        "category": "Demo category",
        "summary": "A synthetic bike used only to test the merge, in one plain sentence.",
        "journey": {"explode_title": "One part, one claim", "overview_title": "The sources"},
        "nodes": {"frame": {"lead_claim_ids": ["c-frame"]}},
    }


def chapter_list(count: int = 6) -> list[dict[str, Any]]:
    return [
        {
            "id": f"chapter-{number}",
            "title": f"Chapter {number}",
            "node_ids": ["frame"],
            "claim_ids": ["c-frame"],
        }
        for number in range(1, count + 1)
    ]


def build_repo(root: Path, product: str = PRODUCT) -> Path:
    """A repository root with one valid product, raw captures present."""
    research = root / "research" / product
    raw = research / "raw"
    raw.mkdir(parents=True)
    (raw / "base.txt").write_text(BASE_TEXT, encoding="utf-8")
    (raw / "maker.txt").write_text(MAKER_TEXT, encoding="utf-8")
    (raw / "news.txt").write_text(NEWS_TEXT, encoding="utf-8")
    write_json(research / "base.json", base_document(product))
    write_json(research / "meta.json", meta_document())
    write_json(research / "findings" / "base-patches.json", {"patches": []})
    write_json(research / "findings" / "frame.json", findings_document(product))
    write_json(
        research / "findings" / "illustration.json",
        {
            "asset": "illustration.svg",
            "view_box": [100, 100],
            "parts": [
                {"node_id": "frame", "group_id": "part-frame", "explode": {"dx": 0, "dy": -10}}
            ],
            "hotspots": {"frame": {"x": 50, "y": 50}},
        },
    )
    write_json(
        research / "chapters.json",
        {"findings_files": ["frame"], "chapters": chapter_list()},
    )
    product_dir = root / "data" / "products" / product
    product_dir.mkdir(parents=True)
    (product_dir / "illustration.svg").write_text(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
        '<g id="part-frame"/></svg>\n',
        encoding="utf-8",
    )
    return root


@pytest.fixture
def repo(tmp_path: Path) -> Path:
    return build_repo(tmp_path)


def run(root: Path, *args: str) -> int:
    code: int = merge.main(list(args), root=root)
    return code


def bundle_of(root: Path) -> dict[str, Any]:
    bundle: dict[str, Any] = read_json(root / "data" / "products" / PRODUCT / "bundle.json")
    return bundle


def edit(path: Path, change: Any) -> None:
    doc = read_json(path)
    change(doc)
    write_json(path, doc)


def rel(root: Path, *parts: str) -> Path:
    return root.joinpath(*parts)


# ---- the happy path and --check -----------------------------------------------------------


def test_merge_writes_a_bundle_that_passes_its_own_checks(repo: Path) -> None:
    assert run(repo) == 0
    bundle = bundle_of(repo)
    assert bundle["schema_version"] == "2.2"
    assert {n["id"] for n in bundle["nodes"]} == {"bike", "frame", "maker", "alloy"}
    assert [c["id"] for c in bundle["chapters"]] == [f"chapter-{n}" for n in range(1, 7)]
    index = read_json(repo / "data" / "products" / "index.json")
    assert index == [
        {
            "id": PRODUCT,
            "title": "Synthetic bike",
            "subtitle": "A test fixture",
            "number": 7,
            "category": "Demo category",
            "summary": "A synthetic bike used only to test the merge, in one plain sentence.",
            "researched_at": "2026-10-10T02:00:00Z",
            "revised_at": "2026-10-10T02:00:00Z",
        }
    ]


def test_check_is_clean_after_a_merge_and_writes_nothing(repo: Path) -> None:
    run(repo)
    bundle_path = repo / "data" / "products" / PRODUCT / "bundle.json"
    before = bundle_path.read_bytes()
    assert run(repo, "--check") == 0
    assert bundle_path.read_bytes() == before


def test_check_fails_with_a_summary_when_the_bundle_is_edited(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    run(repo)
    path = repo / "data" / "products" / PRODUCT / "bundle.json"
    edit(path, lambda doc: doc["claims"][0].update(statement="Edited by hand."))
    capsys.readouterr()
    assert run(repo, "--check") == 1
    out = capsys.readouterr().out
    assert "bundle.json differs from the merge output" in out
    assert "claims: 1 changed (base-claim)" in out
    assert "CHECK FAILED" in out


def test_check_fails_when_the_bundle_is_missing(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    assert run(repo, "--check") == 1
    assert "bundle.json is missing" in capsys.readouterr().out


def test_check_reports_added_removed_and_reordered_records(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    run(repo)
    path = repo / "data" / "products" / PRODUCT / "bundle.json"
    edit(path, lambda doc: doc["gaps"].clear())
    edit(path, lambda doc: doc["nodes"].reverse())
    capsys.readouterr()
    run(repo, "--check")
    out = capsys.readouterr().out
    assert "gaps: 1 only in the build (g-frame)" in out
    assert "nodes: same records in another order" in out


def test_check_reports_a_stale_index(repo: Path, capsys: pytest.CaptureFixture[str]) -> None:
    run(repo)
    index = repo / "data" / "products" / "index.json"
    index.write_text("[]\n", encoding="utf-8")
    capsys.readouterr()
    assert run(repo, "--check") == 1
    assert "index.json differs" in capsys.readouterr().out


def test_check_describes_a_difference_that_is_only_in_formatting(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    run(repo)
    path = repo / "data" / "products" / PRODUCT / "bundle.json"
    path.write_text(json.dumps(read_json(path)), encoding="utf-8")
    capsys.readouterr()
    assert run(repo, "--check") == 1
    assert "differs from the merge output" in capsys.readouterr().out


def test_check_reports_a_non_object_bundle(repo: Path, capsys: pytest.CaptureFixture[str]) -> None:
    run(repo)
    path = repo / "data" / "products" / PRODUCT / "bundle.json"
    path.write_text(json.dumps([1, 2]), encoding="utf-8")
    capsys.readouterr()
    assert run(repo, "--check") == 1
    assert "differs" in capsys.readouterr().out


# ---- raw verification ---------------------------------------------------------------------


def test_raw_absent_skips_raw_verification_with_one_line(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    run(repo)
    expected = (repo / "data" / "products" / PRODUCT / "bundle.json").read_bytes()
    for path in (repo / "research" / PRODUCT / "raw").iterdir():
        path.unlink()
    (repo / "research" / PRODUCT / "raw").rmdir()
    capsys.readouterr()
    assert run(repo, "--check") == 0
    out = capsys.readouterr().out
    assert out.count("raw verification SKIPPED") == 1
    assert (repo / "data" / "products" / PRODUCT / "bundle.json").read_bytes() == expected


def test_require_raw_makes_an_absent_raw_folder_an_error(repo: Path) -> None:
    for path in (repo / "research" / PRODUCT / "raw").iterdir():
        path.unlink()
    (repo / "research" / PRODUCT / "raw").rmdir()
    with pytest.raises(SystemExit, match="--require-raw"):
        run(repo, "--require-raw")


def test_raw_present_drops_an_unverifiable_snapshot_and_its_dependants(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    (repo / "research" / PRODUCT / "raw" / "news.txt").write_text(
        "Something else.", encoding="utf-8"
    )
    assert run(repo) == 0
    out = capsys.readouterr().out
    assert "DROP snapshots (1)" in out
    assert "snap-news: content is not an exact substring" in out
    bundle = bundle_of(repo)
    assert "alloy" not in {n["id"] for n in bundle["nodes"]}
    assert "e-alloy-frame" not in {e["id"] for e in bundle["edges"]}


def test_a_snapshot_with_bad_sha256_is_refused_even_without_raw(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    edit(
        repo / "research" / PRODUCT / "findings" / "frame.json",
        lambda doc: doc["snapshots"][1].update(sha256="0" * 64),
    )
    for path in (repo / "research" / PRODUCT / "raw").iterdir():
        path.unlink()
    (repo / "research" / PRODUCT / "raw").rmdir()
    assert run(repo) == 0
    assert "snap-news: sha256 does not match the UTF-8 content" in capsys.readouterr().out
    assert "alloy" not in {n["id"] for n in bundle_of(repo)["nodes"]}


def test_a_raw_path_outside_the_product_raw_folder_is_refused(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    edit(
        repo / "research" / PRODUCT / "findings" / "frame.json",
        lambda doc: doc["snapshots"][1].update(raw_text_path="README.md"),
    )
    assert run(repo) == 0
    assert "raw_text_path README.md is outside research/synth/raw" in capsys.readouterr().out
    assert "alloy" not in {n["id"] for n in bundle_of(repo)["nodes"]}


# ---- sources, conflicts and base patches --------------------------------------------------


def test_sources_with_the_same_url_are_merged_into_one(repo: Path) -> None:
    def add_duplicate(doc: dict[str, Any]) -> None:
        doc["sources"].append(
            {
                "id": "src-maker-copy",
                "title": "Maker catalogue, copy",
                "publisher": "Maker A",
                "url": MAKER_URL,
                "kind": "manufacturer",
                "retrieved_at": "2026-10-10T02:00:00Z",
            }
        )
        doc["snapshots"].append(
            {
                "id": "snap-copy",
                "source_id": "src-maker-copy",
                "original_url": MAKER_URL,
                "capture_method": "direct_http_capture",
                "retrieved_at": "2026-10-10T02:00:00Z",
                "content": MAKER_TEXT,
                "sha256": sha(MAKER_TEXT),
                "raw_text_path": f"research/{PRODUCT}/raw/maker.txt",
            }
        )

    edit(repo / "research" / PRODUCT / "findings" / "frame.json", add_duplicate)
    assert run(repo) == 0
    bundle = bundle_of(repo)
    maker_sources = [s["id"] for s in bundle["sources"] if s["url"] == MAKER_URL]
    assert maker_sources == ["src-maker"]
    assert all(s["source_id"] != "src-maker-copy" for s in bundle["snapshots"])


def test_two_base_sources_sharing_a_url_are_both_kept_with_a_warning(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    def share_base_url(doc: dict[str, Any]) -> None:
        doc["sources"][0]["url"] = MAKER_URL
        doc["snapshots"][0]["original_url"] = MAKER_URL
        doc["sources"].append(
            {
                "id": "base-copy",
                "title": "Base copy",
                "publisher": "Base Shop",
                "url": MAKER_URL,
                "kind": "retailer",
                "retrieved_at": "2026-10-10T01:00:00Z",
            }
        )

    edit(repo / "research" / PRODUCT / "base.json", share_base_url)
    assert run(repo) == 0
    assert "base sources base-src and base-copy share a url" in capsys.readouterr().out
    assert [s["id"] for s in bundle_of(repo)["sources"] if s["url"] == MAKER_URL] == [
        "base-src",
        "base-copy",
    ]


def test_reciprocal_conflicts_are_added_to_both_claims(repo: Path) -> None:
    def add_rival(doc: dict[str, Any]) -> None:
        rival = copy.deepcopy(doc["claims"][0])
        rival.update(
            id="c-maker-rival",
            value="Maker B",
            statement="Maker B is named as the maker of the frame range.",
            conflicts_with=["c-maker"],
        )
        doc["claims"].append(rival)
        doc["claims"][0]["conflicts_with"] = []

    edit(repo / "research" / PRODUCT / "findings" / "frame.json", add_rival)
    assert run(repo) == 0
    claims = {c["id"]: c for c in bundle_of(repo)["claims"]}
    assert claims["c-maker"]["conflicts_with"] == ["c-maker-rival"]
    assert claims["c-maker-rival"]["conflicts_with"] == ["c-maker"]


def test_a_conflict_to_a_dropped_claim_is_unlinked(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    def rival_on_news(doc: dict[str, Any]) -> None:
        doc["claims"][2]["conflicts_with"] = ["c-maker"]
        doc["claims"][0]["conflicts_with"] = ["c-alloy"]

    edit(repo / "research" / PRODUCT / "findings" / "frame.json", rival_on_news)
    (repo / "research" / PRODUCT / "raw" / "news.txt").write_text("Changed.", encoding="utf-8")
    assert run(repo) == 0
    out = capsys.readouterr().out
    assert "UNLINK conflict" in out
    claims = {c["id"]: c for c in bundle_of(repo)["claims"]}
    assert "c-alloy" not in claims
    assert claims["c-maker"]["conflicts_with"] == []


def test_base_patch_set_fields_changes_a_base_record(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    write_json(
        repo / "research" / PRODUCT / "findings" / "base-patches.json",
        {
            "patches": [
                {
                    "op": "set_fields",
                    "collection": "claims",
                    "records": {"base-claim": {"statement": "The listing names a demo frame."}},
                    "reason": "Plainer wording for the test.",
                }
            ]
        },
    )
    assert run(repo) == 0
    assert "PATCH claims" in capsys.readouterr().out
    claims = {c["id"]: c for c in bundle_of(repo)["claims"]}
    assert claims["base-claim"]["statement"] == "The listing names a demo frame."


def test_base_patch_set_fields_refuses_keys_outside_the_contract(repo: Path) -> None:
    write_json(
        repo / "research" / PRODUCT / "findings" / "base-patches.json",
        {
            "patches": [
                {
                    "op": "set_fields",
                    "collection": "claims",
                    "records": {"base-claim": {"colour": "red"}},
                    "reason": "Not a contract field.",
                }
            ]
        },
    )
    with pytest.raises(SystemExit, match="outside the contract"):
        run(repo)


def test_base_patch_set_fields_refuses_a_record_that_is_not_in_the_base(repo: Path) -> None:
    write_json(
        repo / "research" / PRODUCT / "findings" / "base-patches.json",
        {
            "patches": [
                {
                    "op": "set_fields",
                    "collection": "claims",
                    "records": {"c-frame": {"value": "x"}},
                    "reason": "Findings records are not base records.",
                }
            ]
        },
    )
    with pytest.raises(SystemExit, match="not a base record"):
        run(repo)


def test_base_patch_remove_record_drops_the_record(repo: Path) -> None:
    write_json(
        repo / "research" / PRODUCT / "findings" / "base-patches.json",
        {
            "patches": [
                {
                    "op": "remove_record",
                    "collection": "claims",
                    "id": "base-claim",
                    "reason": "Superseded by a findings claim in the test.",
                }
            ]
        },
    )
    assert run(repo) == 0
    assert "base-claim" not in {c["id"] for c in bundle_of(repo)["claims"]}


def test_base_patch_remove_record_refuses_a_record_that_is_not_in_the_base(repo: Path) -> None:
    write_json(
        repo / "research" / PRODUCT / "findings" / "base-patches.json",
        {
            "patches": [
                {
                    "op": "remove_record",
                    "collection": "claims",
                    "id": "c-frame",
                    "reason": "Not in the base.",
                }
            ]
        },
    )
    with pytest.raises(SystemExit, match="not a base record"):
        run(repo)


def test_base_patch_set_snapshot_replaces_content_after_a_raw_check(repo: Path) -> None:
    (repo / "research" / PRODUCT / "raw" / "base-page.txt").write_text(
        "Synthetic Bike, Demo Frame, Revision Two", encoding="utf-8"
    )
    write_json(
        repo / "research" / PRODUCT / "findings" / "base-patches.json",
        {
            "patches": [
                {
                    "op": "set_snapshot",
                    "snapshot_id": "base-snap",
                    "content": "Synthetic Bike, Demo Frame, Revision Two",
                    "raw_text_path": f"research/{PRODUCT}/raw/base-page.txt",
                    "reason": "The capture has a newer revision line.",
                }
            ]
        },
    )
    assert run(repo) == 0
    snap = {s["id"]: s for s in bundle_of(repo)["snapshots"]}["base-snap"]
    assert snap["content"] == "Synthetic Bike, Demo Frame, Revision Two"
    assert snap["sha256"] == sha(snap["content"])


def test_base_patch_set_snapshot_refuses_content_missing_from_its_raw_file(repo: Path) -> None:
    write_json(
        repo / "research" / PRODUCT / "findings" / "base-patches.json",
        {
            "patches": [
                {
                    "op": "set_snapshot",
                    "snapshot_id": "base-snap",
                    "content": "Not in the capture",
                    "raw_text_path": f"research/{PRODUCT}/raw/base.txt",
                    "reason": "A patch that the raw file does not support.",
                }
            ]
        },
    )
    with pytest.raises(SystemExit, match="not an exact substring"):
        run(repo)


def test_base_patch_set_snapshot_checks_the_raw_file_only_when_present(repo: Path) -> None:
    write_json(
        repo / "research" / PRODUCT / "findings" / "base-patches.json",
        {
            "patches": [
                {
                    "op": "set_snapshot",
                    "snapshot_id": "base-snap",
                    "content": "Synthetic Bike, Demo Frame, sold out",
                    "raw_text_path": f"research/{PRODUCT}/raw/base.txt",
                    "reason": "Raw is absent in this run, so only the hash is checked.",
                }
            ]
        },
    )
    for path in (repo / "research" / PRODUCT / "raw").iterdir():
        path.unlink()
    (repo / "research" / PRODUCT / "raw").rmdir()
    assert run(repo) == 0
    snap = {s["id"]: s for s in bundle_of(repo)["snapshots"]}["base-snap"]
    assert snap["content"] == "Synthetic Bike, Demo Frame, sold out"


def test_base_patch_set_citation_moves_a_quote_inside_the_snapshot(repo: Path) -> None:
    write_json(
        repo / "research" / PRODUCT / "findings" / "base-patches.json",
        {
            "patches": [
                {
                    "op": "set_citation",
                    "claim_id": "base-claim",
                    "snapshot_id": "base-snap",
                    "locator": "Listing, frame row",
                    "quote": "Demo Frame",
                    "reason": "A shorter quote that the snapshot contains.",
                }
            ]
        },
    )
    assert run(repo) == 0
    claims = {c["id"]: c for c in bundle_of(repo)["claims"]}
    assert claims["base-claim"]["citations"][0]["quote"] == "Demo Frame"


def test_base_patch_set_citation_refuses_a_quote_missing_from_the_snapshot(repo: Path) -> None:
    write_json(
        repo / "research" / PRODUCT / "findings" / "base-patches.json",
        {
            "patches": [
                {
                    "op": "set_citation",
                    "claim_id": "base-claim",
                    "snapshot_id": "base-snap",
                    "locator": "Listing",
                    "quote": "Not on the page",
                    "reason": "Bad quote.",
                }
            ]
        },
    )
    with pytest.raises(SystemExit, match="quote is not in the patched snapshot"):
        run(repo)


@pytest.mark.parametrize(
    ("op", "field", "value", "message", "fix"),
    [
        (
            "set_citation",
            "claim_id",
            [],
            "claim_id must be text",
            "set it to the ID of a claim in base.json",
        ),
        (
            "set_citation",
            "snapshot_id",
            {},
            "snapshot_id must be text",
            "set it to the ID of the base snapshot being cited",
        ),
        (
            "set_citation",
            "quote",
            ["text"],
            "citation quote must be text",
            "set quote to an exact passage from the selected snapshot",
        ),
        (
            "set_citation",
            "locator",
            {"page": 1},
            "citation locator must be text",
            "identify the page section, table, or other location for the quote",
        ),
        (
            "set_snapshot",
            "content",
            ["text"],
            "snapshot content must be text",
            "set content to the exact text captured from the cited source",
        ),
        (
            "set_snapshot",
            "raw_text_path",
            {"path": "capture.txt"},
            "raw_text_path must be text",
            "set it to the repository-relative path of the raw capture",
        ),
    ],
)
def test_base_patch_rejects_malformed_text_fields_with_source_and_fix(
    repo: Path,
    capsys: pytest.CaptureFixture[str],
    op: str,
    field: str,
    value: Any,
    message: str,
    fix: str,
) -> None:
    patch: dict[str, Any] = {
        "op": op,
        "snapshot_id": "base-snap",
        "reason": "Exercise base patch input validation.",
    }
    if op == "set_citation":
        patch.update(
            {
                "claim_id": "base-claim",
                "locator": "Listing, frame row",
                "quote": "Demo Frame",
            }
        )
    else:
        patch.update(
            {
                "content": "Synthetic Bike, Demo Frame",
                "raw_text_path": f"research/{PRODUCT}/raw/base.txt",
            }
        )
    patch[field] = value
    write_json(
        repo / "research" / PRODUCT / "findings" / "base-patches.json",
        {"patches": [patch]},
    )
    with pytest.raises(SystemExit, match=message) as exc:
        run(repo)
    out = capsys.readouterr().out + str(exc.value)
    assert "research/synth/findings/base-patches.json" in out
    assert f"Fix: {fix}" in out


def test_base_patch_set_top_sets_the_product_scope(repo: Path) -> None:
    write_json(
        repo / "research" / PRODUCT / "findings" / "base-patches.json",
        {
            "patches": [
                {
                    "op": "set_top",
                    "field": "product_scope",
                    "value": "A new scope sentence.",
                    "reason": "Scope wording.",
                }
            ]
        },
    )
    assert run(repo) == 0
    assert bundle_of(repo)["product_scope"] == "A new scope sentence."


@pytest.mark.parametrize(
    "patch",
    [
        {"op": "set_top", "field": "title", "value": "x", "reason": "Not allowed."},
        {"op": "set_fields", "collection": "claims", "records": {}, "reason": ""},
        {"op": "unknown", "reason": "No such op."},
        {"op": "remove_record", "collection": "claims", "id": "base-claim"},
    ],
)
def test_malformed_base_patches_stop_the_run(repo: Path, patch: dict[str, Any]) -> None:
    write_json(repo / "research" / PRODUCT / "findings" / "base-patches.json", {"patches": [patch]})
    with pytest.raises(SystemExit):
        run(repo)


def test_base_patches_must_hold_only_a_patches_list(repo: Path) -> None:
    write_json(
        repo / "research" / PRODUCT / "findings" / "base-patches.json", {"patches": [], "x": 1}
    )
    with pytest.raises(SystemExit, match="base-patches.json"):
        run(repo)


# ---- refusals ---------------------------------------------------------------------------


def test_an_id_collision_with_the_base_stops_the_run(repo: Path) -> None:
    def collide(doc: dict[str, Any]) -> None:
        doc["nodes"].append(
            {
                "id": "bike",
                "label": "Another bike",
                "kind": "product",
                "category": "road_bike",
                "chain_tier": 0,
                "claim_ids": [],
            }
        )

    edit(repo / "research" / PRODUCT / "findings" / "frame.json", collide)
    with pytest.raises(SystemExit, match="id collision in nodes: bike"):
        run(repo)


def test_a_findings_file_missing_from_the_chapters_list_stops_the_run(repo: Path) -> None:
    write_json(repo / "research" / PRODUCT / "findings" / "extra.json", {})
    with pytest.raises(SystemExit, match="not listed in chapters.json"):
        run(repo)


def test_a_listed_findings_file_that_is_absent_stops_the_run(repo: Path) -> None:
    write_json(
        repo / "research" / PRODUCT / "chapters.json",
        {"findings_files": ["frame", "wheelset"], "chapters": chapter_list()},
    )
    with pytest.raises(SystemExit, match="wheelset.json"):
        run(repo)


def test_too_few_study_chapters_fail_the_gate(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    write_json(
        repo / "research" / PRODUCT / "chapters.json",
        {"findings_files": ["frame"], "chapters": chapter_list(5)},
    )
    with pytest.raises(SystemExit):
        run(repo)
    assert "E5 there are 5 study chapters; expected 6 to 8" in capsys.readouterr().out


def test_a_chapter_with_an_unknown_claim_is_refused(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    chapters = chapter_list()
    chapters[0]["claim_ids"] = ["no-such-claim"]
    write_json(
        repo / "research" / PRODUCT / "chapters.json",
        {"findings_files": ["frame"], "chapters": chapters},
    )
    with pytest.raises(SystemExit):
        run(repo)
    assert "no-such-claim is not in the bundle" in capsys.readouterr().out


def test_chapters_json_must_have_exactly_its_two_keys(repo: Path) -> None:
    write_json(repo / "research" / PRODUCT / "chapters.json", {"chapters": []})
    with pytest.raises(SystemExit, match="chapters.json must have exactly"):
        run(repo)


def test_a_chapter_missing_a_field_is_refused(repo: Path) -> None:
    chapters = chapter_list()
    del chapters[0]["title"]
    write_json(
        repo / "research" / PRODUCT / "chapters.json",
        {"findings_files": ["frame"], "chapters": chapters},
    )
    with pytest.raises(SystemExit, match="must have id, title"):
        run(repo)


def test_a_raw_snapshot_without_raw_text_path_is_refused(repo: Path) -> None:
    edit(
        repo / "research" / PRODUCT / "findings" / "frame.json",
        lambda doc: doc["snapshots"][0].pop("raw_text_path"),
    )
    with pytest.raises(SystemExit, match="has no raw_text_path"):
        run(repo)


def test_a_findings_key_outside_the_contract_is_refused(repo: Path) -> None:
    edit(
        repo / "research" / PRODUCT / "findings" / "frame.json",
        lambda doc: doc["nodes"][0].update(colour="red"),
    )
    with pytest.raises(SystemExit, match="outside the contract"):
        run(repo)


def test_a_non_utf8_findings_file_is_refused(repo: Path) -> None:
    (repo / "research" / PRODUCT / "findings" / "frame.json").write_bytes(b"\xff\xfe{")
    with pytest.raises(SystemExit, match="cannot read"):
        run(repo)


def test_a_probable_claim_on_an_actor_edge_fails_rule_r10(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    def make_frame_claim_probable(doc: dict[str, Any]) -> None:
        claim = next(c for c in doc["claims"] if c["id"] == "c-frame")
        claim.update(tier="probable", status="industry_typical", scope="industry_context")

    edit(repo / "research" / PRODUCT / "findings" / "frame.json", make_frame_claim_probable)
    with pytest.raises(SystemExit, match="integrity failure"):
        run(repo)
    out = capsys.readouterr().out
    assert "INTEGRITY FAILURES for synth" in out
    assert "R10 edge e-maker-frame joins an actor or facility" in out


def test_a_verification_record_must_match_its_source_and_its_snapshots(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    write_json(
        repo / "research" / PRODUCT / "verification.json",
        {
            "sources": [
                {
                    "source_id": "src-news",
                    "url": "https://news.example.test/alloys",
                    "verified": False,
                    "method": "capture_failed",
                },
                {
                    "source_id": "no-such-source",
                    "url": "https://nowhere.example.test/",
                    "verified": True,
                    "method": "exact_text_match",
                },
                {
                    "source_id": "src-maker",
                    "url": "https://elsewhere.example.test/",
                    "verified": True,
                    "method": "exact_text_match",
                },
            ]
        },
    )
    with pytest.raises(SystemExit):
        run(repo)
    out = capsys.readouterr().out
    assert "src-news failed re-verification but snapshot snap-news" in out
    assert "verification lists source no-such-source" in out
    assert "names a url the source does not hold" in out


def test_a_failed_verification_passes_when_its_snapshots_are_marked_unverified(repo: Path) -> None:
    def mark(doc: dict[str, Any]) -> None:
        doc["snapshots"][1]["capture_method"] = "web_extraction_unverified"
        # E6: a supply link may not rest only on an unverified capture, so this edge is context.
        edge = next(e for e in doc["edges"] if e["id"] == "e-alloy-frame")
        edge["relationship"] = "brand_context"

    edit(repo / "research" / PRODUCT / "findings" / "frame.json", mark)
    write_json(
        repo / "research" / PRODUCT / "verification.json",
        {
            "sources": [
                {
                    "source_id": "src-news",
                    "url": "https://news.example.test/alloys",
                    "verified": False,
                    "method": "capture_failed",
                }
            ]
        },
    )
    assert run(repo) == 0


def test_a_verification_record_must_be_an_object_with_sources(repo: Path) -> None:
    write_json(repo / "research" / PRODUCT / "verification.json", {"sources": "none"})
    with pytest.raises(SystemExit, match="must be an object with a sources list"):
        run(repo)


def test_a_verification_entry_needs_a_boolean_verified(repo: Path) -> None:
    write_json(
        repo / "research" / PRODUCT / "verification.json", {"sources": [{"verified": "yes"}]}
    )
    with pytest.raises(SystemExit, match="without a boolean verified"):
        run(repo)


# ---- product selection ------------------------------------------------------------------


def test_every_folder_with_a_base_is_a_product(tmp_path: Path) -> None:
    build_repo(tmp_path)
    (tmp_path / "research" / "notes").mkdir()
    write_json(tmp_path / "research" / "second" / "base.json", base_document())
    assert merge.product_ids(tmp_path, None) == ["second", PRODUCT]
    assert merge.product_ids(tmp_path, "second") == ["second"]


def test_product_option_selects_one_product(repo: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert run(repo, "--product", PRODUCT) == 0
    assert "raw verification on" in capsys.readouterr().out


def test_unknown_product_option_is_refused(repo: Path) -> None:
    with pytest.raises(SystemExit, match="research/nope/base.json is missing"):
        run(repo, "--product", "nope")
    with pytest.raises(SystemExit, match="not a valid product id"):
        run(repo, "--product", "Bad Id")


def test_no_product_folder_is_refused(tmp_path: Path) -> None:
    (tmp_path / "research").mkdir()
    with pytest.raises(SystemExit, match="no product folder"):
        merge.product_ids(tmp_path, None)


def test_base_with_the_wrong_id_is_refused(repo: Path) -> None:
    edit(repo / "research" / PRODUCT / "base.json", lambda doc: doc.update(id="other"))
    with pytest.raises(SystemExit, match="is not a schema 2.0 bundle with id synth"):
        run(repo)


# ---- helpers ----------------------------------------------------------------------------


def test_index_text_prefers_fresh_bundles_and_lists_others_on_disk(tmp_path: Path) -> None:
    other = tmp_path / "data" / "products" / "old"
    other.mkdir(parents=True)
    write_json(other / "bundle.json", {"id": "old", "title": "Old", "subtitle": "On disk"})
    text = merge.index_text(tmp_path, {"new": {"id": "new", "title": "New", "subtitle": "Built"}})
    assert json.loads(text) == [
        {"id": "new", "title": "New", "subtitle": "Built"},
        {"id": "old", "title": "Old", "subtitle": "On disk"},
    ]


def test_record_summary_is_one_line_per_collection() -> None:
    summary = merge._record_summary("nodes", [{"id": "a"}], [{"id": "a"}, {"id": "b"}])
    assert summary == "nodes: 1 only in the build (b)"
    assert merge._record_summary("x", [{"id": "a"}], [{"id": "a"}]) is None
    assert merge._record_summary("x", [1], [2]) == "x: differs"


def test_layout_paths_are_relative_to_the_root(tmp_path: Path) -> None:
    layout = merge.Layout(tmp_path, PRODUCT)
    assert layout.rel(layout.bundle) == f"data/products/{PRODUCT}/bundle.json"
    assert layout.rel(tmp_path.parent / "elsewhere") == (tmp_path.parent / "elsewhere").as_posix()


# ---- house style and chain rules enforced on the merged bundle ----------------------------


def _claim(doc: dict[str, Any], claim_id: str) -> dict[str, Any]:
    return next(c for c in doc["claims"] if c["id"] == claim_id)


def _edge(doc: dict[str, Any], edge_id: str) -> dict[str, Any]:
    return next(e for e in doc["edges"] if e["id"] == edge_id)


def _make_rivals(doc: dict[str, Any]) -> None:
    _claim(doc, "c-maker").update(conflicts_with=["c-frame"])
    _claim(doc, "c-frame").update(conflicts_with=["c-maker"])


HOUSE_STYLE_CASES: list[tuple[str, Callable[[dict[str, Any]], None], str]] = [
    (
        "P1 first person in a statement",
        lambda doc: _claim(doc, "c-maker").update(statement="We found Maker A on the frame."),
        "P1 claims c-maker",
    ),
    (
        "P1 British spelling in a statement",
        lambda doc: _claim(doc, "c-alloy").update(
            statement="Aluminium alloys are common in bicycle frames across the industry."
        ),
        "P1 claims c-alloy",
    ),
    (
        "G1 gap title that is not a question",
        lambda doc: doc["gaps"][0].update(title="Frame welder not named"),
        "G1 gap g-frame title must be a question",
    ),
    (
        "E4 a relationship outside the vocabulary",
        lambda doc: _edge(doc, "e-alloy-frame").update(relationship="delivers"),
        "E4 edge e-alloy-frame has relationship 'delivers'",
    ),
    (
        "E4 a material may not make a component",
        lambda doc: _edge(doc, "e-alloy-frame").update(relationship="makes"),
        "E4 edge e-alloy-frame: makes cannot join material to component",
    ),
    (
        "R19 an edge from a node to itself",
        lambda doc: _edge(doc, "e-frame-bike").update(target="frame"),
        "R19 edge e-frame-bike links frame to itself",
    ),
    (
        "H1 an inference without its honest prefix",
        lambda doc: _claim(doc, "c-frame").update(status="inferred", scope="published_build"),
        "H1 inferred claim c-frame must start with 'An inference:'",
    ),
    (
        "I2 an unknown claim drawn on an edge",
        lambda doc: _claim(doc, "c-frame").update(
            status="unknown", statement="Unverified: who made this frame is not established."
        ),
        "I2 e-maker-frame is drawn on unknown claim c-frame",
    ),
    (
        "R14 a cited claim that rests only on industry sources",
        lambda doc: _claim(doc, "c-maker").update(
            citations=[
                {
                    "source_id": "src-news",
                    "snapshot_id": "snap-news",
                    "locator": "Article, first paragraph",
                    "quote": "Aluminum alloys are common",
                }
            ]
        ),
        "R14 claim c-maker cites only industry sources",
    ),
    (
        "K1 conflicting claims with different predicates",
        lambda doc: _make_rivals(doc),
        "K1 conflict c-maker / c-frame: predicates differ",
    ),
]


@pytest.mark.parametrize(
    ("label", "change", "expected"),
    HOUSE_STYLE_CASES,
    ids=[case[0] for case in HOUSE_STYLE_CASES],
)
def test_house_style_and_chain_rules_refuse_the_merge(
    repo: Path,
    capsys: pytest.CaptureFixture[str],
    label: str,
    change: Callable[[dict[str, Any]], None],
    expected: str,
) -> None:
    edit(repo / "research" / PRODUCT / "findings" / "frame.json", change)
    with pytest.raises(SystemExit, match="integrity failure"):
        run(repo)
    assert expected in capsys.readouterr().out, label


# ---- E6 and the context reach of the orphan check ------------------------------------------


def _add_brand(doc: dict[str, Any], linked: bool) -> None:
    doc["nodes"].append(
        {
            "id": "brand",
            "label": "Brand B",
            "kind": "actor",
            "category": "brand",
            "chain_tier": 2,
            "claim_ids": ["c-brand"],
            "registry": "local",
            "registry_reason": "A brand of the synthetic repository, with no record.",
        }
    )
    doc["claims"].append(
        {
            "id": "c-brand",
            "subject_id": "brand",
            "predicate": "named_as",
            "value": "Brand B",
            "statement": "The listing places Brand B beside Maker A's frame range.",
            "status": "manufacturer_claim",
            "scope": "company_context",
            "tier": "cited",
            "citations": [
                {
                    "source_id": "src-maker",
                    "snapshot_id": "snap-maker",
                    "locator": "Catalogue, opening line",
                    "quote": MAKER_QUOTE,
                }
            ],
            "premise_claim_ids": [],
            "conflicts_with": [],
        }
    )
    if linked:
        doc["edges"].append(
            {
                "id": "e-brand-frame",
                "source": "brand",
                "target": "frame",
                "relationship": "brand_context",
                "claim_ids": ["c-brand"],
            }
        )


def test_a_node_reached_only_through_a_context_edge_is_not_an_orphan(repo: Path) -> None:
    edit(
        repo / "research" / PRODUCT / "findings" / "frame.json",
        lambda doc: _add_brand(doc, linked=True),
    )
    assert run(repo) == 0
    assert "brand" in {n["id"] for n in bundle_of(repo)["nodes"]}


def test_a_new_node_linked_to_no_hero_is_still_an_orphan(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    edit(
        repo / "research" / PRODUCT / "findings" / "frame.json",
        lambda doc: _add_brand(doc, linked=False),
    )
    with pytest.raises(SystemExit, match="integrity failure"):
        run(repo)
    assert "orphan: node brand is not connected to a hero part or the product" in (
        capsys.readouterr().out
    )


def test_a_supply_link_resting_only_on_unverified_captures_fails_e6(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    def mark_maker_capture(doc: dict[str, Any]) -> None:
        snap = next(s for s in doc["snapshots"] if s["id"] == "snap-maker")
        snap["capture_method"] = "web_extraction_unverified"

    edit(repo / "research" / PRODUCT / "findings" / "frame.json", mark_maker_capture)
    with pytest.raises(SystemExit, match="integrity failure"):
        run(repo)
    out = capsys.readouterr().out
    assert "E6 edge e-maker-frame is a supply link that rests only on unverified captures" in out


def test_a_context_link_may_rest_on_unverified_captures(repo: Path) -> None:
    def mark_and_relabel(doc: dict[str, Any]) -> None:
        snap = next(s for s in doc["snapshots"] if s["id"] == "snap-maker")
        snap["capture_method"] = "web_extraction_unverified"
        for edge_id in ("e-maker-frame", "e-frame-bike"):
            next(e for e in doc["edges"] if e["id"] == edge_id)["relationship"] = "brand_context"

    edit(repo / "research" / PRODUCT / "findings" / "frame.json", mark_and_relabel)
    assert run(repo) == 0


def test_malformed_claim_reference_reports_owning_findings_file_and_fix(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    edit(
        repo / "research" / PRODUCT / "findings" / "frame.json",
        lambda doc: doc["claims"][1].update(premise_claim_ids=["missing-claim"]),
    )
    with pytest.raises(SystemExit, match="unknown claim 'missing-claim'") as exc:
        run(repo)
    out = capsys.readouterr().out + str(exc.value)
    assert "research/synth/findings/frame.json" in out
    assert "Fix: define the referenced claim" in out


def test_base_patch_claim_diagnostic_keeps_patch_file_provenance(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    write_json(
        repo / "research" / PRODUCT / "findings" / "base-patches.json",
        {
            "patches": [
                {
                    "op": "set_fields",
                    "collection": "claims",
                    "records": {"base-claim": {"statement": "A researcher captured this."}},
                    "reason": "Exercise provenance for a base claim changed by patch.",
                }
            ]
        },
    )
    with pytest.raises(SystemExit, match="integrity failure"):
        run(repo)
    out = capsys.readouterr().out
    assert "[research/synth/findings/base-patches.json]" in out
    assert "Fix: correct the statement, scope, status and citation" in out


def test_invalid_route_reports_owning_findings_file_and_allowed_modes(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    def add_invalid_route(doc: dict[str, Any]) -> None:
        doc["places"] = [
            {
                "id": place_id,
                "label": label,
                "lat": 0,
                "lon": 0,
                "country": "US",
                "precision": "country",
                "role": "company_context",
                "claim_ids": ["base-claim"],
                "node_ids": ["frame"],
            }
            for place_id, label in (("route-from", "Origin"), ("route-to", "Destination"))
        ]
        doc["routes"].append(
            {
                "id": "invalid-route",
                "from_place_id": "route-from",
                "to_place_id": "route-to",
                "mode": "teleport",
                "node_ids": ["frame"],
                "claim_ids": ["base-claim"],
                "tier": "cited",
            }
        )

    edit(repo / "research" / PRODUCT / "findings" / "frame.json", add_invalid_route)
    with pytest.raises(SystemExit, match="route invalid-route has invalid mode 'teleport'") as exc:
        run(repo)
    out = capsys.readouterr().out + str(exc.value)
    assert "research/synth/findings/frame.json" in out
    assert "Fix: set mode to one of: air, rail, road, sea, unknown" in out


def test_invalid_place_country_reports_source_and_corrective_action(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    edit(
        repo / "research" / PRODUCT / "findings" / "frame.json",
        lambda doc: doc["places"].append(
            {
                "id": "bad-country",
                "label": "Unverified location",
                "lat": 0,
                "lon": 0,
                "country": "ZZ",
                "precision": "country",
                "role": "company_context",
                "claim_ids": ["base-claim"],
                "node_ids": ["frame"],
            }
        ),
    )
    with pytest.raises(SystemExit, match="integrity failure"):
        run(repo)
    out = capsys.readouterr().out
    assert "[research/synth/findings/frame.json] place bad-country has country 'ZZ'" in out
    assert "Fix: use the ISO country code for the country where the place is located" in out


def test_invalid_process_order_reports_source_and_corrective_action(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    edit(
        repo / "research" / PRODUCT / "findings" / "frame.json",
        lambda doc: doc["processes"].append(
            {
                "id": "bad-order",
                "node_id": "frame",
                "order": 0,
                "title": "Frame production",
                "summary": "A source describes the frame process.",
                "place_id": None,
                "claim_ids": ["c-frame"],
            }
        ),
    )
    with pytest.raises(SystemExit, match="bad-order has an invalid order") as exc:
        run(repo)
    out = capsys.readouterr().out + str(exc.value)
    assert "research/synth/findings/frame.json" in out
    assert "Fix: use a positive integer order unique among this node’s process steps" in out


@pytest.mark.parametrize("product", ["synth", "second"])
def test_illustration_diagnostic_names_product_file_and_fix(
    tmp_path: Path, product: str, capsys: pytest.CaptureFixture[str]
) -> None:
    repo = build_repo(tmp_path, product)
    edit(
        repo / "research" / product / "findings" / "illustration.json",
        lambda doc: doc["parts"][0].update(group_id="missing-svg-group"),
    )
    with pytest.raises(SystemExit, match="group_id missing-svg-group is not an id") as exc:
        run(repo, "--product", product)
    out = capsys.readouterr().out + str(exc.value)
    assert f"research/{product}/findings/illustration.json" in out
    assert f"data/products/{product}/illustration.svg" in out
    assert "Fix: use a group ID present in the product SVG" in out
