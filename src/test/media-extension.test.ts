import { describe, expect, it } from 'vitest'
import { extensionFromMime } from '../../supabase/functions/_shared/mediaExtension'

describe('extensão de mídia', () => {
  it('identifica áudios do WhatsApp mesmo com parâmetros de codec', () => {
    expect(extensionFromMime('audio/ogg; codecs=opus')).toBe('ogg')
  })
  it('distingue imagens PNG de JPEG e ignora tipos desconhecidos', () => {
    expect(extensionFromMime('image/png')).toBe('png')
    expect(extensionFromMime('application/unknown')).toBeNull()
  })
})
