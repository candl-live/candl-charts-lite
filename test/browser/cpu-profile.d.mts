import type { CDPSession } from '@playwright/test'

export interface CpuSummary {
  file: string
  sampledMs: number
  busyShare: number
  garbageMs: number
  functions: Array<{ name: string; ms: number; share: number }>
}
export function startCpuProfile(session: CDPSession, everyMicros?: number): Promise<void>
export function stopCpuProfile(session: CDPSession, name: string, options?: { dir?: string; top?: number }): Promise<CpuSummary>
export function summarize(profile: unknown, top?: number): Omit<CpuSummary, 'file'>
export function describeCpu(summary: CpuSummary): string
