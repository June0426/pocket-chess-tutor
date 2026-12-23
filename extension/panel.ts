import {boardFrame, arrowLayer} from './board-frame'
import {SQUARES} from 'chess.js'
import {compare,type Line} from '../src/engine'
import {explain} from '../src/teach'
import {contrast,habit} from '../src/contrast'
declare const chrome:any
const $=(s:string)=>document.querySelector(s) as HTMLElement
const history=document.querySelector('select')!, article=$('article'),section=$('section')
async function analyzeLocal(fen:string,move?:string):Promise<Line>{
 const result=await chrome.runtime.sendMessage({target:'relay',fen,move})
 if(!result?.line)throw new Error(result?.error||'引擎文档未返回线路。')
 console.debug('[Stockfish UCI]',(result.trace||[]).join(' | '))
 return result.line
}
let data:any={},token=0,tab='',branch='mine',cursor=0,line:Line|undefined,start='',port:any
let wrong = false, overview = ''
const marks = document.querySelector<HTMLInputElement>('#marks')!
marks.onchange = draw
function reset(){token++;line=undefined;section.hidden=true;tab='';article.textContent=data.error||'选择上方功能查看讲解。';document.querySelectorAll('.on').forEach(b=>b.classList.remove('on'))}
function connect(){
 port=chrome.runtime.connect({name:'panel'})
 port.onDisconnect.addListener(()=>{data={error:'正在重新连接谜题页…'};reset();setTimeout(connect,500)})
 port.onMessage.addListener((s:any)=>{
 // The page briefly loses its move tree during a redraw. Keep the last
 // verified explanation readable, while blocking new requests until ready.
 if(s.error && s.id && s.id===data.id && data.fen){
   data={...data,error:s.error};$('#status').textContent=s.error;return
 }
 const old=data;data=s
 if(old.id && old.id===s.id && old.fen===s.fen && old.progress===s.progress && !s.error && JSON.stringify(old.records)===JSON.stringify(s.records)) {
   $('#status').textContent='#'+s.id+' · '+(s.fen.split(' ')[1]==='w'?'白':'黑')+'方走棋 · 已推进 '+s.progress+' 半回合'
   if(line && !section.hidden)draw();return
 }
 reset()
 if(old.id!==s.id){branch='mine';start='';overview='';cursor=0;$('#board').replaceChildren();$('#step').textContent=''}
 const prior=history.value
 history.replaceChildren(new Option('当前局面',''))
 for(const r of s.records||[])history.add(new Option('第 '+r.seq+' 次 · '+r.san+'（'+r.from+' → '+r.to+'）',String(r.seq)))
 history.value=old.id===s.id&&old.records?.length===s.records?.length?prior:String(s.records?.at(-1)?.seq||'')
 $('#status').textContent=s.error||('#'+s.id+' · '+(s.fen.split(' ')[1]==='w'?'白':'黑')+'方走棋 · 已推进 '+s.progress+' 半回合')
 })
}
connect()
$('#close').onclick=()=>port.postMessage('close')
history.onchange=reset
function draw(){
 if(!line)return
 const {board:c,arrows,caption}=boardFrame(start,line.moves,cursor,wrong)
 const squares=data.orientation==='black'?[...SQUARES].reverse():SQUARES
 const board=$('#board');board.replaceChildren()
 const [route, relation]=arrows
 squares.forEach((s,i)=>{
   const cell=document.createElement('i')
   if((i+Math.floor(i/8))%2)cell.classList.add('dark')
   if(marks.checked){
     if(s===route.from||s===route.to)cell.classList.add(route.role,s===route.from?'origin':'target')
     else if(relation && (s===relation.from||s===relation.to))cell.classList.add('relation','target')
   }
   const p=c.get(s);if(p){const img=new Image();img.src='pieces/'+p.color+p.type.toUpperCase()+'.svg';img.alt='';cell.append(img)}
   const label=document.createElement('b');label.textContent=s;cell.append(label);board.append(cell)
 })
 if(marks.checked)board.append(arrowLayer(arrows,squares,!cursor))
 $('#step').textContent=caption
 article.textContent=cursor>1?'线路讲解 · '+explain(start,line.moves.slice(0,cursor)).steps.at(-1):overview
 ;(document.querySelector('#prev') as HTMLButtonElement).disabled=!cursor
 ;(document.querySelector('#next') as HTMLButtonElement).disabled=cursor===line.moves.length
}
$('#prev').onclick=()=>{if(cursor){cursor--;draw()}}
$('#next').onclick=()=>{if(line&&cursor<line.moves.length){cursor++;draw()}}
async function analyze(choice:string){
 reset();const seq=token;tab=choice
 document.querySelector('[data-tab="'+choice+'"]')?.classList.add('on')
 if(data.error||!data.fen)return
 const rec=data.records.find((r:any)=>String(r.seq)===history.value)
 if(choice==='mine'&&!rec){article.textContent='本题尚未选中错着。请从历史记录选择，或在原棋盘试走。';return}
 if(choice!=='line')branch=choice==='mine'?'mine':'best'
 start=rec?.fen||data.fen
 article.textContent='正在本机分析…'
 try{
 const best=await analyzeLocal(start)
 if(seq!==token)return
 const need=rec&&(choice==='mine'||choice==='best'||choice==='line'&&branch==='mine')
 const mine=need?(rec.uci===best.moves[0]?best:await analyzeLocal(start,rec.uci)):undefined
 if(seq!==token)return
 line=choice==='mine'||choice==='line'&&branch==='mine'&&mine?mine:best
 if(!line)return
 const lesson=explain(start,line.moves)
 if(choice==='hint'){line=undefined;$('#board').replaceChildren();article.textContent=lesson.watch;return}
 const comparison=mine?contrast(start,mine.moves,best.moves):''
 const verdict=mine?compare(best.score,mine.score).text:''
 article.textContent=[choice==='line'?(line===best?'推荐线路':'尝试线路'):lesson.title,lesson.body,comparison,verdict,habit(lesson.tags),lesson.tags.length?'':'更深的战术原因暂时无法确认。'].filter(Boolean).join('\n')
 wrong=Boolean(rec && (choice==='mine' || choice==='line' && branch==='mine'))
 overview=article.textContent || '';cursor=0;section.hidden=false;draw()
 }catch(e){if(seq===token)article.textContent=(e as Error).message+' 可点上方按钮重试。'}
}
document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach(b=>b.onclick=()=>analyze(b.dataset.tab!))
