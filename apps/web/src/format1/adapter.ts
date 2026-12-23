/** Loss-preserving local Fujimod SD Recipe Format 1 adapter. */
export const MAX_FILE_BYTES = 4096;
export const AUTO_ISO_KEYS = ['base', 'maximum', 'min_shutter_denominator'] as const;
const REQUIRED = [
  'protected',
  'v',
  'name',
  'author',
  'source_url',
  'source_attribution',
  'film_simulation',
  'dynamic_range',
  'highlight',
  'shadow',
  'sharpness',
  'high_iso_nr',
  'iso',
  'auto_iso1',
] as const;
export class Format1Error extends Error {}
export class JsonNumber {
  constructor(readonly raw: string) {
    if (!/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(raw))
      throw new Format1Error('Invalid JSON number');
    Object.freeze(this);
  }
  positiveInteger() {
    return /^[1-9]\d*$/.test(this.raw);
  }
}
export type JsonValue = null | boolean | string | JsonNumber | JsonValue[] | JsonObject;
export type JsonObject = { [key: string]: JsonValue };
class Parser {
  private i = 0;
  constructor(private s: string) {}
  parse(): JsonValue {
    const v = this.value();
    this.ws();
    if (this.i !== this.s.length) this.fail('Trailing content');
    return v;
  }
  private fail(m: string): never {
    throw new Format1Error(m + ' at character ' + this.i);
  }
  private ws() {
    while (/[\t\n\r ]/.test(this.s[this.i] || 'x')) this.i++;
  }
  private value(): JsonValue {
    this.ws();
    const c = this.s[this.i];
    if (c === '"') return this.string();
    if (c === '{') return this.object();
    if (c === '[') return this.array();
    for (const [word, v] of [
      ['true', true],
      ['false', false],
      ['null', null],
    ] as const)
      if (this.s.slice(this.i, this.i + word.length) === word) {
        this.i += word.length;
        return v;
      }
    if (c === '-' || (c !== undefined && c >= '0' && c <= '9')) return this.number();
    return this.fail('Expected JSON value');
  }
  private string(): string {
    const start = this.i++;
    while (this.i < this.s.length) {
      const n = this.s.charCodeAt(this.i);
      if (n === 34) {
        this.i++;
        try {
          return JSON.parse(this.s.slice(start, this.i)) as string;
        } catch {
          return this.fail('Invalid string');
        }
      }
      if (n < 32) this.fail('Control character');
      if (n === 92) this.i++;
      this.i++;
    }
    return this.fail('Unterminated string');
  }
  private number(): JsonNumber {
    const m = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(this.s.slice(this.i));
    if (!m) return this.fail('Invalid number');
    this.i += m[0].length;
    if (this.s[this.i] && !/[\s,}\]]/.test(this.s[this.i]!)) this.fail('Invalid number suffix');
    return new JsonNumber(m[0]);
  }
  private array(): JsonValue[] {
    this.i++;
    this.ws();
    const a: JsonValue[] = [];
    if (this.s[this.i] === ']') {
      this.i++;
      return a;
    }
    while (true) {
      a.push(this.value());
      this.ws();
      const c = this.s[this.i++];
      if (c === ']') return a;
      if (c !== ',') this.fail('Expected comma or ]');
    }
  }
  private object(): JsonObject {
    this.i++;
    this.ws();
    const o: JsonObject = Object.create(null) as JsonObject;
    if (this.s[this.i] === '}') {
      this.i++;
      return o;
    }
    while (true) {
      this.ws();
      if (this.s[this.i] !== '"') this.fail('Expected object key');
      const k = this.string();
      if (Object.hasOwn(o, k)) this.fail('Duplicate key: ' + k);
      this.ws();
      if (this.s[this.i++] !== ':') this.fail('Expected colon');
      o[k] = this.value();
      this.ws();
      const c = this.s[this.i++];
      if (c === '}') return o;
      if (c !== ',') this.fail('Expected comma or }');
    }
  }
}
const isObject = (v: JsonValue | undefined): v is JsonObject =>
  !!v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof JsonNumber);
