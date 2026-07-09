/** Normaliza telefone WhatsApp para dígitos (8–15), igual contact_sync_blocks. */
export function normalizeWaId(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 15);
}

export function formatDisplayPhone(normalized: string): string {
  if (normalized.length <= 4) return normalized;
  if (normalized.startsWith("55") && normalized.length >= 12) {
    const ddd = normalized.slice(2, 4);
    const rest = normalized.slice(4);
    return `+55 (${ddd}) ${rest}`;
  }
  return `+${normalized}`;
}
