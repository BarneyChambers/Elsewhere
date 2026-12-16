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


def instances(items, limit):
    # A per-type limit prevents high-volume classes such as houses and hotels
    # from exhausting the endpoint's time budget for the rarer dwellings.
    if not limit:
        return ("VALUES ?type { " + " ".join("wd:" + x for x in items) +
                " } ?building wdt:P31 ?type.")
    return "{ " + " UNION ".join(
        f"{{ SELECT ?building (wd:{item} AS ?type) WHERE {{ ?building wdt:P31 wd:{item}. }} LIMIT {limit} }}"
        for item in items
    ) + " }"


def quantities(items, limit):
    return """SELECT ?type ?building ?property ?amount ?unit WHERE {
        hint:Query hint:optimizer "None" .
        """ + instances(items, limit) + """
        VALUES (?property ?v) {
            (p:P2048 psv:P2048) (p:P1101 psv:P1101)
            (p:P2049 psv:P2049) (p:P2043 psv:P2043)
        }
        ?building ?property ?claim. ?claim ?v ?value; a wikibase:BestRank.
        ?value wikibase:quantityAmount ?amount; wikibase:quantityUnit ?unit.
    }"""


def example_query(items, by_type):
    if by_type:
        select = '?type ?building ?property ?value WHERE { hint:Query hint:optimizer "None". '
        selection = instances(items, 100)
    else:
        select = "?building ?property ?value WHERE { "
        selection = "VALUES ?building { " + " ".join("wd:" + x for x in items) + " }"
    return "SELECT " + select + selection + """
        VALUES ?property { wdt:P17 wdt:P18 wdt:P186 wdt:P149 wdt:P1419 wdt:P571 }
        ?building ?property ?value.
    }"""


def add_examples(ontology, dataset, read):
    """Keep measurements on the actual instance. Never promote them to type facts."""
    parents = {node["id"]: node["parents"] for node in ontology["concepts"]}
    residential = descendants(["300257729", "300005694"], parents)
    items = {item: key for key, values in dataset["byAat"].items() if key in residential for item in values}
    sizes = {item: sum(dataset["residentialExamplesByCountry"].get(item, {}).values()) for item in items}
    types = sorted(items, key=sizes.get)
    # Include commercial, agricultural, industrial, public and religious works.
    other_ids = (
        "300004829", "300004900", "300005147", "300005214", "300005361",
        "300006231", "300006232", "300006273", "300006495", "300006676",
        "300006824", "300007043", "300007466", "300007544", "300007590",
        "300007595", "300007722",
    )
    other_types = sorted({item for key in other_ids for item in dataset["byAat"].get(key, [])})
    by_type = defaultdict(set)
    claims = defaultdict(lambda: defaultdict(set))
    vocabulary = set()

    # Small classes share one query. Larger ones use smaller batches and
    # the 13 most populous classes each expose at most 4,000 candidates.
    for group, batch, limit in (
        (types[:-40], 100, None), (types[-40:-20], 20, None),
        (types[-20:-13], 7, None), (types[-13:], 7, 4000), (other_types, 6, 850),
    ):
        for start in range(0, len(group), batch):
            query = quantities(group[start:start + batch], limit)
            for kind, subject, prop, amount, unit in read(query, "type,building,property,amount,unit"):
                item, building = kind.removeprefix(ENTITY), subject.removeprefix(ENTITY)
                unit = unit.removeprefix(ENTITY)
                if item not in group or not all(re.fullmatch(r"Q\d+", x) for x in (building, unit)):
                    continue
                by_type[item].add(building)
                claims[building][prop.rsplit("/", 1)[-1]].add((amount, unit))
                vocabulary.add(unit)

    def record(building, prop, value):
        prop = prop.rsplit("/", 1)[-1]
        if prop == "P18" and value.startswith(COMMONS):
            value = value.removeprefix(COMMONS)
        elif prop == "P571":
            if not re.fullmatch(r"[+-]?\d+-\d+-\d+T[0-9:]+Z", value):
                return False
        else:
            value = value.removeprefix(ENTITY)
            if not re.fullmatch(r"Q\d+", value):
                return False
            vocabulary.add(value)
        claims[building][prop].add(value)
        return True

    # Collect context for each measured instance and a wider sample of types
    # with few or no published measurements.
    for group in (types, other_types):
        measured = sorted({item for kind in group for item in by_type.get(kind, ())})
        for start in range(0, len(measured), 320):
            query = example_query(measured[start:start + 320], False)
            for subject, prop, value in read(query, "building,property,value"):
                building = subject.removeprefix(ENTITY)
                if building in claims:
                    record(building, prop, value)
    for group in (types[:-25], types[-25:], other_types):
        for start in range(0, len(group), 25):
            query = example_query(group[start:start + 25], True)
            for kind, subject, prop, value in read(query, "type,building,property,value"):
                item, building = kind.removeprefix(ENTITY), subject.removeprefix(ENTITY)
                if item in group and re.fullmatch(r"Q\d+", building) and record(building, prop, value):
                    by_type[item].add(building)
    labels = dataset["labels"]
    labels["P571"] = "inception"
    missing = sorted(vocabulary - labels.keys())
    for start in range(0, len(missing), 300):
        for uri, label in read(label_query(missing[start:start + 300]), "id,label"):
            labels[uri.removeprefix(ENTITY)] = label
    dataset["labels"] = dict(sorted(labels.items()))
    for name, group in (("residential", types), ("nonResidential", other_types)):
        dataset[name + "ExamplesByType"] = {
            key: sorted(by_type[key]) for key in sorted(group) if key in by_type
        }
    dataset["exampleClaims"] = {
        key: {prop: sorted(values) for prop, values in sorted(fields.items())}
        for key, fields in sorted(claims.items())
    }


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
    add_examples(ontology, dataset, read)
    print(len(dataset["byAat"]), "AAT mappings,", len(dataset["claims"]), "items with claims")
    if len(dataset["byAat"]) < 20000 or len(dataset["claims"]) < 10000:
        raise ValueError("Unexpectedly small Wikidata result. Existing evidence left intact.")
    save_json(output, dataset)


if __name__ == "__main__":
    run(refresh, "evidence.json.gz")
