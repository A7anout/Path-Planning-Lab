"""Benchmark BFS, Dijkstra and A* on random grids. Run with normal Python."""

import os
import random
import sys
import time

# Make src/ importable when this file is run directly.
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), "src"))

from algorithms import HEURISTICS, best_first, bfs

SIZES = [20, 50, 100]
RUNS = 20
WALL_CHANCE = 0.2
NAMES = ["BFS", "Dijkstra", "A*"]


# Build one random grid. The start and goal are always open.
def make_grid(size, rng):
    grid = []
    for r in range(size):
        row = []
        for c in range(size):
            row.append(255 if rng.random() < WALL_CHANCE else 1)
        grid.append(row)
    grid[0][0] = 1
    grid[size - 1][size - 1] = 1
    return grid


# Time one planner and return its result plus milliseconds.
def timed_search(name, grid, start, goal):
    begin = time.perf_counter()
    if name == "BFS":
        result = bfs(grid, start, goal, 4)
    else:
        heuristic = "zero" if name == "Dijkstra" else "manhattan"
        result = best_first(grid, start, goal, 4, HEURISTICS[heuristic])
    return result, (time.perf_counter() - begin) * 1000


# Run every size, print averages, and save a chart when matplotlib is present.
def main():
    totals = {}
    for size in SIZES:
        for run in range(RUNS):
            grid = make_grid(size, random.Random(size * 1000 + run))
            start = [0, 0]
            goal = [size - 1, size - 1]
            results = {}
            for name in NAMES:
                results[name] = timed_search(name, grid, start, goal)

            # Skip grids where the goal is walled off, so all three see the same work.
            if results["BFS"][0]["cost"] is None:
                continue
            for name in NAMES:
                result, ms = results[name]
                total = totals.setdefault((size, name), [0, 0.0, 0.0, 0])
                total[0] += result["expanded"]
                total[1] += result["cost"]
                total[2] += ms
                total[3] += 1

    print("Averages per size (20% walls, unreachable grids skipped)")
    print("Grid  Algorithm   Expanded    Cost      ms")
    for size in SIZES:
        for name in NAMES:
            data = totals.get((size, name))
            if data:
                print("%5d  %-9s %9.1f %7.1f %7.2f" % (
                    size, name, data[0] / data[3], data[1] / data[3], data[2] / data[3]))

    # The chart is optional: matplotlib is not needed to run the table.
    try:
        import matplotlib.pyplot as plt
    except ImportError:
        print("No chart: matplotlib is not installed.")
        return

    for index, name in enumerate(NAMES):
        values = [totals[(size, name)][2] / totals[(size, name)][3] for size in SIZES]
        positions = [x + (index - 1) * 0.25 for x in range(len(SIZES))]
        plt.bar(positions, values, width=0.24, label=name)
    plt.xticks(range(len(SIZES)), [str(size) for size in SIZES])
    plt.xlabel("Grid size")
    plt.ylabel("Average time (ms)")
    plt.legend()
    plt.tight_layout()
    chart = os.path.join(HERE, "benchmark.png")
    plt.savefig(chart)
    print("Saved chart to " + chart)


main()
