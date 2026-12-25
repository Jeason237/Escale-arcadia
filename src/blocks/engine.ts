import { BOARD_SIZE, type BlockColorId, type BlockGrid, type BlockShape, type TrayPiece } from './types';

function makeShape(
  id: string,
  color: BlockColorId,
  cells: ReadonlyArray<readonly [number, number]>,
  weight: number,
): { shape: BlockShape; weight: number } {
  let maxR = 0;
  let maxC = 0;
  for (const [r, c] of cells) {
    if (r > maxR) maxR = r;
    if (c > maxC) maxC = c;
  }
  return {
    shape: {
      id,
      color,
      cells,
      rows: maxR + 1,
      cols: maxC + 1,
    },
    weight,
  };
}

const PIECE_CATALOG: ReadonlyArray<{ shape: BlockShape; weight: number }> = [
  // Single dot
  makeShape('dot', 'gold', [[0, 0]], 7),

  // Dominoes
  makeShape('h2', 'cyan', [[0, 0], [0, 1]], 9),
  makeShape('v2', 'cyan', [[0, 0], [1, 0]], 9),

  // Triomino lines
  makeShape('h3', 'emerald', [[0, 0], [0, 1], [0, 2]], 10),
  makeShape('v3', 'emerald', [[0, 0], [1, 0], [2, 0]], 10),

  // 4-lines
  makeShape('h4', 'cyan', [[0, 0], [0, 1], [0, 2], [0, 3]], 6),
  makeShape('v4', 'cyan', [[0, 0], [1, 0], [2, 0], [3, 0]], 6),

  // 5-lines (rare high-reward bars)
  makeShape('h5', 'rose', [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]], 3.5),
  makeShape('v5', 'rose', [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]], 3.5),

  // Squares
  makeShape('sq2', 'gold', [[0, 0], [0, 1], [1, 0], [1, 1]], 11),
  makeShape('sq3', 'violet', [
    [0, 0], [0, 1], [0, 2],
    [1, 0], [1, 1], [1, 2],
    [2, 0], [2, 1], [2, 2],
  ], 4),

  // Small 2x2 corners
  makeShape('c1', 'coral', [[0, 0], [1, 0], [1, 1]], 7),
  makeShape('c2', 'coral', [[0, 1], [1, 0], [1, 1]], 7),
  makeShape('c3', 'coral', [[0, 0], [0, 1], [1, 0]], 7),
  makeShape('c4', 'coral', [[0, 0], [0, 1], [1, 1]], 7),

  // Big 3x3 L corners
  makeShape('bigL1', 'rose', [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]], 3.5),
  makeShape('bigL2', 'rose', [[0, 2], [1, 2], [2, 0], [2, 1], [2, 2]], 3.5),
  makeShape('bigL3', 'rose', [[0, 0], [0, 1], [0, 2], [1, 0], [2, 0]], 3.5),
  makeShape('bigL4', 'rose', [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]], 3.5),

  // Standard L / J tetrominoes
  makeShape('L1', 'coral', [[0, 0], [1, 0], [2, 0], [2, 1]], 6),
  makeShape('L2', 'coral', [[0, 1], [1, 1], [2, 0], [2, 1]], 6),
  makeShape('L3', 'coral', [[0, 0], [0, 1], [0, 2], [1, 0]], 6),
  makeShape('L4', 'coral', [[0, 0], [0, 1], [0, 2], [1, 2]], 6),
  makeShape('L5', 'emerald', [[0, 0], [1, 0], [1, 1], [1, 2]], 5.5),
  makeShape('L6', 'emerald', [[0, 2], [1, 0], [1, 1], [1, 2]], 5.5),

  // T shapes
  makeShape('T1', 'violet', [[0, 0], [0, 1], [0, 2], [1, 1]], 6),
  makeShape('T2', 'violet', [[0, 1], [1, 0], [1, 1], [1, 2]], 6),
  makeShape('T3', 'violet', [[0, 0], [1, 0], [1, 1], [2, 0]], 5),
  makeShape('T4', 'violet', [[0, 1], [1, 0], [1, 1], [2, 1]], 5),

  // S / Z shapes
  makeShape('S1', 'emerald', [[0, 1], [0, 2], [1, 0], [1, 1]], 4.5),
  makeShape('Z1', 'rose', [[0, 0], [0, 1], [1, 1], [1, 2]], 4.5),

  // 2x3 rectangles (medium spice)
  makeShape('r23', 'violet', [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]], 2.5),
  makeShape('r32', 'violet', [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [2, 1]], 2.5),
];

const TOTAL_WEIGHT = PIECE_CATALOG.reduce((sum, entry) => sum + entry.weight, 0);

let uidCounter = 1;

export function createEmptyGrid(): BlockGrid {
  return Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => null as BlockColorId | null),
  );
}

export function canPlacePiece(
  grid: BlockGrid,
  piece: Pick<BlockShape, 'cells'>,
  row: number,
  col: number,
): boolean {
  for (const [dr, dc] of piece.cells) {
    const r = row + dr;
    const c = col + dc;
    if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) return false;
    if (grid[r][c] !== null) return false;
  }
  return true;
}

export function canPieceFitAnywhere(grid: BlockGrid, piece: Pick<BlockShape, 'cells'>): boolean {
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (canPlacePiece(grid, piece, r, c)) return true;
    }
  }
  return false;
}

export function hasAnyValidMove(grid: BlockGrid, tray: TrayPiece[]): boolean {
  return tray.some((piece) => !piece.used && canPieceFitAnywhere(grid, piece));
}

