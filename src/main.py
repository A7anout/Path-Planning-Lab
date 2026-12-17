"""The web layer: one FastAPI app with one route. No timing code lives here."""

from fastapi import FastAPI, HTTPException

from algorithms import HEURISTICS, best_first, bfs

app = FastAPI()

# The three names the browser is allowed to send.
ALGORITHMS = {"bfs", "dijkstra", "astar"}

# A safety limit so one request cannot send an enormous grid.
MAX_CELLS = 40000


# Check one (row, col) pair: it must be two integers inside the grid.
def check_cell(grid, cell, name):
    if not isinstance(cell, list) or len(cell) != 2:
        raise HTTPException(status_code=400, detail=name + " must be [row, col].")
    row, col = cell
    if not isinstance(row, int) or not isinstance(col, int):
        raise HTTPException(status_code=400, detail=name + " must contain integers.")
    if row < 0 or row >= len(grid) or col < 0 or col >= len(grid[0]):
        raise HTTPException(status_code=400, detail=name + " is outside the grid.")
    if grid[row][col] == 255:
        raise HTTPException(status_code=400, detail=name + " cannot be a wall.")


# Check the request and return clean values. Only the basics are checked.
def check_request(body):
    if not isinstance(body, dict):
        raise HTTPException(status_code=400, detail="The body must be a JSON object.")

    grid = body.get("grid")
    start = body.get("start")
    goal = body.get("goal")
    algorithm = body.get("algorithm")
    moves = body.get("moves")
    heuristic = body.get("heuristic", "manhattan")

    # The grid must be a non-empty rectangle.
    if not isinstance(grid, list) or len(grid) == 0 or not isinstance(grid[0], list):
        raise HTTPException(status_code=400, detail="grid must be a non-empty 2D list.")
    width = len(grid[0])
    if width == 0:
        raise HTTPException(status_code=400, detail="grid rows cannot be empty.")
    if len(grid) * width > MAX_CELLS:
        raise HTTPException(status_code=400, detail="grid is too large.")
    for row in grid:
        if not isinstance(row, list) or len(row) != width:
            raise HTTPException(status_code=400, detail="grid rows must all be the same length.")
        for value in row:
            if not isinstance(value, (int, float)):
                raise HTTPException(status_code=400, detail="grid costs must be numbers.")

    # The two points must be inside the grid and not on a wall.
    check_cell(grid, start, "start")
    check_cell(grid, goal, "goal")

    if algorithm not in ALGORITHMS:
        raise HTTPException(status_code=400, detail="algorithm must be bfs, dijkstra or astar.")
    if moves not in (4, 8):
        raise HTTPException(status_code=400, detail="moves must be 4 or 8.")
    if algorithm == "astar" and heuristic not in HEURISTICS:
        raise HTTPException(status_code=400, detail="unknown heuristic.")

    return grid, start, goal, algorithm, moves, heuristic


# The only route: run one search and return its trace.
# It is async because the Worker's ASGI server calls it that way.
@app.post("/api/solve")
async def solve(body: dict):
    grid, start, goal, algorithm, moves, heuristic = check_request(body)
    if algorithm == "bfs":
        return bfs(grid, start, goal, moves)
    # Dijkstra is A* with a heuristic that always returns zero.
    if algorithm == "dijkstra":
        heuristic = "zero"
    return best_first(grid, start, goal, moves, HEURISTICS[heuristic])


# Turn the FastAPI app into the Worker entry point Cloudflare expects.
from workers import asgi

Default = asgi.entrypoint(app)
