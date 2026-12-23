import {Chess} from 'chess.js'
declare const chrome:any
const selector='main.puzzle:is(.puzzle-play,.puzzle-replay):not(.puzzle--streak)'
let host:HTMLElement, button:HTMLButtonElement, frame:HTMLIFrameElement,port:any
let id='',last='',sent='',records:any[]=[], serial=0,state:any
let cache=new Map<string,{san:string,fen:string,move:any}>()
// Per-tab preference also survives a full navigation to the next puzzle.
const openKey='pocket-chess-tutor:panel-open'
let expanded=sessionStorage.getItem(openKey)==='1'
function showPanel(open:boolean){
 expanded=open
 sessionStorage.setItem(openKey,open?'1':'0')
 if(open&&!frame.src)frame.src=chrome.runtime.getURL('panel.html')
 frame.hidden=!open
}
function publish(){
 const data=JSON.stringify(state)
 if(data===sent)return
 sent=data;port?.postMessage(state)
}
function connect(){
 port=chrome.runtime.connect({name:'capture'})
 sent='';if(state)publish()
 port.onMessage.addListener((m:string)=>{if(m==='close')showPanel(false)})
 port.onDisconnect.addListener(()=>{port=null;if(host?.isConnected)setTimeout(()=>{if(!port&&host?.isConnected)connect()},250)})
}
function mount(){
 host=document.createElement('div');host.id='pocket-chess-tutor';host.style.cssText='position:fixed;bottom:14px;right:14px;z-index:2147483646'
 const root=host.attachShadow({mode:'closed'})
 const css=document.createElement('style')
 css.textContent='button{border:0;border-radius:24px;background:#215b46;color:white;font:600 15px system-ui;padding:12px 19px;box-shadow:0 2px 10px #0004;touch-action:none;cursor:pointer}iframe{position:fixed;right:10px;top:8px;width:min(365px,94vw);height:min(680px,80vh);border:1px solid #a4b7ab;border-radius:14px;background:white;box-shadow:0 6px 28px #0003}iframe[hidden]{display:none}@media(max-width:760px){iframe{top:auto;bottom:60px;height:60dvh}}'
 button=document.createElement('button');button.textContent='口袋棋师'
 frame=document.createElement('iframe');frame.title='口袋棋师教学面板';frame.hidden=true
 let drag:any,moved=false
 button.onpointerdown=e=>{let b=host.getBoundingClientRect();drag=[e.clientX,e.clientY,b.left,b.top];moved=false;button.setPointerCapture(e.pointerId)}
 button.onpointermove=e=>{if(!drag)return;let x=e.clientX-drag[0],y=e.clientY-drag[1];if(!moved&&Math.hypot(x,y)<5)return;moved=true;host.style.right=host.style.bottom='auto';host.style.left=Math.max(0,Math.min(innerWidth-button.offsetWidth,drag[2]+x))+'px';host.style.top=Math.max(0,Math.min(innerHeight-button.offsetHeight,drag[3]+y))+'px'}
 button.onpointerup=button.onpointercancel=()=>{drag=null}
 button.onclick=()=>{if(moved){moved=false;return}showPanel(true)}
 root.append(css,button,frame);document.body.append(host);showPanel(expanded);if(!port)connect()
}
function clear(){last='';cache.clear();records=[];serial=0}
let detachTimer:ReturnType<typeof setTimeout>|undefined
function unmount(){
 if(!host?.isConnected)return
 showPanel(false);host.remove();clear();state=null;id='';port?.disconnect();port=null
}
function sync(){
 const main=document.querySelector(selector)
 if(!/^\/(?:[a-z]{2}(?:-[A-Z]{2})?\/)?training(?:\/|$)/.test(location.pathname)||/\/(?:streak|storm|racer|challenge)(?:\/|$)/i.test(location.pathname)||document.querySelector('main.puzzle--streak')){
  clearTimeout(detachTimer);detachTimer=undefined;unmount()
  return
 }
 // A redraw can temporarily detach the puzzle root or its mode class.
 // Keep the iframe alive, but invalidate analysis until the position is verified.
 if(!main){
   if(host?.isConnected){
     state={id,error:'正在等待谜题页面就绪。',records};publish()
     if(detachTimer===undefined)detachTimer=setTimeout(()=>{
       detachTimer=undefined
       if(!document.querySelector(selector) && document.querySelector('main:not(.puzzle)'))unmount()
     },500)
   }
   return
 }
 clearTimeout(detachTimer);detachTimer=undefined
 const link=main.querySelector('.puzzle__side__metas .infos.puzzle a[href*="/training/"]')
 const found=link?.getAttribute('href')?.match(/\/training\/([a-zA-Z0-9]{5})$/)?.[1]||''
 if(found && id!==found){clear();id=found}
 if(!host?.isConnected)mount()
 try{
  const tree=main.querySelector('.puzzle__moves .tview2')
  const active=tree?.querySelector('move.active[p]'), origin=tree?.querySelector('move.current[p]')?.getAttribute('p')
  const path=active?.getAttribute('p')
  const orient=main.querySelector('.puzzle__board .orientation-black,.puzzle__board.orientation-black')?'black':main.querySelector('.puzzle__board .orientation-white,.puzzle__board.orientation-white')?'white':null
  if(!found||!tree||!active||!origin||!path||path.length%2||!path.startsWith(origin)||!orient)throw Error()
  const nodes=new Map(Array.from(tree.querySelectorAll('move[p]'),n=>[n.getAttribute('p'),n]))
  let fen=new Chess().fen(),before=fen,move
  for(let i=2;i<=path.length;i+=2){
   const prefix=path.slice(0,i),node=nodes.get(prefix)
   const san=node&&Array.from(node.childNodes).filter(n=>n.nodeType===3).map(n=>n.textContent).join('').trim()
   if(!san)throw Error()
   before=fen
   let item=cache.get(prefix)
   if(!item){const c=new Chess(fen);const m=c.move(san,{strict:true});item={fen:c.fen({forceEnpassantSquare:true}),san,move:{uci:m.lan,piece:m.piece,from:m.from,to:m.to,promotion:m.promotion,san:m.san}};cache.set(prefix,item)}
   if(item.san!==san)throw Error()
   fen=item.fen;move=item.move
  }
  const failed=active.classList.contains('fail'),progress=(path.length-origin.length)/2
  // Only a direct transition from the parent to a site-marked failed child is a new attempt.
  if(failed&&last===path.slice(0,-2)&&main.querySelector('.puzzle__feedback.fail')&&progress>0){
    records.push({schema:1,seq:++serial,id,fen:before,...move,progress:progress-1,orientation:orient,verdict:'fail',at:Date.now()})
  }
  last=path
  state={id,orientation:orient,fen:failed?before:fen,progress:failed?progress-1:progress,records}
 }catch{last='';state={id,error:'尚未取得完整走棋记录或棋盘方向，请等待谜题就绪。',records}}
 button.textContent='口袋棋师'+(records.length?' · '+records.length:'')
 publish()
}
new MutationObserver(sync).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['class','p','href']})
sync()
