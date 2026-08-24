import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { AuthLayout } from "@/components/auth-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { useEffect, useState, type FormEvent } from "react";
import { Sun, Moon } from "lucide-react";

export const Route = createFileRoute("/login")({ component: Login });

const KEEP_KEY = "huma-keep-session";
const REMEMBER_KEY = "huma-remember-password";
const EMAIL_KEY = "huma-saved-email";
const PASS_KEY = "huma-saved-pass";

function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [keep, setKeep] = useState(false);
  const [remember, setRemember] = useState(false);
  const [greeting, setGreeting] = useState<{ text: string; icon: "sun" | "moon" | null } | null>(null);

  useEffect(() => {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) setGreeting({ text: "BUEN DÍA", icon: "sun" });
    else if (hour >= 12 && hour < 20) setGreeting({ text: "BUENAS TARDES", icon: null });
    else setGreeting({ text: "BUENAS NOCHES", icon: "moon" });
  }, []);

  useEffect(() => {
    try {
      const savedEmail = localStorage.getItem(EMAIL_KEY);
      const savedPass = localStorage.getItem(PASS_KEY);
      const wantsRemember = localStorage.getItem(REMEMBER_KEY) === "1";
      const wantsKeep = localStorage.getItem(KEEP_KEY) === "1";
      if (savedEmail) setEmail(savedEmail);
      if (wantsRemember && savedPass) setPassword(savedPass);
      setRemember(wantsRemember);
      setKeep(wantsKeep);
    } catch {}
  }, []);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    try {
      localStorage.setItem(EMAIL_KEY, email);
      localStorage.setItem(KEEP_KEY, keep ? "1" : "0");
      localStorage.setItem(REMEMBER_KEY, remember ? "1" : "0");
      if (remember) localStorage.setItem(PASS_KEY, password);
      else localStorage.removeItem(PASS_KEY);
      if (keep) localStorage.setItem("huma-session-active", "1");
      else sessionStorage.setItem("huma-session-active", "1");
    } catch {}
    navigate({ to: "/dashboard" });
  };

  return (
    <AuthLayout
      title="Bienvenido"
      subtitle="Iniciá sesión en tu workspace HUMA."
      footer={<>¿No tenés cuenta? <Link to="/register" className="font-medium text-primary hover:underline">Registrate</Link></>}
      greeting={
        greeting ? (
          <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            {greeting.icon === "sun" && <Sun className="h-4 w-4" />}
            {greeting.icon === "moon" && <Moon className="h-4 w-4" />}
            {greeting.text}
          </p>
        ) : null
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email">Email corporativo</Label>
          <Input id="email" type="email" placeholder="vos@empresa.com" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Contraseña</Label>
            <Link to="/forgot-password" className="text-xs text-muted-foreground hover:text-foreground">¿La olvidaste?</Link>
          </div>
          <Input id="password" type="password" placeholder="••••••••" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>

        <div className="space-y-2 pt-1">
          <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
            <Checkbox checked={keep} onCheckedChange={(v) => setKeep(v === true)} />
            <span>Mantener sesión iniciada</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
            <Checkbox checked={remember} onCheckedChange={(v) => setRemember(v === true)} />
            <span>Recordar contraseña</span>
          </label>
        </div>

        <Button type="submit" className="w-full">Iniciar sesión</Button>
      </form>
    </AuthLayout>
  );
}
