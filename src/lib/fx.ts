// Exchange rates to show prices in local currency.
import { translate } from "@/lib/i18n";
import { numberLocale } from "@/lib/pricing";
// Uses mock data for now; the signature is async so a real API can be plugged in later
// (SELL exchange rate, which is what the customer pays).

export type Country = {
  code: string;
  /** Translated country name. */
  readonly name: string;
  flag: string;
  currency: string;
  symbol: string;
};

export const COUNTRIES: Country[] = [
  {
    code: "AR",
    get name() {
      return translate("pricing.fx.countries.AR");
    },
    flag: "🇦🇷",
    currency: "ARS",
    symbol: "$",
  },
  {
    code: "MX",
    get name() {
      return translate("pricing.fx.countries.MX");
    },
    flag: "🇲🇽",
    currency: "MXN",
    symbol: "$",
  },
  {
    code: "CO",
    get name() {
      return translate("pricing.fx.countries.CO");
    },
    flag: "🇨🇴",
    currency: "COP",
    symbol: "$",
  },
  {
    code: "CL",
    get name() {
      return translate("pricing.fx.countries.CL");
    },
    flag: "🇨🇱",
    currency: "CLP",
    symbol: "$",
  },
  {
    code: "UY",
    get name() {
      return translate("pricing.fx.countries.UY");
    },
    flag: "🇺🇾",
    currency: "UYU",
    symbol: "$",
  },
  {
    code: "PE",
    get name() {
      return translate("pricing.fx.countries.PE");
    },
    flag: "🇵🇪",
    currency: "PEN",
    symbol: "S/",
  },
  {
    code: "EC",
    get name() {
      return translate("pricing.fx.countries.EC");
    },
    flag: "🇪🇨",
    currency: "USD",
    symbol: "$",
  },
];

export type FxRates = {
  /** buy exchange rate: 1 USD = rate <local currency> */
  rates: Record<string, number>;
  readonly source: string;
  updatedAt: string;
};

const MOCK: FxRates = {
  rates: { ARS: 1360, MXN: 18.1, COP: 3900, CLP: 930, UYU: 39.1, PEN: 3.68, USD: 1 },
  get source() {
    return translate("pricing.fx.source");
  },
  updatedAt: "2026-08-21",
};

/** Replace the body with a fetch to the exchange-rate API (dollar buy rate) when available. */
export async function getExchangeRates(): Promise<FxRates> {
  return MOCK;
}

export function formatLocal(amountUsd: number, country: Country, rates: FxRates) {
  const rate = rates.rates[country.currency] ?? 1;
  const value = amountUsd * rate;
  const decimals = value >= 1000 ? 0 : 2;
  return `${country.symbol} ${value.toLocaleString(numberLocale(), {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })} ${country.currency}`;
}
