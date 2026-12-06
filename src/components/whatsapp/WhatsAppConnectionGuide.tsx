import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Alert, AlertDescription } from '@/components/ui/alert'

const steps = [
  { title: 'Separe seus acessos', description: 'Tenha em mãos o login da Meta que administra sua empresa, o celular do número e o acesso à conta Google onde os arquivos serão salvos.' },
  { title: 'Comece em Conexões', description: 'Escolha WhatsApp e informe se o número é novo ou já é usado no aplicativo WhatsApp Business. Para um número novo, ele deve receber SMS ou ligação.' },
  { title: 'Entre na janela da Meta', description: 'Entre na conta que administra sua empresa. Selecione ou crie o portfólio empresarial e a conta do WhatsApp apresentados pela Meta; confira as permissões antes de aceitar.' },
  { title: 'Confirme o número', description: 'Siga as telas da Meta para confirmar o número. No fluxo de número novo, informe o código recebido e guarde o PIN de seis dígitos escolhido no SwiftWapDrive.' },
  { title: 'Conecte o Drive e faça um teste', description: 'Autorize o Google Drive em Conexões. De outro número, envie uma imagem para o WhatsApp conectado e confira se ela aparece em Arquivos e na pasta do Drive.' },
]

export function WhatsAppConnectionGuide() {
  return <Card>
    <CardHeader><CardTitle>Como conectar seu WhatsApp</CardTitle><CardDescription>Prepare seus acessos, autorize a Meta e confirme o primeiro arquivo.</CardDescription></CardHeader>
    <CardContent className="space-y-5">
      <div aria-label="Etapas da conexão" className="grid grid-cols-3 gap-2 text-center text-xs font-medium sm:text-sm">
        <div className="rounded-lg border bg-muted/40 p-3">1. Meta e número</div>
        <div className="rounded-lg border bg-muted/40 p-3">2. Google Drive</div>
        <div className="rounded-lg border bg-muted/40 p-3">3. Envio de teste</div>
      </div>
      <ol className="space-y-4">{steps.map((step, index) => <li key={step.title} className="flex gap-3"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">{index + 1}</span><div><h3 className="text-sm font-semibold">{step.title}</h3><p className="mt-1 text-sm text-muted-foreground">{step.description}</p></div></li>)}</ol>
      <Alert><AlertDescription><strong>Já usa o WhatsApp Business?</strong> A opção para continuar usando o aplicativo com o mesmo número está em preparação. Antes de qualquer mudança, fale com o suporte. A Meta informa que a conexão pode alterar recursos como listas de transmissão e mensagens temporárias e desconectar aparelhos vinculados.</AlertDescription></Alert>
      <p className="text-xs text-muted-foreground">Se a janela da Meta não abrir, permita janelas pop-up e tente novamente. Se o número já estiver conectado a outra plataforma, fale com o suporte antes de alterar a conexão. As telas e a disponibilidade dependem da Meta.</p>
    </CardContent>
  </Card>
}
