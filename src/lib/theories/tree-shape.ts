/**
 * Hình học của cái cây ở `/learn` trên màn rộng: gốc ở đáy, cành toả hai bên, lá mọc dọc cành.
 *
 * Chương đầu ở cành thấp nhất, đi từ gốc lên ngọn. Mỗi cành kết thúc đúng tâm hàng chữ của
 * chương đó: component xếp chữ bằng lưới có hàng cao `TREE_ROW`, nên không phải đo DOM.
 */

/** Hai chương liền nhau lệch nhau một hàng; hai chương cùng phía cách nhau hai hàng. */
export const TREE_ROW = 45
export const TREE_WIDTH = 340

const CENTER = TREE_WIDTH / 2
const ROOT_HEIGHT = 74
/** Cành tách khỏi thân ở dưới đầu cành chừng này, để cành vươn lên. */
const RISE = 38

type Point = [number, number]

export interface TreeLeaf {
  x: number
  y: number
  angle: number
}

export interface TreeBranch {
  side: 'left' | 'right'
  /** Hàng đầu tiên trong lưới CSS, đếm từ 1; cành chiếm hai hàng. */
  row: number
  path: string
  leaves: TreeLeaf[]
  /** Phần trăm thân cây từ gốc tới chỗ cành này tách ra. */
  reach: number
}

export interface TreeShape {
  height: number
  rows: number
  /** Thân thon dần từ gốc lên ngọn, là một mảng kín. */
  trunk: string
  /** Đường giữa thân, từ gốc lên. */
  spine: string
  roots: string[]
  branches: TreeBranch[]
}

const round = (value: number) => Math.round(value * 10) / 10
const at = ([x, y]: Point) => `${round(x)} ${round(y)}`
const trunkX = (y: number) => CENTER + 7 * Math.sin(y / 62)

function cubic([a, b, c, d]: readonly [Point, Point, Point, Point], t: number): Point {
  const u = 1 - t
  const mix = (i: 0 | 1) => u ** 3 * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t ** 3 * d[i]
  return [mix(0), mix(1)]
}

/** Chia đều theo chiều dài cành, xen kẽ hai bên, chừa đoạn sát thân. */
function leavesAlong(curve: readonly [Point, Point, Point, Point], count: number): TreeLeaf[] {
  const steps = Array.from({ length: 41 }, (_, i) => cubic(curve, i / 40))
  const lengths = [0]
  for (let i = 1; i < steps.length; i += 1) {
    lengths.push(lengths[i - 1] + Math.hypot(steps[i][0] - steps[i - 1][0], steps[i][1] - steps[i - 1][1]))
  }
  const total = lengths[40]
  return Array.from({ length: count }, (_, index) => {
    const wanted = total * (count === 1 ? 0.6 : 0.26 + (0.6 * index) / (count - 1))
    const i = Math.max(1, lengths.findIndex((length) => length >= wanted))
    const [x, y] = steps[i]
    const heading = (Math.atan2(y - steps[i - 1][1], x - steps[i - 1][0]) * 180) / Math.PI
    return { x: round(x), y: round(y), angle: round(heading + (index % 2 ? 48 : -48)) }
  })
}

export function growTree(leafCounts: readonly number[]): TreeShape {
  const count = leafCounts.length
  const height = (count + 1) * TREE_ROW + ROOT_HEIGHT
  const tipOf = (index: number) => (count - index) * TREE_ROW
  const top = tipOf(count - 1) + RISE

  const samples = Array.from({ length: 25 }, (_, i) => height - 14 - ((height - 14 - top) * i) / 24)
  const halfWidth = (i: number) => 7.5 - (5.5 * i) / 24
  const left = samples.map((y, i): Point => [trunkX(y) - halfWidth(i), y])
  const right = samples.map((y, i): Point => [trunkX(y) + halfWidth(i), y])
  const base = height - 14

  return {
    height,
    rows: count + 1,
    trunk: `M${[...left, ...right.reverse()].map(at).join('L')}Z`,
    spine: `M${samples.map((y): Point => [trunkX(y), y]).map(at).join('L')}`,
    roots: [-1, 1].flatMap((side) => [
      `M${at([trunkX(base) + side * 4, base - 16])}Q${at([CENTER + side * 14, base - 1])} ${at([CENTER + side * 58, base + 4])}`,
      `M${at([trunkX(base) + side * 2, base - 6])}Q${at([CENTER + side * 8, base + 4])} ${at([CENTER + side * 28, base + 11])}`,
    ]),
    branches: leafCounts.map((leaves, index): TreeBranch => {
      const direction = index % 2 ? 1 : -1
      const tip = tipOf(index)
      const start = tip + RISE
      const x = trunkX(start)
      const curve: [Point, Point, Point, Point] = [
        [x, start],
        [x + direction * 7, tip + 9],
        [x + direction * 58, tip],
        [direction < 0 ? 0 : TREE_WIDTH, tip],
      ]
      return {
        side: direction < 0 ? 'left' : 'right',
        row: count - index,
        path: `M${at(curve[0])}C${at(curve[1])} ${at(curve[2])} ${at(curve[3])}`,
        leaves: leavesAlong(curve, leaves),
        reach: round(((base - start) / (base - top)) * 100),
      }
    }),
  }
}
