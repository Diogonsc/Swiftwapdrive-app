import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Alert, AlertDescription } from '@/components/ui/alert'

const steps = [
  { title: 'Prepare o acesso', description: 'Tenha acesso à conta da Meta que administra sua empresa e ao celular do número que pretende conectar.' },
  { title: 'Escolha o tipo de número', description: 'Em Conexões, indique se você já usa o aplicativo WhatsApp Business ou se tem um número novo disponível para SMS ou ligação.' },
  { title: 'Autorize na Meta', description: 'Ao abrir a janela da Meta, entre na sua conta, selecione ou crie o portfólio da empresa e revise as permissões solicitadas.' },
  { title: 'Confirme o número', description: 'Siga as instruções apresentadas pela Meta. Para um número novo, confirme o código recebido e guarde o PIN de seis dígitos escolhido no SwiftWapDrive.' },
  { title: 'Conecte o Drive e teste', description: 'Conecte o Google Drive. De outro número, envie um arquivo para seu WhatsApp e confira se ele apareceu em Arquivos e no Drive.' },
]

export function WhatsAppConnectionGuide() {
  return <Card>
    <CardHeader><CardTitle>Como conectar seu WhatsApp</CardTitle><CardDescription>Um guia para preparar o acesso, autorizar a Meta e testar o envio de arquivos.</CardDescription></CardHeader>
    <CardContent className="space-y-5">
      <ol className="space-y-4">{steps.map((step, index) => <li key={step.title} className="flex gap-3"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">{index + 1}</span><div><h3 className="text-sm font-semibold">{step.title}</h3><p className="mt-1 text-sm text-muted-foreground">{step.description}</p></div></li>)}</ol>
      <Alert><AlertDescription><strong>Já usa o WhatsApp Business?</strong> A opção para continuar usando o aplicativo com o mesmo número está em preparação. Antes de qualquer mudança, fale com o suporte. A Meta informa que a conexão pode alterar recursos como listas de transmissão e mensagens temporárias e desconectar aparelhos vinculados.</AlertDescription></Alert>
      <p className="text-xs text-muted-foreground">Se o número já estiver em outra plataforma, não o desconecte sem orientação. A disponibilidade e as telas dependem da Meta.</p>
    </CardContent>
  </Card>
}
