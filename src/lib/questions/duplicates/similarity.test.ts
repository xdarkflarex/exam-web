import assert from 'node:assert/strict'
import { test } from 'node:test'

import { seededRandom } from '../../../../fixtures/question-duplicates/mutations.ts'
import {
  commonCount,
  listSimilarity,
  setSimilarity,
  similarPairs,
  similarPairsWithNew,
  textSimilarity,
  without,
} from './similarity.ts'

test('các phép đo tính đúng phần tử lặp và tập rỗng', () => {
  assert.equal(setSimilarity(new Set([1, 2, 3]), new Set([2, 3, 4])), 0.5)
  assert.equal(setSimilarity(new Set(), new Set()), 1)
  assert.equal(setSimilarity(new Set([1]), new Set()), 0)
  assert.equal(listSimilarity(['2', '2', '3'], ['2', '3']), 2 / 3)
  assert.equal(listSimilarity([], []), 1)
  assert.equal(commonCount(['a', 'a', 'b'], ['a', 'a', 'a']), 2)
  const same = (item: string) => item
  assert.deepEqual(without(['a', 'a', 'b'], ['a'], same), ['a', 'b'])
  assert.deepEqual(without(['a'], ['a', 'b'], same), [])
})

test('phép nối tìm đúng mọi cặp như khi so từng đôi', () => {
  const random = seededRandom(11)
  const letter = () => 'abcd'[Math.floor(random() * 4)]
  const texts: string[] = ['', 'abc', 'abc', 'abcde', 'abcde']
  for (let i = 0; i < 120; i++) {
    texts.push(Array.from({ length: 5 + Math.floor(random() * 40) }, letter).join(''))
  }
  // Thêm các bản sửa nhẹ để có đủ cặp ở quanh mọi ngưỡng.
  for (let i = 5; i < 100; i++) {
    const at = Math.floor(random() * texts[i].length)
    texts.push(texts[i].slice(0, at) + letter() + letter() + texts[i].slice(at + 1))
  }

  for (const threshold of [0.3, 0.55, 0.8, 1]) {
    const expected: string[] = []
    for (let i = 0; i < texts.length; i++) {
      for (let j = i + 1; j < texts.length; j++) {
        if (texts[i] && texts[j] && textSimilarity(texts[i], texts[j]) >= threshold) expected.push(`${i}-${j}`)
      }
    }
    const found = similarPairs(texts, threshold).map(([i, j]) => `${i}-${j}`)
    assert.ok(expected.length > 0, `ngưỡng ${threshold} phải có cặp để thử`)
    assert.deepEqual(found.sort(), expected.sort(), `ngưỡng ${threshold}`)

    // Chỉ hỏi về các chuỗi cuối thì phải ra đúng phần đó của phép nối, không hơn không kém.
    for (const from of [0, 90, texts.length - 3]) {
      assert.deepEqual(
        similarPairsWithNew(texts, threshold, from).map(([i, j]) => `${i}-${j}`).sort(),
        expected.filter((pair) => Number(pair.split('-')[1]) >= from),
        `ngưỡng ${threshold}, từ vị trí ${from}`
      )
    }
  }
})
