import { HEIGHT, WIDTH, WORLD_LABELS } from '../engine/rules'

export async function resultImage(scene: HTMLCanvasElement, region: { x: number; y: number; width: number; height: number }, score: number, world: number) {
  const image = document.createElement('canvas')
  image.width = WIDTH * 3
  image.height = HEIGHT * 3
  const context = image.getContext('2d')!
  context.scale(3, 3)
  context.drawImage(scene, region.x, region.y, region.width, region.height, 0, 0, WIDTH, HEIGHT)
  const shading = context.createLinearGradient(0, 0, 0, 120)
  shading.addColorStop(0, '#241d36e6')
  shading.addColorStop(1, '#241d3600')
  context.fillStyle = shading
  context.fillRect(0, 0, WIDTH, 120)
  context.textAlign = 'center'
  context.fillStyle = '#ffefd9'
  context.font = '800 18px system-ui, sans-serif'
  context.fillText('DROP', WIDTH / 2, 34)
  context.font = '900 40px system-ui, sans-serif'
  context.fillText(String(score), WIDTH / 2, 77)
  context.font = '700 11px system-ui, sans-serif'
  context.fillText(WORLD_LABELS[world], WIDTH / 2, 99)
  const blob = await new Promise<Blob | null>(resolve => image.toBlob(resolve, 'image/png'))
  return blob ? new File([blob], `DROP-${score}-blocks.png`, { type: 'image/png' }) : undefined
}

export function downloadResult(file: File) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 3000)
}
