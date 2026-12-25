import { GRID_SIZE, type Direction, type TileEntity } from './types';

let tileUidSeq = 1;

function nextTileId(): number {
  return tileUidSeq++;
}

export function getMaxTile(tiles: TileEntity[]): number {
  let max = 0;
  for (const t of tiles) {
    if (t.value > max) max = t.value;
  }
  return max;
}

export function cloneTiles(tiles: TileEntity[]): TileEntity[] {
  return tiles.map((t) => ({ id: t.id, value: t.value, row: t.row, col: t.col }));
}

export function spawnRandomTile(tiles: TileEntity[]): TileEntity[] {
  const occupied = new Set<string>();
  for (const t of tiles) {
    occupied.add(`${t.row}:${t.col}`);
  }
  const empty: Array<[number, number]> = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (!occupied.has(`${r}:${c}`)) {
        empty.push([r, c]);
      }
    }
  }
  if (empty.length === 0) return tiles;
  const [row, col] = empty[Math.floor(Math.random() * empty.length)];
  const value = Math.random() < 0.9 ? 2 : 4;
  return [...tiles, { id: nextTileId(), value, row, col, isNew: true }];
}

export function createInitialTiles(): TileEntity[] {
  let tiles: TileEntity[] = [];
  tiles = spawnRandomTile(tiles);
  tiles = spawnRandomTile(tiles);
  return tiles;
}

export interface MoveResult {
  moved: boolean;
  tiles: TileEntity[];
  /** Source tiles sliding underneath to their merge destination so merges animate smoothly */
  ghosts: TileEntity[];
  scoreGained: number;
  mergeCount: number;
  highestMerged: number;
}

export function moveTiles(tiles: TileEntity[], dir: Direction): MoveResult {
  const grid: Array<Array<TileEntity | null>> = Array.from({ length: GRID_SIZE }, () =>
    Array.from({ length: GRID_SIZE }, () => null),
  );
  for (const t of tiles) {
    grid[t.row][t.col] = t;
  }

  const nextTiles: TileEntity[] = [];
  const ghosts: TileEntity[] = [];
  let moved = false;
  let scoreGained = 0;
  let mergeCount = 0;
  let highestMerged = 0;

  const isHorizontal = dir === 'left' || dir === 'right';
  const isReverse = dir === 'right' || dir === 'down';

  for (let lineIdx = 0; lineIdx < GRID_SIZE; lineIdx++) {
    const line: TileEntity[] = [];
    for (let step = 0; step < GRID_SIZE; step++) {
      const idx = isReverse ? GRID_SIZE - 1 - step : step;
      const r = isHorizontal ? lineIdx : idx;
      const c = isHorizontal ? idx : lineIdx;
      const cell = grid[r][c];
      if (cell) line.push(cell);
    }

    let writeStep = 0;
    let i = 0;
    while (i < line.length) {
      const current = line[i];
      const next = line[i + 1];
      const targetIdx = isReverse ? GRID_SIZE - 1 - writeStep : writeStep;
      const targetRow = isHorizontal ? lineIdx : targetIdx;
      const targetCol = isHorizontal ? targetIdx : lineIdx;

      if (next && next.value === current.value) {
        const mergedVal = current.value * 2;
        scoreGained += mergedVal;
        mergeCount += 1;
        if (mergedVal > highestMerged) highestMerged = mergedVal;

        // Keep original IDs as sliding ghost tiles into target cell
        ghosts.push(
          { id: current.id, value: current.value, row: targetRow, col: targetCol },
          { id: next.id, value: next.value, row: targetRow, col: targetCol },
        );

        nextTiles.push({
          id: nextTileId(),
          value: mergedVal,
          row: targetRow,
          col: targetCol,
          isMerged: true,
        });
        moved = true;
        i += 2;
      } else {
        if (current.row !== targetRow || current.col !== targetCol) {
          moved = true;
        }
        nextTiles.push({
          id: current.id,
          value: current.value,
          row: targetRow,
          col: targetCol,
        });
        i += 1;
      }
      writeStep += 1;
    }
  }

  return { moved, tiles: nextTiles, ghosts, scoreGained, mergeCount, highestMerged };
}

export function hasValidMoves(tiles: TileEntity[]): boolean {
  if (tiles.length < GRID_SIZE * GRID_SIZE) return true;
  const values: number[][] = Array.from({ length: GRID_SIZE }, () =>
    Array.from({ length: GRID_SIZE }, () => 0),
  );
  for (const t of tiles) {
    values[t.row][t.col] = t.value;
  }
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const v = values[r][c];
      if (r + 1 < GRID_SIZE && values[r + 1][c] === v) return true;
      if (c + 1 < GRID_SIZE && values[r][c + 1] === v) return true;
    }
  }
  return false;
}

/** Generous reward formula balanced for 2048's slower strategic pace */
export function compute2048Rewards(params: {
  score: number;
  maxTile: number;
  moves: number;
}): { cosmos: number; xp: number } {
  const qualified = params.score >= 120 || params.maxTile >= 32;
  if (!qualified) return { cosmos: 0, xp: 0 };

  const tierBonus =
    params.maxTile >= 2048
      ? 10
      : params.maxTile >= 1024
        ? 5
        : params.maxTile >= 512
          ? 3
          : params.maxTile >= 256
            ? 2
            : params.maxTile >= 64
              ? 1
              : 0;
  const rawCosmos = Math.floor((params.score + params.maxTile * 4 + params.moves * 4) / 900);
  const cosmos = Math.max(1, Math.floor((rawCosmos + tierBonus) / 1.5));

  const rawXp =
    (Math.floor(params.score / 260) +
      Math.floor(Math.log2(Math.max(2, params.maxTile)) * 1.8) +
      Math.floor(params.moves / 22)) *
    3;
  const xp = Math.max(9, Math.floor(rawXp / 1.5));
  return { cosmos, xp };
}
