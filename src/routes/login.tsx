import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { humaHead } from "@/lib/page-head";
import { AuthLayout } from "@/components/auth-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useEffect, useState, type FormEvent } from "react";
import { Sun, Moon } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/login")({
  head: () => humaHead("Ingresar", "Ingresá a tu espacio de trabajo de HUMA."),
  component: Login,
});

const EMAIL_KEY = "huma-saved-email";

function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [greeting, setGreeting] = useState<{ text: string; icon: "sun" | "moon" } | null>(null);

  useEffect(() => {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) setGreeting({ text: "BUEN DÍA, HUMATE", icon: "sun" });
    else if (hour >= 12 && hour < 20) setGreeting({ text: "BUENAS TARDES, HUMATE", icon: "sun" });
    else setGreeting({ text: "BUENAS NOCHES, HUMATE", icon: "moon" });
    try {
      const saved = localStorage.getItem(EMAIL_KEY);
      if (saved) setEmail(saved);
    } catch {}
  }, []);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const key = email.trim().toLowerCase();
    if (!key || !password) return;
    if (password.length < 6) {
      toast.error("La contraseña debe tener al menos 6 caracteres.");
      return;
    }
    try {
      localStorage.setItem(EMAIL_KEY, key);
      localStorage.setItem("huma-session-active", "1");
    } catch {}
    navigate({ to: "/dashboard" });
  };

  return (
    <AuthLayout
      title="Bienvenido"
      subtitle="Ingresá con tu email corporativo y tu contraseña."
      greeting={
        greeting ? (
          <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            {greeting.icon === "sun" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            {greeting.text}
          </p>
        ) : null
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email">Email corporativo</Label>
          <Input
            id="email"
            type="email"
            placeholder="vos@empresa.com"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Contraseña</Label>
            <Link
              to="/forgot-password"
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              ¿Olvidaste tu contraseña?
            </Link>
          </div>
          <Input
            id="password"
            type="password"
            placeholder="••••••••"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <Button type="submit" className="w-full">
          Iniciar sesión
        </Button>
      </form>
    </AuthLayout>
  );
}
