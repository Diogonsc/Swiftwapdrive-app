import { describe, expect, it } from 'vitest'
import {
  BUILTIN_CHECKLIST_TEMPLATES,
  buildReminderMessage,
  evaluateChecklist,
  parseChecklistItems,
  pendingDays,
  requiredCategoriesFromItems,
  whatsappWindow,
  type ChecklistDocument,
  type ChecklistItem,
} from '../../supabase/functions/_shared/missingDocs'

function doc(partial: Partial<ChecklistDocument>): ChecklistDocument {
  return {
    id: Math.random().toString(36).slice(2),
    file_name: 'documento.pdf',
    document_category: null,
    extraction_status: 'completed',
    received_at: '2026-12-19T12:00:00Z',
    extracted_fields: null,
    ...partial,
  }
}

const abertura: ChecklistItem[] = [
  { key: 'id', label: 'RG/CPF', categories: ['identification'], matchMode: 'category', keywords: [] },
  { key: 'residencia', label: 'Comprovante de residência', categories: ['proof_of_residence'], matchMode: 'category', keywords: [] },
  { key: 'procuracao', label: 'Procuração', categories: ['contract', 'other'], matchMode: 'keyword', keywords: ['procuracao'] },
]

describe('Etapa 3 — avaliação do checklist', () => {
  it('fecha item genérico pela categoria classificada', () => {
    const result = evaluateChecklist(abertura, [
      doc({ document_category: 'identification' }),
      doc({ document_category: 'proof_of_residence' }),
    ])
    expect(result.receivedItems.map((i) => i.item.key)).toEqual(['id', 'residencia'])
    expect(result.missingItems.map((i) => i.item.key)).toEqual(['procuracao'])
    expect(result.complete).toBe(false)
  })

  it('item específico exige palavra-chave (título extraído conta)', () => {
    const semPalavra = evaluateChecklist(abertura, [
      doc({ document_category: 'contract', file_name: '2026-12-19_contrato_cliente.pdf', extracted_fields: { title: 'Contrato de honorários' } }),
    ])
    expect(semPalavra.missingItems.map((i) => i.item.key)).toContain('procuracao')

    const comPalavra = evaluateChecklist(abertura, [
      doc({ document_category: 'contract', extracted_fields: { title: 'Procuração ad judicia' } }),
    ])
    expect(comPalavra.receivedItems.map((i) => i.item.key)).toContain('procuracao')
  })

  it('baixa confiança não fecha item sozinho', () => {
    const result = evaluateChecklist(abertura, [
      doc({ document_category: 'identification', extraction_status: 'low_confidence' }),
    ])
    expect(result.missingItems.map((i) => i.item.key)).toContain('id')
  })

  it('um documento fecha no máximo um item', () => {
    const items: ChecklistItem[] = [
      { key: 'rg', label: 'RG', categories: ['identification'], matchMode: 'category', keywords: [] },
      { key: 'ctps', label: 'CTPS', categories: ['identification', 'other'], matchMode: 'keyword', keywords: ['ctps'] },
    ]
    const result = evaluateChecklist(items, [
      doc({ document_category: 'identification', file_name: 'ctps.pdf' }),
    ])
    // O documento específico vai para o item CTPS; RG continua pendente.
    expect(result.receivedItems.map((i) => i.item.key)).toEqual(['ctps'])
    expect(result.missingItems.map((i) => i.item.key)).toEqual(['rg'])
  })

  it('marcação manual fecha o item e completa o checklist', () => {
    const items = abertura.map((item) => ({ ...item, manualReceivedAt: '2026-12-19T13:00:00Z' }))
    const result = evaluateChecklist(items, [])
    expect(result.complete).toBe(true)
    expect(result.items.every((i) => i.manual)).toBe(true)
  })

  it('modelos prontos cobrem os tipos de caso pedidos', () => {
    expect(BUILTIN_CHECKLIST_TEMPLATES.map((t) => t.key)).toEqual([
      'case_opening', 'probate', 'labor', 'real_estate', 'contract',
    ])
    for (const template of BUILTIN_CHECKLIST_TEMPLATES) {
      expect(template.items.length).toBeGreaterThanOrEqual(4)
    }
  })

  it('parseChecklistItems normaliza JSONB e descarta inválidos', () => {
    const items = parseChecklistItems([
      { key: 'rg', label: ' RG ', categories: ['identification', 'invalida'], matchMode: 'category', keywords: [] },
      { label: '', categories: ['contract'] },
      { label: 'Sem categoria', categories: [] },
      'lixo',
    ])
    expect(items).toHaveLength(1)
    expect(items[0].label).toBe('RG')
    expect(requiredCategoriesFromItems(items)).toEqual(['identification'])
  })

  it('pendingDays conta dias inteiros', () => {
    expect(pendingDays('2026-12-16T12:00:00Z', new Date('2026-12-19T13:00:00Z'))).toBe(3)
    expect(pendingDays('2026-12-19T12:00:00Z', new Date('2026-12-19T13:00:00Z'))).toBe(0)
  })
})

describe('Etapa 3 — janela de 24h e mensagem', () => {
  it('janela aberta dentro de 24h da última entrada', () => {
    const window = whatsappWindow('2026-12-19T12:00:00Z', new Date('2026-12-20T11:59:00Z'))
    expect(window.open).toBe(true)
    expect(window.expiresAt).toBe('2026-12-20T12:00:00.000Z')
  })

  it('janela fechada após 24h ou sem registro', () => {
    expect(whatsappWindow('2026-12-19T12:00:00Z', new Date('2026-12-20T12:00:01Z')).open).toBe(false)
    expect(whatsappWindow(null).open).toBe(false)
  })

  it('mensagem lista só os faltantes, em pt-BR e en', () => {
    const pt = buildReminderMessage({
      displayName: 'João', caseLabel: 'Inventário', missingLabels: ['Procuração', 'Matrícula do imóvel'],
    })
    expect(pt).toContain('Olá, João!')
    expect(pt).toContain('• Procuração')
    const en = buildReminderMessage({
      displayName: 'John', caseLabel: 'Probate', missingLabels: ['Power of attorney'], locale: 'en-US',
    })
    expect(en).toContain('Hello, John!')
    expect(en).toContain('• Power of attorney')
  })
})
