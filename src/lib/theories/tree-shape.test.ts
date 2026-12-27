import assert from 'node:assert/strict'
import test from 'node:test'

import { growTree, TREE_ROW, TREE_WIDTH } from './tree-shape.ts'

test('đầu cành trùng tâm hàng chữ của chương, chương đầu ở thấp nhất', () => {
  for (const count of [1, 6, 8, 9]) {
    const tree = growTree(Array(count).fill(4))
    assert.equal(tree.rows, count + 1)
    tree.branches.forEach((branch, index) => {
      const tipY = Number(branch.path.split(' ').at(-1))
      assert.equal(tipY, branch.row * TREE_ROW)
      assert.equal(branch.side, index % 2 ? 'right' : 'left')
    })
    assert.equal(tree.branches[0].row, count)
    assert.equal(tree.branches.at(-1)!.row, 1)
  }
})

test('mỗi bài một lá, nằm trong khung; ánh sáng đi dần từ gốc lên ngọn', () => {
  const tree = growTree([7, 4, 1, 0])
  assert.deepEqual(tree.branches.map((branch) => branch.leaves.length), [7, 4, 1, 0])
  for (const leaf of tree.branches.flatMap((branch) => branch.leaves)) {
    assert.ok(leaf.x > 0 && leaf.x < TREE_WIDTH && leaf.y > 0 && leaf.y < tree.height)
  }
  const reach = tree.branches.map((branch) => branch.reach)
  assert.deepEqual([...reach].sort((a, b) => a - b), reach)
  assert.equal(reach.at(-1), 100)
})
