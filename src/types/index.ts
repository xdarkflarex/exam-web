export interface HistoryEntry {
  id: string;
  subject: string;
  date: string;
  score: number;
}

export type ExamMode = 'practice' | 'simulation';
export type QuestionType = 'multiple_choice' | 'true_false' | 'short_answer' | 'essay';

export interface Exam {
  id: string;
  title: string;
  description: string;
  subject: string;
  duration: number;
  is_published: boolean;
  created_at: string;
  grade?: number;
  exam_mode?: ExamMode;
}

export interface Answer {
  id: string;
  question_id: string;
  content: string;
  is_correct: boolean;
  order_index: number;
}

export interface Question {
  id: string;
  content: string;
  question_type: QuestionType;
  explanation?: string;
  answers?: Answer[];
  part_number: number;
  order_in_part: number;
  tikz_image_url?: string;
}

export interface ExamMeta {
  title: string;
  duration: number;
  subject: string;
}

export interface ExamData {
  part1: Question[];
  part2: Question[];
  part3: Question[];
  /** Tự luận — xem `src/lib/exam/parts.ts`. */
  part4: Question[];
  examMeta: ExamMeta;
}
