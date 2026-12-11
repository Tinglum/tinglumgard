'use client'

import * as React from 'react'

export function HouseDialog({ label, children, onClose }: { label: string; children: React.ReactNode; onClose: () => void }) {
  const ref = React.useRef<HTMLDialogElement>(null)
  React.useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} aria-label={label}
    className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none items-center justify-center border-0 bg-transparent p-4 text-inherit backdrop:bg-black/40 open:flex"
    onCancel={(event) => { if (ref.current?.querySelector('[aria-busy="true"]')) event.preventDefault(); else onClose() }}>
    <div className="w-full max-w-2xl">{children}</div>
  </dialog>
}
