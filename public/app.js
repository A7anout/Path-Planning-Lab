// Path Planning Lab frontend.
// The server sends one trace per algorithm; this file replays those traces.

// The three algorithms, in the same order as the panels.
const NAMES = ["bfs", "dijkstra", "astar"];

// Cell costs, the same numbers as the course slides.
const FREE = 1;
const MUD = 5;
const WALL = 255;

// How long one animation tick lasts, in milliseconds.
const TICK_MS = 90;

// What to draw for each kind of cell.
const COLORS = {
  free: "#0e4b4b",
  mud: "#7a5230",
  wall: "#101014",
  visited: "#9fd8ff",
  frontier: "#ff9f43",
  current: "#ffe066",
  path: "#39ff88",
  grid: "rgba(255, 255, 255, 0.09)",
  goal: "#e63946",
  goalText: "#ffffff",
};

// Everything the page remembers lives in one plain object.
const state = {
  grid: [],
  rows: 0,
  cols: 0,
  start: [5, 2],
  goal: [5, 12],
  moves: 4,
  heuristic: "manhattan",
  brush: "wall",
  speed: 4,
  showNumbers: false,
  traces: { bfs: null, dijkstra: null, astar: null },
  panels: {},
  playing: false,
  loading: false,
  timer: null,
  solveTimer: null,
  solveToken: 0,
  drag: null,
};

// Build an empty grid of the requested size.
function makeGrid(rows, cols) {
  const grid = [];
  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let c = 0; c < cols; c++) {
      row.push(FREE);
    }
    grid.push(row);
  }
  return grid;
}

// The 5x5 example from slide 192: a middle wall with a gap at the top.
function slide192() {
  const grid = makeGrid(5, 5);
  for (let r = 1; r < 5; r++) {
    grid[r][2] = WALL;
  }
  return { grid: grid, start: [1, 1], goal: [4, 4] };
}

// A 15x10 wall with one gap, which makes the detour easy to see.
function wallGap() {
  const grid = makeGrid(10, 15);
  for (let r = 0; r < 10; r++) {
    if (r !== 2) {
      grid[r][7] = WALL;
    }
  }
  return { grid: grid, start: [5, 2], goal: [5, 12] };
}

// A repeatable random grid. The seed is fixed, so every visitor sees the same walls.
function randomWalls() {
  const grid = makeGrid(10, 15);
  let seed = 12345;
  // A tiny random number generator; Math.random() would not be repeatable.
  function nextRandom() {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  }
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 15; c++) {
      if (nextRandom() < 0.25) {
        grid[r][c] = WALL;
      }
    }
  }
  const start = [5, 2];
  const goal = [5, 12];
  // Never put a wall on the robot or the goal.
  grid[start[0]][start[1]] = FREE;
  grid[goal[0]][goal[1]] = FREE;
  return { grid: grid, start: start, goal: goal };
}

// A wide open 15x10 grid.
function emptyGrid() {
  return { grid: makeGrid(10, 15), start: [5, 2], goal: [5, 12] };
}

// Turn "row,col" into one string, so a Set can store a cell.
function cellKey(cell) {
  return cell[0] + "," + cell[1];
}

// A fresh replay state for one algorithm.
function freshPanel(algorithm) {
  const panel = {
    algorithm: algorithm,
    result: null,
    step: 0,
    expanded: 0,
    visited: new Set(),
    frontier: new Set(),
    numbers: new Map(),
    current: null,
    done: false,
    path: null,
    cost: null,
  };
  return panel;
}

// Put one panel back to the moment before the search started.
function resetPanel(panel) {
  const startKey = cellKey(state.start);
  panel.step = 0;
  panel.expanded = 0;
  panel.visited = new Set();
  panel.frontier = new Set([startKey]);
  panel.numbers = new Map([[startKey, 0]]);
  panel.current = null;
  panel.path = null;
  panel.cost = null;
  panel.done = false;
  // A search with no steps means the robot already stands on the goal.
  if (panel.result && panel.result.steps.length === 0) {
    finishPanel(panel);
  }
}

// Mark one panel finished and keep its final path and cost.
function finishPanel(panel) {
  panel.done = true;
  panel.path = panel.result ? panel.result.path : [];
  panel.cost = panel.result ? panel.result.cost : null;
  panel.current = null;
}

// True only when all three panels have finished replaying.
function allDone() {
  return NAMES.every(function (name) {
    return state.panels[name] && state.panels[name].done;
  });
}

