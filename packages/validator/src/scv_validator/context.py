"""The parsed bundle plus its indexed collections, passed to every rule."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from scv_validator.common import Entities, array_field, index_entities
from scv_validator.report import Findings

ENTITY_LISTS = (
    "sources",
    "snapshots",
    "nodes",
    "claims",
    "edges",
    "places",
    "processes",
    "routes",
    "chapters",
    "gaps",
)


@dataclass
class Context:
    bundle: dict[str, Any]
    findings: Findings
    lists: dict[str, list[Any]]
    maps: dict[str, Entities]
    # The moment of validation, used by the future-timestamp check (injectable for tests).
    now: datetime
    # Node id -> claim ids the node lists in its own claim_ids (first occurrence wins).
    node_claim_refs: dict[str, set[str]] = field(default_factory=dict)
    # Claim id -> premise claim ids, used for the acyclicity check.
    premises: dict[str, list[str]] = field(default_factory=dict)

    @classmethod
    def build(cls, bundle: dict[str, Any], findings: Findings, now: datetime) -> Context:
        lists = {name: array_field(bundle, name, findings) for name in ENTITY_LISTS}
        maps = {name: index_entities(name, items, findings) for name, items in lists.items()}
        return cls(bundle=bundle, findings=findings, lists=lists, maps=maps, now=now)

    def dict_items(self, name: str) -> list[tuple[int, dict[str, Any]]]:
        """Each object in a collection with its index, skipping entries that are not objects."""
        return [(i, item) for i, item in enumerate(self.lists[name]) if isinstance(item, dict)]

    def edge_endpoints(self, edge: dict[str, Any]) -> set[str]:
        """Endpoint ids that resolve to nodes."""
        return {
            endpoint
            for endpoint in (edge.get("source"), edge.get("target"))
            if isinstance(endpoint, str) and endpoint in self.maps["nodes"]
        }
