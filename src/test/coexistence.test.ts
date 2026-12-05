import { describe, expect, it } from 'vitest'
import { readHistoryResult } from '../../supabase/functions/_shared/coexistence'

describe('resultado da sincronização Meta', () => {
  it('aguarda a conclusão', () => expect(readHistoryResult({ history: [{ metadata: { progress: 55 } }] })).toBeNull())
  it('reconhece a conclusão', () => expect(readHistoryResult({ history: [{ metadata: { progress: 100 } }] })?.result).toBe('complete'))
  it('respeita a recusa de compartilhar histórico', () => expect(readHistoryResult({ history: [{ errors: [{ code: 2593109 }] }] })?.result).toBe('declined'))
  it('não trata outros erros como sucesso', () => expect(readHistoryResult({ history: [{ errors: [{ code: 123 }] }] })?.result).toBe('failed'))
})
