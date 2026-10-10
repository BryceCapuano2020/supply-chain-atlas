#!/usr/bin/env python3
"""Keep a private, byte-preserving source capture and an auditable manifest.

This CLI is researcher-operated. The web server does not fetch arbitrary URLs.
Full publisher pages stay in gitignored research/, not the public product bundle.

Every run appends one row to a manifest, including refused and failed runs. Redirects and the
initial URL must resolve only to public addresses over http(s); at most 5 redirects are
followed; the whole capture must finish within 60 seconds.
"""

from __future__ import annotations

import argparse
import codecs
import hashlib
import ipaddress
import json
import re
import socket
import sys
import time
from datetime import UTC, datetime
from html.parser import HTMLParser
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener

ROOT = Path(__file__).resolve().parents[1]
MAX_BYTES = 10_000_000
MAX_REDIRECTS = 5
DEADLINE_SECONDS = 60.0
SOCKET_TIMEOUT_SECONDS = 30.0
SAFE_ID = re.compile(r"[a-z0-9][a-z0-9-]{0,79}")
USER_AGENT = "SupplyChainVisualizer personal research / source preservation"


class Refused(ValueError):
    """The request breaks the capture policy. It is recorded and nothing is fetched."""


class TextExtractor(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.hidden = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in {"script", "style", "noscript"}:
            self.hidden += 1
        if tag in {"p", "div", "br", "li", "tr", "h1", "h2", "h3"}:
            self.parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        if tag in {"script", "style", "noscript"} and self.hidden:
            self.hidden -= 1
        if tag in {"p", "div", "li", "tr"}:
            self.parts.append("\n")

    def handle_data(self, data: str) -> None:
        if not self.hidden:
            self.parts.append(data)

    def text(self) -> str:
        lines = "".join(self.parts).splitlines()
        return "\n".join(" ".join(line.split()) for line in lines if line.strip())


def text_encoding(charset: str | None) -> str:
    """The response charset when it names a text codec, otherwise UTF-8.

    Encoding the empty string rejects codecs that are not text encodings (rot13, hex, base64).
    """
    if charset:
        try:
            "".encode(charset)
            return codecs.lookup(charset).name
        except LookupError:
            pass
    return "utf-8"


def is_public_address(address: str) -> bool:
    """True only for a globally routable address. Raises ValueError for a non-address."""
    ip: ipaddress.IPv4Address | ipaddress.IPv6Address = ipaddress.ip_address(
        address.split("%", 1)[0]
    )
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    return ip.is_global and not (
        ip.is_loopback
        or ip.is_private
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def check_target(url: str) -> None:
    """Refuse unless the URL is http(s) and every address its host resolves to is public.

    The addresses checked here are the ones resolved now. Connecting resolves the name again,
    so this check narrows the risk rather than removing it.
    """
    try:
        parts = urlparse(url)
        port = parts.port
    except ValueError as exc:
        raise Refused(f"Malformed URL: {exc}") from exc
    if parts.scheme not in {"http", "https"}:
        raise Refused("Only HTTP(S) URLs are accepted")
    if not parts.hostname:
        raise Refused("URL has no host")
    default_port = 443 if parts.scheme == "https" else 80
    try:
        infos = socket.getaddrinfo(parts.hostname, port or default_port, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise Refused(f"Host does not resolve: {exc}") from exc
    for info in infos:
        address = str(info[4][0])
        try:
            public = is_public_address(address)
        except ValueError as exc:
            raise Refused(f"Unrecognised address for host {parts.hostname}") from exc
        if not public:
            raise Refused(f"Refusing non-public address for host {parts.hostname}")


class PublicRedirects(HTTPRedirectHandler):
    """Follows at most MAX_REDIRECTS redirects, each hop checked by check_target."""

    max_redirections = MAX_REDIRECTS

    def redirect_request(
        self, req: Any, fp: Any, code: int, msg: str, headers: Any, newurl: str
    ) -> Any:
        check_target(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def _check_arguments(url: str, product: str, source: str) -> None:
    for value in (product, source):
        if not SAFE_ID.fullmatch(value):
            raise Refused("Product and source IDs must be lowercase safe slugs")
    if urlparse(url).scheme not in {"https", "http"}:
        raise Refused("Only HTTP(S) source URLs are accepted")


def manifest_path(product: str | None) -> Path:
    """The product's manifest, or the shared rejects file when the product ID is unusable."""
    if product is not None and SAFE_ID.fullmatch(product):
        return ROOT / "research" / product / "captures.jsonl"
    return ROOT / "research" / "captures-rejected.jsonl"


def append_manifest(path: Path, record: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(record, ensure_ascii=False) + "\n")


def _now() -> str:
    return datetime.now(UTC).isoformat().replace("+00:00", "Z")


def _read_body(response: Any, deadline: float) -> bytes:
    chunks: list[bytes] = []
    total = 0
    while True:
        if time.monotonic() > deadline:
            raise TimeoutError("Capture exceeded the 60 second deadline")
        chunk: bytes = response.read(65_536)
        if not chunk:
            return b"".join(chunks)
        total += len(chunk)
        if total > MAX_BYTES:
            raise ValueError("Source exceeds 10 MB capture limit")
        chunks.append(chunk)


def capture(url: str, product: str, source: str) -> dict[str, Any]:
    started = time.monotonic()
    record: dict[str, Any] = {
        "source_id": source,
        "requested_url": url,
        "retrieved_at": _now(),
        "capture_method": "direct_http",
        "status": "failed",
    }
    manifest = manifest_path(product)
    try:
        _check_arguments(url, product, source)
        check_target(url)
        directory = ROOT / "research" / product / "raw"
        directory.mkdir(parents=True, exist_ok=True)
        opener = build_opener(PublicRedirects)
        request = Request(url, headers={"User-Agent": USER_AGENT})
        timeout = min(SOCKET_TIMEOUT_SECONDS, DEADLINE_SECONDS)
        with opener.open(request, timeout=timeout) as response:
            body = _read_body(response, started + DEADLINE_SECONDS)
            digest = hashlib.sha256(body).hexdigest()
            mime = response.headers.get_content_type()
            suffix = ".html" if "html" in mime else ".pdf" if mime == "application/pdf" else ".bin"
            target = directory / (source + "-" + digest[:16] + suffix)
            target.write_bytes(body)
            record.update(
                {
                    "status": "captured",
                    "final_url": response.geturl(),
                    "http_status": response.status,
                    "content_type": mime,
                    "raw_path": str(target.relative_to(ROOT)),
                    "raw_sha256": digest,
                    "bytes": len(body),
                    "etag": response.headers.get("ETag"),
                    "last_modified": response.headers.get("Last-Modified"),
                }
            )
            if "html" in mime:
                encoding = text_encoding(response.headers.get_content_charset())
                parser = TextExtractor()
                parser.feed(body.decode(encoding, errors="replace"))
                extracted = parser.text()
                textfile = directory / (source + "-" + digest[:16] + ".txt")
                textfile.write_text(extracted, encoding="utf-8")
                record.update(
                    {
                        "extracted_text_path": str(textfile.relative_to(ROOT)),
                        "extracted_text_sha256": hashlib.sha256(extracted.encode()).hexdigest(),
                        "extraction_method": "stdlib HTMLParser; whitespace normalized; "
                        "script/style/noscript excluded",
                        "text_encoding": encoding,
                    }
                )
    except Refused as exc:
        record.update(status="refused", error=str(exc))
    except (HTTPError, URLError, TimeoutError, ValueError, OSError) as exc:
        record["error"] = str(exc)
    finally:
        append_manifest(manifest, record)
    return record


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url")
    parser.add_argument("--product", required=True)
    parser.add_argument("--source", required=True)
    try:
        args = parser.parse_args(argv)
    except SystemExit as exc:
        if exc.code:
            append_manifest(
                manifest_path(None),
                {
                    "retrieved_at": _now(),
                    "capture_method": "direct_http",
                    "status": "refused",
                    "error": "Invalid command line arguments",
                },
            )
        raise
    record = capture(args.url, args.product, args.source)
    print(json.dumps(record, indent=2))
    return 0 if record["status"] == "captured" else 1


if __name__ == "__main__":
    sys.exit(main())
