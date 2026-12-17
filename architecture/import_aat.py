"""Rebuild the offline AAT hierarchy from Getty's public Linked Art SPARQL endpoint.

Python 3.10+, standard library. No network calls at game or renderer runtime.
"""

import argparse
import csv
import gzip
import hashlib
import io
import json
import re
import time
from collections import defaultdict
from datetime import date
from graphlib import TopologicalSorter
from http.client import HTTPException
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlencode
from urllib.request import Request, urlopen


HERE = Path(__file__).resolve().parent
ENDPOINT = "https://data.getty.edu/vocab/sparql"
IRI = "http://vocab.getty.edu/aat/"
ENGLISH = "300388277"
KINDS = {
    "300458857": "concept",
    "300458867": "hierarchy",
    "300386699": "facet",
    "300386700": "guide",
}
# Deliberately broad review set. Materials can include e.g. wood or clay that
# is classified as a substance but not under the "building materials" node.
# Nodes outside the review set are retained, including all secondary parents.
ROOTS = (
    "300264550",  # Built Environment, including residential, other uses and parts
    "300264091",  # Materials
    "300264088",  # Styles and Periods
    "300123558",  # Design Elements, including ornament and motifs
    "300123559",  # Attributes and Properties, including building plan attributes
    "300186269",  # Conditions and Effects
    "300241581",  # Components by general context, including joints and hardware
    "300008550",  # Systems, including HVAC, electrical, plumbing and conveying
    "300205012",  # Coverings and hangings
    "300428218",  # Lighting equipment
    # Fitted rooms bring their own equipment. Preserve every narrower
    # concept, including unfamiliar variants the game cannot yet place.
    "300037335",  # Furnishings, including seating, storage and sleeping
    "300163291",  # Cooling, heating and humidifying equipment
    "300248096",  # Stove components, including extraction hoods
    "300041575",  # Clocks
    "300435411",  # Writing boards
    "300235731",  # Computer equipment
    "300387677",  # Sound devices, including musical instruments
    "300419973",  # Game equipment, including consoles and controllers
    "300027221",  # Posters
    "300168214",  # Drafting, drawing and writing equipment
    "300197578",  # Document containers, including ring binders
    "300257019",  # Sound transmission and reproduction, including earphones
    "300024543",  # Amplifiers
    "300028633", "300429821",  # Sound recordings and their sleeves
    "300199765",  # Culinary equipment, including tableware
    "300042983", "300195349",  # Pans and kettles
    "300216632",  # Towels
    "300053001",  # Processes and Techniques, including construction, restoration
    "300056445",  # Architecture genres
    "300121970",  # Building plan attributes
    "300034104",  # Plans (orthographic projections)
    "300034787",  # Architectural drawings
    "300055322",  # Climate
    "300066035",  # Environmental concepts
    "300170413",  # Functional concepts, including housing, access and circulation
    "300164603",  # Formal concepts
    "300237566",  # Terrace planters, including flowerpots and boxes
    "300126368",  # Solar collectors, including rooftop panels
    # Applied and structural crafts that Getty places under Visual Works.
    "300010681", "300015333", "300015336", "300015342",  # glass, brick, metal, mosaic
    "300015343", "300015348", "300044018", "300044025",  # plaster, wood, cane, concrete
    "300044068", "300044071", "300044074", "300165040",  # rush, straw, wicker, fretwork
    "300253899", "300254462", "300299934", "300311498",  # openwork, inlay, stucco, bamboo
)
PREFIX = f"""PREFIX aat: <{IRI}>
PREFIX crm: <http://www.cidoc-crm.org/cidoc-crm/>
PREFIX skos: <http://www.w3.org/2004/02/skos/core#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
"""
# Read an entity's *own* named graph. The union graph also contains short
# labels from other records (e.g. "house" in addition to "houses").
QUERIES = {
    "entities": ("id,type,label", """SELECT ?id ?type ?label WHERE {
        VALUES ?type {aat:300458857 aat:300458867 aat:300386699 aat:300386700}
        GRAPH ?id { ?id crm:P2_has_type ?type; rdfs:label ?label. }
        FILTER(STRSTARTS(STR(?id), STR(aat:)))
    }"""),
    "hierarchy": ("id,parent", """SELECT ?id ?parent WHERE {
        ?id skos:broader ?parent.
        FILTER(STRSTARTS(STR(?id), STR(aat:)))
    }"""),
    "preferred": ("id,parent", """SELECT ?id ?parent WHERE {
        GRAPH ?id { ?id skos:broader ?parent. ?parent crm:P2_has_type aat:300449152. }
        FILTER(STRSTARTS(STR(?id), STR(aat:)))
    }"""),
    "allnotes": ("id,lang,definition", """SELECT ?id ?lang ?definition WHERE {
        ?note crm:P2_has_type aat:300435416; crm:P190_has_symbolic_content ?definition.
        ?id crm:P129i_is_subject_of ?note.
        FILTER(STRSTARTS(STR(?id), STR(aat:)))
        OPTIONAL { ?note crm:P72_has_language ?lang }
    }"""),
}


