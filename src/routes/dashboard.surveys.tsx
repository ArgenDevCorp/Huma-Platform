import { createFileRoute } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { surveys } from "@/lib/sample-data";
import { Plus, ShieldCheck } from "lucide-react";

export const Route = createFileRoute("/dashboard/surveys")({ component: Surveys });

function Surveys() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Surveys</h1>
          <p className="text-sm text-muted-foreground">Pulse, quarterly and anonymous feedback in one place.</p>
        </div>
        <Button><Plus className="mr-2 h-4 w-4" /> New survey</Button>
      </div>

      <Tabs defaultValue="all">
        <TabsList>
          <TabsTrigger value="all">All</TabsTrigger>
          <TabsTrigger value="pulse">Pulse</TabsTrigger>
          <TabsTrigger value="quarterly">Quarterly</TabsTrigger>
          <TabsTrigger value="onboarding">Onboarding</TabsTrigger>
          <TabsTrigger value="anon">Anonymous</TabsTrigger>
        </TabsList>
        <TabsContent value="all" className="mt-4">
          <div className="grid gap-4 md:grid-cols-2">
            {surveys.map((s) => {
              const pct = Math.round((s.responses / s.total) * 100);
              return (
                <Card key={s.id} className="p-5">
                  <div className="flex items-start justify-between">
                    <div>
                      <Badge variant="secondary" className="mb-2">{s.type}</Badge>
                      <h3 className="font-semibold">{s.name}</h3>
                      <p className="mt-1 text-xs text-muted-foreground">{s.responses} of {s.total} responses</p>
                    </div>
                    <Badge className={s.status === "Live" ? "bg-success text-success-foreground" : ""} variant={s.status === "Live" ? "default" : "secondary"}>
                      {s.status}
                    </Badge>
                  </div>
                  <Progress value={pct} className="mt-4" />
                  <div className="mt-4 flex items-center justify-between">
                    {s.type === "Anonymous" ? (
                      <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        <ShieldCheck className="h-3 w-3 text-success" /> Identities encrypted
                      </span>
                    ) : <span className="text-xs text-muted-foreground">Completion {pct}%</span>}
                    <Button variant="ghost" size="sm">View results →</Button>
                  </div>
                </Card>
              );
            })}
          </div>
        </TabsContent>
        {["pulse", "quarterly", "onboarding", "anon"].map((t) => (
          <TabsContent key={t} value={t} className="mt-4">
            <Card className="p-8 text-center text-sm text-muted-foreground">Filtered view of {t} surveys.</Card>
          </TabsContent>
        ))}
      </Tabs>

      <Card className="p-5">
        <h3 className="font-semibold">Recent anonymous feedback</h3>
        <Table className="mt-3">
          <TableHeader>
            <TableRow>
              <TableHead>Theme</TableHead>
              <TableHead>Snippet</TableHead>
              <TableHead>Sentiment</TableHead>
              <TableHead>Received</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {[
              { t: "Wellbeing", s: "I'd love more flexibility on remote days.", n: "Neutral", d: "2h ago" },
              { t: "Growth", s: "Career path conversations have been really helpful.", n: "Positive", d: "1d ago" },
              { t: "Management", s: "1:1s sometimes get cancelled — would love more consistency.", n: "Negative", d: "2d ago" },
            ].map((r, i) => (
              <TableRow key={i}>
                <TableCell><Badge variant="secondary">{r.t}</Badge></TableCell>
                <TableCell className="max-w-md text-muted-foreground">"{r.s}"</TableCell>
                <TableCell>
                  <Badge className={
                    r.n === "Positive" ? "bg-success text-success-foreground" :
                    r.n === "Negative" ? "bg-destructive text-destructive-foreground" : ""
                  } variant={r.n === "Neutral" ? "secondary" : "default"}>{r.n}</Badge>
                </TableCell>
                <TableCell className="text-muted-foreground">{r.d}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
