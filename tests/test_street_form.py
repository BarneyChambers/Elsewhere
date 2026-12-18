"""Run with python tests/test_street_form.py. No map download needed."""
import io
from pathlib import Path
import runpy
import unittest

from street_form import StreetGraph

REPLAY = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'tools/street-continuity.py'))


class StreetFormTest(unittest.TestCase):
    def test_export_arms_respect_levels_area_ways_and_class(self):
        # A second way through the same X/Y is still separate without a
        # shared reference. Service drives and plazas do not add arms.
        osm = """<osm>
          <node id="1" lon="-30.002" lat="50.63"/>
          <node id="2" lon="-30.000" lat="50.63"/>
          <node id="3" lon="-29.998" lat="50.63"/>
          <node id="4" lon="-30.000" lat="50.631"/>
          <node id="5" lon="-30.000" lat="50.629"/>
          <node id="6" lon="-30.000" lat="50.63"/>
          <way><nd ref="1"/><nd ref="2"/><nd ref="3"/><tag k="highway" v="residential"/></way>
          <way><nd ref="4"/><nd ref="6"/><nd ref="5"/><tag k="highway" v="primary"/></way>
          <way><nd ref="2"/><nd ref="5"/><tag k="highway" v="service"/></way>
          <way><nd ref="2"/><nd ref="4"/><tag k="highway" v="living_street"/><tag k="area" v="yes"/></way>
        </osm>"""
        separated = REPLAY['street_graph'](io.StringIO(osm))
        self.assertEqual(separated.arms[2], {1, 3})
        self.assertEqual(separated.metrics()['junctions_per_km2'], 0)
        joined = REPLAY['street_graph'](io.StringIO(osm.replace('ref="6"', 'ref="2"')))
        self.assertEqual(joined.metrics()['junctions_4plus_pct'], 100)
        self.assertEqual(joined.metrics()['ends_per_km2'], 1.56)

    def test_replay_needs_more_than_a_higher_crossing_percentage(self):
        improved = REPLAY['improved']
        before = dict(junctions_4plus_pct=7, median_span_m=60, spans_under_30m_pct=18, ends_per_km2=5)
        after = dict(junctions_4plus_pct=9, median_span_m=64, spans_under_30m_pct=13, ends_per_km2=5)
        self.assertTrue(improved(before, after))
        for key in ('junctions_4plus_pct', 'median_span_m', 'spans_under_30m_pct'):
            self.assertFalse(improved(before, after | {key: before[key]}))
        self.assertFalse(improved(before, after | {'ends_per_km2': 6}))

    def test_junctions_require_shared_ids_and_unique_exits(self):
        graph = StreetGraph(1000)
        graph.add([1, 2, 3], [(-40, 0), (0, 0), (50, 0)])
        graph.add([4, 5, 6], [(0, -50), (0, 0), (0, 50)])
        graph.add([3, 2, 2], [(50, 0), (0, 0), (0, 0)])
        self.assertEqual(graph.metrics(), {
            "junctions_per_km2": 0, "ends_per_km2": 4, "complete_spans": 0
        })
        graph.add([2, 7], [(0, 0), (0, 40)])
        self.assertEqual(graph.metrics()["junctions_per_km2"], 1)
        self.assertEqual(graph.metrics()["junctions_4plus_pct"], 0)

    def test_lengths_run_through_shape_points(self):
        graph = StreetGraph(1000)
        graph.add([1, 2, 3, 4], [(-800, 0), (0, 0), (3, 4), (6, 0)])
        graph.add([4, 5, 6], [(6, 0), (106, 0), (800, 0)])
        graph.add([7, 2, 8], [(0, -30), (0, 0), (0, 30)])
        graph.add([4, 9], [(6, 0), (6, -20)])
        graph.add([5, 10], [(106, 0), (106, -20)])
        self.assertEqual(graph.metrics(), {
            "junctions_per_km2": 3, "ends_per_km2": 4, "complete_spans": 2,
            "junctions_4plus_pct": 33.33, "median_span_m": 55, "spans_under_30m_pct": 50
        })

    def test_no_shortcut_through_crop_edge_or_ring(self):
        graph = StreetGraph(1000)
        graph.add([1, 2, 3, 4, 5], [(-500, 0), (0, 0), (0, 500), (10, 0), (510, 0)])
        graph.add([2, 6, 7, 2], [(0, 0), (1, -40), (-30, -40), (0, 0)])
        graph.add([4, 8], [(10, 0), (10, -500)])
        self.assertEqual(graph.metrics()["junctions_per_km2"], 2)
        self.assertEqual(graph.metrics()["ends_per_km2"], 0)
        self.assertEqual(graph.metrics()["complete_spans"], 0)


if __name__ == "__main__":
    unittest.main()
