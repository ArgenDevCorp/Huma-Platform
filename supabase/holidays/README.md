# Catálogo de feriados

Fuente de verdad del catálogo global `public.holidays` (B17, `docs/plan/B17-feriados-convenios.md`,
decisiones 1 a 3; esquema en `docs/B17-DESIGN.md` §4). Un archivo por país: `AR.json`.

## Qué hay en `AR.json`

- **2026**: fechas de la Ley 27.399 en `confirmed`. Los puentes (Res. JGM 164/2025) y la visita
  del papa (DNU 1103/2026, con sus fechas por provincia) quedan en `provisional` hasta que alguien
  los verifique en el Boletín Oficial.
- **2027 y 2028**: generados por reglas (`argentinaRuleHolidays`), todo `provisional`. 2028 existe
  porque la ventana del período 2027 llega al 30/4/2028.
- `checkIgnore`: diferencia conocida con ArgentinaDatos (Jueves Santo, feriados de subdivisión),
  con el motivo.

## Proceso anual

1. El workflow `holidays-watch.yml` corre los lunes de septiembre a marzo (y a demanda) y abre o
   actualiza un issue con la etiqueta `holidays` si ArgentinaDatos difiere del JSON, o si falta
   el año siguiente. No escribe nada.
2. Verificá cada fecha en las fuentes oficiales:
   - Boletín Oficial: <https://www.boletinoficial.gob.ar/>
   - Normativa nacional: <https://www.argentina.gob.ar/normativa>
   - Página de feriados: <https://www.argentina.gob.ar/jefatura/feriados-nacionales>
   - Boletines provinciales, para feriados de subdivisión (solo con norma oficial).
3. Editá el JSON. Para pasar una fecha a confirmada: `status: "confirmed"`, `source` (`law`,
   `decree`, `resolution`, `provincial_law`) y `sourceRef` con la norma (por ejemplo
   `"DNU 1103/2026"`). Para sumar el año siguiente por reglas, copiá la salida de
   `argentinaRuleHolidays(año)` como `provisional`.
4. Generá **una migración nueva** (nunca edites una ya aplicada):

   ```bash
   bun run holidays:sql -- --country AR --years 2027
   ```

   Sin `--out`, el nombre es `<ts>_holidays_ar_<años>.sql` con el mayor entre la hora UTC y la
   última migración del repo más un segundo. La migración sincroniza ese país y esos años:
   actualiza por clave y borra las claves que ya no estén en el JSON.

5. `bunx vitest run scripts/holidays.test.ts` y abrí el PR. Al mergear, staging aplica la
   migración; producción con el deploy manual.

Mientras tanto, cada empresa puede cargar el día como propio en Ajustes → Feriados.
