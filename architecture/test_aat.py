"""Offline verification of the imported graph, evidence and traversal."""

import gzip
import json
import unittest
from decimal import Decimal
from graphlib import TopologicalSorter

from import_aat import HERE, IRI, ROOTS, assemble, descendants, parse_csv


def load(filename):
    with gzip.open(HERE / filename, "rt", encoding="utf-8") as source:
        return json.load(source)


class ImportTests(unittest.TestCase):
    def test_secondary_parents_and_reciprocal_edges(self):
        # A child in two branches, a cycle in secondary edges and a deep leaf.
        graph = {"a": [], "b": ["a", "c"], "c": ["b", "d"], "d": [], "e": ["b"]}
        self.assertEqual(descendants(["d"], graph), {"d", "c", "b", "e"})

    def test_bad_responses(self):
        with self.assertRaises(ValueError):
            list(parse_csv(b"id,label\r\n1,windows\r\nserver timeout\r\n", "id,label"))
        with self.assertRaises(ValueError):
            assemble({
                "entities": [(IRI + "300000000", IRI + "300458867", "Root")],
                "hierarchy": [(IRI + "300000001", IRI + "300000000")],
            }.get, "2026-12-16")

    def test_closure_and_record_integrity(self):
        graph = load("ontology.json.gz")
        ids = {node["id"] for node in graph["concepts"]}
        self.assertEqual(len(ids), len(graph["concepts"]))
        parents = {node["id"]: node["parents"] for node in graph["concepts"]}
        preferred = {}
        for node in graph["concepts"]:
            self.assertRegex(node["id"], r"^3\d{8}$")
            self.assertTrue(node["label"])
            self.assertFalse(set(node["parents"]) - ids)
            if node["parents"]:
                self.assertIn(node["preferredParent"], node["parents"])
                preferred[node["id"]] = (node["preferredParent"],)
            if node["definitionLanguage"]:
                self.assertIn(node["definitionLanguage"], ids)
                self.assertTrue(node["definition"])
        TopologicalSorter(preferred).prepare()
        selected = {node["id"] for node in graph["concepts"] if node["selected"]}
        self.assertEqual(tuple(graph["roots"]), ROOTS)
        self.assertEqual(selected, descendants(ROOTS, parents))
        houses = descendants(["300257729"], parents)
        self.assertGreaterEqual(len(houses), 280)
        self.assertTrue({"300005454", "300005449", "300005601"} <= houses <= selected)
        # Getty classifies yurts under portable tents outside residential structures.
        self.assertIn("300005701", descendants(["300005694"], parents) & selected)
        self.assertTrue({"300002126", "300002147", "300002167"} <= descendants(["300002098"], parents))
        self.assertTrue({"300343664", "300250984", "300081138", "300054608"} <= selected)

    def test_fittings_follow_their_own_review_branches(self):
        nodes = load("ontology.json.gz")["concepts"]
        selected = {n["id"] for n in nodes if n["selected"]}
        ids = {"300004031", "300037772", "300038379", "300039640", "300427791",
               "300215748", "300375263", "300375097", "300422959", "300432283",
               "300042025", "300422213", "300041592", "300003650"}
        self.assertFalse(ids - selected, "Unreviewed fitted elements")

    def test_wikidata_joins(self):
        ids = {node["id"] for node in load("ontology.json.gz")["concepts"]}
        evidence = load("evidence.json.gz")
        mappings = evidence["byAat"]
        self.assertFalse(mappings.keys() - ids)
        items = {item for values in mappings.values() for item in values}
        self.assertFalse(evidence["claims"].keys() - items)
        self.assertFalse(evidence["descriptions"].keys() - items)
        self.assertFalse(evidence["residentialExamplesByCountry"].keys() - items)
        self.assertIn("Q3947", mappings["300005433"])
        self.assertIn("P186", evidence["claims"]["Q83180"])  # roofs, linked material

    def test_measured_instances_are_separate_from_type_claims(self):
        evidence = load("evidence.json.gz")
        examples = evidence["exampleClaims"]
        linked = {item for values in evidence["byAat"].values() for item in values}
        observed = set()
        for name in ("residentialExamplesByType", "nonResidentialExamplesByType"):
            groups = evidence[name]
            self.assertFalse(groups.keys() - linked)
            self.assertGreater(len(groups), 10)
            for ids in groups.values():
                self.assertEqual(ids, sorted(set(ids)))
                observed.update(ids)
        self.assertEqual(observed, set(examples))
        measures = {"P1101", "P2048", "P2049", "P2043"}
        measured = set()
        for item, claims in examples.items():
            self.assertRegex(item, r"^Q\d+$")
            for prop in measures.intersection(claims):
                measured.add(item)
                for amount, unit in claims[prop]:
                    self.assertTrue(Decimal(amount).is_finite())
                    self.assertRegex(unit, r"^Q\d+$")
        self.assertGreater(len(measured), 1000)
        self.assertTrue(any({"P17", "P18", "P2048"} <= examples[key].keys() for key in measured))


if __name__ == "__main__":
    unittest.main()
