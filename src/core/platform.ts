/** True on a Mac, iPhone or iPad, where the chart's modifier key is Cmd rather than Ctrl. */
export const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform ?? navigator.userAgent)