// Format a cost for the counters and the table.
function formatCost(value) {
  if (value === null || value === undefined) {
    return "—";
  }
  return String(Math.round(value * 100) / 100);
}

// Format a cost-to-reach for the numbers drawn inside cells.
function formatNumber(value) {
  return String(Math.round(value * 10) / 10);
}

// Load one preset and start a fresh solve.
function loadPreset(name) {
  let preset;
  if (name === "slide192") {
    preset = slide192();
  } else if (name === "random") {
    preset = randomWalls();
  } else if (name === "empty") {
    preset = emptyGrid();
  } else {
    preset = wallGap();
  }

  state.grid = preset.grid;
  state.rows = state.grid.length;
  state.cols = state.grid[0].length;
  state.start = preset.start;
  state.goal = preset.goal;

  // Tell the canvas how wide the grid is now, so tall grids stay proportioned.
  for (const name of NAMES) {
    const canvas = document.getElementById("canvas-" + name);
    canvas.style.aspectRatio = state.cols + " / " + state.rows;
  }

  refresh();
}

// Throw away the old traces and ask the server for three new ones.
function refresh() {
  state.traces = { bfs: null, dijkstra: null, astar: null };
  pauseRun();
  resetAnimation();
  drawAllPanels();
  // The debounce also applies here, so rapid preset changes send one request.
  scheduleSolve();
}

// An edit to the grid or the settings: reset the show, then fetch new traces soon.
function gridChanged() {
  state.traces = { bfs: null, dijkstra: null, astar: null };
  pauseRun();
  resetAnimation();
  drawAllPanels();
  scheduleSolve();
}

// Wait a moment before solving, so a drag does not send a request per cell.
function scheduleSolve() {
  clearTimeout(state.solveTimer);
  state.solveTimer = setTimeout(solveAll, 150);
}

// Send one request and return the trace as JSON.
async function postSolve(algorithm) {
  const body = {
    grid: state.grid,
    start: state.start,
    goal: state.goal,
    algorithm: algorithm,
    moves: state.moves,
    heuristic: state.heuristic,
  };
  const response = await fetch("/api/solve", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error("solve failed (" + response.status + ")");
  }
  return response.json();
}

// Ask for all three traces in parallel and keep them.
async function solveAll() {
  if (state.grid.length === 0) {
    return;
  }
  // Only the newest request is allowed to update the page.
  const token = ++state.solveToken;
  setLoading(true);
  try {
    const results = await Promise.all(NAMES.map(postSolve));
    if (token !== state.solveToken) {
      return;
    }
    NAMES.forEach(function (name, index) {
      state.traces[name] = results[index];
    });
    resetAnimation();
    drawAllPanels();
    setLoading(false);
  } catch (error) {
    if (token !== state.solveToken) {
      return;
    }
    setLoading(false);
    showStatus("Could not solve: " + error.message, true);
  }
}

// Show or hide the small "solving…" state.
function setLoading(isLoading) {
  state.loading = isLoading;
  document.getElementById("panels").classList.toggle("loading", isLoading);
  document.getElementById("run").disabled = isLoading;
  document.getElementById("step").disabled = isLoading;
  if (isLoading) {
    showStatus("solving…", false);
  } else {
    showStatus("", false);
  }
}

// Put a small message next to the controls.
function showStatus(message, isError) {
  const status = document.getElementById("status");
  status.textContent = message;
  status.classList.toggle("error", isError);
}

// Put all panels back at step zero, keeping the traces.
function resetAnimation() {
  pauseRun();
  for (const name of NAMES) {
    if (!state.panels[name]) {
      state.panels[name] = freshPanel(name);
    }
    const panel = state.panels[name];
    panel.result = state.traces[name];
    resetPanel(panel);
  }
  updateHud();
  updateTable();
  updateBadges();
}

