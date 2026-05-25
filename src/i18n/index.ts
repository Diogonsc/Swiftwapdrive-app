import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import ptBR from './locales/pt-BR.json'
import en from './locales/en.json'
import ptBRExtra from './locales/pt-BR-extra.json'
import enExtra from './locales/en-extra.json'

function mergeTranslations(
  base: Record<string, unknown>,
  extra: Record<string, unknown>,
): Record<string, unknown> {
  const out = { ...base }
  for (const key of Object.keys(extra)) {
    const baseVal = base[key]
    const extraVal = extra[key]
    if (
      baseVal &&
      extraVal &&
      typeof baseVal === 'object' &&
      typeof extraVal === 'object' &&
      !Array.isArray(baseVal)
    ) {
      out[key] = mergeTranslations(
        baseVal as Record<string, unknown>,
        extraVal as Record<string, unknown>,
      )
    } else {
      out[key] = extraVal
    }
  }
  return out
}

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      'pt-BR': { translation: mergeTranslations(ptBR, ptBRExtra) },
      en: { translation: mergeTranslations(en, enExtra) },
    },
    fallbackLng: 'pt-BR',
    defaultNS: 'translation',
    detection: {
      order: ['localStorage', 'navigator'],
      caches: ['localStorage'],
      lookupLocalStorage: 'swiftwapdrive-language',
    },
    interpolation: {
      escapeValue: false,
    },
  })

export default i18n
