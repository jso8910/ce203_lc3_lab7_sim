'use client';
import { useEffect, useRef, useState } from 'react';
import { assemble, hex, type Image } from '../lib/lc3';
import { BuzzerAudio } from '../lib/audio';
import type { Command, Snapshot } from '../lib/protocol';
const NOTES = ['A','A♯','B','C','C♯','D','D♯','F','G'];
const FREQUENCIES = [440,466,493,523,554,587,622,698,783];
const empty: Snapshot = {type:'snapshot', registers:Array(8).fill(0),pc:0x3000,cc:2,running:false,halted:false,waiting:false,instructions:0,output:'',error:'',devices:[0,0,0,0,0],memory:Array(32).fill(0),memoryStart:0x3000,active:0};
function parseWord(text:string) { const s=text.trim(); const n=/^x[\da-f]+$/i.test(s) ? parseInt(s.slice(1),16) : /^0x[\da-f]+$/i.test(s) ? parseInt(s.slice(2),16) : /^#?-?\d+$/.test(s) ? Number(s.replace('#','')) : NaN; if(!Number.isInteger(n)||n < -32768||n>65535) throw Error('Enter a 16-bit value, e.g. x3000 or #440.'); return n & 65535; }
function highlight(line:string) { return line.split(/(;.*$|\b(?:R[0-7]|ADD|AND|NOT|LDI?|LDR|LEA|STI?|STR|BR[NZP]*|JSRR?|JMP|RET|HALT|GETC|OUT|PUTS|IN|PUTSP)\b|\.[A-Z]+|#[+-]?\d+|\bx[\da-f]+\b)/gi).map((part,i)=><span key={i} className={part.startsWith(';')?'comment':/^(R[0-7]|#|x[\da-f])/i.test(part)?'literal':/^(\.|ADD|AND|NOT|LD|LEA|ST|BR|JS|JMP|RET|HALT|GETC|OUT|PUTS|IN|PUTSP)/i.test(part)?'opcode':''}>{part}</span>); }
export default function Page() {
    const [source,setSource]=useState(''), [loadedSource,setLoadedSource]=useState(''), [state,setState]=useState(empty);
    const [image,setImage]=useState<Image|null>(null), [message,setMessage]=useState(''), [breaks,setBreaks]=useState<number[]>([]), [memoryStart,setMemoryStart]=useState(0x3000),[address,setAddress]=useState('x3000');
    const [muted,setMuted]=useState(false),[volume,setVolume]=useState(.35),[audioReady,setAudioReady]=useState(false),[lineColors,setLineColors]=useState(false),[binary,setBinary]=useState(false);
    const [columnSizes,setColumnSizes]=useState<[number,number,number]|null>(null);
    const worker=useRef<Worker|null>(null),audio=useRef<BuzzerAudio|null>(null),overlay=useRef<HTMLPreElement|null>(null),editor=useRef<HTMLTextAreaElement|null>(null),gutter=useRef<HTMLDivElement|null>(null);
    const sourcePanel=useRef<HTMLElement|null>(null),inspectionPanel=useRef<HTMLElement|null>(null),peripherals=useRef<HTMLElement|null>(null);
    const resizeDrag=useRef<{index:number;startX:number;widths:[number,number,number]}|null>(null);
    const send=(cmd:Command)=>worker.current?.postMessage(cmd);
    useEffect(()=> {
        const w=new Worker(new URL('../lib/engine.worker.ts',import.meta.url)); worker.current=w;
        w.onmessage=(event:MessageEvent<Snapshot>)=>setState(event.data);
        audio.current=new BuzzerAudio();
        try { const saved=localStorage.getItem('lc3-keypad-student-source-v1'); if(saved) setSource(saved); } catch {}
        const release=()=>{w.postMessage({type:'key',key:0,down:false});};
        const visibility=()=>{if(document.hidden){release();w.postMessage({type:'pause'}); audio.current?.update(0,false,0);}};
        const down=(e:KeyboardEvent)=>{if((e.target as HTMLElement).closest('textarea,input,select,[contenteditable]')||e.ctrlKey||e.metaKey||e.altKey)return;if(/^[1-9]$/.test(e.key)){e.preventDefault();if(!e.repeat)w.postMessage({type:'key',key:Number(e.key),down:true});}};
        const up=(e:KeyboardEvent)=>{if(/^[1-9]$/.test(e.key))w.postMessage({type:'key',key:Number(e.key),down:false});};
        window.addEventListener('keydown',down);window.addEventListener('keyup',up);window.addEventListener('blur',release);document.addEventListener('visibilitychange',visibility);
        return ()=>{w.terminate();audio.current?.dispose();window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',release);document.removeEventListener('visibilitychange',visibility);};
    },[]);
    useEffect(()=>{try{localStorage.setItem('lc3-keypad-student-source-v1',source);}catch{}},[source]);
    useEffect(()=>{const addresses=image?Object.entries(image.lines).filter(([,line])=>breaks.includes(line)).map(([addr])=>Number(addr)):[];send({type:'configure',breakpoints:addresses,memoryStart});},[breaks,image,memoryStart]);
    const sounding=state.running&&state.devices[3]!==0&&state.devices[2]>0;
    useEffect(()=>{audio.current?.update(state.devices[2],sounding&&!muted,volume);},[state.devices,sounding,muted,volume,audioReady]);
    function getColumnWidths():[number,number,number]|null {
        const source=sourcePanel.current,inspection=inspectionPanel.current,keypad=peripherals.current;
        if(!source||!inspection||!keypad)return null;
        return [source.getBoundingClientRect().width,inspection.getBoundingClientRect().width,keypad.getBoundingClientRect().width];
    }
    function resizeColumns(index:number,delta:number,widths:[number,number,number]) {
        const total=widths[0]+widths[1]+widths[2];
        let next:[number,number,number];
        if(index===0){
            const sourceWidth=Math.min(total-520,Math.max(Math.min(220,total-520),widths[0]+delta));
            next=[sourceWidth,total-sourceWidth-widths[2],widths[2]];
        }else{
            const memoryWidth=Math.min(total-widths[0]-220,Math.max(300,widths[1]+delta));
            next=[widths[0],memoryWidth,total-widths[0]-memoryWidth];
        }
        setColumnSizes([next[0]/total*100,next[1]/total*100,next[2]/total*100]);
    }
    function startColumnResize(index:number,event:React.PointerEvent<HTMLButtonElement>) {
        const widths=getColumnWidths();
        if(!widths)return;
        resizeDrag.current={index,startX:event.clientX,widths};
        event.currentTarget.setPointerCapture(event.pointerId);
    }
    async function enableAudio(){try{await audio.current?.enable();setAudioReady(true);}catch{setMessage('Audio is unavailable. The device registers still work.');}}
    function load(){try{const next=assemble(source);send({type:'load',image:next});setImage(next);setLoadedSource(source);setMessage(`Loaded ${next.words.length} words at ${hex(next.origin)}.`);setMemoryStart(next.origin);setAddress(hex(next.origin));}catch(e){setMessage((e as Error).message);}}
    function edit(target:'register'|'memory'|'pc',index:number,current:number){const value=window.prompt('Enter a value (hex xFFFF or decimal #123)',hex(current));if(value===null)return;try{send({type:'edit',target,index,value:parseWord(value)});}catch(e){setMessage((e as Error).message);}}
    function download(){const url=URL.createObjectURL(new Blob([source],{type:'text/plain'}));const a=document.createElement('a');a.href=url;a.download='keypad.asm';a.click();URL.revokeObjectURL(url);}
    const currentLine=image?.lines[state.pc];
    const status=!image?'Not loaded':state.error?'Fault':state.halted?'Halted':state.running?(state.waiting?'Waiting for input':'Running'):'Paused';
    const sourceAddresses: Record<number,string> = {};
    if(image) for(const [address,line] of Object.entries(image.lines)) if(!sourceAddresses[line]) sourceAddresses[line]=hex(Number(address));
    const loadedLines=loadedSource.split('\n');
    const lineColor=(line:number)=>`hsl(${(line*67)%360} 30% 24% / 0.32)`;
    return <main>
        <header>
            <h1>LC-3 <span>Keypad</span><small>Lab 7 · 2nd ed. ISA</small></h1>
            <div className="header-tools">
                <label className="text-button">Upload .asm<input type="file" accept=".asm,.txt" onChange={async e=>{const file=e.target.files?.[0];if(file){if(file.size>1024*1024){setMessage('Source files must be under 1 MB.');return;}setSource(await file.text());}e.target.value='';}}/></label>
                <button onClick={download}>Download</button>
                <label className="check"><input type="checkbox" checked={lineColors} onChange={e=>setLineColors(e.target.checked)}/>Line colours</label>
            </div>
            <span className="assembly-state">{!image?'No program loaded':source===loadedSource?`${image.words.length} words loaded`:'Source changed — assemble to load'}</span>
        </header>
        <div className="tool-layout" style={columnSizes?{'--source-size':`${columnSizes[0]}fr`,'--memory-size':`${columnSizes[1]}fr`,'--keypad-size':`${columnSizes[2]}fr`} as React.CSSProperties:undefined}>
        <div className="workspace">
            <section className="source-panel" ref={sourcePanel}>
                <div className="section-bar"><h2>Source</h2><span>keypad.asm</span><span className="section-end">Click a line number to set a breakpoint</span></div>
                <div className="editor-shell"><div className="gutter" ref={gutter}>{source.split('\n').map((_,i)=><button title={`Toggle breakpoint at line ${i+1}`} aria-label={`Breakpoint line ${i+1}`} aria-pressed={breaks.includes(i+1)} key={i} className={(breaks.includes(i+1)?'breakpoint ':'')+(source===loadedSource&&currentLine===i+1?'current':'')} onClick={()=>setBreaks(b=>b.includes(i+1)?b.filter(n=>n!==i+1):[...b,i+1])}><span>{i+1}</span><small>{source===loadedSource ? sourceAddresses[i+1] || '' : ''}</small></button>)}</div><div className="editor-content"><pre aria-hidden="true" ref={overlay}>{source.split('\n').map((line,i)=><div style={lineColors ? {backgroundColor:lineColor(i+1)} : undefined} className={source===loadedSource&&currentLine===i+1?'current-line':''} key={i}>{highlight(line)||' '}{line===''?' ':''}</div>)}</pre><textarea ref={editor} aria-label="Assembly source" placeholder="Write your LC-3 program here, or upload an .asm file." spellCheck={false} value={source} onChange={e=>setSource(e.target.value)} onScroll={e=>{if(overlay.current){overlay.current.scrollTop=e.currentTarget.scrollTop;overlay.current.scrollLeft=e.currentTarget.scrollLeft;}if(gutter.current)gutter.current.scrollTop=e.currentTarget.scrollTop;}} onKeyDown={e=>{if(e.key==='Tab'){e.preventDefault();const start=e.currentTarget.selectionStart,end=e.currentTarget.selectionEnd;setSource(source.slice(0,start)+'    '+source.slice(end));requestAnimationFrame(()=>{editor.current?.setSelectionRange(start+4,start+4);});}}}/></div></div>

            </section>
            <section className="inspection-panel" ref={inspectionPanel}>
                <div className="section-bar">
                    <h2>Memory</h2>
                    <label className="check section-end"><input type="checkbox" checked={binary} onChange={e=>setBinary(e.target.checked)}/>Binary</label>
                </div>
                <div className="inspection-content">
                        <form className="memory-search" onSubmit={e=>{e.preventDefault();try{setMemoryStart(Math.min(65504,parseWord(address)));}catch(e){setMessage((e as Error).message);}}}>
                            <label>Address <input aria-label="Memory address" value={address} onChange={e=>setAddress(e.target.value)}/></label><button>Go</button>
                            <button type="button" onClick={()=>{setMemoryStart(Math.max(0,memoryStart-32));setAddress(hex(Math.max(0,memoryStart-32)));}}>Previous</button>
                            <button type="button" onClick={()=>{setMemoryStart(Math.min(65504,memoryStart+32));setAddress(hex(Math.min(65504,memoryStart+32)));}}>Next</button>
                            <button type="button" onClick={()=>{setMemoryStart(Math.min(65504,state.pc));setAddress(hex(state.pc));}}>Go to PC</button>
                        </form>
                        <div className="memory-scroll"><table className="memory-table"><thead><tr><th aria-label="Current instruction"/><th>Address</th><th>Hex</th>{binary&&<th>Binary</th>}<th>Dec</th><th>Source</th><th>Line</th></tr></thead><tbody>{state.memory.map((v,i)=>{
                            const address=state.memoryStart+i,line=image?.lines[address],current=address===state.pc;
                            return <tr key={address} className={current?'pc-row':''} style={lineColors&&line?{backgroundColor:lineColor(line)}:undefined}><td>{current?'▸':''}</td><td>{hex(address)}</td><td><button title="Edit word while paused" disabled={state.running} onClick={()=>edit('memory',address,v)}>{hex(v)}</button></td>{binary&&<td className="binary-word">{v.toString(2).padStart(16,'0').replace(/(.{4})(?=.)/g,'$1 ')}</td>}<td>{v>32767?v-65536:v}</td><td className="source-word">{line?loadedLines[line-1]?.trim():''}</td><td>{line||''}</td></tr>;
                        })}</tbody></table></div>
                        <div className="table-note">Memory values are live. Click a word to edit while paused.</div>
                </div>
            </section>
        </div>
        <section className="machine-panel">
            <div className="section-bar"><h2>Machine</h2><span className={'status '+(state.running?'live':'')}>{status}</span><span className="section-end">{state.instructions.toLocaleString()} instructions</span></div>
            <div className="transport"><button className="primary" onClick={load}>Assemble &amp; load</button><button disabled={!image||state.halted||!!state.error} onClick={()=>{if(state.running)send({type:'pause'});else{void enableAudio();send({type:'run'});}}}>{state.running?'Ⅱ Pause':'▶ Run'}</button><button disabled={!image||state.running||state.halted||!!state.error} onClick={()=>send({type:'step'})}>Step</button><button disabled={!image||state.running||state.halted||!!state.error} onClick={()=>send({type:'next'})}>Next</button><button disabled={!image} onClick={()=>send({type:'reset'})}>Reset</button></div>
            <div className={'message '+(state.error||message.startsWith('Line')?'error':'')} role="status">{state.error||message||(image?'Program loaded. Run or step to execute.':'Write or upload your program, then assemble & load.')}</div>
            <div className="register-grid">{state.registers.map((v,i)=><button disabled={state.running} key={i} onClick={()=>edit('register',i,v)}><span>R{i}</span><strong>{hex(v)}</strong><small>{v>32767?v-65536:v}</small></button>)}<button disabled={state.running} onClick={()=>edit('pc',0,state.pc)}><span>PC</span><strong>{hex(state.pc)}</strong></button><div className="cc-register"><span>CC</span><div>{['N','Z','P'].map((flag,i)=><b key={flag} className={state.cc===[4,2,1][i]?'selected':''}>{flag}</b>)}</div></div></div>
        </section>
        <section className="peripherals" ref={peripherals}>
            <div className="device-panel"><div className="section-bar"><h2>Keypad &amp; speaker</h2><span>Hold keys 1–9 or use the touch pads</span></div><div className="bench">
                    <div className="hardware"><div className="keypad-control">
                        <div className="keys">{NOTES.map((note,i)=><button key={note} className={'key '+(state.active===i+1?'pressed':'')} aria-label={`Key ${i+1}, ${note}, ${FREQUENCIES[i]} hertz`} aria-pressed={state.active===i+1} onPointerDown={e=>{e.preventDefault();e.currentTarget.focus();try{e.currentTarget.setPointerCapture(e.pointerId);}catch{}send({type:'key',key:i+1,down:true});}} onPointerUp={()=>send({type:'key',key:i+1,down:false})} onPointerCancel={()=>send({type:'key',key:i+1,down:false})} onLostPointerCapture={()=>send({type:'key',key:i+1,down:false})} onKeyDown={e=>{if((e.key===' '||e.key==='Enter')&&!e.repeat){e.preventDefault();send({type:'key',key:i+1,down:true});}}} onKeyUp={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();send({type:'key',key:i+1,down:false});}}} onBlur={()=>send({type:'key',key:i+1,down:false})}><strong>{i+1}</strong><span>{note}</span></button>)}</div>
                        </div>
                        <div className="speaker-module"><div className={'buzzer '+(sounding?'buzzing':'')} aria-label={sounding?'Buzzer active':'Buzzer silent'}>
                            <svg viewBox="0 0 80 64" aria-hidden="true"><path className="speaker-cone" d="M13 24H26L43 11V53L26 40H13Z"/><path className="sound-wave" d="M53 22Q63 32 53 42M62 14Q80 32 62 50"/></svg>
                        </div>
                        <div className="buzzer-caption"><span>Speaker</span><strong>{state.devices[3]&&state.devices[2]?`${state.devices[2]} Hz`:'Silent'}</strong><small>{state.devices[3]?'Output enabled':'Output disabled'}</small></div></div>
                    </div>
                <div className="audio-controls"><button className="audio-toggle" onClick={()=>{if(!audioReady)void enableAudio();else setMuted(!muted);}}>{!audioReady?'Enable audio':muted?'Unmute':'Mute'}</button><label>Volume <input aria-label="Volume" type="range" min="0" max="1" step=".01" value={volume} onChange={e=>setVolume(Number(e.target.value))}/></label></div>

            </div></div>
            <div className="io-panel"><div className="section-bar"><h2>Device registers</h2><span>Memory-mapped I/O</span></div><table className="io-table"><thead><tr><th>Register</th><th>Address</th><th>Value</th><th>Meaning</th></tr></thead><tbody>{['KPDR','KPSR','FGDR','FGCR','GLCR'].map((name,i)=><tr key={name}><th>{name}</th><td>{['x4400','x4402','x4408','x440A','x4600'][i]}</td><td data-testid={name}>{hex(state.devices[i])}</td><td>{[state.devices[0]?`Key ${String.fromCharCode(state.devices[0])}`:'No key pressed',`${state.devices[1]} ms`,`${state.devices[2]} Hz`,state.devices[3]?'Enabled':'Disabled',`${state.devices[4]} ms`][i]}</td></tr>)}</tbody></table><p className="io-note">The keypad writes KPDR. Your program controls the speaker through FGDR and FGCR.</p></div>
        </section>
        <button type="button" className="column-resizer source-memory-resizer" aria-label="Resize Source and Memory panels" onPointerDown={e=>startColumnResize(0,e)} onPointerMove={e=>{const drag=resizeDrag.current;if(drag?.index===0)resizeColumns(0,e.clientX-drag.startX,drag.widths);}} onPointerUp={()=>{resizeDrag.current=null;}} onPointerCancel={()=>{resizeDrag.current=null;}} onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();const widths=getColumnWidths();if(widths)resizeColumns(0,e.key==='ArrowRight'?16:-16,widths);}}}/>
        <button type="button" className="column-resizer memory-keypad-resizer" aria-label="Resize Memory and Keypad panels" onPointerDown={e=>startColumnResize(1,e)} onPointerMove={e=>{const drag=resizeDrag.current;if(drag?.index===1)resizeColumns(1,e.clientX-drag.startX,drag.widths);}} onPointerUp={()=>{resizeDrag.current=null;}} onPointerCancel={()=>{resizeDrag.current=null;}} onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();const widths=getColumnWidths();if(widths)resizeColumns(1,e.key==='ArrowRight'?16:-16,widths);}}}/>
        </div>
        <details className="help"><summary>Usage &amp; supported LC-3 features</summary><p>Assemble &amp; load installs the editor’s source. Run executes that loaded program; pad presses only change KPDR. A key pressed while paused stays in KPDR until the next instruction executes or the program is reset. Reset restores the last assembled image. Click line numbers for breakpoints and paused register or memory values to edit. Breakpoints apply to the loaded source.</p><p>Timers count real milliseconds while running and freeze while paused or stepping. KPSR clears to zero on release, except for a key pressed while paused, which remains until execution advances or reset. Background tabs pause automatically. Pausing silences audio without clearing FGCR. This is an instruction-level model, not a cycle-accurate implementation.</p><p>Standard user instructions and GETC, OUT, PUTS, IN, PUTSP, HALT are supported. Console traps are handled by the engine, but no console interface is provided. HALT prints a message in engine output. LEA updates condition codes under the second-edition ISA. Supervisor mode, RTI, interrupts, and custom trap handlers are not implemented. Device input registers are read-only to program stores. Audio frequencies above the browser’s Nyquist limit are silent.</p></details>
    </main>;
}
