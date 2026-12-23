import { expect, test } from 'vite-plus/test';
import {
  editAutoIso,
  JsonNumber,
  parseFormat1,
  stringifyFormat1,
  stockLumaOff,
  validateFormat1,
} from './adapter';

const recipe = `{
  "protected": false,
  "v": 1,
  "name": "Format One",
  "author": "Test",
  "source_url": "",
  "source_attribution": "",
  "film_simulation": "Velvia",
  "dynamic_range": "dr400",
  "highlight": -2.0,
  "shadow": 1e0,
  "sharpness": 0,
  "high_iso_nr": 0,
  "iso": 800,
  "auto_iso1": { "base": 200, "maximum": 6400, "min_shutter_denominator": 125 },
  "stock_choices": { "values": [{ "setting": "noise_reduction", "value": "luma_off" }] },
  "overrides": { "xprocessor4": { "unknown": [1.00, 2e+2] } },
  "vendor_extension": { "retained": true }
}`;

test('parses Format 1 and preserves exact numeric tokens and unknown properties', () => {
  const value = parseFormat1(recipe);
  expect(validateFormat1(value)).toEqual([]);
  const output = stringifyFormat1(value);
  expect(output).toContain('"highlight": -2.0');
  expect(output).toContain('"shadow": 1e0');
  expect(output).toContain('"vendor_extension"');
  expect(output).toContain('2e+2');
});

test('rejects duplicate JSON keys', () => {
  expect(() => parseFormat1('{"a":1,"a":2}')).toThrow(/Duplicate key/);
});

test('edits only the selected Auto ISO field and keeps overrides unchanged', () => {
  const value = parseFormat1(recipe);
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    value instanceof JsonNumber
  )
    throw Error('fixture must be object');
  const before = value.overrides;
  const edited = editAutoIso(value, 'base', '400');
  if (
    edited === null ||
    typeof edited !== 'object' ||
    Array.isArray(edited) ||
    edited instanceof JsonNumber
  )
    throw Error('edited recipe must be object');
  expect(edited.overrides).toBe(before);
  const iso = edited.auto_iso1;
  if (iso === null || typeof iso !== 'object' || Array.isArray(iso) || iso instanceof JsonNumber)
    throw Error('auto_iso1 must be object');
  expect(iso.base).toEqual(new JsonNumber('400'));
  expect(edited.vendor_extension).toEqual(value.vendor_extension);
});

test('keeps every field other than auto_iso1 referentially identical after an edit', () => {
  const value = parseFormat1(recipe);
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    value instanceof JsonNumber
  )
    throw Error('fixture must be object');
  const edited = editAutoIso(value, 'base', '400');
  if (
    edited === null ||
    typeof edited !== 'object' ||
    Array.isArray(edited) ||
    edited instanceof JsonNumber
  )
    throw Error('edited recipe must be object');
  for (const field of Object.keys(value)) {
    if (field !== 'auto_iso1') expect(edited[field]).toBe(value[field]);
  }
  expect(edited.auto_iso1).not.toBe(value.auto_iso1);
});

test('rejects non-positive Auto ISO values', () => {
  const value = parseFormat1(recipe);
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    value instanceof JsonNumber
  )
    throw Error('fixture must be object');
  expect(() => editAutoIso(value, 'base', '0')).toThrow(/positive integer/);
});

test('recognizes the evidenced stock choice entry shape', () => {
  const value = parseFormat1(recipe);
  expect(stockLumaOff(value)).toBe(true);
});

test('does not mistake the obsolete stock choice shape for a known value', () => {
  const obsolete = parseFormat1(
    recipe.replace(
      '"stock_choices": { "values": [{ "setting": "noise_reduction", "value": "luma_off" }] }',
      '"stock_choices": { "values": [{ "noise_reduction": "luma_off" }] }',
    ),
  );
  expect(stockLumaOff(obsolete)).toBe(false);
});
