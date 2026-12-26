import { DatabaseSync } from 'node:sqlite';
export function load(path) {
  const db = new DatabaseSync(path, { readOnly: true });
  const qs = db.prepare(`select q.id, q.content, q.question_type, q.source_exam, q.created_at, q.solution, q.explanation, q.tikz_code, q.tikz_image_path, q.cognitive_level, q.question_number,
   t.topic_id, t.category_id, t.section_id, t.subsection_id
   from questions q left join question_taxonomy t on t.question_id=q.id order by q.id`).all();
  const ans = db.prepare('select question_id, content, is_correct, order_index from answers order by question_id, order_index, id').all();
  const by = new Map();
  for (const a of ans) {
    if (!by.has(a.question_id))
      by.set(a.question_id, []);
    by.get(a.question_id).push(a);
  }
  for (const q of qs)
    q.answers = by.get(q.id) ?? [];
  return qs;
}
