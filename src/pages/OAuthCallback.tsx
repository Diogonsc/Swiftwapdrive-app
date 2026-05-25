import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '@/integrations/supabase/client'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Loader2, CheckCircle, XCircle, Cloud } from '@/lib/icons'

type CallbackStatus = 'processing' | 'success' | 'error'

export default function OAuthCallback() {
  const { t } = useTranslation()
  const [status, setStatus] = useState<CallbackStatus>('processing')
  const [errorMessage, setErrorMessage] = useState('')
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { session } = useAuth()
  const { toast } = useToast()

  useEffect(() => {
    const handleCallback = async () => {
      const code = searchParams.get('code')
      const error = searchParams.get('error')

      if (error) {
        setStatus('error')
        setErrorMessage(searchParams.get('error_description') || t('oauth.denied'))
        return
      }

      if (!code) {
        setStatus('error')
        setErrorMessage(t('oauth.noCode'))
        return
      }

      if (!session) {
        setStatus('error')
        setErrorMessage(t('oauth.notLoggedIn'))
        return
      }

      try {
        const accountLabel = localStorage.getItem('google_oauth_account_label') || undefined
        localStorage.removeItem('google_oauth_account_label')

        const { data, error: fnError } = await supabase.functions.invoke('google-oauth', {
          body: {
            action: 'callback',
            code,
            redirectUri: `${window.location.origin}/oauth/callback`,
            accountLabel,
          },
        })

        if (fnError) {
          throw new Error(fnError.message)
        }

        if (data?.error) {
          throw new Error(data.error)
        }

        setStatus('success')
        toast({
          title: t('oauth.successTitle'),
          description: t('oauth.successDescription'),
        })

        setTimeout(() => {
          navigate('/connections')
        }, 2000)
      } catch (err) {
        console.error('OAuth callback error:', err)
        setStatus('error')
        setErrorMessage(err instanceof Error ? err.message : t('oauth.processingError'))
      }
    }

    handleCallback()
  }, [searchParams, session, navigate, toast, t])

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-background to-muted/20 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="flex justify-center mb-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary shadow-lg">
              <Cloud className="h-6 w-6 text-primary-foreground" />
            </div>
          </div>
          <CardTitle className="text-2xl font-bold">
            {status === 'processing' && t('oauth.processingTitle')}
            {status === 'success' && t('oauth.successCardTitle')}
            {status === 'error' && t('oauth.errorTitle')}
          </CardTitle>
          <CardDescription>
            {status === 'processing' && t('oauth.processingDescription')}
            {status === 'success' && t('oauth.successRedirect')}
            {status === 'error' && errorMessage}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col items-center gap-4">
          {status === 'processing' && (
            <Loader2 className="h-12 w-12 animate-spin text-primary" />
          )}
          {status === 'success' && (
            <CheckCircle className="h-12 w-12 text-primary" />
          )}
          {status === 'error' && (
            <>
              <XCircle className="h-12 w-12 text-destructive" />
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                <Button variant="outline" onClick={() => navigate('/connections')}>
                  {t('oauth.backConnections')}
                </Button>
                <Button onClick={() => navigate('/settings')}>
                  {t('oauth.checkSettings')}
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