// Apply one trace step to one panel.
function applyStep(panel, step) {
  const key = cellKey(step.cell);
  // The cell leaves the frontier and becomes visited.
  panel.frontier.delete(key);
  panel.visited.add(key);
  panel.current = key;
  panel.expanded++;

  // Its cost-to-reach was stored when it entered the frontier.
  const base = panel.numbers.get(key);
  for (const added of step.added) {
    const addedKey = cellKey(added);
    const dr = added[0] - step.cell[0];
    const dc = added[1] - step.cell[1];
    const diagonal = dr !== 0 && dc !== 0;

    // BFS counts moves; Dijkstra and A* add the real terrain cost.
    let stepCost = 1;
    if (panel.algorithm !== "bfs") {
      stepCost = state.grid[added[0]][added[1]];
    }
    if (diagonal) {
      stepCost = stepCost * 1.4;
    }

    const candidate = base + stepCost;
    if (!panel.numbers.has(addedKey) || candidate < panel.numbers.get(addedKey)) {
      panel.numbers.set(addedKey, candidate);
    }
    panel.frontier.add(addedKey);
  }
}

// Advance one panel by a number of expansions.
function advancePanel(panel, count) {
  if (!panel.result || panel.done) {
    return;
  }
  for (let i = 0; i < count; i++) {
    if (panel.step >= panel.result.steps.length) {
      finishPanel(panel);
      return;
    }
    applyStep(panel, panel.result.steps[panel.step]);
    panel.step++;
  }
  if (panel.step >= panel.result.steps.length) {
    finishPanel(panel);
  }
}

// One animation tick: move every panel forward and redraw.
function tick() {
  if (!state.playing) {
    return;
  }
  for (const name of NAMES) {
    advancePanel(state.panels[name], state.speed);
  }
  drawAllPanels();
  updateHud();

  if (allDone()) {
    pauseRun();
    updateTable();
    updateBadges();
    drawAllPanels();
  }
}

// Start or resume the animation.
function startRun() {
  if (state.loading || !state.traces.bfs) {
    return;
  }
  if (allDone()) {
    resetAnimation();
  }
  if (allDone()) {
    drawAllPanels();
    return;
  }
  state.playing = true;
  if (!state.timer) {
    state.timer = setInterval(tick, TICK_MS);
  }
}

// Stop the animation where it is.
function pauseRun() {
  state.playing = false;
  if (state.timer) {
    clearInterval(state.timer);
    state.timer = null;
  }
}

// Space flips between running and paused.
function toggleRun() {
  if (state.playing) {
    pauseRun();
  } else {
    startRun();
  }
}

// The Step button: pause, then expand one cell per panel.
function stepOnce() {
  if (state.loading || !state.traces.bfs) {
    return;
  }
  pauseRun();
  if (allDone()) {
    resetAnimation();
  }
  for (const name of NAMES) {
    advancePanel(state.panels[name], 1);
  }
  drawAllPanels();
  updateHud();
  if (allDone()) {
    updateTable();
    updateBadges();
  }
}

// The Reset button: go back to step zero without fetching again.
function resetRun() {
  resetAnimation();
  drawAllPanels();
}

// The Clear button: remove every wall and mud cell, then solve again.
function clearGrid() {
  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      state.grid[r][c] = FREE;
    }
  }
  gridChanged();
}

// Update the two live counters under each panel.
function updateHud() {
  for (const name of NAMES) {
    const panel = state.panels[name];
    if (!panel) {
      continue;
    }
    document.getElementById("expanded-" + name).textContent = String(panel.expanded);
    const costCell = document.getElementById("cost-" + name);
    if (!panel.done) {
      costCell.textContent = "—";
    } else if (!panel.result || panel.result.path.length === 0) {
      costCell.textContent = "no path";
    } else {
      costCell.textContent = formatCost(panel.cost);
    }
  }
}

// Fill the comparison table once every panel is finished.
function updateTable() {
  for (const name of NAMES) {
    const panel = state.panels[name];
    const done = panel && panel.done && panel.result;
    const expanded = document.getElementById("table-expanded-" + name);
    const cost = document.getElementById("table-cost-" + name);
    const length = document.getElementById("table-length-" + name);
    if (!done) {
      expanded.textContent = "—";
      cost.textContent = "—";
      length.textContent = "—";
    } else if (panel.result.path.length === 0) {
      expanded.textContent = String(panel.result.expanded);
      cost.textContent = "no path";
      length.textContent = "—";
    } else {
      expanded.textContent = String(panel.result.expanded);
      cost.textContent = formatCost(panel.result.cost);
      length.textContent = String(panel.result.path.length);
    }
  }
}