export function getPreviewClearingLines(
  grid: BlockGrid,
  piece: Pick<BlockShape, 'cells' | 'color'>,
  row: number,
  col: number,
): { rows: number[]; cols: number[] } {
  if (!canPlacePiece(grid, piece, row, col)) return { rows: [], cols: [] };

  const filled = new Set<string>();
  for (const [dr, dc] of piece.cells) {
    filled.add(`${row + dr}:${col + dc}`);
  }

  const rows: number[] = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    let full = true;
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (grid[r][c] === null && !filled.has(`${r}:${c}`)) {
        full = false;
        break;
      }
    }
    if (full) rows.push(r);
  }

  const cols: number[] = [];
  for (let c = 0; c < BOARD_SIZE; c++) {
    let full = true;
    for (let r = 0; r < BOARD_SIZE; r++) {
      if (grid[r][c] === null && !filled.has(`${r}:${c}`)) {
        full = false;
        break;
      }
    }
    if (full) cols.push(c);
  }

  return { rows, cols };
}

export interface ClearedCell {
  row: number;
  col: number;
  color: BlockColorId;
}

export interface PlacementResult {
  nextGrid: BlockGrid;
  clearedRows: number[];
  clearedCols: number[];
  clearedCells: ClearedCell[];
  linesCleared: number;
  pointsGained: number;
  isPerfectClear: boolean;
  nextCombo: number;
}

export function applyPlacement(
  grid: BlockGrid,
  piece: Pick<BlockShape, 'cells' | 'color'>,
  row: number,
  col: number,
  currentCombo: number,
): PlacementResult {
  const nextGrid = grid.map((r) => [...r]);
  for (const [dr, dc] of piece.cells) {
    nextGrid[row + dr][col + dc] = piece.color;
  }

  const clearedRows: number[] = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    if (nextGrid[r].every((cell) => cell !== null)) {
      clearedRows.push(r);
    }
  }

  const clearedCols: number[] = [];
  for (let c = 0; c < BOARD_SIZE; c++) {
    let full = true;
    for (let r = 0; r < BOARD_SIZE; r++) {
      if (nextGrid[r][c] === null) {
        full = false;
        break;
      }
    }
    if (full) clearedCols.push(c);
  }

  const seen = new Set<string>();
  const clearedCells: ClearedCell[] = [];

  for (const r of clearedRows) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const key = `${r}:${c}`;
      if (!seen.has(key) && nextGrid[r][c]) {
        seen.add(key);
        clearedCells.push({ row: r, col: c, color: nextGrid[r][c] as BlockColorId });
      }
    }
  }
  for (const c of clearedCols) {
    for (let r = 0; r < BOARD_SIZE; r++) {
      const key = `${r}:${c}`;
      if (!seen.has(key) && nextGrid[r][c]) {
        seen.add(key);
        clearedCells.push({ row: r, col: c, color: nextGrid[r][c] as BlockColorId });
      }
    }
  }

  for (const cell of clearedCells) {
    nextGrid[cell.row][cell.col] = null;
  }

  const linesCleared = clearedRows.length + clearedCols.length;
  const isPerfectClear =
    linesCleared > 0 && nextGrid.every((r) => r.every((cell) => cell === null));

  const placedPoints = piece.cells.length * 10;
  let nextCombo = 0;
  let linePoints = 0;

  if (linesCleared > 0) {
    nextCombo = currentCombo + 1;
    const lineMult = linesCleared === 1 ? 1 : linesCleared === 2 ? 1.5 : linesCleared === 3 ? 2 : 2.6;
    const comboBonus = 1 + Math.min(4, (nextCombo - 1) * 0.25);
    linePoints = Math.round(linesCleared * 120 * lineMult * comboBonus);
    if (isPerfectClear) linePoints += 500;
  }

  return {
    nextGrid,
    clearedRows,
    clearedCols,
    clearedCells,
    linesCleared,
    pointsGained: placedPoints + linePoints,
    isPerfectClear,
    nextCombo,
  };
}

function pickRandomShape(): BlockShape {
  let r = Math.random() * TOTAL_WEIGHT;
  for (const entry of PIECE_CATALOG) {
    r -= entry.weight;
    if (r <= 0) return entry.shape;
  }
  return PIECE_CATALOG[0].shape;
}

export function generateSmartTray(grid: BlockGrid): TrayPiece[] {
  const shapes: BlockShape[] = [pickRandomShape(), pickRandomShape(), pickRandomShape()];

  // Ensure at least one piece can be placed if the board still has a valid spot for any 1-3 cell shape
  const anyFits = shapes.some((s) => canPieceFitAnywhere(grid, s));
  if (!anyFits) {
    const candidates = PIECE_CATALOG.map((e) => e.shape).filter(
      (s) => s.cells.length <= 4 && canPieceFitAnywhere(grid, s),
    );
    if (candidates.length > 0) {
      shapes[Math.floor(Math.random() * shapes.length)] =
        candidates[Math.floor(Math.random() * candidates.length)];
    }
  }

  return shapes.map((shape) => ({
    ...shape,
    uid: `bp_${uidCounter++}_${Math.random().toString(36).slice(2, 6)}`,
    used: false,
  }));
}

export function computeBlocksRewards(params: {
  score: number;
  linesCleared: number;
  maxCombo: number;
}): { cosmos: number; xp: number } {
  const qualified = params.score >= 250 || params.linesCleared >= 2;
  if (!qualified) return { cosmos: 0, xp: 0 };

  const cosmos = Math.floor(
    ((params.score + params.linesCleared * 120 + params.maxCombo * 90) * 1.5) / 2600,
  );
  const rawXp =
    (Math.floor(params.score / 650) +
      Math.floor(params.linesCleared * 0.9) +
      Math.floor(params.maxCombo * 0.8)) *
    3;
  const xp = Math.max(6, rawXp);
  return { cosmos, xp };
}

