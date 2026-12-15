import { useLibraryStore } from '@/store/library'
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useContextMenuStore } from '@/store/contextMenu'

export default function ContextMenu() {
  const { open, x, y, items, closeMenu } = useContextMenuStore()
  const ref = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ left: 0, top: 0, maxHeight: 0 })

  useEffect(() => {
    if (!open) return
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) closeMenu()
    }
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') closeMenu() }
    function onScroll(e: Event) {
      if (!ref.current?.contains(e.target as Node)) closeMenu()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    document.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('scroll', onScroll, true)
    }
  }, [open, closeMenu])

  const menuW = Math.min(268, window.innerWidth - 12)
  const viewportPad = 6

  useLayoutEffect(() => {
    if (!open || !ref.current) return
    ref.current.scrollTop = 0
    const maxHeight = Math.max(80, window.innerHeight - 44)
    const renderedHeight = Math.min(ref.current.scrollHeight + 2, maxHeight)
    const left = Math.max(viewportPad, Math.min(x, window.innerWidth - menuW - viewportPad))
    const top = Math.max(36, Math.min(y, window.innerHeight - renderedHeight - viewportPad))
    ref.current.querySelector<HTMLButtonElement>('button:enabled')?.focus({ preventScroll: true })
    setPosition({ left, top, maxHeight })
  }, [open, x, y, items])

  if (!open) return null

  return (
    <div
      ref={ref}
      role="menu"
      aria-label="Actions"
      onKeyDown={e => {
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
        e.preventDefault()
        e.stopPropagation()
        const buttons = Array.from(e.currentTarget.querySelectorAll('button:enabled')) as HTMLButtonElement[]
        const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
        const n = buttons.length
        buttons[e.key === 'Home' ? 0 : e.key === 'End' ? n-1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + n) % n]?.focus()
      }}
      className="fixed z-[100] py-1 overflow-y-auto overscroll-contain"
      style={{
        left: position.left,
        top: position.top,
        width: menuW,
        maxHeight: position.maxHeight || window.innerHeight - viewportPad * 2,
        background: '#131612',
        border: '1px solid #665e4b',
        borderRadius: 3,
        boxShadow: '0 8px 24px #0009',
        visibility: position.maxHeight ? 'visible' : 'hidden',
      }}
      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation() }}
    >
      {items.map((item, i) => {
        if (item.separator) {
          return (
            <div
              key={i}
              className="my-1 h-px mx-2"
              style={{ background: 'rgb(var(--accent-rgb) / 0.08)', borderTop: '1px dashed rgb(var(--accent-rgb) / 0.08)' }}
            />
          )
        }
        return (
          <button
            key={i}
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              if (!item.disabled) { closeMenu(); Promise.resolve().then(() => item.onClick?.()).catch(error => useLibraryStore.setState({ error: String(error) })) }
            }}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 text-[13px] text-left transition-colors"
            style={{
              color: item.disabled
                ? 'rgb(var(--ink-rgb) / 0.25)'
                : item.danger
                ? '#FF3030'
                : '#e9e2d0',
              cursor: item.disabled ? 'default' : 'pointer',
            }}
            onMouseEnter={(e) => {
              if (item.disabled) return
              e.currentTarget.style.background = 'rgb(var(--accent-rgb) / 0.10)'
              e.currentTarget.style.color = item.danger ? '#ff6060' : 'var(--accent)'
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = ''
              e.currentTarget.style.color = item.disabled ? 'rgb(var(--ink-rgb) / 0.25)' : item.danger ? '#FF3030' : '#e9e2d0'
            }}
          >
            {item.icon && (
              <span style={{ opacity: item.disabled ? 0.3 : 0.5, flexShrink: 0 }}>
                {item.icon}
              </span>
            )}
            <span className="min-w-0 truncate" title={item.label}>{item.label}</span>
            {item.badge && (
              <span
                className="ml-auto px-1 font-mono text-[9px] tracking-[1px] leading-[14px] flex-shrink-0"
                style={{ color: 'var(--bg-0)', background: 'var(--accent)' }}
              >
                {item.badge}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
