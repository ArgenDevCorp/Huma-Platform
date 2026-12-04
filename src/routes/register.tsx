import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { AuthLayout } from "@/components/auth-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { FormEvent } from "react";

export const Route = createFileRoute("/register")({
  head: () =>
    humaHead(
      "Crear cuenta",
      "Creá tu cuenta de HUMA y empezá a gestionar el onboarding de tu equipo.",
    ),
  component: Register,
});

function Register() {
  const navigate = useNavigate();
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    navigate({ to: "/dashboard" });
  };
  return (
    <AuthLayout
      title="Creá tu workspace"
      subtitle="Empezá tu prueba gratis de 14 días. Sin tarjeta de crédito."
      footer={
        <>
          ¿Ya tenés cuenta?{" "}
          <Link to="/login" className="font-medium text-primary hover:underline">
            Iniciá sesión
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="first">Nombre</Label>
            <Input id="first" required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="last">Apellido</Label>
            <Input id="last" required />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="company">Empresa</Label>
          <Input id="company" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">Email corporativo</Label>
          <Input id="email" type="email" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Contraseña</Label>
          <Input id="password" type="password" required />
        </div>
        <Button type="submit" className="w-full">
          Crear cuenta
        </Button>
      </form>
    </AuthLayout>
  );
}
