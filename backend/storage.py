"""SQLite persistence for private drafts and explicitly published bundles."""

from __future__ import annotations

import json
import os
import sqlite3
from pathlib import Path
from typing import Any


PROJECT_ROOT = Path(__file__).resolve().parent.parent


class BundleStore:
    def __init__(self, path: str | os.PathLike[str] | None = None):
        configured = path or os.environ.get("SCV_STORE_PATH")
        if configured:
            self.path = Path(configured).expanduser()
            # Respect the caller's existing parent-directory permissions. If the
            # configured private-store directory is new, create it as private.
            self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        else:
            private_dir = PROJECT_ROOT / "var" / "private"
            private_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
            try:
                os.chmod(private_dir, 0o700)
            except OSError:
                pass
            self.path = private_dir / "bundles.sqlite3"
        self._initialize()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.path, timeout=10, isolation_level="IMMEDIATE")
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        return conn

    def _initialize(self) -> None:
        with self._connect() as conn:
            conn.execute("""CREATE TABLE IF NOT EXISTS drafts (
                id TEXT PRIMARY KEY,
                product_id TEXT NOT NULL,
                title TEXT NOT NULL,
                subtitle TEXT NOT NULL,
                bundle_json TEXT NOT NULL,
                integrity_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )""")
            conn.execute("""CREATE TABLE IF NOT EXISTS published (
                product_id TEXT PRIMARY KEY,
                bundle_json TEXT NOT NULL,
                integrity_json TEXT NOT NULL,
                published_at TEXT NOT NULL
            )""")
        try:
            os.chmod(self.path, 0o600)
        except OSError:
            pass

    def add_draft(self, draft_id: str, bundle: dict[str, Any], raw_json: str, integrity: dict[str, Any], now: str) -> None:
        with self._connect() as conn:
            conn.execute(
                "INSERT INTO drafts(id,product_id,title,subtitle,bundle_json,integrity_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)",
                (draft_id, bundle["id"], bundle["title"], bundle["subtitle"], raw_json,
                 json.dumps(integrity, ensure_ascii=False, separators=(",", ":")), now, now),
            )

    def list_drafts(self) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute("SELECT id,product_id,title,subtitle,created_at,updated_at,integrity_json FROM drafts ORDER BY updated_at DESC,id").fetchall()
        return [{
            "id": row["id"], "product_id": row["product_id"], "title": row["title"],
            "subtitle": row["subtitle"], "created_at": row["created_at"],
            "updated_at": row["updated_at"], "integrity": json.loads(row["integrity_json"]),
        } for row in rows]

    def get_draft(self, draft_id: str) -> tuple[str, dict[str, Any]] | None:
        with self._connect() as conn:
            row = conn.execute("SELECT bundle_json,integrity_json FROM drafts WHERE id=?", (draft_id,)).fetchone()
        if row is None:
            return None
        return row["bundle_json"], json.loads(row["integrity_json"])

    def publish(self, draft_id: str, raw_json: str, integrity: dict[str, Any], now: str) -> str | None:
        bundle = json.loads(raw_json)
        with self._connect() as conn:
            exists = conn.execute("SELECT 1 FROM drafts WHERE id=?", (draft_id,)).fetchone()
            if exists is None:
                return None
            conn.execute(
                "INSERT INTO published(product_id,bundle_json,integrity_json,published_at) VALUES(?,?,?,?) "
                "ON CONFLICT(product_id) DO UPDATE SET bundle_json=excluded.bundle_json,integrity_json=excluded.integrity_json,published_at=excluded.published_at",
                (bundle["id"], raw_json, json.dumps(integrity, ensure_ascii=False, separators=(",", ":")), now),
            )
        return bundle["id"]

    def get_published(self, product_id: str) -> tuple[str, dict[str, Any]] | None:
        with self._connect() as conn:
            row = conn.execute("SELECT bundle_json,integrity_json FROM published WHERE product_id=?", (product_id,)).fetchone()
        if row is None:
            return None
        return row["bundle_json"], json.loads(row["integrity_json"])

    def list_published(self) -> list[dict[str, str]]:
        with self._connect() as conn:
            rows = conn.execute("SELECT product_id,bundle_json FROM published ORDER BY product_id").fetchall()
        out: list[dict[str, str]] = []
        for row in rows:
            try:
                bundle = json.loads(row["bundle_json"])
            except json.JSONDecodeError:
                continue
            out.append({"id": row["product_id"], "title": bundle.get("title", ""), "subtitle": bundle.get("subtitle", "")})
        return out
