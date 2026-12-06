import { describe, expect, it, vi } from 'vitest'
import { invokeProcessMedia } from '../../supabase/functions/_shared/invokeProcessMedia'

describe('chamada interna do processador', () => {
  it('envia a credencial do servidor e o identificador do arquivo', async () => {
    const request = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }))
    const result = await invokeProcessMedia('https://example.supabase.co', 'server-key', 'file-id', request)
    expect(result.ok).toBe(true)
    expect(request).toHaveBeenCalledWith('https://example.supabase.co/functions/v1/process-media', {
      method: 'POST', headers: { Authorization: 'Bearer server-key', apikey: 'server-key', 'Content-Type': 'application/json' },
      body: JSON.stringify({ mediaFileId: 'file-id' }),
    })
  })
})
