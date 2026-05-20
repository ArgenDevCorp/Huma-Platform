import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  ArrowRight, BarChart3, CheckCircle2, ClipboardList,
  HeartPulse, Shield, Sparkles, Users,
} from "lucide-react";

export const Route = createFileRoute("/")({
  component: Landing,
  head: () => ({
    meta: [
      { title: "HUMA — Modern HR analytics & onboarding" },
      { name: "description", content: "Onboarding, HR analytics and workplace climate in one calm platform." },
    ],
  }),
});

function Nav() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6">
        <Link to="/" className="flex items-center gap-2">
          <div className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-primary-foreground font-bold">H</div>
          <span className="text-lg font-semibold tracking-tight">HUMA</span>
        </Link>
        <nav className="hidden items-center gap-8 text-sm text-muted-foreground md:flex">
          <a href="#features" className="hover:text-foreground">Features</a>
          <a href="#pricing" className="hover:text-foreground">Pricing</a>
          <a href="#testimonials" className="hover:text-foreground">Customers</a>
        </nav>
        <div className="flex items-center gap-2">
          <Link to="/login"><Button variant="ghost" size="sm">Sign in</Button></Link>
          <Link to="/register"><Button size="sm">Get started</Button></Link>
        </div>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute left-1/2 top-0 h-[480px] w-[900px] -translate-x-1/2 rounded-full bg-primary/10 blur-3xl" />
        <div className="absolute right-10 top-40 h-[260px] w-[260px] rounded-full bg-accent/40 blur-3xl" />
      </div>
      <div className="mx-auto max-w-7xl px-6 py-24 text-center">
        <Badge variant="secondary" className="mb-6 rounded-full px-3 py-1 text-xs font-medium">
          <Sparkles className="mr-1 h-3 w-3" /> The calm HR platform
        </Badge>
        <h1 className="mx-auto max-w-3xl text-5xl font-semibold tracking-tight text-foreground sm:text-6xl">
          HR analytics & onboarding, finally in one place.
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-muted-foreground">
          HUMA helps People teams onboard new hires, track workplace climate
          and turn HR data into decisions — without the spreadsheets.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link to="/register"><Button size="lg">Start free trial <ArrowRight className="ml-2 h-4 w-4" /></Button></Link>
          <Link to="/dashboard"><Button size="lg" variant="outline">View live demo</Button></Link>
        </div>
        <p className="mt-4 text-xs text-muted-foreground">Free 14-day trial · No credit card required</p>

        <div className="mx-auto mt-16 max-w-5xl">
          <MockDashboard />
        </div>
      </div>
    </section>
  );
}

