import { createSignal, Show, For } from 'solid-js';
import { editAutoIso, parseFormat1, stringifyFormat1, validateFormat1, AUTO_ISO_KEYS, JsonNumber, type JsonValue } from './adapter';
import './page.css';
export default function Format1Page() {
  const [doc,setDoc]=createSignal<JsonValue>();
  const [source,setSource]=createSignal('');
  const [filename,setFilename]=createSignal('recipe.JSN');
  const [error,setError]=createSignal('');
  const [warning,setWarning]=createSignal('');
  const [saved,setSaved]=createSignal(false);
  async function load(file?:File) {
    if(!file)return;
    try { const text=await file.text(); const parsed=parseFormat1(text); const errors=validateFormat1(parsed); if(errors.length)throw Error(errors.join('; ')); setDoc(parsed);setSource(text);setFilename(file.name);setError('');setSaved(false); }
    catch(e){setDoc(undefined);setError(e instanceof Error?e.message:'Could not read recipe');}
  }
  function change(key:typeof AUTO_ISO_KEYS[number],value:string) {
    const d=doc(); if(!d)return;
    try {const next=editAutoIso(d,key,value);setDoc(next);setSaved(false);setError('');const a=(next as any).auto_iso1;setWarning(Number(a.base.raw)>Number(a.maximum.raw)?'Base exceeds maximum. This is a warning, not a blocking error.':'');}
    catch(e){setError(e instanceof Error?e.message:'Invalid value');}
  }
  function exportFile(){const d=doc();if(!d)return;const errors=validateFormat1(d);if(errors.length){setError(errors.join('; '));return;}const blob=new Blob([stringifyFormat1(d)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename().replace(/\\.JSN$/i,'')+'-edited.JSN';a.click();URL.revokeObjectURL(url);setSaved(true);}
  const get=(k:string)=>{const d=doc() as any;const n=d?.auto_iso1?.[k];return n instanceof JsonNumber?n.raw:'';};
  return <main class="format1-page"><header><p>FUJIMOD / LOCAL RECIPE TOOLS</p><h1>Format 1 editor</h1><p>Local .JSN editing. Files remain in this browser.</p></header>
    <label class="format1-file">Open .JSN recipe<input type="file" accept=".JSN,.jsn,application/json" onChange={e=>void load(e.currentTarget.files?.[0])}/></label>
    <Show when={error()}><p class="format1-error" role="alert">{error()}</p></Show>
    <Show when={doc()}>{d=><section><h2>{(d() as any).name||filename()}</h2><p class="format1-muted">Only the three evidenced Auto ISO values are editable. Unknown fields and overrides remain untouched.</p>
      <For each={AUTO_ISO_KEYS}>{key=><label class="format1-field"><span>{key==='min_shutter_denominator'?'Minimum shutter speed (1/x s)':key}</span><input inputMode="numeric" value={get(key)} onChange={e=>change(key,e.currentTarget.value)}/></label>}</For>
      <Show when={warning()}><p class="format1-warning">{warning()}</p></Show>
      <Show when={(d() as any).overrides?.xprocessor4}><p class="format1-muted">overrides.xprocessor4: read-only; preserved unchanged.</p></Show>
      <Show when={(d() as any).stock_choices}><p class="format1-muted">Stock choices: {JSON.stringify((d() as any).stock_choices)}</p></Show>
      <button type="button" onClick={exportFile}>Export edited .JSN</button><Show when={saved()}><p>Export prepared.</p></Show>
    </section>}</Show>
    <footer>Source file is never overwritten. No upload, camera connection or firmware operation.</footer></main>;
}
