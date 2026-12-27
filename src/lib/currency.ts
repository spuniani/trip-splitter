/** Currencies with published European Central Bank rates that are handy for trips. */
export const CURRENCIES = {
  INR: { name: "Indian rupee", symbol: "₹", decimals: 2, locale: "en-IN" },
  THB: { name: "Thai baht", symbol: "฿", decimals: 2, locale: "en-US" },
  SGD: { name: "Singapore dollar", symbol: "S$", decimals: 2, locale: "en-US" },
  MYR: { name: "Malaysian ringgit", symbol: "RM ", decimals: 2, locale: "en-US" },
  IDR: { name: "Indonesian rupiah", symbol: "Rp ", decimals: 2, locale: "en-US" },
  JPY: { name: "Japanese yen", symbol: "¥", decimals: 0, locale: "en-US" },
  USD: { name: "US dollar", symbol: "$", decimals: 2, locale: "en-US" },
  EUR: { name: "Euro", symbol: "€", decimals: 2, locale: "en-US" },
  GBP: { name: "British pound", symbol: "£", decimals: 2, locale: "en-US" },
} as const;

export type Currency = keyof typeof CURRENCIES;
export const CURRENCY_CODES = Object.keys(CURRENCIES) as [Currency, ...Currency[]];
