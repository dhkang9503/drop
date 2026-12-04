import { blockUnit } from './messages'
import { SHARE_URL } from '../share-link'

export async function shareResult(file: File, score: number, scenery: string) {
  try {
    if (!navigator.share || !navigator.canShare?.({ files: [file] })) return 'fallback'
    await navigator.share({ title: 'DROP', text: `${score} ${blockUnit(score)} · ${scenery}`, url: SHARE_URL, files: [file] })
    return 'shared'
  } catch (error) {
    return error instanceof Error && error.name === 'AbortError' ? 'cancelled' : 'fallback'
  }
}

const downloads = new WeakMap<File, string>()

export function downloadResult(file: File) {
  if (downloads.has(file)) return
  const url = URL.createObjectURL(file)
  downloads.set(file, url)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    setTimeout(() => {
      URL.revokeObjectURL(url)
      downloads.delete(file)
    }, 3000)
  }
}

export async function copyShareLink() {
  await navigator.clipboard.writeText(SHARE_URL)
}
