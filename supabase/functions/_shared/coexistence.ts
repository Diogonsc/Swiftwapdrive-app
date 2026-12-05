/** Interpret only synchronization metadata; never persist message or contact contents. */
export function readHistoryResult(value: Record<string, unknown>): { result: 'complete' | 'declined' | 'failed'; progress: number; errorCode: string | null } | null {
  const history = Array.isArray(value.history) ? value.history as Record<string, unknown>[] : []
  const progress = history.reduce((max, item) => {
    const metadata = item.metadata as Record<string, unknown> | undefined
    return Math.max(max, typeof metadata?.progress === 'number' ? metadata.progress : 0)
  }, 0)
  const errors = history.flatMap(item => Array.isArray(item.errors) ? item.errors as Record<string, unknown>[] : [])
  const failure = errors.find(error => Number(error.code) !== 2593109)
  if (failure) return { result: 'failed', progress, errorCode: String(failure.code || 'unknown') }
  if (errors.some(error => Number(error.code) === 2593109)) return { result: 'declined', progress, errorCode: null }
  if (progress >= 100) return { result: 'complete', progress: 100, errorCode: null }
  return null
}
