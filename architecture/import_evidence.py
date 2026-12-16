"""Refresh Wikidata research leads for AAT records. Run import_aat.py first.

Direct Wikidata claims are evidence about the linked entity only. Do not treat
them as design limits, representative dimensions or a cultural distribution.
"""

import gzip
import json
import re
import time
from collections import defaultdict

from import_aat import HERE, descendants, query_csv, run, save_json


WDQS = "https://query.wikidata.org/sparql"
ENTITY = "http://www.wikidata.org/entity/"
COMMONS = "http://commons.wikimedia.org/wiki/Special:FilePath/"
QUERIES = {
    "wikidata": ("aat,item", "SELECT ?aat ?item WHERE { ?item wdt:P1014 ?aat.}"),
    "descriptions": ("aat,item,description", 'SELECT ?aat ?item ?description WHERE { ?item wdt:P1014 ?aat; schema:description ?description. FILTER(lang(?description)="en") }'),
    "images": ("aat,item,image", "SELECT ?aat ?item ?image WHERE { ?item wdt:P1014 ?aat; wdt:P18 ?image. }"),
    "values": ("aat,item,property,value", """
        SELECT ?aat ?item ?property ?value WHERE {
            ?item wdt:P1014 ?aat.
            VALUES ?property {
                wdt:P186 wdt:P1419 wdt:P495 wdt:P17 wdt:P2596 wdt:P149 wdt:P527 wdt:P2348
            }
            ?item ?property ?value.
        }"""),
    "dimensions": ("aat,item,property,amount,unit", """
        SELECT ?aat ?item ?property ?amount ?unit WHERE {
            ?item wdt:P1014 ?aat.
            VALUES (?property ?v) {
                (p:P2049 psv:P2049) (p:P2048 psv:P2048) (p:P2043 psv:P2043)
                (p:P2386 psv:P2386) (p:P5524 psv:P5524) (p:P1101 psv:P1101)
            }
            ?item ?property ?claim.
            ?claim a wikibase:BestRank; ?v ?value.
            ?value wikibase:quantityAmount ?amount; wikibase:quantityUnit ?unit.
        }"""),
}


def label_query(items):
    requested = " ".join("wd:" + key for key in items)
    return ("SELECT ?id ?label WHERE { VALUES ?id {" + requested +
            '} ?id rdfs:label ?label. FILTER(lang(?label)="en") }')


def residences(ontology, mappings):
    ids = descendants(["300257729"], {c["id"]: c["parents"] for c in ontology["concepts"]})
    return " ".join("wd:" + item for item in sorted({item for key in ids for item in mappings.get(key, ())}))


def sample_countries(types, read):
    # Counts reflect documentation bias as well as real geographical variation.
    # P31 is deliberately direct. A building can be counted for multiple types.
    query = ("SELECT ?type ?country (COUNT(DISTINCT ?building) AS ?count) WHERE { VALUES ?type {" +
             types + "} ?building wdt:P31 ?type; wdt:P17 ?country. } GROUP BY ?type ?country")
    result = defaultdict(dict)
    for item, country, count in read(query, "type,country,count"):
        if country.startswith(ENTITY):
            result[item.removeprefix(ENTITY)][country.removeprefix(ENTITY)] = int(count)
    return {k: dict(sorted(v.items())) for k, v in sorted(result.items())}


def assemble(rows, read, ontology, consulted):
    ids = {c["id"] for c in ontology["concepts"]}
    # Separate mappings from item claims to preserve one-to-many associations.
    mappings = defaultdict(set)
    for key, item in rows("wikidata"):
        if key in ids and re.fullmatch(r"Q[0-9]+", item.removeprefix(ENTITY)):
            mappings[key].add(item.removeprefix(ENTITY))
    claims = defaultdict(lambda: defaultdict(set))
    descriptions = {}
    for key, item, description in rows("descriptions"):
        item = item.removeprefix(ENTITY)
        if item in mappings.get(key, ()):
            descriptions[item] = description
    terms = set()
    for name in ("values", "dimensions"):
        for key, item, prop, *amount, value in rows(name):
            item = item.removeprefix(ENTITY)
            prop = prop.rsplit("/", 1)[-1]
            value = value.removeprefix(ENTITY)
            # Unknown values (Wikidata blank nodes) have no usable identifier.
            if not re.fullmatch(r"Q\d+", value) or not re.fullmatch(r"P\d+", prop):
                continue
            if item in mappings.get(key, ()):
                claims[item][prop].add((amount[0], value) if amount else value)
                terms.update([prop, value])
    for key, item, image in rows("images"):
        item = item.removeprefix(ENTITY)
        if image.startswith(COMMONS) and item in mappings.get(key, ()):
            claims[item]["P18"].add(image[len(COMMONS):])
    types = residences(ontology, mappings)
    countries = sample_countries(types, read)
    labels = {"P18": "image", "P1014": "Art & Architecture Thesaurus ID"}
    terms = sorted(terms)
    for start in range(0, len(terms), 300):
        time.sleep(1)
        for uri, label in read(label_query(terms[start:start + 300]), "id,label"):
            labels[uri.removeprefix(ENTITY)] = label
    return {
        "format": 1,
        "source": {
            "name": "Wikidata", "license": "https://creativecommons.org/publicdomain/zero/1.0/",
            "endpoint": WDQS, "consulted": consulted, "aatConsulted": ontology["source"]["consulted"],
            "entityPrefix": ENTITY, "imagePrefix": COMMONS.replace("http:", "https:"),
        },
        "byAat": {key: sorted(items) for key, items in sorted(mappings.items())},
        "descriptions": dict(sorted(descriptions.items())),
        "residentialExamplesByCountry": countries,
        "claims": {key: {prop: sorted(values) for prop, values in sorted(fields.items())}
                   for key, fields in sorted(claims.items())},
        "labels": dict(sorted(labels.items())),
    }


def refresh(cache, output, consulted):
    def rows(name):
        fields, query = QUERIES[name]
        print(f"Reading {name} ...", flush=True)
        return query_csv(WDQS, query, fields, cache)

    def read(query, fields):
        return query_csv(WDQS, query, fields, cache)

    with gzip.open(HERE / "ontology.json.gz", "rt", encoding="utf-8") as source:
        ontology = json.load(source)
    dataset = assemble(rows, read, ontology, consulted)
    print(len(dataset["byAat"]), "AAT mappings,", len(dataset["claims"]), "items with claims")
    if len(dataset["byAat"]) < 20000 or len(dataset["claims"]) < 10000:
        raise ValueError("Unexpectedly small Wikidata result. Existing evidence left intact.")
    save_json(output, dataset)


if __name__ == "__main__":
    run(refresh, "evidence.json.gz")
