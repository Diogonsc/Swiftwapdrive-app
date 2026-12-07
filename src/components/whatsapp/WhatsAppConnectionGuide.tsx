import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Alert, AlertDescription } from '@/components/ui/alert'

const steps = [
  { title: 'Meta e número — coexistência', description: 'Use o mesmo número do dia a dia no WhatsApp Business. Autorize o SwiftWapDrive na janela da Meta, confirme no celular e mantenha o aplicativo aberto durante a sincronização. Você continua falando com seus clientes por esse número.' },
  { title: 'Google Drive', description: 'Autorize a conta Google onde os arquivos serão salvos.' },
  { title: 'Envio de teste', description: 'Peça a um cliente, ou envie de outro número, uma imagem para o WhatsApp conectado e confira se ela aparece em Arquivos e na pasta do Drive. Para um número novo, ele precisa receber SMS ou ligação e você guarda um PIN de seis dígitos.' },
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
      <Alert><AlertDescription><strong>Coexistência — o fluxo principal.</strong> É o mesmo número que você já usa todos os dias. Antes de conectar, saiba que a Meta pode desativar mensagens temporárias, visualização única e listas de transmissão, além de desvincular aparelhos conectados. Não exclua sua conta. Se a Meta ainda não liberou para a sua conta, fale com o suporte.</AlertDescription></Alert>
      <p className="text-xs text-muted-foreground">Se a janela da Meta não abrir, permita janelas pop-up e tente novamente.</p>
    </CardContent>
  </Card>
}
