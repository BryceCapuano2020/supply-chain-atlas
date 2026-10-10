"""Pure parts and local-server behaviour of scripts/capture_source.py and audit_captures.py.

Scripts are loaded by path. Every test that writes captures points the script's ROOT at a
temporary directory, so nothing lands in the repository's research folder. Local servers stand
in for publishers; the address policy is relaxed for them, except where a test checks it.
"""

from __future__ import annotations

import contextlib
import hashlib
import importlib.util
import io
import json
import threading
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from types import ModuleType
from typing import Any

import pytest

SCRIPTS = Path(__file__).resolve().parents[3] / "scripts"


def load_script(name: str) -> ModuleType:
    spec = importlib.util.spec_from_file_location(f"script_{name}", SCRIPTS / f"{name}.py")
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


capture = load_script("capture_source")
audit = load_script("audit_captures")


# capture_source: pure helpers


@pytest.mark.parametrize(
    ("charset", "expected"),
    [
        (None, "utf-8"),
        ("", "utf-8"),
        ("ISO-8859-1", "iso8859-1"),
        ("utf-8", "utf-8"),
        ("bogus-9", "utf-8"),
        ("rot13", "utf-8"),
        ("hex", "utf-8"),
    ],
)
def test_text_encoding_uses_known_text_codecs_and_falls_back_to_utf8(
    charset: str | None, expected: str
) -> None:
    assert capture.text_encoding(charset) == expected


def test_text_extractor_drops_scripts_and_normalises_whitespace() -> None:
    parser = capture.TextExtractor()
    parser.feed(
        "<html><style>p{}</style><p>Frame   carbon</p><script>var x=1;</script>"
        "<li>T-700</li><noscript>hidden</noscript></html>"
    )
    text = parser.text()
    assert "Frame carbon" in text
    assert "T-700" in text
    assert "var x" not in text
    assert "hidden" not in text
    assert "\n\n" not in text


@pytest.mark.parametrize(
    ("address", "public"),
    [
        ("8.8.8.8", True),
        ("2606:4700:4700::1111", True),
        ("127.0.0.1", False),
        ("10.0.0.1", False),
        ("172.16.5.4", False),
        ("192.168.1.1", False),
        ("169.254.10.10", False),
        ("0.0.0.0", False),
        ("224.0.0.1", False),
        ("::1", False),
        ("fe80::1%en0", False),
        ("::ffff:127.0.0.1", False),
    ],
)
def test_only_global_addresses_are_public(address: str, public: bool) -> None:
    assert capture.is_public_address(address) is public


def test_a_non_address_is_a_value_error() -> None:
    with pytest.raises(ValueError):
        capture.is_public_address("not-an-address")


@pytest.mark.parametrize(
    "url",
    [
        "ftp://example.test/file",
        "file:///etc/hosts",
        "http://",
        "http://[::1",
        "http://127.0.0.1:1/",
        "http://[::1]/",
        "http://localhost:9/",
    ],
)
def test_check_target_refuses_non_http_missing_host_and_non_public_addresses(url: str) -> None:
    with pytest.raises(capture.Refused):
        capture.check_target(url)


def test_redirect_handler_refuses_non_public_and_non_http_targets() -> None:
    handler = capture.PublicRedirects()
    request = capture.Request("http://127.0.0.1/")
    for target in ("http://10.0.0.5/x", "file:///etc/hosts", "ftp://example.test/x"):
        with pytest.raises(capture.Refused):
            handler.redirect_request(request, None, 302, "Found", None, target)


def test_redirect_cap_is_five() -> None:
    assert capture.MAX_REDIRECTS == 5
    assert capture.PublicRedirects.max_redirections == 5


def test_manifest_path_uses_product_folder_or_rejects_file() -> None:
    assert capture.manifest_path("xlab-rs7").parts[-3:] == (
        "research",
        "xlab-rs7",
        "captures.jsonl",
    )
    assert capture.manifest_path("../etc").name == "captures-rejected.jsonl"
    assert capture.manifest_path(None).name == "captures-rejected.jsonl"


# capture_source: local server behaviour


class Site:
    """Routes a local HTTP server answers from. Bodies may name {base} in headers."""

    def __init__(self) -> None:
        self.base = ""
        self.routes: dict[str, tuple[int, dict[str, str], bytes]] = {}


def _handler(site: Site) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            status, headers, body = site.routes.get(self.path, (404, {}, b"missing"))
            self.send_response(status)
            for name, value in headers.items():
                self.send_header(name, value.replace("{base}", site.base))
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, format: str, *args: object) -> None:
            return

    return Handler


