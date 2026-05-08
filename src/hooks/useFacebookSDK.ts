import { useEffect, useState } from 'react'

declare global {
  interface Window {
    FB: {
      init: (options: Record<string, unknown>) => void
      login: (
        callback: (response: {
          authResponse?: { code?: string; accessToken?: string; userID?: string }
        }) => void,
        options?: Record<string, unknown>,
      ) => void
    }
    fbAsyncInit: () => void
  }
}

interface UseFacebookSDKOptions {
  appId: string
  version?: string
}

export function useFacebookSDK({ appId, version = 'v21.0' }: UseFacebookSDKOptions) {
  const [isLoaded, setIsLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!appId) {
      setError('META_APP_ID não configurado')
      return
    }

    if (window.FB) {
      window.FB.init({ appId, autoLogAppEvents: true, xfbml: true, version })
      setIsLoaded(true)
      return
    }

    window.fbAsyncInit = () => {
      window.FB.init({ appId, autoLogAppEvents: true, xfbml: true, version })
      setIsLoaded(true)
    }

    if (!document.getElementById('facebook-sdk')) {
      const script = document.createElement('script')
      script.id = 'facebook-sdk'
      script.src = 'https://connect.facebook.net/pt_BR/sdk.js'
      script.async = true
      script.defer = true
      script.crossOrigin = 'anonymous'
      script.onerror = () => setError('Falha ao carregar o Facebook SDK')
      document.head.appendChild(script)
    }
  }, [appId, version])

  return { isLoaded, error }
}