// Give the winning panels a badge, but only after all three have finished.
function updateBadges() {
  for (const name of NAMES) {
    document.getElementById("badge-" + name).textContent = "";
  }
  if (!allDone()) {
    return;
  }
  const solved = NAMES.filter(function (name) {
    return state.panels[name].result.path.length > 0;
  });
  if (solved.length === 0) {
    return;
  }
  const minExpanded = Math.min.apply(null, solved.map(function (name) {
    return state.panels[name].result.expanded;
  }));
  const minCost = Math.min.apply(null, solved.map(function (name) {
    return state.panels[name].result.cost;
  }));

  for (const name of solved) {
    const result = state.panels[name].result;
    const badges = [];
    if (result.expanded === minExpanded) {
      badges.push("fewest expanded");
    }
    if (Math.abs(result.cost - minCost) < 1e-9) {
      badges.push("shortest path");
    }
    document.getElementById("badge-" + name).textContent = badges.join(" · ");
  }
}

// Redraw all three canvases.
function drawAllPanels() {
  for (const name of NAMES) {
    drawPanel(state.panels[name]);
  }
}

// Draw one panel: terrain, search state, numbers, path and markers.
function drawPanel(panel) {
  if (!panel) {
    return;
  }
  const canvas = document.getElementById("canvas-" + panel.algorithm);
  const box = canvas.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) {
    return;
  }

  // Match the canvas pixels to the screen, so lines stay sharp.
  const ratio = window.devicePixelRatio || 1;
  const pixelWidth = Math.round(box.width * ratio);
  const pixelHeight = Math.round(box.height * ratio);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, box.width, box.height);

  const cellW = box.width / state.cols;
  const cellH = box.height / state.rows;

  // 1. Fill every cell with its terrain or search colour.
  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      const x = c * cellW;
      const y = r * cellH;
      const key = cellKey([r, c]);
      const cost = state.grid[r][c];

      let fill = COLORS.free;
      if (cost === WALL) {
        fill = COLORS.wall;
      } else if (cost === MUD) {
        fill = COLORS.mud;
      }
      if (panel.visited.has(key)) {
        fill = COLORS.visited;
      } else if (panel.frontier.has(key)) {
        fill = COLORS.frontier;
      }
      if (panel.current === key) {
        fill = COLORS.current;
      }
      ctx.fillStyle = fill;
      ctx.fillRect(x, y, cellW + 0.5, cellH + 0.5);

      // Shapes as well as colours, so the picture still works in poor contrast.
      if (cost === WALL && !panel.visited.has(key) && panel.current !== key) {
        drawWallHatch(ctx, x, y, cellW, cellH);
      }
      if (cost === MUD && !panel.visited.has(key) && !panel.frontier.has(key) && panel.current !== key) {
        drawMudDots(ctx, x, y, cellW, cellH);
      }
      if (panel.frontier.has(key) && panel.current !== key) {
        ctx.fillStyle = "rgba(6, 39, 43, 0.8)";
        ctx.beginPath();
        ctx.arc(x + cellW / 2, y + cellH / 2, Math.max(1.5, Math.min(cellW, cellH) * 0.09), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 2. Thin grid lines.
  ctx.strokeStyle = COLORS.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let c = 1; c < state.cols; c++) {
    ctx.moveTo(c * cellW, 0);
    ctx.lineTo(c * cellW, box.height);
  }
  for (let r = 1; r < state.rows; r++) {
    ctx.moveTo(0, r * cellH);
    ctx.lineTo(box.width, r * cellH);
  }
  ctx.stroke();

  // 3. Cost numbers inside visited cells, like the wavefront on slide 192.
  if (state.showNumbers) {
    drawNumbers(ctx, panel, cellW, cellH);
  }

  // 4. The finished path, as a thick green line.
  if (panel.done && panel.result && panel.result.path.length > 0) {
    drawPath(ctx, panel.result.path, cellW, cellH);
  }

  // 5. Goal and robot sit on top of everything.
  drawGoal(ctx, state.goal[1] * cellW, state.goal[0] * cellH, cellW, cellH);
  drawRobot(ctx, state.start[1] * cellW, state.start[0] * cellH, cellW, cellH);

  // 6. Say so when this search could not reach the goal.
  if (panel.done && panel.result && panel.result.path.length === 0) {
    drawNoPath(ctx, box.width, box.height);
  }
}

// A small diagonal line marks a wall cell.
function drawWallHatch(ctx, x, y, cellW, cellH) {
  ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 2, y + cellH - 2);
  ctx.lineTo(x + cellW - 2, y + 2);
  ctx.stroke();
}

