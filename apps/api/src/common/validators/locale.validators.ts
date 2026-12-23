import { registerDecorator, type ValidationOptions } from 'class-validator';

export function isValidTimezone(value: unknown): boolean {
  if (typeof value !== 'string' || value.length === 0) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

let currencyCodes: Set<string> | null = null;

export function isKnownCurrency(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  if (!currencyCodes) {
    const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
    currencyCodes = new Set(intl.supportedValuesOf?.('currency') ?? ['NPR', 'INR', 'USD', 'EUR', 'GBP']);
  }
  return currencyCodes.has(value);
}

export function IsTimezone(options?: ValidationOptions): PropertyDecorator {
  return (target: object, propertyName: string | symbol) => {
    registerDecorator({
      name: 'isTimezone',
      target: target.constructor,
      propertyName: String(propertyName),
      options: { message: 'timezone must be a valid IANA timezone, for example Asia/Kathmandu', ...options },
      validator: { validate: isValidTimezone },
    });
  };
}

export function IsCurrencyCode(options?: ValidationOptions): PropertyDecorator {
  return (target: object, propertyName: string | symbol) => {
    registerDecorator({
      name: 'isCurrencyCode',
      target: target.constructor,
      propertyName: String(propertyName),
      options: { message: 'currency must be a real ISO 4217 code, for example NPR', ...options },
      validator: { validate: isKnownCurrency },
    });
  };
}