@pytest.fixture
def site(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Iterator[Site]:
    monkeypatch.setattr(capture, "ROOT", tmp_path)
    monkeypatch.setattr(capture, "is_public_address", lambda address: True)
    state = Site()
    server = ThreadingHTTPServer(("127.0.0.1", 0), _handler(state))
    state.base = f"http://127.0.0.1:{server.server_address[1]}"
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    state.routes["/page"] = (
        200,
        {"Content-Type": "text/html; charset=iso-8859-1"},
        "<html><p>Frame Café T-700</p></html>".encode("latin-1"),
    )
    try:
        yield state
    finally:
        server.shutdown()
        server.server_close()


def _rows(root: Path, product: str) -> list[dict[str, Any]]:
    manifest = root / "research" / product / "captures.jsonl"
    return [json.loads(line) for line in manifest.read_text(encoding="utf-8").splitlines()]


def _rejected(root: Path) -> list[dict[str, Any]]:
    manifest = root / "research" / "captures-rejected.jsonl"
    return [json.loads(line) for line in manifest.read_text(encoding="utf-8").splitlines()]


def test_capture_keeps_raw_bytes_and_extracted_text(site: Site, tmp_path: Path) -> None:
    record = capture.capture(f"{site.base}/page", "xlab-test", "retailer")
    assert record["status"] == "captured"
    assert record["text_encoding"] == "iso8859-1"
    raw = tmp_path / record["raw_path"]
    assert raw.read_bytes() == site.routes["/page"][2]
    assert hashlib.sha256(raw.read_bytes()).hexdigest() == record["raw_sha256"]
    extracted = (tmp_path / record["extracted_text_path"]).read_text(encoding="utf-8")
    assert "Café T-700" in extracted
    rows = _rows(tmp_path, "xlab-test")
    assert [row["status"] for row in rows] == ["captured"]


def test_unknown_or_non_text_charset_falls_back_to_utf8(site: Site) -> None:
    body = "Café T-700".encode()
    for charset in ("bogus-9", "rot13"):
        site.routes["/utf"] = (200, {"Content-Type": f"text/html; charset={charset}"}, body)
        record = capture.capture(f"{site.base}/utf", "xlab-test", "retailer")
        assert record["status"] == "captured"
        assert record["text_encoding"] == "utf-8"


def test_five_redirects_are_followed(site: Site) -> None:
    for index in range(1, 5):
        site.routes[f"/h{index}"] = (302, {"Location": f"{site.base}/h{index + 1}"}, b"")
    site.routes["/h5"] = (302, {"Location": f"{site.base}/page"}, b"")
    record = capture.capture(f"{site.base}/h1", "xlab-test", "retailer")
    assert record["status"] == "captured"


def test_sixth_redirect_is_refused_by_the_cap(site: Site) -> None:
    for index in range(1, 6):
        site.routes[f"/h{index}"] = (302, {"Location": f"{site.base}/h{index + 1}"}, b"")
    site.routes["/h6"] = (302, {"Location": f"{site.base}/page"}, b"")
    record = capture.capture(f"{site.base}/h1", "xlab-test", "retailer")
    assert record["status"] == "failed"
    assert "error" in record


def test_redirect_to_a_file_url_is_refused(site: Site) -> None:
    # urllib stops non-web schemes itself before the handler runs, so the run is a failure.
    site.routes["/to-file"] = (302, {"Location": "file:///etc/hosts"}, b"")
    record = capture.capture(f"{site.base}/to-file", "xlab-test", "retailer")
    assert record["status"] == "failed"
    assert "not allowed" in record["error"]


def test_redirect_to_a_non_public_address_is_refused(
    site: Site, monkeypatch: pytest.MonkeyPatch
) -> None:
    answers = iter([True, False])
    monkeypatch.setattr(capture, "is_public_address", lambda address: next(answers))
    site.routes["/to-private"] = (302, {"Location": f"{site.base}/page"}, b"")
    record = capture.capture(f"{site.base}/to-private", "xlab-test", "retailer")
    assert record["status"] == "refused"
    assert "non-public" in record["error"]


def test_initial_loopback_url_is_refused_without_a_fetch(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setattr(capture, "ROOT", tmp_path)
    record = capture.capture("http://127.0.0.1:9/page", "xlab-test", "retailer")
    assert record["status"] == "refused"
    assert not (tmp_path / "research" / "xlab-test" / "raw").exists()
    assert [row["status"] for row in _rows(tmp_path, "xlab-test")] == ["refused"]


def test_oversized_body_fails_and_is_still_recorded(
    site: Site, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setattr(capture, "MAX_BYTES", 10)
    record = capture.capture(f"{site.base}/page", "xlab-test", "retailer")
    assert record["status"] == "failed"
    assert "10 MB" in record["error"]
    assert len(_rows(tmp_path, "xlab-test")) == 1


class _Drip:
    """A response that always has more bytes, so only the deadline can end the read."""

    def read(self, size: int) -> bytes:
        return b"x" * size


def test_body_read_stops_once_the_deadline_has_passed() -> None:
    with pytest.raises(TimeoutError, match="deadline"):
        capture._read_body(_Drip(), deadline=0.0)


def test_body_read_stops_at_the_size_cap(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(capture, "MAX_BYTES", 100)
    with pytest.raises(ValueError, match="10 MB"):
        capture._read_body(_Drip(), deadline=float("inf"))


def test_manifest_row_is_written_when_a_run_fails_after_the_raw_file(
    site: Site, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    def explode(self: object, data: str) -> None:
        raise RuntimeError("extractor broke")

    monkeypatch.setattr(capture.TextExtractor, "feed", explode)
    with pytest.raises(RuntimeError, match="extractor broke"):
        capture.capture(f"{site.base}/page", "xlab-test", "retailer")
    (row,) = _rows(tmp_path, "xlab-test")
    assert row["status"] == "captured"
    assert (tmp_path / row["raw_path"]).is_file()


def test_bad_arguments_are_refused_and_recorded_in_the_rejects_file(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setattr(capture, "ROOT", tmp_path)
    record = capture.capture("https://example.test/x", "Bad Product", "retailer")
    assert record["status"] == "refused"
    other = capture.capture("ftp://example.test/x", "good-product", "retailer")
    assert other["status"] == "refused"
    assert [row["status"] for row in _rejected(tmp_path)] == ["refused"]
    (row,) = _rows(tmp_path, "good-product")
    assert row["status"] == "refused"
    assert row["error"].startswith("Only HTTP(S)")


def test_argument_error_on_the_command_line_is_recorded(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setattr(capture, "ROOT", tmp_path)
    with pytest.raises(SystemExit) as exc, contextlib.redirect_stderr(io.StringIO()):
        capture.main(["https://example.test/x"])
    assert exc.value.code == 2
    (row,) = _rejected(tmp_path)
    assert row["status"] == "refused"
    assert row["error"] == "Invalid command line arguments"


def test_main_prints_the_record_and_exits_zero_on_capture(
    site: Site, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    assert (
        capture.main([f"{site.base}/page", "--product", "xlab-test", "--source", "retailer"]) == 0
    )
    printed = json.loads(capsys.readouterr().out)
    assert printed["status"] == "captured"


# audit_captures: pure comparison and manifest handling


@pytest.fixture
def research(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Path:
    monkeypatch.setattr(audit, "ROOT", tmp_path)
    monkeypatch.setattr(audit, "RESEARCH", tmp_path / "research")
    return tmp_path


def _write_capture(
    root: Path,
    source_id: str,
    url: str,
    text: str,
    retrieved_at: str = "2026-10-10T03:00:00Z",
) -> dict[str, Any]:
    raw_bytes = text.encode("utf-8")
    digest = hashlib.sha256(raw_bytes).hexdigest()
    folder = root / "research" / "xlab-test" / "raw"
    folder.mkdir(parents=True, exist_ok=True)
    raw = folder / f"{source_id}-{digest[:16]}.html"
    raw.write_bytes(raw_bytes)
    extracted = folder / f"{source_id}-{digest[:16]}.txt"
    extracted.write_text(text, encoding="utf-8")
    return {
        "source_id": source_id,
        "requested_url": url,
        "retrieved_at": retrieved_at,
        "status": "captured",
        "raw_path": str(raw.relative_to(root)),
        "raw_sha256": digest,
        "extracted_text_path": str(extracted.relative_to(root)),
        "extracted_text_sha256": hashlib.sha256(text.encode("utf-8")).hexdigest(),
        "extraction_method": "test",
    }


def _bundle(
    *citations: tuple[str, str], url: str | None = "https://shop.test/bike"
) -> dict[str, Any]:
    sources = [{"id": "shop", "url": url, "kind": "retailer"}]
    claims = [
        {
            "id": f"claim-{index}",
            "citations": [{"source_id": source_id, "quote": quote}],
        }
        for index, (source_id, quote) in enumerate(citations)
    ]
    return {"sources": sources, "claims": claims}


def _write_manifest(root: Path, rows: list[dict[str, Any]]) -> Path:
    manifest = root / "manifest.jsonl"
    manifest.write_text("\n".join(json.dumps(row) for row in rows) + "\n", encoding="utf-8")
    return manifest


def test_read_manifest_reports_lines_that_are_not_objects(research: Path) -> None:
    manifest = research / "manifest.jsonl"
    manifest.write_text('{"status": "x"}\n\nnot json\n[1, 2]\n', encoding="utf-8")
    records, failures = audit.read_manifest(manifest)
    assert records == [{"status": "x"}]
    assert [failure["problem"] for failure in failures] == [
        "Manifest line is not JSON",
        "Manifest line is not an object",
    ]


def test_latest_capture_wins_for_the_same_source_and_url(research: Path) -> None:
    url = "https://shop.test/bike"
    old = _write_capture(research, "shop", url, "Frame Café T-700 old", "2026-10-01T00:00:00Z")
    new = _write_capture(research, "shop", url, "Frame Café T-700 new", "2026-10-09T00:00:00Z")
    captures, failures = audit.latest_captures([new, old])
    assert failures == []
    record, text = captures[("shop", url)]
    assert text.endswith("new")
    assert record["retrieved_at"] == "2026-10-09T00:00:00Z"


def test_capture_for_another_source_id_is_not_used(research: Path) -> None:
    url = "https://shop.test/bike"
    other = _write_capture(research, "other", url, "Frame Café T-700")
    captures, _ = audit.latest_captures([other])
    results = audit.compare(_bundle(("shop", "Frame Café")), captures)
    assert results[0]["result"] == "no_direct_text_capture"


def test_tampered_raw_capture_is_a_failure_and_not_compared(research: Path) -> None:
    row = _write_capture(research, "shop", "https://shop.test/bike", "Frame Café T-700")
    (research / row["raw_path"]).write_bytes(b"tampered")
    captures, failures = audit.latest_captures([row])
    assert captures == {}
    assert "hash mismatch" in failures[0]["problem"]


def test_raw_path_outside_research_is_a_failure(research: Path) -> None:
    row = _write_capture(research, "shop", "https://shop.test/bike", "Frame Café T-700")
    row["raw_path"] = "../../etc/hosts"
    captures, failures = audit.latest_captures([row])
    assert captures == {}
    assert failures and "hash mismatch" in failures[0]["problem"]


def test_incomplete_captured_row_is_a_failure_not_a_crash(research: Path) -> None:
    captures, failures = audit.latest_captures([{"status": "captured", "raw_path": "x"}])
    assert captures == {}
    assert failures[0]["problem"] == "Row is incomplete"


def test_compare_classifies_each_quote_and_never_raises_on_unknown_sources(research: Path) -> None:
    url = "https://shop.test/bike"
    row = _write_capture(research, "shop", url, "Frame   Café T-700 is listed.")
    captures, _ = audit.latest_captures([row])
    bundle = _bundle(
        ("shop", "Café T-700"),
        ("shop", "Frame Café T-700"),
        ("shop", "never printed here"),
        ("ghost", "Frame Café"),
    )
    results = audit.compare(bundle, captures)
    assert [item["result"] for item in results] == [
        "exact_text_match",
        "whitespace_normalized_match",
        "manual_review_needed",
        "unknown_source",
    ]


def test_source_without_public_url_has_no_direct_capture(research: Path) -> None:
    row = _write_capture(research, "shop", "https://shop.test/bike", "Frame Café T-700")
    captures, _ = audit.latest_captures([row])
    results = audit.compare(_bundle(("shop", "Frame"), url=None), captures)
    assert results[0]["result"] == "no_direct_text_capture"


def test_main_exit_status_follows_capture_integrity(
    research: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    url = "https://shop.test/bike"
    row = _write_capture(research, "shop", url, "Frame Café T-700")
    bundle_path = research / "bundle.json"
    bundle_path.write_text(json.dumps(_bundle(("shop", "Frame Café"))), encoding="utf-8")
    manifest = _write_manifest(research, [row])
    assert audit.main([str(bundle_path), "--manifest", str(manifest)]) == 0
    report = json.loads(capsys.readouterr().out)
    assert report["citation_comparison_counts"] == {"exact_text_match": 1}
    assert report["original_capture_integrity_ok"] is True

    (research / row["raw_path"]).write_bytes(b"changed")
    assert audit.main([str(bundle_path), "--manifest", str(manifest)]) == 1
    report = json.loads(capsys.readouterr().out)
    assert report["original_capture_integrity_ok"] is False


def test_main_does_not_crash_on_citations_to_unknown_sources(
    research: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    bundle_path = research / "bundle.json"
    bundle_path.write_text(json.dumps(_bundle(("ghost", "Frame Café"))), encoding="utf-8")
    manifest = _write_manifest(research, [])
    assert audit.main([str(bundle_path), "--manifest", str(manifest)]) == 0
    report = json.loads(capsys.readouterr().out)
    assert report["citation_comparison_counts"] == {"unknown_source": 1}


def test_limit_text_states_what_the_comparison_does_not_prove() -> None:
    assert "neither absence nor presence" in audit.LIMIT
