import { describe, expect, it } from 'vitest'
import {
  buildWeeklySummary,
  groupDocumentsByCategory,
  groupDocumentsByClient,
  matchesDocumentSearch,
  type ClientDocument,
} from '@/lib/clientPages'
import { matchesFileSearch } from '@/lib/documentExtraction'

function doc(partial: Partial<ClientDocument>): ClientDocument {
  return {
    id: Math.random().toString(36).slice(2),
    file_name: 'doc.pdf',
    file_type: 'document',
    sender_name: null,
    sender_phone: null,
    received_at: '2026-12-19T12:00:00Z',
    processed_at: null,
    google_drive_url: 'https://drive.google.com/file/d/x',
    document_category: null,
    extraction_status: null,
    organizer_status: null,
    extracted_fields: null,
    ...partial,
  }
}

const contacts = [
  { sender_phone_normalized: '5521987654321', display_name: 'João Silva' },
]

describe('agrupamento por cliente (Etapa 2)', () => {
  it('usa contato nomeado e junta formatos diferentes do mesmo telefone', () => {
    const groups = groupDocumentsByClient([
      doc({ sender_phone: '+55 (21) 98765-4321', sender_name: 'Joao', document_category: 'identification' }),
      doc({ sender_phone: '5521987654321', document_category: 'contract', received_at: '2026-12-18T12:00:00Z' }),
    ], contacts)
    expect(groups).toHaveLength(1)
    expect(groups[0].key).toBe('5521987654321')
    expect(groups[0].displayName).toBe('João Silva')
    expect(groups[0].isNamedContact).toBe(true)
    expect(groups[0].totalDocuments).toBe(2)
    expect(groups[0].categoryCounts).toEqual({ identification: 1, contract: 1 })
    expect(groups[0].lastDocumentAt).toBe('2026-12-19T12:00:00Z')
  })

  it('sem contato nomeado cai para remetente/telefone e desconhecido', () => {
    const groups = groupDocumentsByClient([
      doc({ sender_phone: '5521911112222', sender_name: 'Maria' }),
      doc({ sender_name: 'Sem Telefone' }),
      doc({}),
    ], contacts)
    const byKey = Object.fromEntries(groups.map((g) => [g.key, g]))
    expect(byKey['5521911112222'].displayName).toBe('Maria')
    expect(byKey['5521911112222'].isNamedContact).toBe(false)
    expect(byKey['name:sem-telefone'].displayName).toBe('Sem Telefone')
    expect(byKey['unknown'].totalDocuments).toBe(1)
  })

  it('conta pendentes de revisão (organizador e baixa confiança)', () => {
    const groups = groupDocumentsByClient([
      doc({ sender_phone: '5521987654321', organizer_status: 'pending_review' }),
      doc({ sender_phone: '5521987654321', extraction_status: 'low_confidence' }),
      doc({ sender_phone: '5521987654321', organizer_status: 'organized' }),
    ], contacts)
    expect(groups[0].pendingReviewCount).toBe(2)
  })

  it('agrupa por categoria com sem-categoria por último', () => {
    const byCategory = groupDocumentsByCategory([
      doc({ document_category: null }),
      doc({ document_category: 'contract' }),
      doc({ document_category: 'contract' }),
      doc({ document_category: 'invoice' }),
    ])
    expect(byCategory.map((g) => g.category)).toEqual(['contract', 'invoice', null])
    expect(byCategory[0].documents).toHaveLength(2)
  })
})

describe('resumo semanal (Etapa 2)', () => {
  it('conta só os últimos 7 dias, por cliente e categoria', () => {
    const now = new Date('2026-12-19T15:00:00Z')
    const summary = buildWeeklySummary([
      doc({ sender_phone: '5521987654321', document_category: 'contract', received_at: '2026-12-19T10:00:00Z' }),
      doc({ sender_phone: '5521987654321', document_category: 'invoice', received_at: '2026-12-13T10:00:00Z' }),
      doc({ sender_phone: '5521911112222', sender_name: 'Maria', document_category: 'contract', received_at: '2026-12-18T10:00:00Z' }),
      doc({ sender_phone: '5521987654321', document_category: 'contract', received_at: '2026-12-01T10:00:00Z', organizer_status: 'pending_review' }),
    ], contacts, now)
    expect(summary.totalDocuments).toBe(3)
    expect(summary.byClient[0]).toEqual({ key: '5521987654321', displayName: 'João Silva', count: 2 })
    expect(summary.categoryCounts).toEqual({ contract: 2, invoice: 1 })
    // Pendente conta no conjunto todo, mesmo fora da semana.
    expect(summary.pendingReviewCount).toBe(1)
  })

  it('semana vazia zera tudo', () => {
    const summary = buildWeeklySummary([], contacts, new Date('2026-12-19T15:00:00Z'))
    expect(summary.totalDocuments).toBe(0)
    expect(summary.byClient).toEqual([])
    expect(summary.pendingReviewCount).toBe(0)
  })
})

describe('busca por conteúdo extraído (Etapa 2)', () => {
  const receipt = doc({
    file_name: 'IMG_1234.pdf',
    sender_name: 'João Silva',
    sender_phone: '5521987654321',
    document_category: 'financial_receipt',
    extracted_fields: {
      amount: 1500.5,
      payee_name: 'Escritório Advocacia',
      transaction_date: '2026-12-10',
    },
  })

  it('acha por nome sem acento, favorecido, valor pt-BR e data', () => {
    expect(matchesDocumentSearch(receipt, 'joao')).toBe(true)
    expect(matchesDocumentSearch(receipt, 'advocacia')).toBe(true)
    expect(matchesDocumentSearch(receipt, '1.500,50')).toBe(true)
    expect(matchesDocumentSearch(receipt, '1500,50')).toBe(true)
    expect(matchesDocumentSearch(receipt, '10/12/2026')).toBe(true)
    expect(matchesDocumentSearch(receipt, '98765')).toBe(true)
  })

  it('vários termos precisam todos casar', () => {
    expect(matchesDocumentSearch(receipt, 'joao advocacia')).toBe(true)
    expect(matchesDocumentSearch(receipt, 'joao maria')).toBe(false)
    expect(matchesDocumentSearch(receipt, '')).toBe(true)
  })

  it('busca existente de Arquivos herda o comportamento', () => {
    expect(matchesFileSearch(receipt, 'escritorio 1.500,50')).toBe(true)
    expect(matchesFileSearch(receipt, 'inexistente')).toBe(false)
  })
})
