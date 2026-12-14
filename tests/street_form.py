"""Street morphology measured from shared OSM node references."""
from collections import defaultdict
from math import dist
from statistics import median


class StreetGraph:
    """Undirected physical streets. A geometry crossing is not necessarily a junction."""

    def __init__(self, side):
        self.half = side / 2
        self.positions = {}
        self.arms = defaultdict(set)

    def add(self, ids, xy):
        last = None
        for node, point in zip(ids, xy, strict=True):
            self.positions[node] = point
            if last is not None and last != node:
                self.arms[last].add(node)
                self.arms[node].add(last)
            last = node

    def inside(self, node):
        x, y = self.positions[node]
        return max(abs(x), abs(y)) < self.half

    def spans(self, junctions):
        # Only complete intervals strictly inside the window. Trace through
        # shape points and named-way splits. Stop at terminals and crop edges.
        for start in junctions:
            for first in self.arms[start]:
                previous, node = start, first
                length = 0
                while self.inside(node):
                    length += dist(self.positions[previous], self.positions[node])
                    if len(self.arms[node]) != 2:
                        if node in junctions and start < node:
                            yield length
                        break
                    previous, node = node, next(n for n in self.arms[node] if n != previous)

    def metrics(self):
        km2 = (self.half / 500) ** 2
        junctions = {n for n in self.arms if len(self.arms[n]) >= 3 and self.inside(n)}
        ends = sum(len(arms) == 1 and self.inside(n) for n, arms in self.arms.items())
        spans = list(self.spans(junctions))
        metrics = {
            "junctions_per_km2": round(len(junctions) / km2, 2),
            "ends_per_km2": round(ends / km2, 2),
            "complete_spans": len(spans),
        }
        if junctions:
            cross = sum(len(self.arms[n]) >= 4 for n in junctions)
            metrics["junctions_4plus_pct"] = round(cross * 100 / len(junctions), 2)
        if spans:
            metrics["median_span_m"] = round(median(spans), 2)
            metrics["spans_under_30m_pct"] = round(sum(d < 30 for d in spans) * 100 / len(spans), 2)
        return metrics
