import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { AuthLayout } from "@/components/auth-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useEffect, useState, type FormEvent } from "react";
import { Sun, Moon, ShieldCheck } from "lucide-react";
import * as OTPAuth from "otpauth";
import QRCode from "qrcode";
import { toast } from "sonner";

export const Route = createFileRoute("/login")({ component: Login });

const EMAIL_KEY = "huma-saved-email";
const SECRETS_KEY = "huma-totp-secrets";

type Secrets = Record<string, string>;

function readSecrets(): Secrets {
  try {
    return JSON.parse(localStorage.getItem(SECRETS_KEY) ?? "{}") as Secrets;
  } catch {
    return {};
  }
}

function saveSecret(email: string, secret: string) {
  try {
    const all = readSecrets();
    all[email.toLowerCase()] = secret;
    localStorage.setItem(SECRETS_KEY, JSON.stringify(all));
  } catch {}
}

function buildTotp(email: string, secret: string) {
  return new OTPAuth.TOTP({
    issuer: "HUMA",
    label: email,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secret),
  });
}

function Login() {
  const navigate = useNavigate();
  const [step, setStep] = useState<"email" | "enroll" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [secret, setSecret] = useState("");
  const [qr, setQr] = useState("");
  const [greeting, setGreeting] = useState<{ text: string; icon: "sun" | "moon" | null } | null>(null);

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

  const onEmail = async (e: FormEvent) => {
    e.preventDefault();
    const key = email.trim().toLowerCase();
    if (!key) return;
    try {
      localStorage.setItem(EMAIL_KEY, key);
    } catch {}
    const existing = readSecrets()[key];
    if (existing) {
      setSecret(existing);
      setStep("code");
      return;
    }
    const fresh = new OTPAuth.Secret({ size: 20 }).base32;
    setSecret(fresh);
    const uri = buildTotp(key, fresh).toString();
    try {
      setQr(await QRCode.toDataURL(uri, { margin: 1, width: 220 }));
    } catch {}
    setStep("enroll");
  };

  const onCode = (e: FormEvent) => {
    e.preventDefault();
    const key = email.trim().toLowerCase();
    const totp = buildTotp(key, secret);
    const delta = totp.validate({ token: code.replace(/\s/g, ""), window: 1 });
    if (delta === null) {
      toast.error("El código no es válido. Probá con el código actual de tu app.");
      return;
    }
    saveSecret(key, secret);
    try {
      localStorage.setItem("huma-session-active", "1");
    } catch {}
    toast.success("Autenticación verificada");
    navigate({ to: "/dashboard" });
  };

  return (
    <AuthLayout
      title="Bienvenido"
      subtitle={
        step === "email"
          ? "Ingresá con tu email corporativo y tu código de autenticación."
          : step === "enroll"
            ? "Escaneá el código QR con Google Authenticator para tu primer acceso."
            : "Ingresá el código de 6 dígitos de tu app de autenticación."
      }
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
      {step === "email" && (
        <form onSubmit={onEmail} className="space-y-4">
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
          <Button type="submit" className="w-full">Iniciar sesión</Button>
        </form>
      )}

      {step === "enroll" && (
        <div className="space-y-4">
          <div className="flex flex-col items-center gap-3 rounded-xl border bg-card p-5">
            {qr && <img src={qr} alt="Código QR de autenticación" className="h-[200px] w-[200px]" />}
            <p className="text-center text-xs text-muted-foreground">
              ¿No podés escanear? Cargá esta clave manualmente:
            </p>
            <code className="break-all rounded bg-muted px-2 py-1 text-center text-xs font-medium">{secret}</code>
          </div>
          <Button className="w-full" onClick={() => setStep("code")}>
            <ShieldCheck className="mr-2 h-4 w-4" /> Ya lo agregué, continuar
          </Button>
        </div>
      )}

      {step === "code" && (
        <form onSubmit={onCode} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="code">Autenticación</Label>
            <Input
              id="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="000000"
              maxLength={6}
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="text-center text-lg tracking-[0.5em]"
            />
          </div>
          <Button type="submit" className="w-full">Acceder a HUMA</Button>
          <button
            type="button"
            onClick={() => { setCode(""); setStep("email"); }}
            className="w-full text-center text-xs text-muted-foreground hover:text-foreground"
          >
            Usar otro email
          </button>
        </form>
      )}
    </AuthLayout>
  );
}
