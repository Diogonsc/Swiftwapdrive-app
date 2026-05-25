import { enUS, ptBR } from 'date-fns/locale'
import i18n from './index'

export function getDateFnsLocale() {
  return i18n.language?.startsWith('en') ? enUS : ptBR
}
