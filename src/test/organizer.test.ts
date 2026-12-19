import { describe, expect, it } from 'vitest'
import {
  buildOrganizedFileName,
  clientFolderPath,
  decideOrganization,
  isCachedFolderUsable,
  normalizePhone,
  notApplicableSubfolder,
  reviewFolderPath,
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

  it('revisão e não-aplicável ficam em subpasta do cliente', () => {
    expect(reviewFolderPath('Diogo Nascimento')).toEqual(['Clientes', 'Diogo Nascimento', 'A revisar'])
    expect(notApplicableSubfolder({ fileType: 'audio' })).toBe('Áudios')
    // áudio enviado como documento: file_type/mime não denunciam, extensão sim
    expect(notApplicableSubfolder({
      fileType: 'document', mimeType: 'application/ogg',
      fileName: 'document_2026-12-19_Diogo-Nascimento.ogg',
    })).toBe('Áudios')
    expect(notApplicableSubfolder({
      fileType: 'document', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      fileName: 'document_2026-12-19_Diogo-Nascimento.xlsx',
    })).toBe('Outros')
  })

  it('cache de pasta órfão não é reutilizável', () => {
    const ok = {
      id: 'abc', name: 'Imagens', trashed: false,
      mimeType: 'application/vnd.google-apps.folder', parents: ['pai'],
    }
    expect(isCachedFolderUsable(ok, 'Imagens', 'pai')).toBe(true)
    expect(isCachedFolderUsable({ ...ok, trashed: true }, 'Imagens', 'pai')).toBe(false)
    expect(isCachedFolderUsable({ ...ok, parents: ['outra-arvore'] }, 'Imagens', 'pai')).toBe(false)
    expect(isCachedFolderUsable({ ...ok, name: 'Outra' }, 'Imagens', 'pai')).toBe(false)
    expect(isCachedFolderUsable(null, 'Imagens', 'pai')).toBe(false)
  })

  it('normaliza telefone', () => {
    expect(normalizePhone('+55 (21) 97381-9373')).toBe('5521973819373')
  })
})