export function parseFormat1(source: string): JsonValue {
  if (new TextEncoder().encode(source).byteLength > MAX_FILE_BYTES)
    throw new Format1Error('File exceeds 4096 bytes');
  return new Parser(source).parse();
}
export function validateFormat1(v: JsonValue): string[] {
  if (!isObject(v)) return ['Top-level JSON value must be an object'];
  const e: string[] = [];
  for (const k of REQUIRED) if (!Object.hasOwn(v, k)) e.push('Missing field: ' + k);
  if (v.v !== undefined && (!(v.v instanceof JsonNumber) || v.v.raw !== '1'))
    e.push('v must be integer 1');
  for (const k of [
    'name',
    'author',
    'source_url',
    'source_attribution',
    'film_simulation',
    'dynamic_range',
  ])
    if (v[k] !== undefined && typeof v[k] !== 'string') e.push(k + ' must be a string');
  for (const k of ['highlight', 'shadow'])
    if (v[k] !== undefined && !(v[k] instanceof JsonNumber)) e.push(k + ' must be numeric');
  for (const k of ['sharpness', 'high_iso_nr', 'iso'])
    if (
      v[k] !== undefined &&
      (!(v[k] instanceof JsonNumber) || !/^-?(?:0|[1-9]\d*)$/.test(v[k].raw))
    )
      e.push(k + ' must be an integer');
  if (v.auto_iso1 !== undefined) {
    if (!isObject(v.auto_iso1)) e.push('auto_iso1 must be an object');
    else
      for (const k of AUTO_ISO_KEYS) {
        const n = v.auto_iso1[k];
        if (!(n instanceof JsonNumber) || !n.positiveInteger())
          e.push('auto_iso1.' + k + ' must be a positive integer');
      }
  }
  if (v.stock_choices !== undefined && !isObject(v.stock_choices))
    e.push('stock_choices must be an object');
  if (v.overrides !== undefined && !isObject(v.overrides)) e.push('overrides must be an object');
  return e;
}
export function stringifyFormat1(v: JsonValue): string {
  const encode = (x: JsonValue): string =>
    x === null
      ? 'null'
      : typeof x === 'boolean'
        ? x
          ? 'true'
          : 'false'
        : typeof x === 'string'
          ? JSON.stringify(x)
          : x instanceof JsonNumber
            ? x.raw
            : Array.isArray(x)
              ? '[' + x.map(encode).join(', ') + ']'
              : '{' +
                Object.entries(x)
                  .map(([k, y]) => JSON.stringify(k) + ': ' + encode(y))
                  .join(', ') +
                '}';
  return encode(v) + '\n';
}
export function editAutoIso(
  v: JsonValue,
  key: (typeof AUTO_ISO_KEYS)[number],
  raw: string,
): JsonValue {
  if (!isObject(v) || !isObject(v.auto_iso1)) throw new Format1Error('auto_iso1 is unavailable');
  if (!/^[1-9]\d*$/.test(raw)) throw new Format1Error('Value must be a positive integer');
  const autoIso = v.auto_iso1;
  const next: JsonObject = { ...v, auto_iso1: { ...autoIso, [key]: new JsonNumber(raw) } };
  for (const field of Object.keys(v)) {
    if (field !== 'auto_iso1' && next[field] !== v[field]) {
      throw new Format1Error('Editing Auto ISO changed unrelated field: ' + field);
    }
  }
  if (next.auto_iso1 === autoIso) {
    throw new Format1Error('Editing Auto ISO did not replace auto_iso1');
  }
  return next;
}
export function stockLumaOff(v: JsonValue): boolean {
  if (!isObject(v) || !isObject(v.stock_choices)) return false;
  const values = v.stock_choices.values;
  return (
    Array.isArray(values) &&
    values.some(
      (entry) =>
        isObject(entry) && entry.setting === 'noise_reduction' && entry.value === 'luma_off',
    )
  );
}
