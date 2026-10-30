import { onboardingPhases, type OnbPhase, type OnbStep, type Next7Task } from '@/lib/sample-data';

export function validIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
export function validTask(task: { title: string; area: string; due: string }) {
  return Boolean(task.title.trim() && task.area.trim() && validIsoDate(task.due));
}
export function checklistFor(joined: string): OnbPhase[] {
  const offsets: Record<number, number> = { 101: -3, 102: -2, 103: -1, 104: -1, 201: 0, 202: 0, 203: 0, 301: 4, 302: 7, 401: 30, 402: 60 };
  return onboardingPhases.map(phase => ({ ...phase, steps: phase.steps.map(step => {
    const d = new Date(`${joined}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + (offsets[step.id] ?? 0));
    // Cada colaborador arranca su propio checklist sin tareas completadas.
    return { ...step, area: step.owner, due: d.toISOString().slice(0, 10), done: false };
  }) }));
}
export function checklistStats(phases: OnbPhase[]) {
  const steps = phases.flatMap(p => p.steps);
  const done = steps.filter(s => s.done).length;
  return { done, total: steps.length, progress: steps.length ? Math.round(done / steps.length * 100) : 0, next: steps.find(s => !s.done) };
}
export function checklistPending(phases: OnbPhase[], person: string, today: string): (Next7Task & { due: string; days: number })[] {
  return phases.flatMap(p => p.steps).filter(s => validIsoDate(s.due)).map((s: OnbStep) => {
    const days = Math.round((Date.parse(s.due) - Date.parse(today)) / 86400000);
    return { id: s.id, title: s.title, person, owner: s.owner, when: days <= 0 ? `${days < 0 ? s.due.split('-').reverse().join('/') + ' · ' : ''}Hoy` : days === 1 ? 'Mañana' : s.due.split('-').reverse().join('/'), bucket: (days <= 0 ? 'today' : days === 1 ? 'tomorrow' : 'week') as Next7Task['bucket'], status: 'Pendiente' as const, days, due: s.due };
  }).filter(s => s.days <= 7).sort((a,b) => a.due.localeCompare(b.due));
}