import { useTranslation } from 'react-i18next'

const LEGAL_LINKS = [
  { labelKey: 'legal.privacyPolicy', href: 'https://site.swiftwapdrive.com/privacy.html' },
  { labelKey: 'legal.termsOfUse', href: 'https://site.swiftwapdrive.com/terms.html' },
  { labelKey: 'legal.dataDeletion', href: 'https://site.swiftwapdrive.com/data-deletion.html' },
] as const

export function AuthLegalLinks() {
  const { t } = useTranslation()

  return (
    <nav
      aria-label={t('legal.footerLinks')}
      className="mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-muted-foreground"
    >
      {LEGAL_LINKS.map((link, index) => (
        <span key={link.href} className="inline-flex items-center gap-3">
          {index > 0 && <span aria-hidden="true">·</span>}
          <a
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-primary hover:underline"
          >
            {t(link.labelKey)}
          </a>
        </span>
      ))}
    </nav>
  )
}