def parse_csv(data, fields):
    rows = csv.reader(io.StringIO(data.decode("utf-8-sig"), newline=""), strict=True)
    header = fields.split(",")
    if next(rows, None) != header:
        raise ValueError(f"Expected SPARQL CSV header {header}")
    for row in rows:
        # Some SPARQL servers can append an exception after sending HTTP 200.
        if len(row) != len(header):
            raise ValueError(f"Malformed SPARQL row at line {rows.line_num}")
        yield row


def query_csv(endpoint, query, fields, cache):
    """Cache individual validated responses so an interrupted refresh can resume."""
    url = endpoint + "?" + urlencode({"query": query})
    path = cache / (hashlib.sha256(url.encode()).hexdigest() + ".csv")
    if path.exists():
        return list(parse_csv(path.read_bytes(), fields))
    request = Request(url, headers={
        "Accept": "text/csv",
        "User-Agent": "Elsewhere architectural ontology importer (https://github.com/BarneyChambers/Elsewhere)",
    })
    for attempt in range(4):
        try:
            with urlopen(request, timeout=180) as response:
                data = response.read()
            rows = list(parse_csv(data, fields))
            tmp = path.with_suffix(".part")
            tmp.write_bytes(data)
            tmp.replace(path)
            return rows
        except (HTTPException, OSError, ValueError) as exc:
            if attempt == 3:
                raise
            delay = getattr(exc, "headers", {}).get("Retry-After", "")
            time.sleep(int(delay) if delay.isdecimal() else 5 * 2**attempt)


def aat_id(uri):
    if not uri.startswith(IRI) or not re.fullmatch(r"\d{9}", uri[len(IRI):]):
        raise ValueError(f"Not an AAT record IRI: {uri!r}")
    return uri[len(IRI):]


def descendants(roots, parents):
    """Inclusive transitive closure, following all parent relationships."""
    children = defaultdict(set)
    for child, ancestors in parents.items():
        for parent in ancestors:
            children[parent].add(child)
    stack = list(roots)
    seen = set()
    while stack:
        node = stack.pop()
        if node not in seen:
            seen.add(node)
            stack.extend(children[node])
    return seen


