
/** The CandL logo at the chart's bottom left: `true`/`false`, or `{ show, link }` (`link: null` for none). */
export type LogoOptions = boolean | { show?: boolean; link?: string | null }

export interface LogoSettings {
  show: boolean
  /** Where a click on it goes, in a new tab; null when it isn't a link. */
  link: string | null
}

export const DEFAULT_LOGO: Readonly<LogoSettings> = { show: true, link: 'https://candl.live/' }

/** `current` with `given` applied (the logo itself leaves out, with a warning, a link that isn't http or https). */
export function resolveLogo(current: LogoSettings, given: LogoOptions | undefined): LogoSettings {
  if (given === undefined) return current
  if (typeof given !== 'object' || given === null) return { ...current, show: given !== false }
  return { show: given.show !== false, link: given.link === undefined ? current.link : given.link }
}
