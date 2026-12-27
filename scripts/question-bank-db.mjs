/**
 * Đọc câu hỏi từ file `app.db` của question-bank. Chỉ đọc.
 *
 * Nên đưa vào một BẢN SAO, đừng trỏ vào file mà question-bank đang mở.
 */

import { DatabaseSync } from 'node:sqlite'

export function readQuestionBank(path) {
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    const questions = new Map(
      db
        .prepare(
          `SELECT id, content, question_type, tikz_code, tikz_image_path AS tikz_image_url
           FROM questions ORDER BY id`
        )
        .all()
        .map((row) => [row.id, { ...row, answers: [] }])
    )
    const answers = db
      .prepare('SELECT question_id, content, is_correct FROM answers ORDER BY question_id, order_index, id')
      .all()
    for (const { question_id, content, is_correct } of answers) {
      questions.get(question_id)?.answers.push({ content, is_correct })
    }
    return [...questions.values()]
  } finally {
    db.close()
  }
}