function MockDashboard() {
  return (
    <Card className="overflow-hidden border-border/60 p-0 shadow-2xl shadow-primary/10">
      <div className="flex items-center gap-2 border-b border-border bg-muted/40 px-4 py-3">
        <div className="flex gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-destructive/60" />
          <span className="h-2.5 w-2.5 rounded-full bg-warning/70" />
          <span className="h-2.5 w-2.5 rounded-full bg-success/70" />
        </div>
        <div className="ml-3 text-xs text-muted-foreground">app.huma.io/dashboard</div>
      </div>
      <div className="grid grid-cols-12 gap-4 p-6">
        <div className="col-span-12 grid grid-cols-2 gap-4 md:col-span-8 md:grid-cols-3">
          {[
            { label: "Total hires", v: "142", d: "+12%" },
            { label: "Turnover", v: "8.4%", d: "-1.2%" },
            { label: "Satisfaction", v: "4.3 / 5", d: "+0.2" },
          ].map((k) => (
            <div key={k.label} className="rounded-lg border border-border bg-card p-4 text-left">
              <p className="text-xs text-muted-foreground">{k.label}</p>
              <p className="mt-2 text-2xl font-semibold">{k.v}</p>
              <p className="mt-1 text-xs text-success">{k.d}</p>
            </div>
          ))}
          <div className="col-span-2 rounded-lg border border-border bg-card p-4 md:col-span-3">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-medium">Hiring trend</p>
              <span className="text-xs text-muted-foreground">Last 12 months</span>
            </div>
            <div className="flex h-32 items-end gap-1.5">
              {[30, 45, 55, 40, 70, 60, 85, 75, 55, 65, 50, 35].map((h, i) => (
                <div key={i} className="flex-1 rounded-t bg-gradient-to-t from-primary/40 to-primary" style={{ height: `${h}%` }} />
              ))}
            </div>
          </div>
        </div>
        <div className="col-span-12 space-y-3 md:col-span-4">
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-sm font-medium">Onboarding</p>
            <p className="mt-1 text-xs text-muted-foreground">17 new hires this month</p>
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
              <div className="h-full w-[68%] rounded-full bg-primary" />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">68% checklists complete</p>
          </div>
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-sm font-medium">Climate by team</p>
            <div className="mt-3 space-y-2">
              {[["Design", 92], ["Engineering", 86], ["Sales", 71]].map(([n, v]) => (
                <div key={n as string} className="flex items-center gap-2 text-xs">
                  <span className="w-20 text-muted-foreground">{n}</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-chart-2" style={{ width: `${v}%` }} />
                  </div>
                  <span className="w-8 text-right">{v}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}

function Features() {
  const items = [
    { icon: Users, title: "Smart onboarding", desc: "Checklists, document uploads and welcome flows that scale with each hire." },
    { icon: BarChart3, title: "HR analytics", desc: "Hires, exits, turnover and retention — visualised, filterable, exportable." },
    { icon: HeartPulse, title: "Climate surveys", desc: "Pulse, quarterly and anonymous surveys with sentiment trends per team." },
    { icon: ClipboardList, title: "Employee 360", desc: "Profiles, departments, offices and lifecycle in a single source of truth." },
    { icon: Shield, title: "Privacy by design", desc: "Role-based access, anonymous responses and EU-hosted infrastructure." },
    { icon: CheckCircle2, title: "Ready in minutes", desc: "Import your team, pick a template, and run your first survey today." },
  ];
  return (
    <section id="features" className="border-t border-border bg-muted/30 py-24">
      <div className="mx-auto max-w-7xl px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Everything People teams need</h2>
          <p className="mt-4 text-muted-foreground">Replace 5 tools with one calm workspace built for HR.</p>
        </div>
        <div className="mt-14 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {items.map((f) => (
            <Card key={f.title} className="p-6">
              <div className="grid h-10 w-10 place-items-center rounded-lg bg-primary/10 text-primary">
                <f.icon className="h-5 w-5" />
              </div>
              <h3 className="mt-4 font-semibold">{f.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{f.desc}</p>
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
}

function Testimonials() {
  const items = [
    { q: "We cut onboarding admin by 60% in the first month. Our new hires love it.", a: "Marta C.", r: "Head of People, Northwind" },
    { q: "Finally an HR tool that doesn't feel like 2006. The analytics are gorgeous.", a: "James R.", r: "CHRO, Lumen Labs" },
    { q: "Pulse surveys are anonymous and managers actually act on the data.", a: "Aiko S.", r: "People Ops, Kasa" },
  ];
  return (
    <section id="testimonials" className="py-24">
      <div className="mx-auto max-w-7xl px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Loved by modern HR teams</h2>
        </div>
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {items.map((t) => (
            <Card key={t.a} className="p-6">
              <p className="text-sm leading-relaxed text-foreground">"{t.q}"</p>
              <div className="mt-6 flex items-center gap-3">
                <div className="grid h-9 w-9 place-items-center rounded-full bg-accent text-accent-foreground text-sm font-medium">
                  {t.a[0]}
                </div>
                <div>
                  <p className="text-sm font-medium">{t.a}</p>
                  <p className="text-xs text-muted-foreground">{t.r}</p>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
}

function Pricing() {
  const tiers = [
    { name: "Starter", price: "€0", desc: "For teams up to 15.", features: ["Onboarding checklists", "Basic analytics", "1 active survey"], cta: "Start free" },
    { name: "Growth", price: "€6", suffix: "/employee/mo", desc: "For scaling People teams.", features: ["Unlimited surveys", "Full analytics suite", "Custom departments", "Slack & email"], cta: "Start trial", featured: true },
    { name: "Enterprise", price: "Custom", desc: "Security, SSO and SLAs.", features: ["SSO & SCIM", "Audit logs", "Dedicated CSM"], cta: "Talk to sales" },
  ];
  return (
    <section id="pricing" className="border-t border-border bg-muted/30 py-24">
      <div className="mx-auto max-w-7xl px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Simple, fair pricing</h2>
          <p className="mt-4 text-muted-foreground">Pay only for active employees. Cancel anytime.</p>
        </div>
        <div className="mt-14 grid gap-6 md:grid-cols-3">
          {tiers.map((t) => (
            <Card key={t.name} className={`relative p-6 ${t.featured ? "border-primary shadow-lg shadow-primary/10" : ""}`}>
              {t.featured && <Badge className="absolute -top-3 left-6">Most popular</Badge>}
              <p className="text-sm font-medium text-muted-foreground">{t.name}</p>
              <p className="mt-3 text-4xl font-semibold">
                {t.price}<span className="text-base font-normal text-muted-foreground">{t.suffix ?? ""}</span>
              </p>
              <p className="mt-2 text-sm text-muted-foreground">{t.desc}</p>
              <ul className="mt-6 space-y-2 text-sm">
                {t.features.map((f) => (
                  <li key={f} className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-success" /> {f}
                  </li>
                ))}
              </ul>
              <Link to="/register" className="mt-6 block">
                <Button className="w-full" variant={t.featured ? "default" : "outline"}>{t.cta}</Button>
              </Link>
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
}

function CTA() {
  return (
    <section className="py-24">
      <div className="mx-auto max-w-4xl px-6">
        <Card className="overflow-hidden bg-gradient-to-br from-primary to-primary/70 p-12 text-center text-primary-foreground">
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Bring calm to your People work.</h2>
          <p className="mx-auto mt-3 max-w-xl text-primary-foreground/80">Start your free 14-day trial. Set up in under 10 minutes.</p>
          <div className="mt-8 flex justify-center gap-3">
            <Link to="/register"><Button size="lg" variant="secondary">Get started free</Button></Link>
          </div>
        </Card>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-border py-10">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-6 text-sm text-muted-foreground md:flex-row">
        <p>© 2026 HUMA Labs. All rights reserved.</p>
        <div className="flex gap-6">
          <a href="#" className="hover:text-foreground">Privacy</a>
          <a href="#" className="hover:text-foreground">Terms</a>
          <a href="#" className="hover:text-foreground">Security</a>
        </div>
      </div>
    </footer>
  );
}

function Landing() {
  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <main>
        <Hero />
        <Features />
        <Testimonials />
        <Pricing />
        <CTA />
      </main>
      <Footer />
    </div>
  );
}
