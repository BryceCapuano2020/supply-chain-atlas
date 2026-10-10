#!/usr/bin/env python3
"""Keep a private, byte-preserving source capture and an auditable manifest.

This CLI is researcher-operated. The web server does not fetch arbitrary URLs.
Full publisher pages stay in gitignored research/, not the public product bundle.
"""
import argparse
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]


class TextExtractor(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []
        self.hidden = 0

    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style", "noscript"}:
            self.hidden += 1
        if tag in {"p", "div", "br", "li", "tr", "h1", "h2", "h3"}:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in {"script", "style", "noscript"} and self.hidden:
            self.hidden -= 1
        if tag in {"p", "div", "li", "tr"}:
            self.parts.append("\n")

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data)

    def text(self):
        return "\n".join(" ".join(line.split()) for line in "".join(self.parts).splitlines() if line.strip())


def capture(url, product, source):
    for value in [product, source]:
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,79}", value):
            raise ValueError("Product and source IDs must be lowercase safe slugs")
    if urlparse(url).scheme not in {"https", "http"}:
        raise ValueError("Only HTTP(S) source URLs are accepted")
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    directory = ROOT / "research" / product / "raw"
    directory.mkdir(parents=True, exist_ok=True)
    record = {"source_id": source, "requested_url": url, "retrieved_at": now, "capture_method": "direct_http", "status": "failed"}
    try:
        request = Request(url, headers={"User-Agent": "SupplyChainVisualizer personal research / source preservation"})
        with urlopen(request, timeout=30) as response:
            body = response.read(10_000_001)
            if len(body) > 10_000_000:
                raise ValueError("Source exceeds 10 MB capture limit")
            digest = hashlib.sha256(body).hexdigest()
            mime = response.headers.get_content_type()
            suffix = ".html" if "html" in mime else ".pdf" if mime == "application/pdf" else ".bin"
            filename = source + "-" + digest[:16] + suffix
            target = directory / filename
            target.write_bytes(body)
            record.update({"status": "captured", "final_url": response.geturl(), "http_status": response.status, "content_type": mime, "raw_path": str(target.relative_to(ROOT)), "raw_sha256": digest, "bytes": len(body), "etag": response.headers.get("ETag"), "last_modified": response.headers.get("Last-Modified")})
            if "html" in mime:
                parser = TextExtractor()
                parser.feed(body.decode(response.headers.get_content_charset() or "utf-8", errors="replace"))
                extracted = parser.text()
                textfile = directory / (source + "-" + digest[:16] + ".txt")
                textfile.write_text(extracted, encoding="utf-8")
                record.update({"extracted_text_path": str(textfile.relative_to(ROOT)), "extracted_text_sha256": hashlib.sha256(extracted.encode()).hexdigest(), "extraction_method": "stdlib HTMLParser; whitespace normalized; script/style/noscript excluded"})
    except (HTTPError, URLError, TimeoutError, ValueError, OSError) as exc:
        record["error"] = str(exc)
    manifest = directory.parent / "captures.jsonl"
    with manifest.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(record, ensure_ascii=False) + "\n")
    return record


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url")
    parser.add_argument("--product", required=True)
    parser.add_argument("--source", required=True)
    args = parser.parse_args()
    record = capture(args.url, args.product, args.source)
    print(json.dumps(record, indent=2))
    return 0 if record["status"] == "captured" else 1


if __name__ == "__main__":
    sys.exit(main())
