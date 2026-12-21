/** DTO ma pathayeko (undefined nabhako) field matra, update ko lagi. */
export function definedEntries(obj: object): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) if (value !== undefined) out[key] = value;
  return out;
}