// Three small dots mark a mud cell.
function drawMudDots(ctx, x, y, cellW, cellH) {
  const size = Math.max(1, Math.min(cellW, cellH) * 0.07);
  const spots = [[0.3, 0.35], [0.68, 0.3], [0.5, 0.68]];
  ctx.fillStyle = "rgba(255, 226, 180, 0.75)";
  for (const spot of spots) {
    ctx.beginPath();
    ctx.arc(x + cellW * spot[0], y + cellH * spot[1], size, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Print the stored cost-to-reach in every visited cell.
function drawNumbers(ctx, panel, cellW, cellH) {
  const size = Math.max(8, Math.min(cellW, cellH) * 0.34);
  ctx.font = "700 " + size + "px 'Segoe UI', system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#062b2f";

  for (const key of panel.visited) {
    if (!panel.numbers.has(key)) {
      continue;
    }
    const parts = key.split(",");
    const row = Number(parts[0]);
    const col = Number(parts[1]);
    // The robot and goal draw over these cells anyway.
    if (row === state.start[0] && col === state.start[1]) {
      continue;
    }
    if (row === state.goal[0] && col === state.goal[1]) {
      continue;
    }
    const text = formatNumber(panel.numbers.get(key));
    ctx.fillText(text, col * cellW + cellW / 2, row * cellH + cellH / 2, cellW * 0.92);
  }
}

// Draw the path as a dark line with a bright green line on top.
function drawPath(ctx, path, cellW, cellH) {
  const points = path.map(function (cell) {
    return [cell[1] * cellW + cellW / 2, cell[0] * cellH + cellH / 2];
  });
  const lineWidth = Math.max(3, Math.min(cellW, cellH) * 0.3);

  // A path of one cell (start equals goal) is just a dot.
  if (points.length === 1) {
    ctx.fillStyle = COLORS.path;
    ctx.beginPath();
    ctx.arc(points[0][0], points[0][1], lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  strokePoints(ctx, points, "rgba(4, 30, 32, 0.85)", lineWidth + 3);
  strokePoints(ctx, points, COLORS.path, lineWidth);
}

// Stroke one connected line through a list of points.
function strokePoints(ctx, points, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    ctx.lineTo(points[i][0], points[i][1]);
  }
  ctx.stroke();
}

// The goal is a red cell with the number 1.
function drawGoal(ctx, x, y, cellW, cellH) {
  ctx.fillStyle = COLORS.goal;
  ctx.fillRect(x, y, cellW, cellH);
  ctx.fillStyle = COLORS.goalText;
  ctx.font = "800 " + Math.max(9, Math.min(cellW, cellH) * 0.6) + "px 'Segoe UI', system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("1", x + cellW / 2, y + cellH / 2 + 0.5, cellW * 0.9);
}

// The start is a robot emoji.
function drawRobot(ctx, x, y, cellW, cellH) {
  ctx.font = Math.max(10, Math.min(cellW, cellH) * 0.72) + "px 'Segoe UI Emoji', 'Apple Color Emoji', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("🤖", x + cellW / 2, y + cellH / 2 + 0.5, cellW * 0.9);
}

// A clear label on a panel whose search found no path.
function drawNoPath(ctx, width, height) {
  const boxWidth = Math.min(width * 0.7, 190);
  const boxHeight = 38;
  const x = (width - boxWidth) / 2;
  const y = (height - boxHeight) / 2;
  ctx.fillStyle = "rgba(6, 39, 43, 0.9)";
  ctx.fillRect(x, y, boxWidth, boxHeight);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, boxWidth, boxHeight);
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 15px 'Segoe UI', system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("No path found", width / 2, y + boxHeight / 2);
}

// Which cell is under the pointer?
function cellFromEvent(canvas, event) {
  const box = canvas.getBoundingClientRect();
  const col = Math.floor(((event.clientX - box.left) / box.width) * state.cols);
  const row = Math.floor(((event.clientY - box.top) / box.height) * state.rows);
  if (row < 0 || row >= state.rows || col < 0 || col >= state.cols) {
    return null;
  }
  return [row, col];
}

// Change one cell, unless it holds the robot or the goal.
function paintCell(row, col, mode) {
  if (row === state.start[0] && col === state.start[1]) {
    return;
  }
  if (row === state.goal[0] && col === state.goal[1]) {
    return;
  }
  let value = FREE;
  if (mode === "wall") {
    value = WALL;
  } else if (mode === "mud") {
    value = MUD;
  }
  if (state.grid[row][col] === value) {
    return;
  }
  state.grid[row][col] = value;
  gridChanged();
}

// Pointer down: pick up the robot or goal, or start painting.
function onPointerDown(event) {
  if (state.loading) {
    return;
  }
  const cell = cellFromEvent(event.currentTarget, event);
  if (!cell) {
    return;
  }
  event.preventDefault();
  event.currentTarget.setPointerCapture(event.pointerId);
  const row = cell[0];
  const col = cell[1];

  if (row === state.start[0] && col === state.start[1]) {
    state.drag = "start";
  } else if (row === state.goal[0] && col === state.goal[1]) {
    state.drag = "goal";
  } else {
    // Starting on a wall erases instead of painting, which feels natural.
    state.drag = state.grid[row][col] === WALL ? "erase" : state.brush;
    paintCell(row, col, state.drag);
  }
}

// Pointer move: move a dragged marker or keep painting cells.
function onPointerMove(event) {
  if (!state.drag) {
    return;
  }
  const cell = cellFromEvent(event.currentTarget, event);
  if (!cell) {
    return;
  }
  const row = cell[0];
  const col = cell[1];

  if (state.drag === "start" || state.drag === "goal") {
    const target = state.drag === "start" ? state.start : state.goal;
    const other = state.drag === "start" ? state.goal : state.start;
    // Markers cannot sit on a wall or on top of each other.
    if (state.grid[row][col] === WALL) {
      return;
    }
    if (row === other[0] && col === other[1]) {
      return;
    }
    if (target[0] === row && target[1] === col) {
      return;
    }
    target[0] = row;
    target[1] = col;
    gridChanged();
  } else {
    paintCell(row, col, state.drag);
  }
}

// Pointer up: stop dragging.
function onPointerUp(event) {
  if (state.drag && event.currentTarget.hasPointerCapture(event.pointerId)) {
    event.currentTarget.releasePointerCapture(event.pointerId);
  }
  state.drag = null;
}

// Attach the pointer handlers to one canvas.
function bindCanvas(name) {
  const canvas = document.getElementById("canvas-" + name);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
}

// Wire up every control on the page.
function bindControls() {
  document.getElementById("preset").addEventListener("change", function (event) {
    loadPreset(event.target.value);
  });

  document.getElementById("heuristic").addEventListener("change", function (event) {
    state.heuristic = event.target.value;
    refresh();
  });

  for (const button of document.querySelectorAll("[data-moves]")) {
    button.addEventListener("click", function () {
      state.moves = Number(button.dataset.moves);
      for (const other of document.querySelectorAll("[data-moves]")) {
        other.classList.toggle("active", other === button);
      }
      refresh();
    });
  }

  for (const button of document.querySelectorAll("[data-brush]")) {
    button.addEventListener("click", function () {
      state.brush = button.dataset.brush;
      for (const other of document.querySelectorAll("[data-brush]")) {
        other.classList.toggle("active", other === button);
      }
    });
  }

  document.getElementById("run").addEventListener("click", startRun);
  document.getElementById("pause").addEventListener("click", pauseRun);
  document.getElementById("step").addEventListener("click", stepOnce);
  document.getElementById("reset").addEventListener("click", resetRun);
  document.getElementById("clear").addEventListener("click", clearGrid);

  const speed = document.getElementById("speed");
  speed.addEventListener("input", function () {
    state.speed = Number(speed.value);
    document.getElementById("speedValue").textContent = state.speed + "×";
  });

  document.getElementById("showNumbers").addEventListener("change", function (event) {
    state.showNumbers = event.target.checked;
    drawAllPanels();
  });

  // Keyboard shortcuts. Ignore them while the user is typing in a control.
  document.addEventListener("keydown", function (event) {
    const tag = event.target.tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") {
      return;
    }
    if (event.code === "Space") {
      event.preventDefault();
      toggleRun();
    } else if (event.key === "s" || event.key === "S") {
      stepOnce();
    } else if (event.key === "r" || event.key === "R") {
      resetRun();
    }
  });

  // Redraw when the window changes size, so the canvases stay sharp.
  window.addEventListener("resize", drawAllPanels);
}

// Start the page on the 15x10 wall-with-a-gap example.
function init() {
  for (const name of NAMES) {
    state.panels[name] = freshPanel(name);
    bindCanvas(name);
  }
  bindControls();
  loadPreset("wall-gap");
}

init();
