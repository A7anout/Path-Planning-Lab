"""A few small tests. Run them with: uv run pytest"""

from algorithms import HEURISTICS, best_first, bfs


# Build the 5x5 grid from slide 192: a middle wall with a gap at the top.
def slide_grid():
    grid = [[1] * 5 for _ in range(5)]
    for r in range(1, 5):
        grid[r][2] = 255
    return grid


# Run all three planners on the same grid.
def run_all(grid, start, goal):
    return [
        bfs(grid, start, goal, 4),
        best_first(grid, start, goal, 4, HEURISTICS["zero"]),
        best_first(grid, start, goal, 4, HEURISTICS["manhattan"]),
    ]


# All three planners should find the same shortest way around the wall.
def test_slide_grid_gives_same_shortest_cost():
    results = run_all(slide_grid(), [1, 1], [4, 4])
    for result in results:
        assert result["cost"] == 8
        assert result["path"][0] == [1, 1]
        assert result["path"][-1] == [4, 4]
        assert result["expanded"] == len(result["steps"])


# With a consistent heuristic, A* must find the cheapest path, just like Dijkstra.
def test_dijkstra_and_astar_agree():
    grid = [[1, 5, 1, 1], [1, 5, 1, 1], [1, 1, 1, 1]]
    dijkstra = best_first(grid, [0, 0], [1, 3], 4, HEURISTICS["zero"])
    astar = best_first(grid, [0, 0], [1, 3], 4, HEURISTICS["manhattan"])
    assert dijkstra["cost"] == astar["cost"]


# A goal behind a full wall cannot be reached, so the path must be empty.
def test_unreachable_goal_has_empty_path():
    grid = [[1, 255, 1], [1, 255, 1], [1, 255, 1]]
    for result in run_all(grid, [0, 0], [0, 2]):
        assert result["path"] == []
        assert result["cost"] is None


# If the robot already stands on the goal, the path is one cell and costs zero.
def test_start_equal_to_goal():
    for result in run_all([[1, 1], [1, 1]], [1, 0], [1, 0]):
        assert result["path"] == [[1, 0]]
        assert result["cost"] == 0
        assert result["expanded"] == 0
