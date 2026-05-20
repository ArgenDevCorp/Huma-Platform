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
        <h1 className="text-2xl font-semibold tracking-tight">Administración</h1>
        <p className="text-sm text-muted-foreground">Gestioná tu workspace: personas, áreas y encuestas.</p>
      </div>

      <Tabs defaultValue="employees">
        <TabsList>
          <TabsTrigger value="employees">Empleados</TabsTrigger>
          <TabsTrigger value="departments">Áreas</TabsTrigger>
          <TabsTrigger value="surveys">Encuestas</TabsTrigger>
        </TabsList>

        <TabsContent value="employees" className="mt-4">
          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative max-w-sm flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input placeholder="Buscar empleados" className="pl-9" />
              </div>
              <Button><Plus className="mr-2 h-4 w-4" /> Agregar empleado</Button>
            </div>
            <Table className="mt-4">
              <TableHeader>
                <TableRow>
                  <TableHead>Nombre</TableHead>
                  <TableHead>Rol</TableHead>
                  <TableHead>Área</TableHead>
                  <TableHead>Oficina</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Ingresó</TableHead>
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
                      <Badge variant={e.status === "Activo" ? "secondary" : "default"} className={e.status === "Onboarding" ? "bg-primary text-primary-foreground" : ""}>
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
              <h3 className="font-semibold">Áreas</h3>
              <Button><Plus className="mr-2 h-4 w-4" /> Nueva área</Button>
            </div>
            <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {departments.map((d) => (
                <Card key={d.name} className="p-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-medium">{d.name}</p>
                      <p className="text-xs text-muted-foreground">Líder: {d.lead}</p>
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
              <h3 className="font-semibold">Gestión de encuestas</h3>
              <Button><Plus className="mr-2 h-4 w-4" /> Nueva encuesta</Button>
            </div>
            <Table className="mt-4">
              <TableHeader>
                <TableRow>
                  <TableHead>Nombre</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Respuestas</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {surveys.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-medium">{s.name}</TableCell>
                    <TableCell><Badge variant="secondary">{s.type}</Badge></TableCell>
                    <TableCell className="text-sm">{s.responses} / {s.total}</TableCell>
                    <TableCell><Badge variant={s.status === "Activa" ? "default" : "secondary"}>{s.status}</Badge></TableCell>
                    <TableCell><Button variant="ghost" size="sm">Editar</Button></TableCell>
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
