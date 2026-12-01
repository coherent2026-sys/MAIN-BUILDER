/**
 * A pasted spreadsheet, turned into the CSV file the ingest already expects.
 *
 * Some machines will not let a browser read a file at all — a security agent
 * hooking file access refuses every handle, whatever folder the file sits in,
 * and no upload is possible from that computer. The clipboard is not file
 * access, so it goes straight past all of it: the user opens the sheet, Ctrl+A,
 * Ctrl+C, and pastes the contents here.
 *
 * Excel puts tab-separated text on the clipboard and Notepad gives back
 * whatever the CSV held, so both are accepted and the delimiter is worked out
 * from the text rather than asked for. What comes back is a `File`, built in
 * memory, so everything downstream — the ingest call, the size checks, the
 * progress UI — carries on as though a file had been picked. Nothing touches
 * the disk at any point.
 */

/** Rows of cells, from text in either dialect. */
function parseRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]

    if (quoted) {
      if (ch === '"') {
        // A doubled quote is one literal quote; a lone one ends the field.
        if (text[i + 1] === '"') {
          cell += '"'
          i++
        } else {
          quoted = false
        }
      } else {
        cell += ch
      }
      continue
    }

    if (ch === '"' && cell === '') {
      quoted = true
    } else if (ch === delimiter) {
      row.push(cell)
      cell = ''
    } else if (ch === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else if (ch !== '\r') {
      cell += ch
    }
  }

  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  // A trailing newline leaves one empty row; so does a blank line at the end.
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

/**
 * Tab or comma, decided by the text itself.
 *
 * Excel's clipboard is tab-separated and a pasted CSV is not, so counting the
 * two over the first few lines tells them apart without asking. Commas are
 * common inside a tab-separated cell ("1,234"), which is why tabs win on any
 * sign of them at all rather than on a majority.
 */
function detectDelimiter(text: string): string {
  const sample = text.split('\n').slice(0, 5).join('\n')
  return sample.includes('\t') ? '\t' : ','
}

/** One cell, quoted if RFC 4180 says it has to be. */
function encodeCell(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

export interface PastedTable {
  file: File
  rows: number
  columns: number
}

/**
 * Pasted text → a CSV File named `fileName`.
 *
 * Throws with something the user can act on when the paste is not a table:
 * the commonest mistakes are pasting a single cell, or copying from a PDF,
 * where the columns arrive as runs of spaces and there is nothing to split on.
 */
export function pastedTableToFile(text: string, fileName: string): PastedTable {
  const trimmed = text.replace(/^﻿/, '').trim()
  if (!trimmed) {
    throw new Error('Nothing was pasted. Select the sheet, copy it, then paste here.')
  }

  const rows = parseRows(trimmed, detectDelimiter(trimmed))
  if (rows.length < 2) {
    throw new Error(
      'That looks like a single row. Select the whole sheet including the ' +
        'header row (click the corner box above row 1, or press Ctrl+A), copy, ' +
        'and paste again.'
    )
  }

  const columns = Math.max(...rows.map((r) => r.length))
  if (columns < 2) {
    throw new Error(
      'The pasted text has only one column, so the columns were lost on the ' +
        'way. Copy from Excel or from the CSV itself rather than from a PDF or ' +
        'a web page.'
    )
  }

  // Ragged rows are normal — Excel drops trailing empties — so pad them out
  // rather than refusing: the ingest expects every row the same width.
  const csv = rows
    .map((r) => Array.from({ length: columns }, (_, i) => encodeCell(r[i] ?? '')).join(','))
    .join('\n')

  return {
    file: new File([csv], fileName, { type: 'text/csv' }),
    rows: rows.length,
    columns,
  }
}
