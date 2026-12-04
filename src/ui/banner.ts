export function mountTestBanner(viewport: HTMLElement) {
  const slot = document.createElement('div')
  slot.className = 'banner-slot'
  const banner = document.createElement('aside')
  banner.className = 'test-banner'
  banner.setAttribute('aria-label', '테스트 광고')
  banner.innerHTML = `
    <i class="banner-landscape" aria-hidden="true"></i>
    <span><strong>고요한 산책</strong><small>바쁜 하루에 작은 쉼표</small></span>
    <span class="banner-label" aria-hidden="true">테스트 광고</span>`
  slot.append(banner)
  viewport.append(slot)
  const enabled = import.meta.env.VITE_DROP_TEST_BANNER !== 'false'
  return (playing: boolean) => viewport.toggleAttribute('data-test-banner', enabled && playing)
}
