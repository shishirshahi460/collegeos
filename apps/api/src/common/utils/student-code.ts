export const DEFAULT_STUDENT_CODE_PATTERN = '{PREFIX}-{YYYY}-{SEQ:4}';

const VALID_TOKEN = /\{(?:PREFIX|YYYY|BS|SEQ(?::[1-8])?)\}/g;
const SEQ_TOKEN = /\{SEQ(?::[1-8])?\}/g;

/**
 * Tokens: {PREFIX} college ko prefix, {YYYY} admission ko AD barsha, {BS} admission ko BS barsha,
 * {SEQ} ya {SEQ:n} (n = 1-8 digit) barsha anusar badhne number. Exactly one SEQ chahincha.
 */
export function patternProblem(pattern: string): string | null {
  if (pattern.length < 3 || pattern.length > 40) return 'The pattern must be 3-40 characters';
  if (!/^[A-Za-z0-9{}:_./-]+$/.test(pattern)) {
    return 'The pattern can only contain letters, numbers, - _ . / and tokens in braces';
  }
  if (/[{}]/.test(pattern.replace(VALID_TOKEN, ''))) {
    return 'Unknown token. Use {PREFIX}, {YYYY}, {BS}, and {SEQ} or {SEQ:n} (n from 1 to 8)';
  }
  const seqCount = (pattern.match(SEQ_TOKEN) ?? []).length;
  if (seqCount !== 1) return 'The pattern must contain exactly one {SEQ} or {SEQ:n}';
  return null;
}

export interface CodeContext {
  prefix: string;
  adYear: number;
  bsYear: number;
}

export function renderCode(pattern: string, ctx: CodeContext, seq: number): string {
  return pattern.replace(/\{(PREFIX|YYYY|BS|SEQ)(?::([1-8]))?\}/g, (_match, name: string, width?: string) => {
    if (name === 'PREFIX') return ctx.prefix;
    if (name === 'YYYY') return String(ctx.adYear);
    if (name === 'BS') return String(ctx.bsYear);
    return String(seq).padStart(width ? Number(width) : 4, '0');
  });
}

/** Counter ko naam: pattern ma SEQ ko thau ma '#'. Barsha/prefix badlepachhi counter naya suru huncha. */
export function counterKey(pattern: string, ctx: CodeContext): string {
  return pattern
    .replace(SEQ_TOKEN, '#')
    .replace(/\{(PREFIX|YYYY|BS)\}/g, (_match, name: string) =>
      name === 'PREFIX' ? ctx.prefix : name === 'YYYY' ? String(ctx.adYear) : String(ctx.bsYear),
    );
}