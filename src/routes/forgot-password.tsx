import { createFileRoute, Link } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { AuthLayout } from "@/components/auth-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useState, type FormEvent } from "react";

export const Route = createFileRoute("/forgot-password")({
  head: () =>
    humaHead("Recuperar contraseña", "Recibí un link para restablecer tu contraseña de HUMA."),
  component: Forgot,
});

function Forgot() {
  const [sent, setSent] = useState(false);
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSent(true);
  };
  return (
    <AuthLayout
      title="Recuperá tu contraseña"
      subtitle="Te enviamos un enlace seguro por email."
      footer={
        <>
          ¿La recordaste?{" "}
          <Link to="/login" className="font-medium text-primary hover:underline">
            Volver al inicio de sesión
          </Link>
        </>
      }
    >
      {sent ? (
        <div className="rounded-lg border border-border bg-muted/40 p-4 text-sm">
          Si existe una cuenta con ese email, recibirás un enlace para restablecer la contraseña.
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">Email corporativo</Label>
            <Input id="email" type="email" required />
          </div>
          <Button type="submit" className="w-full">
            Enviar enlace
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
