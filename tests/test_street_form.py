"""Run with python tests/test_street_form.py. No map download needed."""
import unittest

from street_form import StreetGraph


class StreetFormTest(unittest.TestCase):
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
