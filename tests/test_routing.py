import unittest

from backend.app.network import RideEdge, WalkingEdge
from backend.app.routing import find_fastest_journey, find_fewest_transfers_journey


def two_line_graph() -> dict[str, list[RideEdge | WalkingEdge]]:
    return {
        "S1": [
            RideEdge("S2", "A_1", "A", 600),
        ],
        "S2": [
            RideEdge("S4", "A_1", "A", 600),
            RideEdge("S4", "B_1", "B", 120),
        ],
    }


class RoutingTests(unittest.TestCase):
    def test_same_station_returns_zero_cost(self) -> None:
        journey = find_fastest_journey(two_line_graph(), "S1", "S1")

        self.assertIsNotNone(journey)
        assert journey is not None
        self.assertEqual(journey.station_ids, ["S1"])
        self.assertEqual(journey.total_seconds, 0)
        self.assertEqual(journey.transfer_count, 0)
        self.assertEqual(journey.edges, [])

    def test_unreachable_station_returns_none(self) -> None:
        journey = find_fastest_journey(two_line_graph(), "S1", "ISLAND")
        self.assertIsNone(journey)

    def test_fastest_can_take_extra_transfer_over_fewest_transfers(self) -> None:
        graph = two_line_graph()

        fastest = find_fastest_journey(graph, "S1", "S4")
        fewest = find_fewest_transfers_journey(graph, "S1", "S4")

        self.assertIsNotNone(fastest)
        self.assertIsNotNone(fewest)
        assert fastest is not None and fewest is not None

        # Staying on line A: 600 + 600 = 1200s (0 transfers)
        # Switching to line B at S2: 600 + 420 + 120 = 1140s (1 transfer)
        self.assertEqual(fastest.total_seconds, 1140)
        self.assertEqual(fastest.transfer_count, 1)
        self.assertEqual([edge.physical_line for edge in fastest.edges], ["A", "B"])

        self.assertEqual(fewest.total_seconds, 1200)
        self.assertEqual(fewest.transfer_count, 0)
        self.assertEqual([edge.physical_line for edge in fewest.edges], ["A", "A"])

    def test_higher_transfer_penalty_flips_fastest_winner(self) -> None:
        # With transfer_seconds=600: switching costs 600 + 600 + 120 = 1320s > 1200s
        fastest = find_fastest_journey(
            two_line_graph(), "S1", "S4", transfer_seconds=600
        )

        self.assertIsNotNone(fastest)
        assert fastest is not None
        self.assertEqual(fastest.total_seconds, 1200)
        self.assertEqual(fastest.transfer_count, 0)
        self.assertEqual([edge.physical_line for edge in fastest.edges], ["A", "A"])

    def test_walking_edge_counts_as_one_transfer_without_extra_penalty(self) -> None:
        graph: dict[str, list[RideEdge | WalkingEdge]] = {
            "S1": [RideEdge("H1", "A_1", "A", 180)],
            "H1": [WalkingEdge("H2", 300)],
            "H2": [RideEdge("S5", "B_1", "B", 120)],
        }

        journey = find_fastest_journey(graph, "S1", "S5", transfer_seconds=420)

        self.assertIsNotNone(journey)
        assert journey is not None
        self.assertEqual(journey.station_ids, ["S1", "H1", "H2", "S5"])
        self.assertEqual(journey.total_seconds, 600)
        self.assertEqual(journey.transfer_count, 1)

    def test_stoppage_time_applies_only_when_continuing_same_line(self) -> None:
        graph: dict[str, list[RideEdge | WalkingEdge]] = {
            "S1": [RideEdge("S2", "A_1", "A", 100, stoppage_time=30)],
            "S2": [
                RideEdge("S3", "A_1", "A", 100, stoppage_time=45),
                RideEdge("S4", "B_1", "B", 100, stoppage_time=99),
            ],
        }

        same_line = find_fastest_journey(graph, "S1", "S3")
        switched = find_fastest_journey(graph, "S1", "S4", transfer_seconds=200)

        self.assertIsNotNone(same_line)
        self.assertIsNotNone(switched)
        assert same_line is not None and switched is not None

        # Initial boarding at S1 ignores stoppage_time (30); staying on A at S2 adds 45.
        self.assertEqual(same_line.total_seconds, 245)
        # Switching from A to B at S2 adds transfer_seconds (200), not B's stoppage_time (99).
        self.assertEqual(switched.total_seconds, 400)


if __name__ == "__main__":
    unittest.main()
