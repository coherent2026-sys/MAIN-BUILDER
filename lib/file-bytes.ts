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
 * The read runs in the background and nothing here waits on it. If it fails,
 * `onError` is told straight away rather than at upload: a file the browser
 * cannot read even seconds after the user chose it is not a stale reference,
 * it is a machine that will not hand this file over at all — a cloud
 * placeholder, a sync lock, security software — and the user should find that
 * out while they are still looking at the picker, not after filling in the
 * rest of the form.
 */
export function snapshotFile(file: File, onError?: (reason: string) => void): File {
  const pending = readFromDisk(file)
  pending.catch((e: any) => {
    // The browser's own name for the refusal: NotReadableError for a file it
    // cannot get at, SecurityError where policy forbids it. Worth putting in
    // front of the user, because it is the one detail that tells the two
    // apart when they report the failure.
    failedAtPick.add(file)
    const code = e?.name && e.name !== 'Error' ? ` (${e.name})` : ''
    console.error('Could not read the file when it was picked:', file.name, e)
    onError?.(
      `This computer would not let the browser read "${file.name}"${code}. ` +
        `The file was unreadable the moment it was picked, so this is not an ` +
        `Excel lock: it is usually a OneDrive or SharePoint file that is only ` +
        `in the cloud (right-click → Always keep on this device), a sync ` +
        `client holding the file, or security software blocking file access. ` +
        `Copying it to a plain folder and picking it again is the quickest ` +
        `test. If that fails too, nothing on this computer will hand a file ` +
        `over — use the paste box below instead, which reads no files at all.`
    )
  })
  snapshots.set(file, pending)
  return file
}

/** Files whose read failed at pick time — the machine, not a stale handle. */
const failedAtPick = new WeakSet<File>()

/**
 * Whether this file was already unreadable when it was picked.
 *
 * Worth asking before blaming an upload failure on something changing the
 * file, because a file that never read at all was never that.
 */
export function wasUnreadableAtPick(file: File): boolean {
  return failedAtPick.has(file)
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
