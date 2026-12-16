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

Verify the underlying sources before transferring properties to a generation
rule. Wikidata links can conflate types and instances, and neither vocabulary
consistently documents real-world dimensions or construction practice.
