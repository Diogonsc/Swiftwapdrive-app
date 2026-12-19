import { describe, expect, it } from 'vitest'
import {
  buildOrganizedFileName,
  clientFolderPath,
  decideOrganization,
  normalizePhone,
  slugifyName,
} from '../../supabase/functions/_shared/organizer'

describe('organizador Etapa 1', () => {
  it('monta nome data_tipo_cliente sem acento', () => {
    expect(buildOrganizedFileName({
      receivedAt: '2026-12-19T15:00:00Z',
      category: 'identification',
      clientName: 'João Silva',
      originalFileName: 'IMG_1234.pdf',
    })).toBe('2026-12-19_identificacao_joao-silva.pdf')
  })

  it('respeita padrões alternativos e extensão pelo mime', () => {
    expect(buildOrganizedFileName({
      receivedAt: '2026-12-19T15:00:00Z',
      category: 'contract',
      clientName: 'Maria',
      mimeType: 'image/jpeg',
      pattern: 'client_type_date',
    })).toBe('maria_contrato_2026-12-19.jpg')
  })

  it('pasta do cliente nomeado', () => {
    expect(clientFolderPath('João Silva')).toEqual(['Clientes', 'João Silva', 'Documentos'])
    expect(slugifyName('  ')).toBe('cliente')
  })

  it('baixa confiança vai para revisão; flag desligada não organiza', () => {
    expect(decideOrganization({ organizerEnabled: true, confidenceScore: 0.9, alreadyOrganized: false })).toBe('organize')
    expect(decideOrganization({ organizerEnabled: true, confidenceScore: 0.5, alreadyOrganized: false })).toBe('pending_review')
    expect(decideOrganization({ organizerEnabled: false, confidenceScore: 0.9, alreadyOrganized: false })).toBe('skip')
    expect(decideOrganization({ organizerEnabled: true, confidenceScore: 0.9, alreadyOrganized: true })).toBe('skip')
  })

  it('normaliza telefone', () => {
    expect(normalizePhone('+55 (21) 97381-9373')).toBe('5521973819373')
  })
})
