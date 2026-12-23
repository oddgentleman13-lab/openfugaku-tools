import { createSignal, Show, For } from 'solid-js';
import { editAutoIso, parseFormat1, stringifyFormat1, validateFormat1, AUTO_ISO_KEYS, JsonNumber, type JsonValue, type JsonObject } from './adapter';
import './page.css';
function object(value: JsonValue | undefined): JsonObject | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof JsonNumber) ? value : undefined;
}
export default function Format1Page() {
  const [doc,setDoc]=createSignal<JsonValue>();
  const [original,setOriginal]=createSignal('');
  const [filename,setFilename]=createSignal('recipe.JSN');
  const [error,setError]=createSignal('');
  const [warning,setWarning]=createSignal('');
  const [dirty,setDirty]=createSignal(false);
  const [exported,setExported]=createSignal(false);
  async function load(file?:File) {
    if(!file)return;
    try {
      const text=await file.text(); const parsed=parseFormat1(text); const errors=validateFormat1(parsed);
      if(errors.length)throw Error(errors.join('; '));
      setDoc(parsed);setOriginal(text);setFilename(file.name);setError('');setDirty(false);setExported(false);
      const iso=object(object(parsed)?.auto_iso1);
      const base=iso?.base, maximum=iso?.maximum;
      setWarning(base instanceof JsonNumber && maximum instanceof JsonNumber && BigInt(base.raw)>BigInt(maximum.raw) ? 'Base exceeds maximum. This is a warning, not a blocking error.' : '');
    } catch(e) {setDoc(undefined);setError(e instanceof Error?e.message:'Could not read recipe');}
  }
  function change(key:typeof AUTO_ISO_KEYS[number],value:string) {
    const current=doc(); if(!current)return;
    try {
      const next=editAutoIso(current,key,value);setDoc(next);setDirty(true);setExported(false);setError('');
      const iso=object(object(next)?.auto_iso1);const base=iso?.base,maximum=iso?.maximum;
      setWarning(base instanceof JsonNumber && maximum instanceof JsonNumber && BigInt(base.raw)>BigInt(maximum.raw) ? 'Base exceeds maximum. This is a warning, not a blocking error.' : '');
    } catch(e) {setError(e instanceof Error?e.message:'Invalid value');}
  }
  function value(key:string):string {
    const iso=object(object(doc())?.auto_iso1);const n=iso?.[key];return n instanceof JsonNumber?n.raw:'';
  }
  function exportFile() {
    const current=doc();if(!current)return;
    const errors=validateFormat1(current);if(errors.length){setError(errors.join('; '));return;}
    const output=dirty()?stringifyFormat1(current):original();
    const blob=new Blob([output],{type:'application/json'});const url=URL.createObjectURL(blob);
    const link=document.createElement('a');link.href=url;link.download=filename().replace(/\.JSN$/i,'')+'-edited.JSN';link.click();URL.revokeObjectURL(url);setExported(true);
  }
  const currentName=()=>String(object(doc())?.name??filename());
  const overrides=()=>object(object(doc())?.overrides);
  const stock=()=>object(object(doc())?.stock_choices);
  return <main class="format1-page">
    <header><p>FUJIMOD / LOCAL RECIPE TOOLS</p><h1>Format 1 editor</h1><p>Local .JSN editing. Files remain in this browser.</p></header>
    <label class="format1-file">Open .JSN recipe<input type="file" accept=".JSN,.jsn,application/json" onChange={e=>void load(e.currentTarget.files?.[0])}/></label>
    <Show when={error()}><p class="format1-error" role="alert">{error()}</p></Show>
    <Show when={doc()}>
      <section><h2>{currentName()}</h2><p class="format1-muted">Only the three evidenced Auto ISO values are editable. Unknown fields and overrides remain untouched.</p>
        <For each={AUTO_ISO_KEYS}>{key=><label class="format1-field"><span>{key==='min_shutter_denominator'?'Minimum shutter speed (1/x s)':key}</span><input inputMode="numeric" value={value(key)} onChange={e=>change(key,e.currentTarget.value)}/></label>}</For>
        <Show when={warning()}><p class="format1-warning">{warning()}</p></Show>
        <Show when={overrides()?.xprocessor4!==undefined}><p class="format1-muted">overrides.xprocessor4: read-only; preserved unchanged.</p></Show>
        <Show when={stock()}><p class="format1-muted">Stock choices are read-only and retained unchanged.</p></Show>
        <button type="button" onClick={exportFile}>Export edited .JSN</button><Show when={exported()}><p>Export prepared. The source file was not overwritten.</p></Show>
      </section>
    </Show>
    <footer>Source file is never overwritten. No upload, camera connection or firmware operation.</footer>
  </main>;
}
