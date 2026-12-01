/**
 * Reading a picked file's bytes, reliably.
 *
 * A `File` from a picker or a drop is a reference to a place on disk, not the
 * bytes themselves. The browser only goes to disk when something asks for the
 * contents — which, on this page, used to be the moment the user pressed
 * Process, long after they picked the file. Anything that happened in between
 * invalidates the reference and the read fails with `NotReadableError`:
 * re-saving the workbook in Excel (which writes a new file over the old path),
 * renaming or moving it, a OneDrive or SharePoint file that was evicted back
 * to a cloud placeholder, or a sync client holding a lock.
 *
 * So the bytes are taken at selection time instead, while the handle is
 * certainly good and the user still has the file in mind, and kept until
 * upload. Two further safety nets: a failed `arrayBuffer()` is retried through
 * `FileReader`, which is a different code path in every browser and sometimes
 * succeeds where the first failed; and a snapshot that failed is forgotten, so
 * pressing Process tries the disk once more rather than replaying the old
 * failure — by then the user may well have closed Excel.
 */

/** Bytes already read for a picked file, keyed by the File itself. */
const snapshots = new WeakMap<File, Promise<ArrayBuffer>>()

/** `file.arrayBuffer()`, retried through FileReader before giving up. */
function readFromDisk(file: File): Promise<ArrayBuffer> {
  return file.arrayBuffer().catch(
    (first) =>
      new Promise<ArrayBuffer>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result as ArrayBuffer)
        reader.onerror = () => reject(reader.error || first)
        try {
          reader.readAsArrayBuffer(file)
        } catch {
          reject(first)
        }
      })
  )
}

/**
 * Start reading a file the moment it is picked, and return it unchanged so
 * this can wrap a selection in place: `setValueFile(snapshotFile(f))`.
 *
 * The read runs in the background; nothing here waits on it and a failure is
 * not raised at this point, because the user has not asked for anything yet.
 * It surfaces at upload, through `fileBytes`, where there is something to say.
 */
export function snapshotFile(file: File): File {
  const pending = readFromDisk(file)
  // A rejection with no handler is an unhandled rejection; fileBytes attaches
  // the real one later.
  pending.catch(() => {})
  snapshots.set(file, pending)
  return file
}

/** A picked file's bytes: the snapshot if it worked, otherwise a fresh read. */
export async function fileBytes(file: File): Promise<ArrayBuffer> {
  const snapshot = snapshots.get(file)
  if (snapshot) {
    try {
      return await snapshot
    } catch {
      // The file was unreadable when it was picked. Forget that and try the
      // disk again — whatever was holding it may be gone by now.
      snapshots.delete(file)
    }
  }
  return readFromDisk(file)
}
