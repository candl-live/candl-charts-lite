// The chart's usage counts (track-feature.ts, core/telemetry.ts, NOTICE). Their code is its own
// small download, fetched the first time anything is counted: a chart never waits on it or hears
// of its failures, and a chart with `telemetry: false` never fetches it.
import type { TelemetryEvent, TelemetryOption } from '../core/telemetry'

let feature: Promise<typeof import('./track-feature') | null> | undefined

/** Counts one `name` (a market, an indicator's id, a drawing tool) unless the chart's `telemetry` option is false. */
export function track(name: TelemetryEvent, what: unknown, option: TelemetryOption): void {
  if (option !== false) void (feature ??= import('./track-feature').catch(() => null)).then((part) => part?.count(name, what, option))
}
