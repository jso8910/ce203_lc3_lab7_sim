import { Machine, type Image } from './lc3';
import type { Command, Snapshot } from './protocol';
const machine = new Machine();
const INSTRUCTIONS_PER_SECOND = 100000;
let image: Image | null = null, running = false, pausedKey = false, nextReturnAddress: number | null = null, breakpoints: number[] = [], memoryStart = 0x3000, error = '', last = performance.now(), skipBreakpoint = -1;
function snapshot() {
    const state: Snapshot = { type:'snapshot', registers:Array.from(machine.registers), pc:machine.pc, cc:machine.cc, running, halted:machine.halted, waiting:machine.waiting, instructions:machine.instructions, output:machine.output, error, devices:[0x4400,0x4402,0x4408,0x440a,0x4600].map(a=>machine.read(a)), memory:Array.from(machine.memory.slice(memoryStart,memoryStart+32)), memoryStart, active:machine.active };
    postMessage(state);
}
function step() {
    const instructions = machine.instructions;
    try { machine.step(); } catch(e) { error = (e as Error).message; running = false; nextReturnAddress = null; }
    if(pausedKey && machine.instructions !== instructions) { machine.key(0,false); pausedKey = false; }
    if(machine.halted) { running = false; nextReturnAddress = null; }
    if(nextReturnAddress !== null && machine.pc === nextReturnAddress) { running = false; nextReturnAddress = null; }
}
self.onmessage = (event: MessageEvent<Command>) => {
    const cmd = event.data;
    if(cmd.type === 'load') { image=cmd.image; machine.load(image); running=false; pausedKey=false; nextReturnAddress=null; error=''; }
    if(cmd.type === 'reset' && image) { machine.load(image); running=false; pausedKey=false; nextReturnAddress=null; error=''; }
    if(cmd.type === 'run' && image && !machine.halted && !error) { nextReturnAddress=null; skipBreakpoint=machine.pc; running=true; last=performance.now(); }
    if(cmd.type === 'pause') { running=false; nextReturnAddress=null; }
    if(cmd.type === 'step' && image && !running && !error) step();
    if(cmd.type === 'next' && image && !running && !error) {
        if(machine.read(machine.pc) >>> 12 === 4) {
            nextReturnAddress = machine.pc + 1 & 65535;
            skipBreakpoint = machine.pc;
            running = true;
            last = performance.now();
        } else {
            nextReturnAddress = null;
            step();
        }
    }
    if(cmd.type === 'key') {
        if(cmd.down) { machine.key(cmd.key,true); if(!running) pausedKey=true; }
        else if(!pausedKey) machine.key(cmd.key,false);
    }
    if(cmd.type === 'input') machine.input += cmd.text;
    if(cmd.type === 'configure') { breakpoints=cmd.breakpoints; memoryStart=Math.max(0,Math.min(65504,cmd.memoryStart)); }
    if(cmd.type === 'edit' && !running) {
        if(cmd.target === 'memory') machine.memory[cmd.index & 65535] = cmd.value;
        if(cmd.target === 'register') machine.registers[cmd.index & 7] = cmd.value;
        if(cmd.target === 'pc') machine.pc = cmd.value & 65535;
    }
    snapshot();
};
setInterval(()=> {
    const now = performance.now(), dt=now-last; last=now;
    if(!running) return;
    machine.tick(dt);
    const count = Math.min(50000, Math.max(1,Math.floor(INSTRUCTIONS_PER_SECOND*dt/1000)));
    for(let i=0;i<count && running;i++) {
        if(breakpoints.includes(machine.pc) && skipBreakpoint !== machine.pc) { running=false; nextReturnAddress=null; break; }
        skipBreakpoint=-1; step(); if(machine.waiting) break;
    }
    snapshot();
}, 16);