def assemble(rows, consulted, roots=ROOTS):
    labels = defaultdict(set)
    kinds = {}
    for uri, kind, label in rows("entities"):
        key = aat_id(uri)
        if not label or kinds.setdefault(key, KINDS[aat_id(kind)]) != KINDS[aat_id(kind)]:
            raise ValueError(f"Missing label or ambiguous kind for {key}")
        labels[key].add(label)
    parents = {key: set() for key in labels}
    for child, parent in rows("hierarchy"):
        key, broader = aat_id(child), aat_id(parent)
        if key not in labels or broader not in labels:
            raise ValueError(f"Unresolved AAT edge {key} -> {broader}")
        parents[key].add(broader)
    preferred = {}
    for child, parent in rows("preferred"):
        key, broader = aat_id(child), aat_id(parent)
        if broader not in parents[key] or preferred.setdefault(key, broader) != broader:
            raise ValueError(f"Inconsistent preferred parent for {key}")
    if set(preferred) != {key for key, p in parents.items() if p}:
        raise ValueError("Missing preferred parent, check response completeness")
    # The 2026-12 source has reciprocal broader links outside the preferred
    # hierarchy. Preserve these. Only the preferred tree is guaranteed acyclic.
    TopologicalSorter({k: (v,) for k, v in preferred.items()}).prepare()
    reciprocal = sorted([k, v] for k in parents for v in parents[k] if k <= v and k in parents[v])
    notes = defaultdict(dict)
    for uri, lang, definition in rows("allnotes"):
        key, language = aat_id(uri), aat_id(lang) if lang else ""
        if key not in labels or (language and language not in labels):
            raise ValueError(f"Unresolved AAT scope note for {key}")
        if notes[key].setdefault(language, definition) != definition:
            raise ValueError(f"Multiple definitions in the same language for {key}")
    if set(roots) - labels.keys():
        raise ValueError("Unknown review root")
    selected = descendants(roots, parents)
    concepts = []
    for key in sorted(labels):
        # A small number of records describe their own language/term type and
        # also carry a shorter alias within their graph. Keep both forms.
        label, *aliases = sorted(labels[key], key=lambda x: (-len(x), x))
        definitions = notes[key]
        language = ENGLISH if ENGLISH in definitions else min(definitions, default=None)
        concept = {
            "id": key, "label": label, "kind": kinds[key],
            "parents": sorted(parents[key]), "preferredParent": preferred.get(key),
            "definition": definitions.get(language), "definitionLanguage": language or None,
            "selected": key in selected,
        }
        if aliases:
            concept["aliases"] = aliases
        concepts.append(concept)
    return {
        "format": 1,
        "source": {
            "name": "Getty Research Institute, Art & Architecture Thesaurus (AAT)",
            "license": "https://creativecommons.org/publicdomain/zero/1.0/",
            "documentation": "https://data.getty.edu/vocabularies/docs/",
            "endpoint": ENDPOINT, "uriPrefix": IRI, "consulted": consulted,
        },
        "roots": list(roots), "reciprocalLinks": reciprocal, "concepts": concepts,
    }


def save_json(path, obj):
    encoded = json.dumps(obj, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    tmp = path.with_suffix(".part")
    with tmp.open("wb") as raw, gzip.GzipFile(filename="", fileobj=raw, mode="wb", mtime=0) as stream:
        stream.write(encoded)
    tmp.replace(path)


def refresh(cache, output, consulted):
    def rows(name):
        fields, query = QUERIES[name]
        print(f"Reading {name} ...", flush=True)
        return query_csv(ENDPOINT, PREFIX + query, fields, cache)

    dataset = assemble(rows, consulted)
    concepts = dataset["concepts"]
    counts = (len(concepts), sum(len(c["parents"]) for c in concepts),
              sum(bool(c["definition"]) for c in concepts), sum(c["selected"] for c in concepts))
    print("Nodes, edges, notes, selected:", *counts)
    # Catch truncated responses, endpoint schema changes and wrong result graphs.
    if any(n < minimum for n, minimum in zip(counts, (59000, 64000, 48000, 20000))):
        raise ValueError("Unexpectedly small AAT response. Existing ontology left intact.")
    save_json(output, dataset)


def run(build, filename):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=HERE / filename)
    parser.add_argument("--cache", type=Path, help="Use one new directory per refresh. Reuse only to resume.")
    parser.add_argument("--consulted", type=date.fromisoformat, default=date.today())
    args = parser.parse_args()
    with TemporaryDirectory() as tmp:
        cache = args.cache or Path(tmp)
        cache.mkdir(exist_ok=True, parents=True)
        build(cache, args.output, args.consulted.isoformat())


if __name__ == "__main__":
    run(refresh, "ontology.json.gz")
