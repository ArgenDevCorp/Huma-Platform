// Consent texts. Any change to `preboarding.text` must bump PREBOARDING_CONSENT_VERSION
// (src/lib/preboarding/consent.ts): the stored hash proves which text was accepted.
// Draft: must be reviewed by counsel before launch.
export default {
  preboarding: {
    text: "Autorizo a {orgName} a tratar los datos personales y la documentación que cargo en este formulario con la finalidad de gestionar mi incorporación y mi relación laboral. Los datos se guardan en HUMA, la plataforma que usa la empresa, y no se ceden a terceros salvo obligación legal. Completar el formulario es voluntario; si no lo hago, la empresa me pedirá los datos por otro medio. Puedo ejercer mis derechos de acceso, rectificación, actualización y supresión ante la empresa (Ley 25.326). La Agencia de Acceso a la Información Pública, órgano de control de la Ley 25.326, atiende las denuncias y reclamos relacionados con el incumplimiento de las normas sobre protección de datos personales.",
    checkbox: "Leí y acepto el tratamiento de mis datos personales",
  },
};
