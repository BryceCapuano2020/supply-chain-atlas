from __future__ import annotations

import json
import hashlib
import os
import socket
import tempfile
import unittest
from contextlib import redirect_stdout
from io import StringIO
from types import SimpleNamespace

from backend.server import Handler
from backend.publish import main as publish_main
from backend.storage import BundleStore
from test_integrity import valid_bundle


class ServerTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.store = BundleStore(os.path.join(self.tmp.name, "private.sqlite3"))
        self.server = SimpleNamespace(bundle_store=self.store)
        self.old_token = os.environ.pop("SCV_ADMIN_TOKEN", None)

    def tearDown(self):
        if self.old_token is not None:
            os.environ["SCV_ADMIN_TOKEN"] = self.old_token
        else:
            os.environ.pop("SCV_ADMIN_TOKEN", None)
        self.tmp.cleanup()

    def request(self, path, method="GET", obj=None, token=None, raw=None):
        data = raw.encode("utf-8") if raw is not None else (json.dumps(obj, ensure_ascii=False).encode("utf-8") if obj is not None else None)
        headers = {}
        if data is not None:
            headers["Content-Type"] = "application/json"
        if token:
            headers["Authorization"] = "Bearer " + token
        if data is not None:
            headers["Content-Length"] = str(len(data))
        request_line = f"{method} {path} HTTP/1.1\r\n"
        header_block = "".join(f"{key}: {value}\r\n" for key, value in headers.items())
        payload = request_line.encode("ascii") + (header_block + "Connection: close\r\n\r\n").encode("latin-1") + (data or b"")
        client, server_sock = socket.socketpair()
        client.settimeout(2)
        try:
            client.sendall(payload)
            client.shutdown(socket.SHUT_WR)
            Handler(server_sock, ("127.0.0.1", 12345), self.server)
            response = bytearray()
            while b"\r\n\r\n" not in response:
                chunk = client.recv(65536)
                if not chunk:
                    break
                response.extend(chunk)
            if b"\r\n\r\n" in response:
                header_bytes, body = bytes(response).split(b"\r\n\r\n", 1)
                content_length = 0
                for line in header_bytes.split(b"\r\n")[1:]:
                    if line.lower().startswith(b"content-length:"):
                        content_length = int(line.split(b":", 1)[1].strip())
                while len(body) < content_length:
                    chunk = client.recv(content_length - len(body))
                    if not chunk:
                        break
                    body += chunk
                response = bytearray(header_bytes + b"\r\n\r\n" + body)
        finally:
            client.close()
            server_sock.close()
        head, body = bytes(response).split(b"\r\n\r\n", 1)
        status = int(head.split(b"\r\n", 1)[0].split()[1])
        response_headers = {}
        for line in head.split(b"\r\n")[1:]:
            if b":" in line:
                key, value = line.split(b":", 1)
                response_headers[key.decode().lower()] = value.decode().strip()
        return status, body, response_headers

    def test_public_health_and_private_unpublished_drafts(self):
        status, body, _ = self.request("/api/health")
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body), {"status": "ok"})
        status, body, _ = self.request("/api/admin/drafts")
        self.assertEqual(status, 401)
        os.environ["SCV_ADMIN_TOKEN"] = "secret-test-token"
        status, body, _ = self.request("/api/admin/drafts", token="secret-test-token")
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body), [])

    def test_non_ascii_bearer_header_fails_closed_with_401(self):
        os.environ["SCV_ADMIN_TOKEN"] = "secret-test-token"
        status, body, _ = self.request("/api/admin/drafts", token="sécret")
        self.assertEqual(status, 401, body)

    def test_draft_publish_returns_exact_bundle_and_is_independent(self):
        os.environ["SCV_ADMIN_TOKEN"] = "secret-test-token"
        bundle = valid_bundle()
        raw = json.dumps(bundle, ensure_ascii=False, indent=2) + "\n"
        status, body, _ = self.request("/api/admin/drafts", method="POST", raw=raw, token="secret-test-token")
        self.assertEqual(status, 201, body)
        draft_id = json.loads(body)["id"]
        status, draft_raw, _ = self.request(f"/api/admin/drafts/{draft_id}", token="secret-test-token")
        self.assertEqual(status, 200)
        self.assertEqual(draft_raw.decode("utf-8"), raw)
        status, products_raw, _ = self.request("/api/products")
        self.assertEqual(json.loads(products_raw), [])
        status, publish_raw, _ = self.request(f"/api/admin/drafts/{draft_id}/publish", method="POST", obj={}, token="secret-test-token")
        self.assertEqual(status, 200, publish_raw)
        status, published_raw, _ = self.request("/api/products/test-bike")
        self.assertEqual(status, 200)
        self.assertEqual(published_raw.decode("utf-8"), raw)
        status, integrity_raw, _ = self.request("/api/products/test-bike/integrity")
        integrity = json.loads(integrity_raw)
        self.assertTrue(integrity["ok"])
        self.assertEqual(integrity["raw_sha256"], hashlib.sha256(raw.encode("utf-8")).hexdigest())
        canonical = json.dumps(bundle, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode("utf-8")
        self.assertEqual(integrity["bundle_sha256"], hashlib.sha256(canonical).hexdigest())
        self.assertNotEqual(integrity["bundle_sha256"], integrity["raw_sha256"])

    def test_publish_cli_stores_draft_and_publishes_exact_file(self):
        bundle = valid_bundle()
        raw = json.dumps(bundle, ensure_ascii=False, indent=2) + "\n"
        source = os.path.join(self.tmp.name, "seed.json")
        with open(source, "w", encoding="utf-8", newline="") as handle:
            handle.write(raw)
        old_store = os.environ.get("SCV_STORE_PATH")
        os.environ["SCV_STORE_PATH"] = os.path.join(self.tmp.name, "cli.sqlite3")
        try:
            output = StringIO()
            with redirect_stdout(output):
                self.assertEqual(publish_main([source]), 0)
            result = json.loads(output.getvalue())
            self.assertTrue(result["ok"])
            self.assertEqual(result["product_id"], "test-bike")
            published = BundleStore(os.environ["SCV_STORE_PATH"]).get_published("test-bike")
            self.assertIsNotNone(published)
            self.assertEqual(published[0], raw)
            drafts = BundleStore(os.environ["SCV_STORE_PATH"]).list_drafts()
            self.assertEqual(len(drafts), 1)
            self.assertEqual(drafts[0]["id"], result["draft_id"])
        finally:
            if old_store is None:
                os.environ.pop("SCV_STORE_PATH", None)
            else:
                os.environ["SCV_STORE_PATH"] = old_store

    def test_invalid_bundle_rejected_and_path_traversal_is_not_served(self):
        os.environ["SCV_ADMIN_TOKEN"] = "secret-test-token"
        bundle = valid_bundle()
        bundle["claims"][0]["citations"][0]["quote"] = "not in snapshot"
        status, body, _ = self.request("/api/admin/drafts", method="POST", obj=bundle, token="secret-test-token")
        self.assertEqual(status, 422)
        self.assertIn("quote_mismatch", {f["code"] for f in json.loads(body)["findings"]})
        for path in ("/api/products/..%2Fprivate.sqlite3", "/../docs/CONTRACT.md", "/%2e%2e/docs/CONTRACT.md"):
            status, _, _ = self.request(path)
            self.assertEqual(status, 404)

    def test_publish_revalidates_persisted_draft(self):
        os.environ["SCV_ADMIN_TOKEN"] = "secret-test-token"
        bundle = valid_bundle()
        raw = json.dumps(bundle)
        status, body, _ = self.request("/api/admin/drafts", method="POST", raw=raw, token="secret-test-token")
        draft_id = json.loads(body)["id"]
        # Simulate corruption or an out-of-band draft modification after review.
        corrupted = copy_json = json.loads(raw)
        copy_json["snapshots"][0]["sha256"] = "0" * 64
        with self.store._connect() as conn:
            conn.execute("UPDATE drafts SET bundle_json=? WHERE id=?", (json.dumps(copy_json), draft_id))
        status, body, _ = self.request(f"/api/admin/drafts/{draft_id}/publish", method="POST", obj={}, token="secret-test-token")
        self.assertEqual(status, 422)
        self.assertIn("snapshot_hash_mismatch", {f["code"] for f in json.loads(body)["findings"]})


if __name__ == "__main__":
    unittest.main()
