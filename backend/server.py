"""Loopback-only stdlib HTTP API and static frontend server."""

from __future__ import annotations

import hmac
import hashlib
import json
import mimetypes
import os
import re
import sys
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

from .integrity import strict_json_loads, validate_bundle
from .storage import BundleStore, PROJECT_ROOT


MAX_BODY_BYTES = 5 * 1024 * 1024
SAFE_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$")
ADMIN_TOKEN_ENV = "SCV_ADMIN_TOKEN"


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


class Handler(BaseHTTPRequestHandler):
    server_version = "SupplyChainVisualizer/1.0"

    @property
    def store(self) -> BundleStore:
        return self.server.bundle_store  # type: ignore[attr-defined]

    def log_message(self, fmt: str, *args: object) -> None:
        # Avoid logging bearer tokens or user-supplied request bodies.
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    def _send_json(self, status: int, value: object, raw: str | None = None) -> None:
        payload = raw.encode("utf-8") if raw is not None else json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(payload)

    def _error(self, status: int, message: str, findings: list[dict[str, str]] | None = None) -> None:
        obj: dict[str, object] = {"error": message}
        if findings is not None:
            obj["findings"] = findings
        self._send_json(status, obj)

    def _authenticated(self) -> bool:
        expected = os.environ.get(ADMIN_TOKEN_ENV)
        # An unset or empty secret disables all admin access; there is no default credential.
        if not expected:
            return False
        received = self.headers.get("Authorization", "")
        prefix = "Bearer "
        if not received.startswith(prefix):
            return False
        # compare_digest(str, str) raises for non-ASCII values. Compare encoded
        # bytes so malformed/non-ASCII credentials fail closed with 401.
        return hmac.compare_digest(received[len(prefix):].encode("utf-8"), expected.encode("utf-8"))

    def _admin_guard(self) -> bool:
        if self._authenticated():
            return True
        self._error(401, "Authentication required.")
        return False

    def _read_body(self) -> tuple[str, object] | None:
        length_text = self.headers.get("Content-Length")
        try:
            length = int(length_text or "0")
        except ValueError:
            self._error(422, "Invalid Content-Length.", [{"code": "body_length", "path": "$", "message": "Content-Length must be a non-negative integer.", "severity": "error"}])
            return None
        if length < 0 or length > MAX_BODY_BYTES:
            self._error(422, "Request body is too large or invalid.", [{"code": "body_size", "path": "$", "message": f"Body must be between 0 and {MAX_BODY_BYTES} bytes.", "severity": "error"}])
            return None
        raw_bytes = self.rfile.read(length)
        if len(raw_bytes) != length:
            self._error(422, "Incomplete request body.", [{"code": "body_read", "path": "$", "message": "Request body ended before Content-Length bytes were received.", "severity": "error"}])
            return None
        try:
            raw_text = raw_bytes.decode("utf-8")
            value = strict_json_loads(raw_text)
        except (UnicodeDecodeError, json.JSONDecodeError, ValueError):
            self._error(422, "Request body must be valid UTF-8 JSON.", [{"code": "invalid_json", "path": "$", "message": "Could not parse request body as UTF-8 JSON.", "severity": "error"}])
            return None
        return raw_text, value

    def do_GET(self) -> None:  # noqa: N802
        path = urlsplit(self.path).path
        if path == "/api/health":
            self._send_json(200, {"status": "ok"})
            return
        if path == "/api/admin/health":
            if self._admin_guard():
                self._send_json(200, {"authenticated": True})
            return
        if path.startswith("/api/admin/"):
            if not self._admin_guard():
                return
            if path == "/api/admin/drafts":
                self._send_json(200, self.store.list_drafts())
                return
            match = re.fullmatch(r"/api/admin/drafts/([^/]+)", path)
            if match:
                draft_id = match.group(1)
                if not SAFE_ID.fullmatch(draft_id):
                    self._error(404, "Draft not found.")
                    return
                result = self.store.get_draft(draft_id)
                if result is None:
                    self._error(404, "Draft not found.")
                    return
                raw, _stored_integrity = result
                self._send_json(200, None, raw=raw)
                return
            self._error(404, "Resource not found.")
            return
        if path == "/api/products":
            self._send_json(200, self.store.list_published())
            return
        match = re.fullmatch(r"/api/products/([^/]+)(/integrity)?", path)
        if match:
            product_id, integrity_suffix = match.groups()
            if not SAFE_ID.fullmatch(product_id):
                self._error(404, "Product not found.")
                return
            result = self.store.get_published(product_id)
            if result is None:
                self._error(404, "Product not found.")
                return
            raw, stored_integrity = result
            if integrity_suffix:
                try:
                    bundle = json.loads(raw)
                except json.JSONDecodeError:
                    self._error(500, "Published bundle storage is corrupt.")
                    return
                # Recompute on read so a report never becomes a truth guarantee and
                # catches any local-store corruption after publication.
                report = validate_bundle(bundle)
                # bundle_sha256 is the canonical parsed-JSON digest from the gate;
                # raw_sha256 fingerprints the exact UTF-8 bytes returned by GET.
                report["raw_sha256"] = hashlib.sha256(raw.encode("utf-8")).hexdigest()
                self._send_json(200, report)
            else:
                self._send_json(200, None, raw=raw)
            return
        self._serve_static(path)

    def do_HEAD(self) -> None:  # noqa: N802
        self.do_GET()

    def do_POST(self) -> None:  # noqa: N802
        path = urlsplit(self.path).path
        if not path.startswith("/api/admin/"):
            self._error(404, "Resource not found.")
            return
        if not self._admin_guard():
            return
        if path == "/api/admin/drafts":
            result = self._read_body()
            if result is None:
                return
            raw, bundle = result
            integrity = validate_bundle(bundle)
            if not integrity["ok"]:
                self._error(422, "Bundle failed integrity validation.", integrity["findings"])
                return
            draft_id = __import__("uuid").uuid4().hex
            self.store.add_draft(draft_id, bundle, raw, integrity, _now())
            self._send_json(201, {"id": draft_id, "integrity": integrity})
            return
        match = re.fullmatch(r"/api/admin/drafts/([^/]+)/publish", path)
        if match:
            draft_id = match.group(1)
            if not SAFE_ID.fullmatch(draft_id):
                self._error(404, "Draft not found.")
                return
            draft = self.store.get_draft(draft_id)
            if draft is None:
                self._error(404, "Draft not found.")
                return
            raw, _previous_report = draft
            try:
                bundle = strict_json_loads(raw)
            except (json.JSONDecodeError, ValueError):
                self._error(422, "Stored draft is not valid JSON.", [{"code": "invalid_json", "path": "$", "message": "Stored draft could not be parsed.", "severity": "error"}])
                return
            # Revalidate immediately before publishing; drafts and published bundles
            # have separate rows, so editing a draft never mutates a live bundle.
            integrity = validate_bundle(bundle)
            if not integrity["ok"]:
                self._error(422, "Bundle failed integrity validation.", integrity["findings"])
                return
            product_id = self.store.publish(draft_id, raw, integrity, _now())
            if product_id is None:
                self._error(404, "Draft not found.")
                return
            self._send_json(200, {"id": product_id, "integrity": integrity})
            return
        self._error(404, "Resource not found.")

    def _serve_static(self, request_path: str) -> None:
        decoded = unquote(request_path)
        if "\x00" in decoded or "\\" in decoded:
            self._error(404, "Resource not found.")
            return
        pieces = decoded.split("/")
        if any(piece in (".", "..") for piece in pieces):
            self._error(404, "Resource not found.")
            return
        rel = decoded.lstrip("/") or "index.html"
        if rel.startswith("api/"):
            self._error(404, "Resource not found.")
            return
        frontend = (PROJECT_ROOT / "frontend").resolve()
        target = (frontend / rel).resolve()
        try:
            target.relative_to(frontend)
        except ValueError:
            self._error(404, "Resource not found.")
            return
        if target.is_dir():
            target = (target / "index.html").resolve()
        if not target.is_file():
            self._error(404, "Resource not found.")
            return
        try:
            payload = target.read_bytes()
        except OSError:
            self._error(404, "Resource not found.")
            return
        content_type = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        self.send_response(200)
        self.send_header("Content-Type", content_type + ("; charset=utf-8" if content_type.startswith("text/") or content_type in ("application/javascript", "application/json") else ""))
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(payload)


class LocalServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, address: tuple[str, int], store: BundleStore | None = None):
        super().__init__(address, Handler)
        self.bundle_store = store or BundleStore()


def main() -> None:
    host = "127.0.0.1"
    port = int(os.environ.get("SCV_PORT", "8080"))
    if host not in ("127.0.0.1", "localhost"):
        raise RuntimeError("Server must bind to loopback only.")
    server = LocalServer((host, port))
    print(f"Supply Chain Visualizer: http://{host}:{port}")
    print("Admin routes are disabled until SCV_ADMIN_TOKEN is set in the environment.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
