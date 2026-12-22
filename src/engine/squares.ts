// Least squares: the sum of known shapes that comes closest to some values.

/** Solves a small system of equations. Null when it has no single answer. */
function solve(matrix: number[][], right: number[]): number[] | null {
  const size = right.length;
  const rows = matrix.map((row, index) => [...row, right[index]]);
  for (let column = 0; column < size; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < size; row += 1) if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column])) pivot = row;
    if (Math.abs(rows[pivot][column]) < 1e-13) return null;
    [rows[column], rows[pivot]] = [rows[pivot], rows[column]];
    for (let row = 0; row < size; row += 1) {
      if (row === column) continue;
      const factor = rows[row][column] / rows[column][column];
      for (let at = column; at <= size; at += 1) rows[row][at] -= factor * rows[column][at];
    }
  }
  return rows.map((row, index) => row[size] / row[index]);
}

/** How much of each shape it takes. */
export function weigh(shapes: readonly (readonly number[])[], values: readonly number[]): number[] | null {
  const matrix = shapes.map((a) => shapes.map((b) => a.reduce((sum, value, index) => sum + value * b[index], 0)));
  const right = shapes.map((a) => a.reduce((sum, value, index) => sum + value * values[index], 0));
  return solve(matrix, right);
}

/** c₀ + c₁t + c₂t² … with t = (x − middle) / half, which runs from −1 to 1. */
export type Polynomial = { terms: number[]; middle: number; half: number; at: (x: number) => number };

export function polynomial(xs: readonly number[], ys: readonly number[], degree: number): Polynomial | null {
  // Years as x would drown everything else in their own powers. Scaled they behave.
  const [low, high] = [Math.min(...xs), Math.max(...xs)];
  const middle = (low + high) / 2;
  const half = (high - low) / 2 || 1;
  const scaled = xs.map((x) => (x - middle) / half);
  const terms = weigh(
    Array.from({ length: degree + 1 }, (_, power) => scaled.map((t) => t ** power)),
    ys,
  );
  return terms && { terms, middle, half, at: (x) => terms.reduceRight((sum, value) => sum * ((x - middle) / half) + value, 0) };
}
