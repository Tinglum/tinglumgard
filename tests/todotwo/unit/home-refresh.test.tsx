/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, act } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { HomeRefresh } from '@/components/todotwo/tasks/home-refresh'

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))
beforeEach(() => {
  vi.useFakeTimers()
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
})
afterEach(() => { cleanup(); vi.useRealTimers() })

it('refreshes every two minutes and removes the timer on unmount', () => {
  const view = render(<HomeRefresh />)
  act(() => vi.advanceTimersByTime(120_000))
  expect(refresh).toHaveBeenCalledTimes(1)
  view.unmount()
  act(() => vi.advanceTimersByTime(120_000))
  expect(refresh).toHaveBeenCalledTimes(1)
})

it('waits while offline or hidden, then refreshes when returning', () => {
  render(<HomeRefresh />)
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
  act(() => vi.advanceTimersByTime(120_000))
  expect(refresh).not.toHaveBeenCalled()
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
  act(() => vi.advanceTimersByTime(120_000))
  expect(refresh).not.toHaveBeenCalled()
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
  fireEvent(document, new Event('visibilitychange'))
  expect(refresh).toHaveBeenCalledTimes(1)
})

it('leaves editing and pending saves alone and allows manual refresh', () => {
  render(<><HomeRefresh /><input aria-label="Note" /><button disabled aria-busy="true">Saving</button></>)
  act(() => vi.advanceTimersByTime(120_000))
  expect(refresh).not.toHaveBeenCalled()
  screen.getByRole('textbox').focus()
  act(() => vi.advanceTimersByTime(120_000))
  expect(refresh).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  expect(refresh).toHaveBeenCalledTimes(1)
})
