import { messages as m } from './messages'

export function mountTestBanner(viewport: HTMLElement) {
  const slot = document.createElement('div')
  slot.className = 'banner-slot'
  const banner = document.createElement('aside')
  banner.className = 'test-banner'
  banner.setAttribute('aria-label', m.testAd)
  banner.innerHTML = `
    <i class="banner-landscape" aria-hidden="true"></i>
    <span><strong>${m.adName}</strong><small>${m.adDescription}</small></span>
    <span class="banner-label" aria-hidden="true">${m.testAd}</span>`
  slot.append(banner)
  viewport.append(slot)
  const enabled = import.meta.env.VITE_DROP_TEST_BANNER !== 'false'
  return (playing: boolean) => viewport.toggleAttribute('data-test-banner', enabled && playing)
}

export function mountNativeAdSpace(viewport: HTMLElement) {
  const slot = document.createElement('div')
  slot.className = 'native-ad-space'
  slot.setAttribute('aria-hidden', 'true')
  viewport.append(slot)
  return (reserved: boolean) => viewport.toggleAttribute('data-native-banner', reserved)
}
