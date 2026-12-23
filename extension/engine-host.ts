import {Engine} from '../src/engine'
declare const chrome:any
const sessions=new Map<number,Engine>()
const traces=new Map<number,string[]>()
async function diagnose(error:Error){
 // Some Chromium versions redact Worker ErrorEvent.message. Recheck the exact
 // packaged bytes in the extension document to retain fetch/compile errors.
 try{
   for(const ext of ['js','wasm']){
     const url=chrome.runtime.getURL('engine/stockfish-19-lite-single.'+ext)
     const r=await fetch(url)
     if(!r.ok)throw Error(r.status+' '+url)
     if(ext==='wasm')await WebAssembly.compile(await r.arrayBuffer())
   }
 }catch(cause){console.error('[Stockfish resource]',cause);return error.message+' · '+String(cause)}
 return error.message
}
chrome.runtime.onMessage.addListener((msg:any,sender:any,reply:any)=>{
 if(sender.id!==chrome.runtime.id||sender.url!==chrome.runtime.getURL('relay.js')||msg.target!=='engine-host')return
 let engine=sessions.get(msg.tab)
 if(msg.op==='cancel'){engine?.destroy();sessions.delete(msg.tab);traces.delete(msg.tab);reply({});return}
 if(!engine){
   const trace:string[]=[]
   traces.set(msg.tab,trace)
   engine=new Engine(chrome.runtime.getURL('engine/stockfish-19-lite-single.js'),line=>{
     trace.push(line);if(trace.length>12)trace.shift()
   })
   sessions.set(msg.tab,engine)
 }
 engine.analyze(msg.fen,msg.move).then(line=>reply({line,trace:traces.get(msg.tab)}),async error=>reply({error:await diagnose(error)}))
 return true
})
