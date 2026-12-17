# Path Planning Lab: BFS vs Dijkstra vs A*

A small teaching app for **Introduction to Vision and Robotics**. Draw a grid, press Run, and watch
BFS, Dijkstra and A* search it side by side. The Python Worker solves each grid once and sends back
a trace; the browser replays that trace as an animation.

- Backend: one Cloudflare Python Worker running FastAPI (`/api/solve` only).
- Frontend: plain HTML, CSS and JavaScript served from `public/` by Workers Static Assets.
- No database, no build step, no npm packages. The server keeps no state.

## Files

```
src/main.py              FastAPI app and the /api/solve route
src/algorithms.py        bfs() and best_first(), plus small helpers
public/index.html        page structure
public/style.css         dark teal course-slide styling
public/app.js            drawing, editing and trace replay
benchmark/benchmark.py   local timing script
tests/test_algorithms.py a few pytest checks
wrangler.jsonc           Worker + static assets configuration
pyproject.toml           dependencies and pytest settings
```

## Run locally

You need [uv](https://docs.astral.sh/uv/), Node.js 18+ and Python 3.13+.

```bash
uv sync
uv run pywrangler dev
```

Open <http://localhost:8787>.

## Deploy

```bash
uv run pywrangler deploy
```

Log in to Cloudflare when prompted. The Worker serves the API and the three frontend files from the
same URL.

## Tests

```bash
uv run pytest
```

## Benchmark

```bash
uv run python benchmark/benchmark.py
```

It prints average nodes expanded, path cost and milliseconds for 20x20, 50x50 and 100x100 grids
(20 runs each, 20% walls). If matplotlib is installed it also saves `benchmark/benchmark.png`.
To get matplotlib just for this run: `uv run --with matplotlib python benchmark/benchmark.py`.

## Six-step demo

1. Choose **Slide 192 example** in the Preset menu. Point out the wall with a gap at the top.
2. Press **Run** (or Space). All three panels advance together; A* finishes first.
3. Draw a few walls or mud cells with the brush, or drag the robot and goal.
4. Press **Run** again. The table compares expanded cells, cost and path length.
5. Switch **Moves** to 8 and run again. A* still uses fewer expansions, and diagonals appear.
6. Run the benchmark script and show the timing table (and chart if matplotlib is available).

## How the code works

**One solve, then replay.** When you edit the grid, the browser waits 150 ms and posts the whole grid
and settings to `/api/solve`. `algorithms.py` runs the search and records one trace entry per expanded
cell: the cell, plus the neighbours that entered the frontier at that moment. The browser never asks
for one request per frame. It keeps the three traces and, on every tick, applies N steps to each
panel. That is why they stay in lockstep and A* visibly stops earlier.

**Dijkstra is A* with a zero heuristic.** `best_first()` always pops the cell with the smallest
`cost_so_far + heuristic`. With `heuristic = 0` the priority is just `cost_so_far`, which is exactly
Dijkstra. The same function, one heuristic switch.

**Costs.** `1` is normal ground, `5` is mud, `255` is a wall. Diagonal steps cost 1.4 times the
terrain cost. BFS ignores terrain cost, so it finds the path with the fewest moves; Dijkstra and A*
minimise the real cost.

## Screenshots

_Add screenshots here._
