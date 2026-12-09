# B12 A02 · Contrato de credenciales de API

El piloto queda cerrado por defecto. Una credencial autentica únicamente con `private.recruiting_settings.enabled` y `api_enabled` habilitados para su empresa, en el mismo entorno de emisión. El Worker toma el entorno de su configuración. La API deriva el ID de empresa de la credencial autenticada.

## Credencial y autenticación

- Bearer `huma_<UUID>.<secreto>`, donde el secreto son 32 bytes aleatorios representados por 64 caracteres hexadecimales en minúsculas. El valor completo se devuelve una vez al emitir o rotar. En la tabla privada se conserva solo SHA-256 del texto UTF-8 del segmento secreto.
- El Worker valida forma canónica y longitud antes de procesar. Envía el UUID y el SHA-256 hexadecimal en minúsculas del segmento secreto a `public.recruiting_authenticate_api_credential(p_credential uuid, p_secret_sha256 text, p_environment text)`. Solo `service_role` puede ejecutar ese RPC. El hash tiene que permanecer del lado servidor, sin registrarlo.
- La respuesta es cero filas para clave desconocida, incorrecta, expirada, revocada, de otro entorno o de API deshabilitada. El Worker devuelve `401` con cuerpo uniforme. Una fila contiene `credential_id uuid, organization_id uuid, environment text, scopes text[], expires_at timestamptz`.
- El handler comprueba el scope exigido por la ruta y devuelve `403` si falta. También filtra el recurso por la empresa del principal y aplica las reglas específicas del recurso. Usar la identidad `credential_id` para límites de solicitudes autenticadas en A03. No incluir bearer, hash ni cuerpo sensible en trazas.
- Entornos `sandbox` y `live`. Scopes `jobs:read`, `applications:read`, `applications:write`, `applications:move`, `assessments:read`, `assessments:write`.

## Administración interna

| Firma                                                                                                                                                      | Resultado                                                                                                                            |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `private.recruiting_issue_api_credential(p_org uuid, p_environment text, p_label text, p_scopes private.recruiting_api_scope[], p_expires_at timestamptz)` | Una fila `credential_id uuid, token text`. Vencimiento futuro de hasta 365 días, etiqueta de 1 a 60 caracteres y scopes únicos.      |
| `private.recruiting_rotate_api_credential(p_org uuid, p_credential uuid, p_expires_at timestamptz)`                                                        | Una fila `credential_id uuid, token text`. Clona scopes y entorno, registra el vínculo y revoca la anterior en la misma transacción. |
| `private.recruiting_revoke_api_credential(p_org uuid, p_credential uuid)`                                                                                  | `void`. Revocación inmediata e idempotente, accesible con API deshabilitada.                                                         |

Las funciones de administración están en esquema privado y requieren sesión del administrador u owner vigente de esa empresa a través del guard general de roles. La etiqueta describe el propósito de la clave. No se expone listado ni emisión mediante UI o API pública en A02. A10 debe devolver únicamente metadatos permitidos. Mantener tanto bearer como hash fuera de exportaciones. Auditar actor, ID de clave y operación. La rotación invalida la clave anterior al confirmar la transacción.
