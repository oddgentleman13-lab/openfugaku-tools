import { createSignal, Show, For } from 'solid-js';
import {
  editAutoIso,
  parseFormat1,
  stringifyFormat1,
  validateFormat1,
  stockLumaOff,
  AUTO_ISO_KEYS,
  JsonNumber,
  type JsonValue,
  type JsonObject,
} from './adapter';
import { SiteFrame } from '../ui/SiteFrame';
import './page.css';
type AutoIsoKey = (typeof AUTO_ISO_KEYS)[number];
type AutoIsoDrafts = Record<AutoIsoKey, string>;
function object(value: JsonValue | undefined): JsonObject | undefined {
  return value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    !(value instanceof JsonNumber)
    ? value
    : undefined;
}
function autoIsoDrafts(value: JsonValue): AutoIsoDrafts {
  const iso = object(object(value)?.auto_iso1);
  const read = (key: AutoIsoKey) =>
    iso?.[key] instanceof JsonNumber ? (iso[key] as JsonNumber).raw : '';
  return {
    base: read('base'),
    maximum: read('maximum'),
    min_shutter_denominator: read('min_shutter_denominator'),
  };
}
export default function Format1Page() {
  const [doc, setDoc] = createSignal<JsonValue>();
  const [original, setOriginal] = createSignal('');
  const [filename, setFilename] = createSignal('recipe.JSN');
  const [error, setError] = createSignal('');
  const [warning, setWarning] = createSignal('');
  const [dirty, setDirty] = createSignal(false);
  const [exported, setExported] = createSignal(false);
  const [drafts, setDrafts] = createSignal<AutoIsoDrafts>({
    base: '',
    maximum: '',
    min_shutter_denominator: '',
  });
  async function load(file?: File) {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseFormat1(text);
      const errors = validateFormat1(parsed);
      if (errors.length) throw Error(errors.join('; '));
      setDoc(parsed);
      setOriginal(text);
      setFilename(file.name);
      setError('');
      setDirty(false);
      setExported(false);
      setDrafts(autoIsoDrafts(parsed));
      const iso = object(object(parsed)?.auto_iso1);
      const base = iso?.base,
        maximum = iso?.maximum;
      setWarning(
        base instanceof JsonNumber &&
          maximum instanceof JsonNumber &&
          BigInt(base.raw) > BigInt(maximum.raw)
          ? 'Base exceeds maximum. This is a warning, not a blocking error.'
          : '',
      );
    } catch (e) {
      setDoc(undefined);
      setError(e instanceof Error ? e.message : 'Could not read recipe');
    }
  }
  function change(key: AutoIsoKey, value: string) {
    setDrafts((current) => ({ ...current, [key]: value }));
    if (!/^[1-9]\d*$/.test(value)) {
      setError('Auto ISO values must be positive integers. Complete the value before exporting.');
      setExported(false);
      return;
    }
    const current = doc();
    if (!current) return;
    try {
      const next = editAutoIso(current, key, value);
      setDoc(next);
      setDirty(true);
      setExported(false);
      setError('');
      const iso = object(object(next)?.auto_iso1);
      const base = iso?.base,
        maximum = iso?.maximum;
      setWarning(
        base instanceof JsonNumber &&
          maximum instanceof JsonNumber &&
          BigInt(base.raw) > BigInt(maximum.raw)
          ? 'Base exceeds maximum. This is a warning, not a blocking error.'
          : '',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Invalid value');
    }
  }
  function value(key: AutoIsoKey): string {
    return drafts()[key];
  }
  function exportFile() {
    const current = doc();
    if (!current) return;
    if (AUTO_ISO_KEYS.some((key) => !/^[1-9]\d*$/.test(drafts()[key]))) {
      setError('Complete all Auto ISO fields with positive integers before exporting.');
      return;
    }
    const errors = validateFormat1(current);
    if (errors.length) {
      setError(errors.join('; '));
      return;
    }
    const output = dirty() ? stringifyFormat1(current) : original();
    const blob = new Blob([output], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename().replace(/\.JSN$/i, '') + '-edited.JSN';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setExported(true);
  }
  const currentName = () => {
    const name = object(doc())?.name;
    return typeof name === 'string' ? name : filename();
  };
  const overrides = () => object(object(doc())?.overrides);
  const stock = () => object(object(doc())?.stock_choices);
  return (
    <SiteFrame class="format1">
      <main class="format1-page">
        <header>
          <p>FUJIMOD / LOCAL RECIPE TOOLS</p>
          <h1>Format 1 editor</h1>
          <p>Local .JSN editing. Files remain in this browser.</p>
        </header>
        <label class="format1-file">
          Open .JSN recipe
          <input
            type="file"
            accept=".JSN,.jsn,application/json"
            onChange={(e) => void load(e.currentTarget.files?.[0])}
          />
        </label>
        <Show when={error()}>
          <p class="format1-error" role="alert">
            {error()}
          </p>
        </Show>
        <Show when={doc()}>
          <section>
            <h2>{currentName()}</h2>
            <p class="format1-muted">
              Only the three evidenced Auto ISO values are editable. Unknown fields and overrides
              remain untouched.
            </p>
            <For each={AUTO_ISO_KEYS}>
              {(key) => (
                <label class="format1-field">
                  <span>
                    {key === 'min_shutter_denominator' ? 'Minimum shutter speed (1/x s)' : key}
                  </span>
                  <input
                    inputmode="numeric"
                    value={value(key)}
                    onInput={(e) => change(key, e.currentTarget.value)}
                  />
                </label>
              )}
            </For>
            <Show when={warning()}>
              <p class="format1-warning">{warning()}</p>
            </Show>
            <Show when={overrides()?.xprocessor4 !== undefined}>
              <p class="format1-muted">overrides.xprocessor4: read-only; preserved unchanged.</p>
            </Show>
            <Show when={stock()}>
              <p class="format1-muted">
                {stockLumaOff(doc()!)
                  ? 'Luma NR: Off.'
                  : 'Stock choices are read-only and retained unchanged.'}
              </p>
            </Show>
            <button type="button" onClick={exportFile}>
              Export edited .JSN
            </button>
            <Show when={exported()}>
              <p>Export prepared. The source file was not overwritten.</p>
            </Show>
          </section>
        </Show>
        <footer>
          Source file is never overwritten. No upload, camera connection or firmware operation.
        </footer>
      </main>
    </SiteFrame>
  );
}
