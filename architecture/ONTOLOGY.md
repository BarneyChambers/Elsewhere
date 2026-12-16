# Offline architecture ontology

The generator uses Getty IDs as stable keys. The full vocabulary stays off the
runtime path. Read the two gzip files as UTF-8 JSON for coverage checks, finding
related concepts and comparing research sources.

## Refresh and verify

Use Python 3.10+ with the standard library in this directory.

```sh
python import_aat.py
python import_evidence.py
python test_aat.py
```

The first two commands use the network. The tests work offline. To resume an
interrupted import, pass the same `--cache` directory to each retry. Start a
new directory for the next refresh because cached queries are immutable.
`--consulted YYYY-MM-DD` records the source consultation date when replaying a
cache. Review the coverage manifest after each refresh. Check for retired IDs,
new branches and changes to definitions before adopting new generator mappings.

## Getty graph

Contains information from the Getty Research Institute's Art & Architecture
Thesaurus (AAT), consulted 16 December 2026, available under
[CC0](https://creativecommons.org/publicdomain/zero/1.0/).
The [Getty API documentation](https://data.getty.edu/vocabularies/docs/)
describes the [SPARQL endpoint](https://data.getty.edu/vocab/sparql).

`ontology.json.gz` retains all AAT concepts, guide terms, hierarchy names and
facets returned from their own named graphs. To resolve a record, append its
nine-digit string ID to `source.uriPrefix`, for example
[courtyard houses](https://vocab.getty.edu/aat/300005449).

- `concepts[].parents` lists all direct SKOS broader links. Invert those edges
  to enumerate children. Always track visited IDs, even outside the review
  set. Two pairs of source links are reciprocal in this release. See
  `reciprocalLinks`. Follow `preferredParent` for an acyclic display path.
- `label` comes from the record's own graph. Where there are several labels in
  the graph, the longest is displayed and the others are kept as `aliases`.
- `definition` preserves a Getty descriptive note, with its language ID in
  `definitionLanguage`. English has priority. If only translations exist,
  choose the lowest available language ID. A null definition means Getty
  supplied no such note. Topical groupings and many culture terms have none.
- `roots` is an intentionally inclusive set of research branches.
  `selected` marks the roots and their full descendant closure, including
  nonpreferred arcs. Broad categories such as materials and styles also
  contain terms with little architectural use. Treat selection as a prompt for
  review. It gives no assurance that a generator exists for a given concept.

## Independent source links

`evidence.json.gz` contains [Wikidata structured data](https://www.wikidata.org/wiki/Wikidata:Licensing),
consulted 16 December 2026 under CC0. The importer joins
[P1014](https://www.wikidata.org/wiki/Property:P1014) values to the Getty graph.

- `byAat` maps Getty IDs to lists of Wikidata items. Multiple items can match.
  Resolve a Q ID by appending it to `source.entityPrefix`.
- `descriptions` holds available English Wikidata descriptions separately from
  Getty notes. `claims` records direct materials, parts, shapes, architectural
  styles, countries, countries of origin, cultures, periods and measurements.
  `labels` resolves property, value and unit IDs where English labels exist.
  Quantities are pairs of decimal strings and unit IDs. Check the unit before
  converting a measurement. P18 values are encoded filenames relative to
  `source.imagePrefix`. No images are bundled. Each image has its own terms.
- `residentialExamplesByCountry` counts distinct Wikidata items with a direct
  instance-of statement for a residential type and a country claim. Each item
  can appear in several groups. These counts reflect documentation bias.
  They cannot be interpreted as prevalence or used as sampling weights.

### Individual buildings

Resolve a Getty ID through `byAat`, then use the Wikidata type ID in
`residentialExamplesByType` or `nonResidentialExamplesByType`. The resulting
IDs link to individual buildings in `exampleClaims`. For example, start with
300005707 for apartment houses. Each record retains its original Q ID so that
a reviewer can check the data and references on Wikidata.

The sample includes direct instances of residential structures, portable
tents and 17 additional built work types. To keep queries bounded, the 13
residential types with the largest country counts each contribute at most
4,000 candidates for measurement, and each additional built work type
contributes at most 850. Other residential types are checked in full.
The importer also checks the first 100 instances of each type for appearance,
construction, dates and geography even when dimensions are absent. Endpoint
order can change. Use the versioned snapshot for reproducible comparisons.

- P2048, P2049 and P2043 give height, width and length. Q11573 is the metre.
  P1101 gives floors above ground, normally with Q199 for a dimensionless count.
  Original units and multiple values are preserved. Some claims have incorrect
  units or include partial floors. Check these before interpreting quantities.
- P17 records country, P18 an image reference, P186 materials, P149 style,
  P1419 shape and P571 inception. Inception is a direct date value without
  its original precision qualifier. Avoid inferring a specific day or month.
- Counts, ratios and dimensions from this sample describe the linked records
  only. Local listings, landmark buildings and unusually tall buildings can
  dominate a class. A missing value means the query found no usable claim.

Verify the underlying sources before transferring properties to a generation
rule. Wikidata links can conflate types and instances, and neither vocabulary
consistently documents real-world dimensions or construction practice.
