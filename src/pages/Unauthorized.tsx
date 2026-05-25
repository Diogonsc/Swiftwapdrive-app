import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ShieldX, ArrowLeft } from "@/lib/icons";

export default function Unauthorized() {
  const { t } = useTranslation();

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-background to-muted/20 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="flex justify-center mb-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-destructive/10">
              <ShieldX className="h-6 w-6 text-destructive" />
            </div>
          </div>
          <CardTitle className="text-xl font-bold">{t("errors.unauthorized.title")}</CardTitle>
          <CardDescription>{t("errors.unauthorized.description")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Link to="/">
            <Button variant="default" className="w-full">
              <ArrowLeft className="mr-2 h-4 w-4" />
              {t("errors.unauthorized.backHome")}
            </Button>
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
