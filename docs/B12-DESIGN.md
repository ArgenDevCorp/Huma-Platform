# B12 · Contrato de implementación

## F1 · Piloto interno

El módulo `recruiting` amplía la matriz existente con `none`, `view` y `edit`. La asignación por vacante limita las filas accesibles. Se verifica tanto en el servidor como en RLS y RPC. Habilitación por organización apagada por defecto.

La vacante usa `draft`, `open`, `paused`, `closed`, `archived`. Las etapas tienen un UUID estable, un orden y un tipo `applied`, `screening`, `interview`, `offer`, `hired` o `rejected`. La publicación pública se implementa en F2 y tiene estado propio. Cupos enteros positivos. Una postulación referencia candidato y vacante dentro de la misma organización y solo puede usar etapas de esa vacante. Cada mutación de estado verifica `expectedVersion` y devuelve el estado confirmado o un conflicto. La transición y su evento se escriben en la misma transacción.

El alta usa un solo comando de ATS, que mantiene los permisos originales de Personas. Bloquea primero vacante y luego postulación. El último cupo confirmado cierra la vacante. Un reintento devuelve el mismo empleado. El correo de preboarding es una operación separada y recuperable. CV privado, PDF de hasta 10 MiB y descarga solo en estado `clean`. Transferir al legajo exige aceptación en preboarding. Las evaluaciones de pares se habilitan tras enviar la propia y según permiso.

Eventos iniciales `application.created`, `application.stage_changed`, `hire.confirmed`. Solo identificadores opacos, fecha y versión del esquema. Errores iniciales `forbidden`, `not_found`, `invalid`, `conflict`, `capacity_reached`, `file_not_ready`. El detalle restringido se presenta como no disponible.

## Ruta de integración

Integrar solo en `feat/b12-ats`. Usar datos sintéticos y stack local. Los cambios de permisos, esquema y comandos esperan la revisión de su contrato. Los adaptadores de terceros siguen el simulador hasta contar con un contrato y un sandbox autorizado.

## Referencias y primeras asignaciones

- [Base técnica y verificación operativa](./B12-BASELINE.md)
- [Matriz y recorridos F1](./B12-UX-F1.md)
- [Contrato preliminar de evaluaciones](./B12-PDA-CONTRACT.md)

N01 reserva 20270122000000 para el enum y 20270122000001 para permisos.
N02 define DTOs camelCase, versiones positivas y cursor compuesto fecha/ID.
El estado de postulación es active, rejected o hired, separado del tipo de etapa.
El alta exige permisos de Personas. Autorizar por separado la emisión y el envío
de preboarding, con estado recuperable ante falta de email o fallo del transporte.
