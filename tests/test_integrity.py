from __future__ import annotations

import copy
import hashlib
import unittest

from backend.integrity import validate_bundle


def valid_bundle() -> dict:
    content = "Frame | XDS Carbon Frame, Toray T-700"
    return {
        "schema_version": "1.0",
        "id": "test-bike",
        "title": "Test Bike",
        "subtitle": "Mechanical build",
        "researched_at": "2026-10-10T03:00:00Z",
        "product_scope": "Retailer-published build; individual parts not inspected",
        "sources": [{
            "id": "retailer", "title": "Bike listing", "publisher": "Example Bikes",
            "url": "https://example.test/bike?variant=mechanical", "kind": "retailer",
            "retrieved_at": "2026-10-10T03:00:00Z",
        }],
        "snapshots": [{
            "id": "spec-table", "source_id": "retailer",
            "original_url": "https://example.test/bike?variant=mechanical",
            "capture_method": "web_extraction", "retrieved_at": "2026-10-10T03:00:00Z",
            "content": content, "sha256": hashlib.sha256(content.encode()).hexdigest(),
        }],
        "nodes": [{"id": "bike", "label": "Bike", "kind": "product", "category": "road", "claim_ids": []},
                  {"id": "frame", "label": "Frame", "kind": "component", "category": "frameset", "claim_ids": ["frame-material"], "hotspot": {"x": 48, "y": 47}}],
        "claims": [{
            "id": "frame-material", "subject_id": "frame", "predicate": "material",
            "value": "Toray T-700 carbon", "statement": "The retailer lists a Toray T-700 carbon frame.",
            "status": "documented", "scope": "published_build",
            "citations": [{"source_id": "retailer", "snapshot_id": "spec-table", "locator": "Components table → Frame row", "quote": "XDS Carbon Frame, Toray T-700"}],
            "premise_claim_ids": [], "conflicts_with": [],
        }],
        "edges": [{"id": "frame-on-bike", "source": "frame", "target": "bike", "relationship": "listed_component", "claim_ids": ["frame-material"]}],
        "places": [], "chapters": [], "gaps": [],
    }


