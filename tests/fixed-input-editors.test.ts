import {CameraCalibrationExtension} from '../src/extension.js';
import {expect, it, vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {createFixedInputEditor, registerBlockEditors} from '@kubohiroya/turbowarp-extension-data-editor';
import type {FixedBlockSnapshot, FixedInputEditorOptions, FixedInputDraft, JsonValue, LiteralValue, ArgumentSlot} from '@kubohiroya/turbowarp-extension-data-editor';
import {compileSchemaBundle} from '@kubohiroya/turbowarp-extension-data-editor/schema';
import {createBlockEditorService} from '@kubohiroya/turbowarp-extension-data-editor/rjsf';
import {createFixedInputEditors} from '../src/fixed-input-editors.js';
import document from '../schemas/block-editor-fixed-inputs.schema.json' with {type:'json'};
import definitions from '../src/block-definitions.json' with {type:'json'};
const targets = {"editable": ["startCameraCalibration.COLUMNS", "startCameraCalibration.ROWS", "startCameraCalibration.SQUARE_METERS", "startCameraCalibration.MARKER_METERS", "startCameraCalibration.MAX_ERROR_PX", "measureCameraBoardPose.COLUMNS", "measureCameraBoardPose.ROWS", "measureCameraBoardPose.SQUARE_METERS", "measureCameraBoardPose.MARKER_METERS", "measureCameraBoardPose.SCALE_SOURCE"], "readonly": []};
const fixedInputEditors = createFixedInputEditors(false);
const numeric = fixedInputEditors.flatMap(option=>option.bindings.filter(b=>b.control?.kind==='number').map(b=>({option,binding:b})));
const definitionsByOpcode = definitions.blocks as readonly {opcode:string; arguments?:Readonly<Record<string,{defaultValue?:LiteralValue}>>}[];
// createFixedInputEditor compiles every binding's Schema, and its result is frozen and stateless,
// so the table-driven tests reuse one definition per option instead of compiling it per case.
const definitionsByOption=new Map<FixedInputEditorOptions,ReturnType<typeof createFixedInputEditor>>();
function fixture(option:FixedInputEditorOptions, values:Readonly<Record<string,LiteralValue|{kind:'reporter'}>>={}) {
  let def=definitionsByOption.get(option);
  if(!def){def=createFixedInputEditor(option);definitionsByOption.set(option,def);}
  const opcode=option.opcodes[0]!.slice(option.extensionId.length+1);
  const block=definitionsByOpcode.find(b=>b.opcode===opcode)!;
  const args:Record<string,ArgumentSlot>=Object.fromEntries(Object.entries(block.arguments??{}).map(([k,a])=>[k,{kind:'literal',value:a.defaultValue??''}]));
  args.UNBOUND={kind:'literal',value:'  keep original  '};
  for(const[k,v]of Object.entries(values)) args[k]=typeof v==='object'?v:{kind:'literal',value:v};
  const inputs:Record<string,FixedBlockSnapshot['fixedContext']['inputs'][string]>={};
  for(const arg of [...def.editableArguments,...def.readOnlyArguments]) inputs[arg]={role:def.editableArguments.includes(arg)?'editable':'readonly',source:args[arg]?.kind==='literal'?'shadow':'reporter',identity:arg,
    ...(args[arg]?.kind==='literal'?{field:{blockId:'shadow-'+arg,name:'TEXT',type:'text'}}:{})};
  const snapshot:FixedBlockSnapshot={targetId:'target',blockId:'block',revision:'r1',opcode:option.opcodes[0]!,arguments:args,
    fixedContext:{contractId:option.contractId,contractRevision:option.contractRevision,generation:'g1',readOnlyArguments:def.readOnlyArguments,dependencies:def.dependencies,inputs}};
  return {def,snapshot,draft:def.readFixed(snapshot) as FixedInputDraft};
}
function changed(f:ReturnType<typeof fixture>, values:Readonly<Record<string,JsonValue>>) {
 const inputs={...f.draft.inputs};for(const[k,value]of Object.entries(values)) inputs[k]={value,changed:true};
 return f.def.prepareFixedSave({...f.draft,inputs},f.snapshot);
}
function find(opcode:string){return fixedInputEditors.find(o=>o.opcodes.some(p=>p.endsWith('_'+opcode)))!;}
it('covers the exact planned editable and readonly arguments without changing block shapes',()=>{
 const actual=fixedInputEditors.flatMap(o=>o.opcodes.flatMap(op=>o.bindings.map(b=>op.slice(o.extensionId.length+1)+'.'+b.argument))).sort();
 expect(actual).toEqual(targets.editable.slice().sort());
 expect(fixedInputEditors.flatMap(o=>(o.readOnlyArguments??[]).map(arg=>o.opcodes[0]!.slice(o.extensionId.length+1)+'.'+arg)).sort()).toEqual(targets.readonly.slice().sort());
 for(const id of [...targets.editable,...targets.readonly]) {const [opcode,arg]=id.split('.');expect(definitionsByOpcode.find(b=>b.opcode===opcode)?.arguments).toHaveProperty(arg!);}
});
it('compiles every single-field bundle and resolves its exact canonical JSON pointer',()=>{
 for(const option of fixedInputEditors)for(const b of option.bindings){expect(compileSchemaBundle(b.schemaBundle).kind).toBe('compiled');const pointer=b.schemaBundle.root.artifact.source.symbol!;let at:unknown=document;for(const token of pointer.replace(/^#?\//u, '').split('/'))at=(at as Record<string,unknown>)[token];expect(at).toEqual(b.schemaBundle.root.document);}
});
it('preserves old numeric aliases and unknown enums without no-op re-encoding',()=>{
 for(const option of fixedInputEditors) for(const b of option.bindings){const raw=b.control?.kind==='number'?'0x10':' unknown current ';const f=fixture(option,{[b.argument]:raw});const r=f.def.prepareFixedSave(f.draft,f.snapshot);expect(r).toMatchObject({kind:'ready',changes:[]});expect(f.snapshot.arguments[b.argument]).toEqual({kind:'literal',value:raw});}
});
it('keeps reporter inputs readonly and never invents a value or changes unrelated arguments',()=>{
 for(const option of fixedInputEditors)for(const b of option.bindings){const f=fixture(option,{[b.argument]:{kind:'reporter'}});expect(f.def.describeFixed!(f.draft,f.snapshot).inputs[b.argument]?.state).toBe('readonly');expect(f.def.prepareFixedSave(f.draft,f.snapshot)).toMatchObject({kind:'ready',changes:[]});expect(changed(f,{[b.argument]:'1'}).kind).toBe('invalid');expect(f.snapshot.arguments.UNBOUND).toEqual({kind:'literal',value:'  keep original  '});}
});
it('accepts explicit known enum repair but rejects arbitrary new strings',()=>{
 for(const option of fixedInputEditors)for(const b of option.bindings.filter(x=>x.control?.kind==='enum')){const known=b.control!.choices![0]!.value;const f=fixture(option,{[b.argument]:'unknown old'});expect(changed(f,{[b.argument]:known}).kind).toBe('ready');expect(changed(f,{[b.argument]:'unknown new'}).kind).toBe('invalid');}
});
it('rejects new numeric grammar bypasses and nonfinite/blank input even without a buffer',()=>{
 for(const {option,binding}of numeric)for(const raw of ['', ' ', '+1','001','0x10','1.','1e','Infinity','NaN']) expect(changed(fixture(option),{[binding.argument]:raw}).kind).toBe('invalid');
});
it('keeps nonrepresentable old numeric values readonly while preserving their raw no-op',()=>{
 for(const {option,binding}of numeric)for(const raw of ['', '  ',Infinity]){const f=fixture(option,{[binding.argument]:raw});expect(f.draft.inputs[binding.argument]).toEqual({readOnly:true});expect(f.def.prepareFixedSave(f.draft,f.snapshot)).toMatchObject({kind:'ready',changes:[]});}
});

it('actual common service protects duplicates and leaves the first registration intact',()=>{
 const service=createBlockEditorService({fixedInputs:true});const host={gui:{blockEditors:service.api}};const register=()=>registerBlockEditors(host,undefined,{fixedInputs:()=>fixedInputEditors})!;const {dispose:remove}=register();expect(register).toThrow();for(const o of fixedInputEditors)for(const op of o.opcodes)expect(service.registry.resolve(op)?.editorId).toBe(o.editorId);remove();remove();for(const o of fixedInputEditors)expect(service.registry.resolve(o.opcodes[0]!)).toBeUndefined();
});
it('the stable docsURI block anchors contain fixed-form help and the generated Schema equals the canonical source',()=>{
 const html=readFileSync(new URL('../docs/index.html',import.meta.url),'utf8');for(const option of fixedInputEditors){const opcode=option.opcodes[0]!.slice(option.extensionId.length+1);expect(html).toContain('id="block-'+opcode+'"');expect(html).toContain('id="fixed-input-'+opcode+'"');}expect(JSON.parse(readFileSync(new URL('../docs/schemas/block-editor-fixed-inputs.schema.json',import.meta.url),'utf8'))).toEqual(document);
});

it('repairs unrepresentable existing numeric raw only with explicit repair and exact new tokens',()=>{
 for(const {option,binding}of numeric){const opcode=option.opcodes[0]!.slice(option.extensionId.length+1);const original=definitionsByOpcode.find(b=>b.opcode===opcode)!.arguments![binding.argument]!.defaultValue!;const f=fixture(option,{[binding.argument]:''});const inputs={...f.draft.inputs,[binding.argument]:{value:String(original),changed:true,repair:true as const}};const r=f.def.prepareFixedSave({...f.draft,inputs},f.snapshot);expect(r.kind).toBe('ready');if(r.kind==='ready')expect(r.changes).toContainEqual({argument:binding.argument,value:String(original)});}
});

it('validates final columns/rows and square/marker pairs atomically and rejects related reporters',()=>{
 let f=fixture(find('startCameraCalibration'),{COLUMNS:'20',ROWS:'3'});expect(changed(f,{COLUMNS:'9',ROWS:'9'}).kind).toBe('ready');expect(changed(f,{COLUMNS:'10',ROWS:'10'}).kind).toBe('invalid');f=fixture(find('startCameraCalibration'),{ROWS:{kind:'reporter'}});expect(changed(f,{COLUMNS:'9'}).kind).toBe('invalid');f=fixture(find('measureCameraBoardPose'),{SQUARE_METERS:'.04',MARKER_METERS:'.03'});expect(changed(f,{SQUARE_METERS:'0.02',MARKER_METERS:'0.015'}).kind).toBe('ready');expect(changed(f,{SQUARE_METERS:'0.02'}).kind).toBe('invalid');f=fixture(find('measureCameraBoardPose'),{SQUARE_METERS:{kind:'reporter'}});expect(changed(f,{MARKER_METERS:'0.01'}).kind).toBe('invalid');
});

function scratchHost(api:unknown) {
 const callbacks=new Map<string,Set<()=>void>>();
 const runtime={on:(event:string,f:()=>void)=>{const list=callbacks.get(event)??new Set<()=>void>();list.add(f);callbacks.set(event,list);},off:(event:string,f:()=>void)=>callbacks.get(event)?.delete(f)};
 return {callbacks,vm:{runtime},gui:{blockEditors:api},BlockType:{COMMAND:'command',REPORTER:'reporter',BOOLEAN:'boolean'},ArgumentType:{STRING:'string',NUMBER:'number'},translate:(s:string)=>s,Cast:{toString:(v:unknown)=>String(v??''),toNumber:(v:unknown)=>Number(v),toBoolean:(v:unknown)=>Boolean(v)}};
}
it('actual constructor registers only existing getInfo opcodes once and runtime exit removes all fixed registrations',()=>{
 const service=createBlockEditorService({fixedInputs:true});const host=scratchHost(service.api);vi.stubGlobal('Scratch',host);
 try {const instance=new CameraCalibrationExtension({});const info=instance.getInfo();expect(instance.getInfo()).toEqual(info);const opcodes=new Set((info.blocks as Array<{opcode:string}>).map(b=>b.opcode));for(const o of fixedInputEditors)expect(Boolean(service.registry.resolve(o.opcodes[0]!))).toBe(opcodes.has(o.opcodes[0]!.slice(o.extensionId.length+1)));for(const f of [...host.callbacks.get('RUNTIME_DISPOSED')??[]])f();for(const o of fixedInputEditors)expect(service.registry.resolve(o.opcodes[0]!)).toBeUndefined();}
 finally {vi.unstubAllGlobals();}
});
it('constructor registration failure rolls back earlier fixed editors',()=>{let removed=0;vi.stubGlobal('Scratch',scratchHost({apiVersion:1,registerFixedInputEditor:()=>()=>{removed++;},registerSourceEditor:()=>{throw Error('source registration failure');}}));try{expect(()=>new CameraCalibrationExtension({})).toThrow('source registration failure');expect(removed).toBeGreaterThan(0);}finally{vi.unstubAllGlobals();}});

it('matches owner numeric range boundaries without strengthening clamp or runtime-only preconditions',()=>{
 const cases = [{"opcode":"startCameraCalibration","argument":"COLUMNS","value":"-1","expected":false,"relatedCandidates":{"ROWS":"3"}},{"opcode":"startCameraCalibration","argument":"COLUMNS","value":"0","expected":false,"relatedCandidates":{"ROWS":"3"}},{"opcode":"startCameraCalibration","argument":"COLUMNS","value":"0.1","expected":false,"relatedCandidates":{"ROWS":"3"}},{"opcode":"startCameraCalibration","argument":"COLUMNS","value":"1","expected":false,"relatedCandidates":{"ROWS":"3"}},{"opcode":"startCameraCalibration","argument":"COLUMNS","value":"1.5","expected":false,"relatedCandidates":{"ROWS":"3"}},{"opcode":"startCameraCalibration","argument":"COLUMNS","value":"2","expected":false,"relatedCandidates":{"ROWS":"3"}},{"opcode":"startCameraCalibration","argument":"COLUMNS","value":"3","expected":true,"relatedCandidates":{"ROWS":"3"}},{"opcode":"startCameraCalibration","argument":"COLUMNS","value":"4","expected":true,"relatedCandidates":{"ROWS":"3"}},{"opcode":"startCameraCalibration","argument":"COLUMNS","value":"10","expected":true,"relatedCandidates":{"ROWS":"3"}},{"opcode":"startCameraCalibration","argument":"COLUMNS","value":"19","expected":true,"relatedCandidates":{"ROWS":"3"}},{"opcode":"startCameraCalibration","argument":"COLUMNS","value":"20","expected":true,"relatedCandidates":{"ROWS":"3"}},{"opcode":"startCameraCalibration","argument":"COLUMNS","value":"21","expected":false,"relatedCandidates":{"ROWS":"3"}},{"opcode":"startCameraCalibration","argument":"COLUMNS","value":"100","expected":false,"relatedCandidates":{"ROWS":"3"}},{"opcode":"startCameraCalibration","argument":"ROWS","value":"-1","expected":false,"relatedCandidates":{"COLUMNS":"3"}},{"opcode":"startCameraCalibration","argument":"ROWS","value":"0","expected":false,"relatedCandidates":{"COLUMNS":"3"}},{"opcode":"startCameraCalibration","argument":"ROWS","value":"0.1","expected":false,"relatedCandidates":{"COLUMNS":"3"}},{"opcode":"startCameraCalibration","argument":"ROWS","value":"1","expected":false,"relatedCandidates":{"COLUMNS":"3"}},{"opcode":"startCameraCalibration","argument":"ROWS","value":"1.5","expected":false,"relatedCandidates":{"COLUMNS":"3"}},{"opcode":"startCameraCalibration","argument":"ROWS","value":"2","expected":false,"relatedCandidates":{"COLUMNS":"3"}},{"opcode":"startCameraCalibration","argument":"ROWS","value":"3","expected":true,"relatedCandidates":{"COLUMNS":"3"}},{"opcode":"startCameraCalibration","argument":"ROWS","value":"4","expected":true,"relatedCandidates":{"COLUMNS":"3"}},{"opcode":"startCameraCalibration","argument":"ROWS","value":"10","expected":true,"relatedCandidates":{"COLUMNS":"3"}},{"opcode":"startCameraCalibration","argument":"ROWS","value":"19","expected":true,"relatedCandidates":{"COLUMNS":"3"}},{"opcode":"startCameraCalibration","argument":"ROWS","value":"20","expected":true,"relatedCandidates":{"COLUMNS":"3"}},{"opcode":"startCameraCalibration","argument":"ROWS","value":"21","expected":false,"relatedCandidates":{"COLUMNS":"3"}},{"opcode":"startCameraCalibration","argument":"ROWS","value":"100","expected":false,"relatedCandidates":{"COLUMNS":"3"}},{"opcode":"startCameraCalibration","argument":"SQUARE_METERS","value":"-1","expected":false,"relatedCandidates":{}},{"opcode":"startCameraCalibration","argument":"SQUARE_METERS","value":"-0.0001","expected":false,"relatedCandidates":{}},{"opcode":"startCameraCalibration","argument":"SQUARE_METERS","value":"0","expected":false,"relatedCandidates":{}},{"opcode":"startCameraCalibration","argument":"SQUARE_METERS","value":"0.0001","expected":true,"relatedCandidates":{"MARKER_METERS":"5e-05"}},{"opcode":"startCameraCalibration","argument":"SQUARE_METERS","value":"0.1","expected":true,"relatedCandidates":{"MARKER_METERS":"0.05"}},{"opcode":"startCameraCalibration","argument":"SQUARE_METERS","value":"0.9999","expected":true,"relatedCandidates":{"MARKER_METERS":"0.49995"}},{"opcode":"startCameraCalibration","argument":"SQUARE_METERS","value":"1","expected":true,"relatedCandidates":{"MARKER_METERS":"0.5"}},{"opcode":"startCameraCalibration","argument":"SQUARE_METERS","value":"1.0001","expected":false,"relatedCandidates":{"MARKER_METERS":"0.50005"}},{"opcode":"startCameraCalibration","argument":"SQUARE_METERS","value":"1.5","expected":false,"relatedCandidates":{"MARKER_METERS":"0.75"}},{"opcode":"startCameraCalibration","argument":"SQUARE_METERS","value":"10","expected":false,"relatedCandidates":{"MARKER_METERS":"5.0"}},{"opcode":"startCameraCalibration","argument":"SQUARE_METERS","value":"100","expected":false,"relatedCandidates":{"MARKER_METERS":"50.0"}},{"opcode":"startCameraCalibration","argument":"MARKER_METERS","value":"-1","expected":false,"relatedCandidates":{}},{"opcode":"startCameraCalibration","argument":"MARKER_METERS","value":"-0.0001","expected":false,"relatedCandidates":{}},{"opcode":"startCameraCalibration","argument":"MARKER_METERS","value":"0","expected":false,"relatedCandidates":{}},{"opcode":"startCameraCalibration","argument":"MARKER_METERS","value":"0.0001","expected":true,"relatedCandidates":{}},{"opcode":"startCameraCalibration","argument":"MARKER_METERS","value":"0.1","expected":false,"relatedCandidates":{}},{"opcode":"startCameraCalibration","argument":"MARKER_METERS","value":"1","expected":false,"relatedCandidates":{}},{"opcode":"startCameraCalibration","argument":"MARKER_METERS","value":"1.5","expected":false,"relatedCandidates":{}},{"opcode":"startCameraCalibration","argument":"MARKER_METERS","value":"10","expected":false,"relatedCandidates":{}},{"opcode":"startCameraCalibration","argument":"MARKER_METERS","value":"100","expected":false,"relatedCandidates":{}},{"opcode":"startCameraCalibration","argument":"MAX_ERROR_PX","value":"-1","expected":false,"relatedCandidates":{}},{"opcode":"startCameraCalibration","argument":"MAX_ERROR_PX","value":"-0.0001","expected":false,"relatedCandidates":{}},{"opcode":"startCameraCalibration","argument":"MAX_ERROR_PX","value":"0","expected":false,"relatedCandidates":{}},{"opcode":"startCameraCalibration","argument":"MAX_ERROR_PX","value":"0.0001","expected":true,"relatedCandidates":{}},{"opcode":"startCameraCalibration","argument":"MAX_ERROR_PX","value":"0.1","expected":true,"relatedCandidates":{}},{"opcode":"startCameraCalibration","argument":"MAX_ERROR_PX","value":"1","expected":true,"relatedCandidates":{}},{"opcode":"startCameraCalibration","argument":"MAX_ERROR_PX","value":"1.5","expected":true,"relatedCandidates":{}},{"opcode":"startCameraCalibration","argument":"MAX_ERROR_PX","value":"10","expected":true,"relatedCandidates":{}},{"opcode":"startCameraCalibration","argument":"MAX_ERROR_PX","value":"99.9999","expected":true,"relatedCandidates":{}},{"opcode":"startCameraCalibration","argument":"MAX_ERROR_PX","value":"100","expected":true,"relatedCandidates":{}},{"opcode":"startCameraCalibration","argument":"MAX_ERROR_PX","value":"100.0001","expected":false,"relatedCandidates":{}},{"opcode":"measureCameraBoardPose","argument":"COLUMNS","value":"-1","expected":false,"relatedCandidates":{"ROWS":"3"}},{"opcode":"measureCameraBoardPose","argument":"COLUMNS","value":"0","expected":false,"relatedCandidates":{"ROWS":"3"}},{"opcode":"measureCameraBoardPose","argument":"COLUMNS","value":"0.1","expected":false,"relatedCandidates":{"ROWS":"3"}},{"opcode":"measureCameraBoardPose","argument":"COLUMNS","value":"1","expected":false,"relatedCandidates":{"ROWS":"3"}},{"opcode":"measureCameraBoardPose","argument":"COLUMNS","value":"1.5","expected":false,"relatedCandidates":{"ROWS":"3"}},{"opcode":"measureCameraBoardPose","argument":"COLUMNS","value":"2","expected":false,"relatedCandidates":{"ROWS":"3"}},{"opcode":"measureCameraBoardPose","argument":"COLUMNS","value":"3","expected":true,"relatedCandidates":{"ROWS":"3"}},{"opcode":"measureCameraBoardPose","argument":"COLUMNS","value":"4","expected":true,"relatedCandidates":{"ROWS":"3"}},{"opcode":"measureCameraBoardPose","argument":"COLUMNS","value":"10","expected":true,"relatedCandidates":{"ROWS":"3"}},{"opcode":"measureCameraBoardPose","argument":"COLUMNS","value":"19","expected":true,"relatedCandidates":{"ROWS":"3"}},{"opcode":"measureCameraBoardPose","argument":"COLUMNS","value":"20","expected":true,"relatedCandidates":{"ROWS":"3"}},{"opcode":"measureCameraBoardPose","argument":"COLUMNS","value":"21","expected":false,"relatedCandidates":{"ROWS":"3"}},{"opcode":"measureCameraBoardPose","argument":"COLUMNS","value":"100","expected":false,"relatedCandidates":{"ROWS":"3"}},{"opcode":"measureCameraBoardPose","argument":"ROWS","value":"-1","expected":false,"relatedCandidates":{"COLUMNS":"3"}},{"opcode":"measureCameraBoardPose","argument":"ROWS","value":"0","expected":false,"relatedCandidates":{"COLUMNS":"3"}},{"opcode":"measureCameraBoardPose","argument":"ROWS","value":"0.1","expected":false,"relatedCandidates":{"COLUMNS":"3"}},{"opcode":"measureCameraBoardPose","argument":"ROWS","value":"1","expected":false,"relatedCandidates":{"COLUMNS":"3"}},{"opcode":"measureCameraBoardPose","argument":"ROWS","value":"1.5","expected":false,"relatedCandidates":{"COLUMNS":"3"}},{"opcode":"measureCameraBoardPose","argument":"ROWS","value":"2","expected":false,"relatedCandidates":{"COLUMNS":"3"}},{"opcode":"measureCameraBoardPose","argument":"ROWS","value":"3","expected":true,"relatedCandidates":{"COLUMNS":"3"}},{"opcode":"measureCameraBoardPose","argument":"ROWS","value":"4","expected":true,"relatedCandidates":{"COLUMNS":"3"}},{"opcode":"measureCameraBoardPose","argument":"ROWS","value":"10","expected":true,"relatedCandidates":{"COLUMNS":"3"}},{"opcode":"measureCameraBoardPose","argument":"ROWS","value":"19","expected":true,"relatedCandidates":{"COLUMNS":"3"}},{"opcode":"measureCameraBoardPose","argument":"ROWS","value":"20","expected":true,"relatedCandidates":{"COLUMNS":"3"}},{"opcode":"measureCameraBoardPose","argument":"ROWS","value":"21","expected":false,"relatedCandidates":{"COLUMNS":"3"}},{"opcode":"measureCameraBoardPose","argument":"ROWS","value":"100","expected":false,"relatedCandidates":{"COLUMNS":"3"}},{"opcode":"measureCameraBoardPose","argument":"SQUARE_METERS","value":"-1","expected":false,"relatedCandidates":{}},{"opcode":"measureCameraBoardPose","argument":"SQUARE_METERS","value":"-0.0001","expected":false,"relatedCandidates":{}},{"opcode":"measureCameraBoardPose","argument":"SQUARE_METERS","value":"0","expected":false,"relatedCandidates":{}},{"opcode":"measureCameraBoardPose","argument":"SQUARE_METERS","value":"0.0001","expected":true,"relatedCandidates":{"MARKER_METERS":"5e-05"}},{"opcode":"measureCameraBoardPose","argument":"SQUARE_METERS","value":"0.1","expected":true,"relatedCandidates":{"MARKER_METERS":"0.05"}},{"opcode":"measureCameraBoardPose","argument":"SQUARE_METERS","value":"0.9999","expected":true,"relatedCandidates":{"MARKER_METERS":"0.49995"}},{"opcode":"measureCameraBoardPose","argument":"SQUARE_METERS","value":"1","expected":true,"relatedCandidates":{"MARKER_METERS":"0.5"}},{"opcode":"measureCameraBoardPose","argument":"SQUARE_METERS","value":"1.0001","expected":false,"relatedCandidates":{"MARKER_METERS":"0.50005"}},{"opcode":"measureCameraBoardPose","argument":"SQUARE_METERS","value":"1.5","expected":false,"relatedCandidates":{"MARKER_METERS":"0.75"}},{"opcode":"measureCameraBoardPose","argument":"SQUARE_METERS","value":"10","expected":false,"relatedCandidates":{"MARKER_METERS":"5.0"}},{"opcode":"measureCameraBoardPose","argument":"SQUARE_METERS","value":"100","expected":false,"relatedCandidates":{"MARKER_METERS":"50.0"}},{"opcode":"measureCameraBoardPose","argument":"MARKER_METERS","value":"-1","expected":false,"relatedCandidates":{}},{"opcode":"measureCameraBoardPose","argument":"MARKER_METERS","value":"-0.0001","expected":false,"relatedCandidates":{}},{"opcode":"measureCameraBoardPose","argument":"MARKER_METERS","value":"0","expected":false,"relatedCandidates":{}},{"opcode":"measureCameraBoardPose","argument":"MARKER_METERS","value":"0.0001","expected":true,"relatedCandidates":{}},{"opcode":"measureCameraBoardPose","argument":"MARKER_METERS","value":"0.1","expected":false,"relatedCandidates":{}},{"opcode":"measureCameraBoardPose","argument":"MARKER_METERS","value":"1","expected":false,"relatedCandidates":{}},{"opcode":"measureCameraBoardPose","argument":"MARKER_METERS","value":"1.5","expected":false,"relatedCandidates":{}},{"opcode":"measureCameraBoardPose","argument":"MARKER_METERS","value":"10","expected":false,"relatedCandidates":{}},{"opcode":"measureCameraBoardPose","argument":"MARKER_METERS","value":"100","expected":false,"relatedCandidates":{}}];
 for(const row of cases){const option=fixedInputEditors.find(o=>o.opcodes.some(op=>op.endsWith('_'+row.opcode)))!;const f=fixture(option,{COLUMNS:'3',ROWS:'3',SQUARE_METERS:'0.04',MARKER_METERS:'0.03',MEASURED_BY:'tape'});const result=changed(f,{...row.relatedCandidates,[row.argument]:row.value});expect(result.kind==='ready',row.opcode+'.'+row.argument+'='+row.value).toBe(row.expected);}
});
it('registers the editors again for each project the extension stays loaded for',()=>{
 // Every project load disposes the runtime, which releases the registrations, but keeps the extension loaded.
 const fixedRemoves:Array<ReturnType<typeof vi.fn>>=[];const sourceRemoves:Array<ReturnType<typeof vi.fn>>=[];
 const registerFixedInputEditor=vi.fn(()=>{const remove=vi.fn();fixedRemoves.push(remove);return remove;});
 const registerSourceEditor=vi.fn(()=>{const remove=vi.fn();sourceRemoves.push(remove);return remove;});
 const host=scratchHost({apiVersion:1,registerFixedInputEditor,registerSourceEditor});vi.stubGlobal('Scratch',host);
 const emit=(event:string)=>{for(const f of [...host.callbacks.get(event)??[]])f();};
 try {
  new CameraCalibrationExtension({});const fixedCount=registerFixedInputEditor.mock.calls.length;const sourceCount=registerSourceEditor.mock.calls.length;
  expect(fixedCount).toBe(fixedInputEditors.length);expect(sourceCount).toBeGreaterThan(0);
  emit('RUNTIME_DISPOSED');
  for(const remove of [...fixedRemoves,...sourceRemoves])expect(remove).toHaveBeenCalledTimes(1);
  emit('PROJECT_LOADED');
  expect(registerFixedInputEditor).toHaveBeenCalledTimes(fixedCount*2);expect(registerSourceEditor).toHaveBeenCalledTimes(sourceCount*2);
  for(const remove of [...fixedRemoves.slice(fixedCount),...sourceRemoves.slice(sourceCount)])expect(remove).not.toHaveBeenCalled();
  emit('PROJECT_LOADED');
  expect(registerFixedInputEditor).toHaveBeenCalledTimes(fixedCount*2);expect(registerSourceEditor).toHaveBeenCalledTimes(sourceCount*2);
  emit('RUNTIME_DISPOSED');
  for(const remove of [...fixedRemoves,...sourceRemoves])expect(remove).toHaveBeenCalledTimes(1);
  emit('PROJECT_LOADED');
  expect(registerFixedInputEditor).toHaveBeenCalledTimes(fixedCount*3);expect(registerSourceEditor).toHaveBeenCalledTimes(sourceCount*3);
 } finally {vi.unstubAllGlobals();}
});
it('does not fail the project load when the editors cannot be registered again', () => {
  let refuse = false;
  const live = new Set<object>();
  const add = () => {const entry = {};live.add(entry);return () => {live.delete(entry);};};
  const registerFixedInputEditor = () => {if (refuse) throw new Error('refused');return add();};
  const host = scratchHost({apiVersion: 1, registerFixedInputEditor, registerSourceEditor: add});vi.stubGlobal('Scratch', host);
  const emit = (event: string) => {for (const f of [...host.callbacks.get(event) ?? []]) f();};
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    new CameraCalibrationExtension({});
    const count = live.size;
    expect(count).toBeGreaterThan(0);
    emit('RUNTIME_DISPOSED');refuse = true;
    expect(() => emit('PROJECT_LOADED')).not.toThrow();
    expect(live.size).toBe(0);expect(error).toHaveBeenCalledTimes(1);
    refuse = false;emit('RUNTIME_DISPOSED');emit('PROJECT_LOADED');
    expect(live.size).toBe(count);
  } finally {error.mockRestore();vi.unstubAllGlobals();}
});

it('names every input in the editor language without changing what is saved',()=>{
 const controls=(japanese:boolean)=>createFixedInputEditors(japanese).flatMap(o=>o.bindings.map(b=>({key:o.opcodes[0]!.slice(o.extensionId.length+1)+'.'+b.argument,argument:b.argument,...b.control!})));
 const ja=controls(true);const en=controls(false);
 for(const [index,item] of ja.entries()){const other=en[index]!;expect(item.label,item.key).toMatch(/[ぁ-んァ-ヶ一-龠]/);expect(other.label,item.key).toMatch(/^[ -~µ×]+$/);expect(other.label).not.toBe(item.argument);expect(item.help===undefined).toBe(other.help===undefined);expect(item.choices).toEqual(other.choices);expect(item.kind).toBe(other.kind);}
 expect(ja.find(x=>x.key==='startCameraCalibration.MARKER_METERS')).toMatchObject({label:'マーカーの一辺（m）',help:'マスの一辺より小さくします。'});
});
