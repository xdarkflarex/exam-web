'use client'

/**
 * Máy tính ảo bấm như fx-580VN X: màn hình + bàn phím, nhận cả phím trên bàn
 * phím máy tính. Trạng thái (biến nhớ, cài đặt, chế độ) giữ lại giữa các lần
 * mở trong cùng trình duyệt.
 */

import { useCallback, useEffect, useReducer, useRef } from 'react'
import Keypad from './Keypad'
import Lcd from './Lcd'
import { initMachine, press, type Machine } from '@/lib/fx580/machine'
import type { KeyId } from '@/lib/fx580/keys'
import './fx580.css'

const STORE = 'fx580-state-v1'

function load(): Machine {
  try {
    const raw = localStorage.getItem(STORE)
    if (raw) {
      const m = JSON.parse(raw) as Machine
      if (m && m.screen && m.mem && m.setup) return { ...m, shift: false, alpha: false, sto: false }
    }
  } catch {
    /* bộ nhớ trình duyệt hỏng hoặc bị chặn: bắt đầu máy mới */
  }
  return initMachine()
}

type Action = { t: 'key'; k: KeyId } | { t: 'load'; m: Machine }

function reducer(m: Machine, a: Action): Machine {
  if (a.t === 'load') return a.m
  try {
    return press(m, a.k)
  } catch {
    return { ...m, shift: false, alpha: false, screen: { k: 'error', e: 'Math ERROR', back: m.screen } }
  }
}

/** Bàn phím máy tính → phím máy. */
const PC_KEYS: Record<string, KeyId[]> = {
  Enter: ['EQ'],
  '=': ['EQ'],
  Backspace: ['DEL'],
  Delete: ['AC'],
  Escape: ['AC'],
  ArrowUp: ['UP'],
  ArrowDown: ['DOWN'],
  ArrowLeft: ['LEFT'],
  ArrowRight: ['RIGHT'],
  '+': ['ADD'],
  '-': ['SUB'],
  '*': ['MUL'],
  '/': ['DIV'],
  '(': ['LPAR'],
  ')': ['RPAR'],
  '.': ['DOT'],
  ',': ['DOT'],
  '^': ['POW'],
  x: ['X'],
  X: ['X'],
  s: ['SIN'],
  c: ['COS'],
  t: ['TAN'],
  l: ['LN'],
  r: ['SQRT'],
  p: ['SHIFT', 'EXP'],
  e: ['ALPHA', 'EXP'],
}

export default function Fx580({ autoFocus = false }: { autoFocus?: boolean }) {
  const [m, dispatch] = useReducer(reducer, undefined, initMachine)
  const loaded = useRef(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    dispatch({ t: 'load', m: load() })
    loaded.current = true
    if (autoFocus) root.current?.focus()
  }, [autoFocus])

  useEffect(() => {
    if (!loaded.current) return
    try {
      localStorage.setItem(STORE, JSON.stringify(m))
    } catch {
      /* không lưu được thì thôi — máy vẫn chạy */
    }
  }, [m])

  const onKey = useCallback((k: KeyId) => dispatch({ t: 'key', k }), [])

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const keys = /^\d$/.test(e.key) ? ([e.key] as KeyId[]) : PC_KEYS[e.key]
    if (!keys) return
    e.preventDefault()
    keys.forEach(onKey)
  }

  return (
    <div ref={root} className="fx-calc" tabIndex={0} onKeyDown={onKeyDown} aria-label="Máy tính fx-580VN X ảo">
      <div className="fx-head">
        <span className="fx-solar" aria-hidden />
      </div>
      <div className="fx-screen-frame">
        <Lcd m={m} />
      </div>
      <Keypad onKey={onKey} />
    </div>
  )
}
