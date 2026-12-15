'use client'

/**
 * Trạng thái mở / đóng của máy tính nổi, dùng chung cho cửa sổ máy
 * (`FloatingFx580`) và nút bật đặt cạnh đồng hồ trang làm bài (`CalculatorToggle`).
 *
 * Khi có nút cạnh đồng hồ trên trang, nút nổi ở góc tự ẩn — `launchers` đếm số
 * nút đang gắn.
 */

import { useSyncExternalStore } from 'react'

interface State {
  open: boolean
  launchers: number
  /** Số cửa sổ máy đang gắn trên trang — không có thì nút bật tự ẩn (ví dụ bản xem trước đề ở trang quản trị). */
  hosts: number
}

let state: State = { open: false, launchers: 0, hosts: 0 }
const listeners = new Set<() => void>()

function emit(next: State) {
  state = next
  listeners.forEach((l) => l())
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

const getState = () => state
const SERVER: State = { open: false, launchers: 0, hosts: 0 }

export function useFx580(): State {
  return useSyncExternalStore(subscribe, getState, () => SERVER)
}

export const setFx580Open = (open: boolean) => emit({ ...state, open })
export const toggleFx580 = () => emit({ ...state, open: !state.open })

/** Gắn cửa sổ máy lên trang; trả về hàm gỡ. */
export function registerHost(): () => void {
  emit({ ...state, hosts: state.hosts + 1 })
  return () => emit({ ...state, hosts: Math.max(0, state.hosts - 1), open: state.hosts > 1 ? state.open : false })
}

/** Gắn một nút bật máy trên trang; trả về hàm gỡ. */
export function registerLauncher(): () => void {
  emit({ ...state, launchers: state.launchers + 1 })
  return () => emit({ ...state, launchers: Math.max(0, state.launchers - 1) })
}
