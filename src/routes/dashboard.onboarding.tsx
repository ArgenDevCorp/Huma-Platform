import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { onboardingTasks, employees } from "@/lib/sample-data";
import { Upload, FileText, MessageSquareHeart, Send } from "lucide-react";

export const Route = createFileRoute("/dashboard/onboarding")({ component: Onboarding });

function Onboarding() {
  const [tasks, setTasks] = useState(onboardingTasks);
  const done = tasks.filter((t) => t.done).length;
  const pct = Math.round((done / tasks.length) * 100);
  const onboardingHires = employees.filter((e) => e.status === "Onboarding");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Onboarding</h1>
        <p className="text-sm text-muted-foreground">Welcome new hires and track their first 30 days.</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold">Checklist — Sofia Almeida</h3>
              <p className="text-xs text-muted-foreground">Started May 2, 2025 · HR Partner</p>
            </div>
            <Badge variant="secondary">{done}/{tasks.length} done</Badge>
          </div>
          <Progress value={pct} className="mt-4" />
          <ul className="mt-6 space-y-3">
            {tasks.map((t) => (
              <li key={t.id} className="flex items-center gap-3 rounded-lg border border-border p-3">
                <Checkbox
                  checked={t.done}
                  onCheckedChange={(v) =>
                    setTasks((ts) => ts.map((x) => x.id === t.id ? { ...x, done: !!v } : x))
                  }
                />
                <span className={`flex-1 text-sm ${t.done ? "text-muted-foreground line-through" : ""}`}>{t.title}</span>
              </li>
            ))}
          </ul>
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <div className="flex items-center gap-2">
              <Upload className="h-4 w-4 text-primary" />
              <h3 className="font-semibold">Documents</h3>
            </div>
            <div className="mt-4 grid place-items-center rounded-lg border-2 border-dashed border-border p-6 text-center">
              <FileText className="h-6 w-6 text-muted-foreground" />
              <p className="mt-2 text-sm font-medium">Drop files or click to upload</p>
              <p className="text-xs text-muted-foreground">PDF, PNG up to 10MB</p>
              <Input type="file" className="mt-3 max-w-xs" />
            </div>
            <ul className="mt-4 space-y-2 text-sm">
              {["Offer-letter.pdf", "Tax-form.pdf", "ID-scan.png"].map((f) => (
                <li key={f} className="flex items-center justify-between rounded-md bg-muted/40 px-3 py-2">
                  <span className="flex items-center gap-2"><FileText className="h-3.5 w-3.5 text-muted-foreground" /> {f}</span>
                  <Badge variant="secondary">Uploaded</Badge>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="p-5">
            <div className="flex items-center gap-2">
              <MessageSquareHeart className="h-4 w-4 text-primary" />
              <h3 className="font-semibold">Welcome message</h3>
            </div>
            <Textarea className="mt-3" rows={4} defaultValue="Welcome to the team, Sofia! We're so glad to have you. Your buddy this week is Lucas — he'll reach out today." />
            <Button className="mt-3 w-full"><Send className="mr-2 h-4 w-4" /> Send to new hire</Button>
          </Card>
        </div>
      </div>

      <Card className="p-5">
        <h3 className="font-semibold">New hires in progress</h3>
        <div className="mt-4 divide-y divide-border">
          {onboardingHires.map((h) => (
            <div key={h.id} className="flex items-center gap-4 py-3">
              <div className="grid h-10 w-10 place-items-center rounded-full bg-accent text-accent-foreground text-sm font-medium">
                {h.name.split(" ").map((n) => n[0]).join("")}
              </div>
              <div className="flex-1">
                <p className="text-sm font-medium">{h.name}</p>
                <p className="text-xs text-muted-foreground">{h.role} · {h.office}</p>
              </div>
              <div className="w-40">
                <Progress value={h.id === "E-1044" ? 43 : 18} />
              </div>
              <Badge variant="secondary">Day {h.id === "E-1044" ? 18 : 5}</Badge>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
