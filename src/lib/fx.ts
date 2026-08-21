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
  /** tipo de cambio de compra: 1 USD = rate <moneda local> */
  rates: Record<string, number>;
  source: string;
  updatedAt: string;
};

const MOCK: FxRates = {
  rates: { ARS: 1360, MXN: 18.1, COP: 3900, CLP: 930, UYU: 39.1, PEN: 3.68, USD: 1 },
  source: "Dólar compra (datos de demostración)",
  updatedAt: "2026-08-21",
};

/** Reemplazar el cuerpo por un fetch a la API de cotizaciones (dólar compra) cuando esté disponible. */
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
