'use client'

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react'
import { AlertTriangle, Camera, CheckCircle2, ImageOff, Loader2, Trash2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import {
  HOMEWORK_ESSAY_MAX_PAGES,
  HOMEWORK_ESSAY_MAX_TEXT,
  describeHomeworkEssayError,
} from '@/lib/homework/essay'

/**
 * Ô làm một câu tự luận trong bài tập về nhà: gõ chữ và/hoặc tải ảnh bài viết tay.
 *
 * MỌI THỨ LƯU NGAY. Chữ tự lưu sau khi ngừng gõ; ảnh lưu lúc tải xong. Không có bước
 * "nộp câu": câu sửa được cho tới khi nộp cả bài. Người gọi phải `await flush()`
 * trước khi rời câu, vì component này giữ chữ chưa lưu.
 *
 * Component PHẢI được gắn `key` theo câu: mọi state bên trong là của một câu.
 */

/** Ngừng gõ bao lâu thì tự lưu. */
const AUTOSAVE_DELAY_MS = 1500
const SIGNED_URL_TTL_SECONDS = 3600

export interface HomeworkEssayEditorHandle {
  /** Lưu chữ đang chờ. `false` = chưa lưu được, đừng rời câu. */
  flush: () => Promise<boolean>
}

interface Photo {
  uploadId: string
  pageIndex: number
  url: string | null
}

type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error'

interface HomeworkEssayEditorProps {
  attemptId: string
  questionId: string
  initialText: string
  /** Gọi sau mỗi lần server ghi nhận. `answered = false` khi câu không còn nội dung. */
  onSaved: (answered: boolean, text: string) => void
  ref?: Ref<HomeworkEssayEditorHandle>
}

export default function HomeworkEssayEditor({
  attemptId,
  questionId,
  initialText,
  onSaved,
  ref,
}: HomeworkEssayEditorProps) {
  const supabase = useMemo(() => createClient(), [])
  const [text, setText] = useState(initialText)
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [photos, setPhotos] = useState<Photo[]>([])
  const [photosReady, setPhotosReady] = useState(false)
  const [photoBusy, setPhotoBusy] = useState<string | null>(null)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const textRef = useRef(initialText)
  const savedTextRef = useRef(initialText)
  const timerRef = useRef<number | null>(null)
  /** Các lần lưu nối đuôi nhau, để bản cũ không ghi đè bản mới. */
  const queueRef = useRef<Promise<boolean>>(Promise.resolve(true))
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const objectUrlsRef = useRef<string[]>([])
  const onSavedRef = useRef(onSaved)
  const busyRef = useRef(false)

  useEffect(() => {
    onSavedRef.current = onSaved
  }, [onSaved])

  const flush = useCallback((): Promise<boolean> => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    const run = async (): Promise<boolean> => {
      const value = textRef.current
      if (value === savedTextRef.current) return true
      setSaveState('saving')
      try {
        const { data, error } = await supabase.rpc('save_homework_essay_answer', {
          p_attempt_id: attemptId,
          p_question_id: questionId,
          p_text: value,
        })
        if (error || !data) {
          setSaveError(describeHomeworkEssayError(error?.message).message)
          setSaveState('error')
          return false
        }
        savedTextRef.current = value
        setSaveError(null)
        setSaveState(textRef.current === value ? 'saved' : 'dirty')
        onSavedRef.current((data as { answered: boolean }).answered, value)
        return true
      } catch {
        setSaveError('Mất kết nối nên chưa lưu được.')
        setSaveState('error')
        return false
      }
    }
    queueRef.current = queueRef.current.then(run, run)
    return queueRef.current
  }, [attemptId, questionId, supabase])

  useImperativeHandle(ref, () => ({ flush }), [flush])

  const handleTextChange = (value: string) => {
    const next = value.slice(0, HOMEWORK_ESSAY_MAX_TEXT)
    textRef.current = next
    setText(next)
    setSaveState('dirty')
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => void flush(), AUTOSAVE_DELAY_MS)
  }

  // Đóng tab khi còn chữ chưa lưu hoặc ảnh đang tải thì trình duyệt hỏi lại.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (textRef.current !== savedTextRef.current || busyRef.current) event.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  // Rời câu bằng nút Back của trình duyệt: không ai gọi `flush`, tự gọi ở đây.
  useEffect(() => {
    return () => {
      if (textRef.current !== savedTextRef.current) void flush()
    }
  }, [flush])

  useEffect(() => {
    const urls = objectUrlsRef.current
    return () => urls.forEach((url) => URL.revokeObjectURL(url))
  }, [])

  // Ảnh đã nộp trước đó.
  useEffect(() => {
    let cancelled = false
    const load = async () => {
      const { data, error } = await supabase
        .from('homework_answer_uploads')
        .select('id, page_index, storage_path')
        .eq('attempt_id', attemptId)
        .eq('question_id', questionId)
        .eq('status', 'stored')
        .is('deleted_at', null)
        .order('page_index', { ascending: true })
      if (cancelled) return
      if (error) {
        setPhotoError('Không tải được ảnh đã nộp. Ảnh vẫn còn trên hệ thống; hãy tải lại trang.')
        setPhotosReady(true)
        return
      }
      const loaded = await Promise.all(
        (data ?? []).map(async (row): Promise<Photo> => {
          const { data: signed } = await supabase.storage
            .from('essay-uploads')
            .createSignedUrl(String(row.storage_path), SIGNED_URL_TTL_SECONDS)
          return { uploadId: String(row.id), pageIndex: Number(row.page_index), url: signed?.signedUrl ?? null }
        })
      )
      if (cancelled) return
      setPhotos((current) => {
        const known = new Set(current.map((photo) => photo.uploadId))
        return [...loaded.filter((photo) => !known.has(photo.uploadId)), ...current]
          .sort((a, b) => a.pageIndex - b.pageIndex)
      })
      setPhotosReady(true)
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [attemptId, questionId, supabase])

  /** Một ảnh: thu nhỏ và xoá EXIF trên máy, xin chỗ, tải thẳng lên Storage, xác nhận. */
  const uploadOne = async (file: File): Promise<string | null> => {
    if (!file.type.startsWith('image/')) return `"${file.name}" không phải ảnh.`
    try {
      const { prepareImageForUpload } = await import('@/lib/essay-ai/client-image')
      const prepared = await prepareImageForUpload(file)
      const response = await fetch('/api/homework/essay-upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          attemptId,
          questionId,
          mimeType: prepared.mimeType,
          byteSize: prepared.byteSize,
        }),
      })
      const slot = (await response.json()) as {
        uploadId?: string
        path?: string
        token?: string
        pageIndex?: number
        error?: string
      }
      if (!response.ok || !slot.uploadId || !slot.path || !slot.token) {
        return slot.error || 'Không chuẩn bị được chỗ lưu ảnh.'
      }

      const { error: uploadError } = await supabase.storage
        .from('essay-uploads')
        .uploadToSignedUrl(slot.path, slot.token, prepared.blob, { contentType: prepared.mimeType })
      if (uploadError) return 'Không tải được ảnh lên. Kiểm tra kết nối rồi thử lại.'

      const { data, error } = await supabase.rpc('confirm_homework_essay_upload', {
        p_upload_id: slot.uploadId,
      })
      if (error || !data) return describeHomeworkEssayError(error?.message).message

      const url = URL.createObjectURL(prepared.blob)
      objectUrlsRef.current.push(url)
      const photo: Photo = { uploadId: slot.uploadId, pageIndex: slot.pageIndex ?? 0, url }
      setPhotos((current) => [...current, photo])
      onSavedRef.current((data as { answered: boolean }).answered, savedTextRef.current)
      return null
    } catch (error) {
      return error instanceof Error && error.message ? error.message : 'Không xử lý được ảnh.'
    }
  }

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0 || busyRef.current) return
    const list = Array.from(files)
    busyRef.current = true
    setPhotoError(null)
    for (let index = 0; index < list.length; index++) {
      setPhotoBusy(list.length > 1 ? `Đang tải ảnh ${index + 1}/${list.length}...` : 'Đang tải ảnh...')
      const failure = await uploadOne(list[index])
      if (failure) {
        const left = list.length - index
        setPhotoError(left > 1 ? `${failure} Còn ${left} ảnh chưa tải lên.` : failure)
        break
      }
    }
    busyRef.current = false
    setPhotoBusy(null)
    // Xoá giá trị để chọn lại đúng tệp vừa lỗi vẫn kích hoạt onChange.
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleDelete = async (photo: Photo, position: number) => {
    if (deletingId || busyRef.current) return
    if (!window.confirm(`Bỏ ảnh trang ${position + 1}?`)) return
    setDeletingId(photo.uploadId)
    setPhotoError(null)
    try {
      const response = await fetch('/api/homework/essay-upload', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uploadId: photo.uploadId }),
      })
      const result = (await response.json()) as { answered?: boolean; error?: string }
      if (!response.ok) {
        setPhotoError(result.error || 'Không bỏ được ảnh.')
        return
      }
      setPhotos((current) => current.filter((item) => item.uploadId !== photo.uploadId))
      onSavedRef.current(result.answered === true, savedTextRef.current)
    } catch {
      setPhotoError('Mất kết nối nên chưa bỏ được ảnh.')
    } finally {
      setDeletingId(null)
    }
  }

  const full = photos.length >= HOMEWORK_ESSAY_MAX_PAGES

  return (
    <div className="space-y-4">
      <section aria-label="Ảnh bài làm" className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900/40">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="hidden"
          aria-label="Chọn ảnh bài làm"
          onChange={(event) => void handleFiles(event.target.files)}
        />
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={photoBusy !== null || full}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600 dark:bg-teal-500 dark:hover:bg-teal-400 dark:focus:ring-offset-slate-800 dark:disabled:bg-slate-600 dark:disabled:text-slate-300"
          >
            {photoBusy ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Camera className="h-4 w-4" aria-hidden="true" />
            )}
            {photoBusy ?? (photos.length > 0 ? 'Thêm ảnh' : 'Chụp hoặc chọn ảnh bài làm')}
          </button>
          <p className="min-w-0 flex-1 basis-48 text-xs text-slate-500 dark:text-slate-400">
            {full
              ? `Đã đủ ${HOMEWORK_ESSAY_MAX_PAGES} ảnh cho câu này.`
              : 'Viết ra giấy rồi chụp rõ từng trang. Ảnh lưu ngay khi tải xong.'}
          </p>
        </div>

        {!photosReady && (
          <p className="mt-3 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Đang tải ảnh đã nộp...
          </p>
        )}

        {photos.length > 0 && (
          <ul className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-4">
            {photos.map((photo, position) => (
              <li key={photo.uploadId} className="overflow-hidden rounded-lg border border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800">
                {photo.url ? (
                  <a href={photo.url} target="_blank" rel="noopener noreferrer" className="block" title={`Mở ảnh trang ${position + 1}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- signed URL ngắn hạn, next/image không dùng được */}
                    <img src={photo.url} alt={`Ảnh bài làm trang ${position + 1}`} className="aspect-[3/4] w-full object-cover" />
                  </a>
                ) : (
                  <span className="flex aspect-[3/4] w-full flex-col items-center justify-center gap-1 text-center text-xs text-slate-500 dark:text-slate-400">
                    <ImageOff className="h-5 w-5" aria-hidden="true" /> Không mở được
                  </span>
                )}
                <div className="flex items-center justify-between gap-1 border-t border-slate-200 pl-2 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300">
                  Trang {position + 1}
                  <button
                    type="button"
                    onClick={() => void handleDelete(photo, position)}
                    disabled={deletingId !== null || photoBusy !== null}
                    aria-label={`Bỏ ảnh trang ${position + 1}`}
                    className="flex h-9 w-9 items-center justify-center text-slate-500 transition-colors hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-500 disabled:opacity-40 dark:text-slate-400 dark:hover:text-red-400"
                  >
                    {deletingId === photo.uploadId ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {photoError && (
          <p role="alert" className="mt-3 flex items-start gap-2 rounded-lg bg-red-50 p-2.5 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {photoError}
          </p>
        )}
      </section>

      <div>
        <label htmlFor={`essay-${questionId}`} className="text-sm font-medium text-slate-700 dark:text-slate-200">
          Gõ bài làm hoặc ghi chú (không bắt buộc nếu đã có ảnh)
        </label>
        <textarea
          id={`essay-${questionId}`}
          value={text}
          onChange={(event) => handleTextChange(event.target.value)}
          onBlur={() => void flush()}
          rows={5}
          maxLength={HOMEWORK_ESSAY_MAX_TEXT}
          placeholder="Không làm được thì ghi rõ em vướng ở bước nào."
          className="mt-1.5 w-full resize-y rounded-lg border border-slate-300 bg-white p-3 text-base text-slate-800 outline-none transition-colors placeholder:text-slate-400 focus:border-teal-500 focus:ring-2 focus:ring-teal-200 dark:border-slate-600 dark:bg-slate-700 dark:text-white dark:focus:ring-teal-900"
        />
        <div className="mt-1 flex min-h-5 items-center justify-between gap-3 text-xs">
          <SaveStatus state={saveState} error={saveError} onRetry={() => void flush()} />
          {text.length > HOMEWORK_ESSAY_MAX_TEXT * 0.9 && (
            <span className="shrink-0 tabular-nums text-slate-500 dark:text-slate-400">
              {text.length.toLocaleString('vi-VN')}/{HOMEWORK_ESSAY_MAX_TEXT.toLocaleString('vi-VN')}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

function SaveStatus({ state, error, onRetry }: { state: SaveState; error: string | null; onRetry: () => void }) {
  if (state === 'error') {
    return (
      <span role="alert" className="flex items-center gap-1.5 text-red-700 dark:text-red-300">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Lỗi lưu: {error}
        <button type="button" onClick={onRetry} className="font-semibold underline underline-offset-2">
          Lưu lại
        </button>
      </span>
    )
  }
  return (
    <span aria-live="polite" className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
      {(state === 'saving' || state === 'dirty') && (
        <>
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Đang lưu...
        </>
      )}
      {state === 'saved' && (
        <>
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" /> Đã lưu
        </>
      )}
    </span>
  )
}
