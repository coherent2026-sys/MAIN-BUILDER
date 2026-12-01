'use client'

/**
 * Paste a sheet instead of picking a file.
 *
 * The way in for a machine that will not let the browser read files at all.
 * Collapsed until asked for, so the file picker stays the obvious route and
 * this sits quietly underneath it for the people who need it.
 */

import { useState } from 'react'
import { ClipboardPaste, X } from 'lucide-react'
import { pastedTableToFile } from '@/lib/pasted-table'

interface PasteDataBoxProps {
  /** Name the built file takes, e.g. "pasted-value.csv". */
  fileName: string
  /** Handed the file built from the paste. */
  onAccept: (file: File) => void
  /** Wording for the box, e.g. "value data". */
  label: string
}

export function PasteDataBox({ fileName, onAccept, label }: PasteDataBoxProps) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [accepted, setAccepted] = useState<{ rows: number; columns: number } | null>(null)

  const use = () => {
    try {
      const { file, rows, columns } = pastedTableToFile(text, fileName)
      setError('')
      setAccepted({ rows, columns })
      onAccept(file)
    } catch (e: any) {
      setAccepted(null)
      setError(e?.message || 'That paste could not be read as a table.')
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-2 inline-flex items-center gap-1.5 text-xs text-slate-400 underline underline-offset-2 transition-colors hover:text-sky-400"
      >
        <ClipboardPaste className="h-3.5 w-3.5" />
        Can&apos;t upload a file? Paste the {label} instead
      </button>
    )
  }

  return (
    <div className="mt-3 rounded-lg border border-slate-700 bg-slate-900/60 p-3 text-left">
      <div className="mb-2 flex items-start justify-between gap-2">
        <p className="text-xs text-slate-400">
          Open the sheet in Excel, press <strong className="text-slate-200">Ctrl+A</strong> then{' '}
          <strong className="text-slate-200">Ctrl+C</strong>, and paste below. No file is read from
          this computer, so security software cannot block it.
        </p>
        <button
          type="button"
          onClick={() => {
            setOpen(false)
            setError('')
          }}
          className="shrink-0 text-slate-500 transition-colors hover:text-slate-300"
          title="Close"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setError('')
          setAccepted(null)
        }}
        rows={6}
        spellCheck={false}
        placeholder="Paste the sheet here, including the header row"
        className="w-full rounded-md border border-slate-700 bg-slate-950 p-2 font-mono text-xs text-slate-200 placeholder:text-slate-600 focus:border-sky-500 focus:outline-none"
      />

      <div className="mt-2 flex items-center gap-3">
        <button
          type="button"
          onClick={use}
          disabled={!text.trim()}
          className="rounded-md bg-sky-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Use this data
        </button>
        {accepted && (
          <p className="text-xs text-emerald-400">
            ✓ {accepted.rows.toLocaleString()} rows × {accepted.columns} columns ready
          </p>
        )}
        {error && <p className="text-xs text-red-400">{error}</p>}
      </div>
    </div>
  )
}