class IntegrityTests(unittest.TestCase):
    def test_accepts_linked_snapshot_bundle(self):
        report = validate_bundle(valid_bundle())
        self.assertTrue(report["ok"], report["findings"])
        self.assertEqual(report["checked_claims"], 1)
        self.assertEqual(report["checked_snapshots"], 1)
        self.assertEqual(len(report["bundle_sha256"]), 64)

    def test_rejects_modified_snapshot_content_hash(self):
        bundle = valid_bundle()
        bundle["snapshots"][0]["content"] += " changed"
        self.assertIn("snapshot_hash_mismatch", self.codes(bundle))

    def test_rejects_whole_page_sized_snapshot_archive(self):
        bundle = valid_bundle()
        bundle["snapshots"][0]["content"] = "x" * 20_001
        bundle["snapshots"][0]["sha256"] = hashlib.sha256(bundle["snapshots"][0]["content"].encode()).hexdigest()
        self.assertIn("snapshot_too_large", self.codes(bundle))

    def test_rejects_quote_that_is_not_exact_snapshot_substring(self):
        bundle = valid_bundle()
        bundle["claims"][0]["citations"][0]["quote"] = "XDS carbon frame, TORAY T-700"
        self.assertIn("quote_mismatch", self.codes(bundle))

    def test_rejects_snapshot_url_drift_even_if_hostname_matches(self):
        bundle = valid_bundle()
        bundle["snapshots"][0]["original_url"] = "https://example.test/bike?variant=electronic"
        self.assertIn("snapshot_url_mismatch", self.codes(bundle))

    def test_rejects_snapshot_from_different_source(self):
        bundle = valid_bundle()
        bundle["sources"].append({"id": "other", "title": "Other", "publisher": "Other", "url": "https://other.test/", "kind": "retailer", "retrieved_at": "2026-10-10T03:00:00Z"})
        bundle["claims"][0]["citations"][0]["source_id"] = "other"
        self.assertIn("citation_linkage", self.codes(bundle))

    def test_rejects_invalid_and_path_like_ids(self):
        bundle = valid_bundle()
        bundle["id"] = "../published"
        self.assertIn("invalid_id", self.codes(bundle))

    def test_rejects_premise_cycle(self):
        bundle = valid_bundle()
        first = bundle["claims"][0]
        first["status"] = "inferred"
        first["premise_claim_ids"] = [first["id"]]
        self.assertIn("premise_cycle", self.codes(bundle))

    def test_rejects_unreciprocated_conflict(self):
        bundle = valid_bundle()
        bundle["nodes"].append({"id": "fork", "label": "Fork", "kind": "component", "category": "frameset", "claim_ids": ["fork-material"]})
        new_claim = copy.deepcopy(bundle["claims"][0])
        new_claim.update(id="fork-material", subject_id="fork", conflicts_with=[])
        bundle["claims"][0]["conflicts_with"] = ["fork-material"]
        bundle["claims"].append(new_claim)
        self.assertIn("conflict_not_reciprocal", self.codes(bundle))

    def test_rejects_relationship_edge_without_supporting_claim(self):
        bundle = valid_bundle()
        bundle["edges"][0]["claim_ids"] = []
        self.assertIn("edge_claims", self.codes(bundle))

    def test_rejects_edge_linked_only_to_claim_about_unrelated_node(self):
        bundle = valid_bundle()
        bundle["nodes"].append({"id": "wheelset", "label": "Wheelset", "kind": "component", "category": "wheels", "claim_ids": []})
        bundle["edges"][0].update(source="bike", target="wheelset")
        # frame-material is internally valid but does not concern either endpoint.
        self.assertIn("edge_claim_subject", self.codes(bundle))

    def test_blocks_company_context_from_proving_owner_unit_factory(self):
        bundle = valid_bundle()
        bundle["claims"][0].update(
            predicate="manufacturing_origin", value="Cambodia", statement="This owner's bike was assembled in Cambodia.",
            status="manufacturer_claim", scope="owner_unit",
        )
        bundle["sources"][0]["kind"] = "manufacturer"
        self.assertIn("owner_origin_scope", self.codes(bundle))

    def test_anecdote_cannot_be_relabelled_independent_documentation(self):
        bundle = valid_bundle()
        bundle["sources"][0]["kind"] = "owner_anecdote"
        self.assertIn("evidence_laundering", self.codes(bundle))

    def test_unknown_claim_must_say_what_is_unknown(self):
        bundle = valid_bundle()
        bundle["claims"][0].update(status="unknown", statement="The factory was Cambodia.", citations=[])
        self.assertIn("unknown_certainty", self.codes(bundle))

    def test_owner_report_requires_owner_statement_source(self):
        bundle = valid_bundle()
        bundle["claims"][0]["status"] = "owner_reported"
        self.assertIn("owner_status_source", self.codes(bundle))

    def test_rejects_duplicate_json_keys_and_nonstandard_numbers(self):
        from backend.integrity import strict_json_loads
        with self.assertRaises(ValueError):
            strict_json_loads('{"id":"one","id":"two"}')
        with self.assertRaises(ValueError):
            strict_json_loads('{"weight":NaN}')

    def test_malformed_nested_types_return_findings_instead_of_crashing(self):
        bundle = valid_bundle()
        bundle["nodes"][0]["id"] = []
        bundle["claims"][0]["status"] = []
        bundle["sources"][0]["kind"] = {}
        report = validate_bundle(bundle)
        self.assertFalse(report["ok"])
        self.assertTrue(report["findings"])

    def test_source_status_laundering_requires_independent_document(self):
        bundle = valid_bundle()
        bundle["sources"][0]["kind"] = "manufacturer"
        self.assertIn("evidence_laundering", self.codes(bundle))
        bundle["sources"].append({"id": "gov", "title": "Public record", "publisher": "Government", "url": "https://gov.test/record", "kind": "government", "retrieved_at": "2026-10-10T03:00:00Z"})
        bundle["snapshots"].append({"id": "gov-excerpt", "source_id": "gov", "original_url": "https://gov.test/record", "capture_method": "web_extraction", "retrieved_at": "2026-10-10T03:00:00Z", "content": "XDS Carbon Frame, Toray T-700", "sha256": hashlib.sha256(b"XDS Carbon Frame, Toray T-700").hexdigest()})
        bundle["claims"][0]["citations"].append({"source_id": "gov", "snapshot_id": "gov-excerpt", "locator": "Record body", "quote": "XDS Carbon Frame, Toray T-700"})
        self.assertNotIn("evidence_laundering", self.codes(bundle))

    @staticmethod
    def codes(bundle):
        return {item["code"] for item in validate_bundle(bundle)["findings"]}


if __name__ == "__main__":
    unittest.main()
