export const OFFICIAL_SITE = 'https://drop.dhkang9503.workers.dev/'
export const PRIVACY_URL = new URL('privacy.html', OFFICIAL_SITE).href
export const SHARE_URL = OFFICIAL_SITE
export const SHARE_ADDRESS = SHARE_URL.replace(/^https?:\/\//, '').replace(/\/$/, '')
