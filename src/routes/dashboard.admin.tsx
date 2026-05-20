import { createFileRoute } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { departments, employees, surveys } from "@/lib/sample-data";
import { Plus, Search, MoreHorizontal } from "lucide-react";

export const Route = createFileRoute("/dashboard/admin")({ component: Admin });

function Admin() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
        <p className="text-sm text-muted-foreground">Manage your workspace: people, departments and surveys.</p>
      </div>

      <Tabs defaultValue="employees">
        <TabsList>
          <TabsTrigger value="employees">Employees</TabsTrigger>
          <TabsTrigger value="departments">Departments</TabsTrigger>
          <TabsTrigger value="surveys">Surveys</TabsTrigger>
        </TabsList>

        <TabsContent value="employees" className="mt-4">
          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative max-w-sm flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input placeholder="Search employees" className="pl-9" />
              </div>
              <Button><Plus className="mr-2 h-4 w-4" /> Add employee</Button>
            </div>
            <Table className="mt-4">
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Department</TableHead>
                  <TableHead>Office</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Joined</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {employees.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <div className="grid h-8 w-8 place-items-center rounded-full bg-accent text-accent-foreground text-xs font-medium">
                          {e.name.split(" ").map((n) => n[0]).join("")}
                        </div>
                        <div>
                          <p className="text-sm font-medium">{e.name}</p>
                          <p className="text-xs text-muted-foreground">{e.id}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">{e.role}</TableCell>
                    <TableCell className="text-sm">{e.dept}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{e.office}, {e.country}</TableCell>
                    <TableCell>
                      <Badge variant={e.status === "Active" ? "secondary" : "default"} className={e.status === "Onboarding" ? "bg-primary text-primary-foreground" : ""}>
                        {e.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">{e.joined}</TableCell>
                    <TableCell><Button variant="ghost" size="icon"><MoreHorizontal className="h-4 w-4" /></Button></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        <TabsContent value="departments" className="mt-4">
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Departments</h3>
              <Button><Plus className="mr-2 h-4 w-4" /> New department</Button>
            </div>
            <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {departments.map((d) => (
                <Card key={d.name} className="p-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-medium">{d.name}</p>
                      <p className="text-xs text-muted-foreground">Lead: {d.lead}</p>
                    </div>
                    <Badge variant="secondary">{d.headcount}</Badge>
                  </div>
                </Card>
              ))}
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="surveys" className="mt-4">
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Survey management</h3>
              <Button><Plus className="mr-2 h-4 w-4" /> New survey</Button>
            </div>
            <Table className="mt-4">
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Responses</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {surveys.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-medium">{s.name}</TableCell>
                    <TableCell><Badge variant="secondary">{s.type}</Badge></TableCell>
                    <TableCell className="text-sm">{s.responses} / {s.total}</TableCell>
                    <TableCell><Badge variant={s.status === "Live" ? "default" : "secondary"}>{s.status}</Badge></TableCell>
                    <TableCell><Button variant="ghost" size="sm">Edit</Button></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
