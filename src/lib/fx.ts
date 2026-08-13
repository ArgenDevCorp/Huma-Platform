// Cotizaciones para mostrar precios en moneda local.
// Hoy usa datos mock; la firma es asíncrona para conectar luego una API real
// (tipo de cambio de VENTA, que es el que paga el cliente).

export type Country = {
  code: string;
  name: string;
  flag: string;
  currency: string;
  symbol: string;
};

export const COUNTRIES: Country[] = [
  { code: "AR", name: "Argentina", flag: "🇦🇷", currency: "ARS", symbol: "$" },
  { code: "MX", name: "México",    flag: "🇲🇽", currency: "MXN", symbol: "$" },
  { code: "CO", name: "Colombia",  flag: "🇨🇴", currency: "COP", symbol: "$" },
  { code: "CL", name: "Chile",     flag: "🇨🇱", currency: "CLP", symbol: "$" },
  { code: "UY", name: "Uruguay",   flag: "🇺🇾", currency: "UYU", symbol: "$" },
  { code: "PE", name: "Perú",      flag: "🇵🇪", currency: "PEN", symbol: "S/" },
  { code: "EC", name: "Ecuador",   flag: "🇪🇨", currency: "USD", symbol: "$" },
];

export type FxRates = {
  /** tipo de cambio de venta: 1 USD = rate <moneda local> */
  rates: Record<string, number>;
  source: string;
  updatedAt: string;
};

const MOCK: FxRates = {
  rates: { ARS: 1385, MXN: 18.4, COP: 3950, CLP: 945, UYU: 39.6, PEN: 3.72, USD: 1 },
  source: "Cotización de venta (datos de demostración)",
  updatedAt: "2026-08-13",
};

/** Reemplazar el cuerpo por un fetch a la API de cotizaciones cuando esté disponible. */
export async function getExchangeRates(): Promise<FxRates> {
  return MOCK;
}

export function formatLocal(amountUsd: number, country: Country, rates: FxRates) {
  const rate = rates.rates[country.currency] ?? 1;
  const value = amountUsd * rate;
  const decimals = value >= 1000 ? 0 : 2;
  return `${country.symbol} ${value.toLocaleString("es-AR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })} ${country.currency}`;
}
