"""The path planners. Pure Python, no web code, so it is easy to test."""

import heapq
import math
from collections import deque

# A wall cell has this cost, same as the course slides.
WALL = 255


# Make the answer dict that all three algorithms return, so the browser
# can replay any of them the same way.
def make_result(path, cost, expanded, steps):
    if cost is not None:
        # Keep costs like 8.799999 from appearing in the browser.
        cost = round(cost, 2)
    return {"path": path, "cost": cost, "expanded": expanded, "steps": steps}


# Walk backwards from the goal to the start, then flip the list.
def reconstruct_path(came_from, start, goal):
    path = [goal]
    cell = goal
    while cell != start:
        cell = came_from[cell]
        path.append(cell)
    path.reverse()
    return [[r, c] for r, c in path]


# Add up the terrain costs along a finished path.
def path_cost(grid, path):
    total = 0
    for i in range(1, len(path)):
        previous_row, previous_col = path[i - 1]
        row, col = path[i]
        # A diagonal step costs 1.4 times the terrain cost.
        diagonal = previous_row != row and previous_col != col
        total += grid[row][col] * (1.4 if diagonal else 1)
    return total


# Look at the cells around one cell and return each one with its step cost.
def neighbors(grid, cell, moves):
    row, col = cell
    height = len(grid)
    width = len(grid[0])
    # Up, right, down, left. These are always allowed.
    directions = [(-1, 0), (0, 1), (1, 0), (0, -1)]
    # With 8 moves, add the four diagonal directions.
    if moves == 8:
        directions += [(-1, 1), (1, 1), (1, -1), (-1, -1)]
    found = []
    for dr, dc in directions:
        r = row + dr
        c = col + dc
        # Stay inside the grid.
        if r < 0 or r >= height or c < 0 or c >= width:
            continue
        # Never step onto a wall.
        if grid[r][c] == WALL:
            continue
        # For a diagonal step, both side cells must be open too,
        # so the path never squeezes through the corner of a wall.
        if dr != 0 and dc != 0:
            if grid[row + dr][col] == WALL or grid[row][col + dc] == WALL:
                continue
        # Diagonal steps cost 1.4 times the terrain cost.
        if dr != 0 and dc != 0:
            step_cost = grid[r][c] * 1.4
        else:
            step_cost = grid[r][c]
        found.append(((r, c), step_cost))
    return found


# Breadth-first search: find the path with the fewest moves.
# It ignores terrain cost on purpose, so it can choose mud over a longer dry path.
def bfs(grid, start, goal, moves):
    start = tuple(start)
    goal = tuple(goal)
    # Nothing to search when the robot already stands on the goal.
    if start == goal:
        return make_result([[start[0], start[1]]], 0, 0, [])

    frontier = deque([start])
    # Mark a cell visited the moment it is ADDED to the queue.
    visited = {start}
    came_from = {}
    steps = []
    expanded = 0

    while frontier:
        cell = frontier.popleft()
        expanded += 1

        # When we open the goal, record it and stop.
        if cell == goal:
            steps.append({"cell": list(cell), "added": []})
            break

        added = []
        for neighbour, _step_cost in neighbors(grid, cell, moves):
            if neighbour in visited:
                continue
            visited.add(neighbour)
            came_from[neighbour] = cell
            frontier.append(neighbour)
            added.append(list(neighbour))
        # One trace entry per expanded cell: the cell, and what it added.
        steps.append({"cell": list(cell), "added": added})

    # Build the path only if the goal was actually reached.
    if goal in came_from:
        path = reconstruct_path(came_from, start, goal)
        cost = path_cost(grid, path)
    else:
        path = []
        cost = None

    return make_result(path, cost, expanded, steps)


# Best-first search is ONE function for both Dijkstra and A*.
# It always opens the cell with the smallest cost_so_far + heuristic.
# Dijkstra is simply this function with a heuristic that always returns 0.
def best_first(grid, start, goal, moves, heuristic):
    start = tuple(start)
    goal = tuple(goal)
    # Nothing to search when the robot already stands on the goal.
    if start == goal:
        return make_result([[start[0], start[1]]], 0, 0, [])

    # The counter breaks ties, because Python cannot compare two cells.
    counter = 0
    frontier = []
    heapq.heappush(frontier, (heuristic(start, goal), counter, start))

    came_from = {}
    cost_so_far = {start: 0}
    # Closed cells are finished; we do not open them twice.
    closed = set()
    steps = []
    expanded = 0

    while frontier:
        priority, _tie_breaker, cell = heapq.heappop(frontier)

        # The heap can hold an old, more expensive copy of a cell.
        # Skip it if a cheaper copy has been found since it was pushed.
        if priority > cost_so_far[cell] + heuristic(cell, goal):
            continue
        if cell in closed:
            continue
        closed.add(cell)
        expanded += 1

        # When we open the goal, record it and stop.
        if cell == goal:
            steps.append({"cell": list(cell), "added": []})
            break

        added = []
        for neighbour, step_cost in neighbors(grid, cell, moves):
            if neighbour in closed:
                continue
            new_cost = cost_so_far[cell] + step_cost
            # Only keep this neighbour if it is new or we found a cheaper way.
            if neighbour not in cost_so_far or new_cost < cost_so_far[neighbour]:
                cost_so_far[neighbour] = new_cost
                came_from[neighbour] = cell
                counter += 1
                heapq.heappush(frontier, (new_cost + heuristic(neighbour, goal), counter, neighbour))
                added.append(list(neighbour))
        steps.append({"cell": list(cell), "added": added})

    # The goal is finished only if it was opened.
    if goal in closed:
        path = reconstruct_path(came_from, start, goal)
        cost = cost_so_far[goal]
    else:
        path = []
        cost = None

    return make_result(path, cost, expanded, steps)


# Each heuristic gets the current cell and the goal, and guesses the distance left.
HEURISTICS = {
    "manhattan": lambda cell, goal: abs(cell[0] - goal[0]) + abs(cell[1] - goal[1]),
    "euclidean": lambda cell, goal: math.hypot(cell[0] - goal[0], cell[1] - goal[1]),
    # Three times Manhattan is deliberately too big, so A* stops being optimal.
    "overestimate": lambda cell, goal: 3 * (abs(cell[0] - goal[0]) + abs(cell[1] - goal[1])),
    # This is the "heuristic" that turns A* into Dijkstra.
    "zero": lambda cell, goal: 0,
}
