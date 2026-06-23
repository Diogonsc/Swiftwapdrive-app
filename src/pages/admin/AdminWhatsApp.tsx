import { AppLayout } from "@/components/layout/AppLayout";
import { AdminSection } from "@/components/admin/AdminSection";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { WhatsAppManualConnect } from "@/components/whatsapp/WhatsAppManualConnect";
import { FaWhatsapp, Info } from "@/lib/icons";

/**
 * Conexão manual WhatsApp (Modo 1) — restrita a administradores.
 * Usa token global da plataforma para vincular número na WABA compartilhada.
 */
export default function AdminWhatsApp() {
  return (
    <AppLayout>
      <div className="mb-8">
        <div className="flex items-center gap-2 mb-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary">
            <FaWhatsapp className="h-4 w-4 text-primary-foreground" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            WhatsApp — conexão manual
          </h1>
        </div>
        <p className="text-muted-foreground">
          Ferramenta interna para vincular números via Modo 1 (número de telefone).
          Clientes devem usar o Embedded Signup nas Configurações.
        </p>
      </div>

      <div className="space-y-8 min-w-0 overflow-x-hidden max-w-lg">
        <Alert>
          <Info className="h-4 w-4" />
          <AlertDescription>
            Esta página é exclusiva para administradores. O backend rejeita conexões
            manuais de usuários sem role admin.
          </AlertDescription>
        </Alert>

        <AdminSection title="Vincular por número">
          <Card>
            <CardHeader>
              <CardTitle>Conexão manual (Modo 1)</CardTitle>
              <CardDescription>
                Informe o número registrado na WABA da plataforma. O sistema busca
                o Phone Number ID automaticamente.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <WhatsAppManualConnect />
            </CardContent>
          </Card>
        </AdminSection>
      </div>
    </AppLayout>
  );
}
