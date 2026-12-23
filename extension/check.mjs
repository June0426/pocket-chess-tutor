import {chromium} from 'playwright-core'
import {resolve} from 'node:path'
import {mkdtempSync,mkdirSync,readdirSync,copyFileSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
import {Chess} from 'chess.js'
let dir=resolve('release/pocket-chess-tutor-extension')
if(process.argv.includes('--broken-wasm')){
 const copy=mkdtempSync(resolve(tmpdir(),'pocket-policy-'))
 function mirror(src,dest){for(const e of readdirSync(src,{withFileTypes:true})){const a=resolve(src,e.name),b=resolve(dest,e.name);if(e.isDirectory()){mkdirSync(b);mirror(a,b)}else copyFileSync(a,b)}}
 mirror(dir,copy);dir=copy
 writeFileSync(resolve(dir,'engine/stockfish-19-lite-single.wasm'),Buffer.from('broken wasm'))
}
const ctx=await chromium.launchPersistentContext('',{channel:'msedge',headless:true,args:['--disable-extensions-except='+dir,'--load-extension='+dir]})
try{
 const p=await ctx.newPage()
 const regression=process.argv.includes('--i6EKz')
 const puzzle=regression?'i6EKz':'00008'
 const url='https://lichess.org/training/'+puzzle
 ctx.on('console',m=>{if(m.text().includes('Stockfish'))console.log(m.text())})
 if(!process.argv.includes('--offline'))try{const response=await p.goto(url,{timeout:18000,waitUntil:'domcontentloaded'});await p.locator('main.puzzle .tview2').waitFor({timeout:6000});console.log('LIVE',response.status(),await p.locator('#pocket-chess-tutor').count())}catch(e){console.log('LIVE unavailable',p.url(),await p.title().catch(()=>''),e.message.slice(0,160))}
 const san=regression?'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Bd7 dxc5 Bxc5 b4 Bb6 b5 Na5 Bd3 Ne7 O-O Rc8 Re1 Qc7 a4 O-O Bxh7+ Kxh7 Ng5+ Kg6 Qg4 f5 exf6 Kxf6 Rxe6+ Bxe6'.split(' '):['e4','e5','Bc4','Nc6','Qh5','Nf6']
 const path='aa'.repeat(san.length)
 const html='<main class="puzzle puzzle-play"><aside class="puzzle__side__metas"><div class="infos puzzle"><a href="/training/00008">#00008</a></div></aside><div class="puzzle__board"><div class="orientation-white"></div></div><div class="puzzle__feedback play"></div><div class="puzzle__moves"><div class="tview2">'+san.map((s,i)=>'<move p="'+('aa'.repeat(i+1))+'" class="'+(i===5?'active current':'')+'">'+s+'</move>').join('')+'</div></div></main>'
 const body=html.replaceAll('00008',puzzle).replace('class="active current"','class=""').replace('p="'+path+'" class=""','p="'+path+'" class="active current"')
 await p.route('https://lichess.org/**',r=>r.fulfill({contentType:'text/html',body}))
 await p.goto(url);await p.locator('#pocket-chess-tutor').waitFor({timeout:5000})
 await p.locator('#pocket-chess-tutor').click()
 // Closed shadow root: resolve the extension frame from its own URL.
 await p.waitForEvent('framenavigated',{predicate:f=>f.url().includes('panel.html'),timeout:1500}).catch(()=>{})
 const f=p.frames().find(f=>f.url().endsWith('/panel.html'));assert.ok(f,'extension panel')
 const status=f.locator('#status')
 await status.filter({hasText:puzzle}).waitFor()
 for(const [suffix,move] of regression?[['bb','Qf4+']]:[['bb','Qh4'],['cc','Qh3'],['bb','Qh4']]){
  await p.evaluate(([path,suffix,move])=>{
   document.querySelector('move.active').classList.remove('active')
   const tree=document.querySelector('.tview2');let n=tree.querySelector('[p="'+path+suffix+'"]')
   if(!n){n=document.createElement('move');n.setAttribute('p',path+suffix);n.textContent=move;tree.append(n)}
   n.className='active fail';document.querySelector('.puzzle__feedback').className='puzzle__feedback fail'
  },[path,suffix,move])
  await p.waitForTimeout(75)
  await p.evaluate(()=>{document.querySelector('move.active').classList.remove('active');document.querySelector('move.current').classList.add('active')})
  await p.waitForTimeout(75)
 }
 if(regression){
   if(process.argv.includes('--broken-wasm')){
     await f.locator('[data-tab=mine]').click()
     await f.locator('article').filter({hasText:/重试/}).waitFor()
     console.log('Actual browser exception:',await f.locator('article').innerText())
     assert.match(await f.locator('article').innerText(),/CompileError|magic word|Aborted|WebAssembly/i)
     await ctx.close();process.exit(0)
   }
   assert.match(await f.locator('select').innerText(),/Qf4\+.*g4.*f4/)
   for(const choice of ['mine','best','hint','line']){
     await f.locator('[data-tab='+choice+']').click()
     await f.waitForFunction(()=>!document.querySelector('article').textContent.includes('分析…'))
     const answer=await f.locator('article').innerText()
     console.log(choice,answer);assert.doesNotMatch(answer,/重试|无法启动|未返回/)
     if(choice==='hint'){
       assert.equal(await f.locator('section').isVisible(),false)
       assert.equal(await f.locator('#board svg').count(),0)
       continue
     }
     assert.equal(await f.locator('#board i').count(),64)
     const role=choice==='mine'?'wrong':'best'
     assert.equal(await f.locator('#board svg g.'+role).count(),1)
     assert.match(await f.locator('#step').innerText(),/尚未走/)
     assert.equal(await f.locator('#board svg [stroke-dasharray]').count(),1)
     await f.locator('#next').click()
     assert.match(await f.locator('#step').innerText(),/已走 1/)
     assert.equal(await f.locator('#board svg [stroke-dasharray]').count(),0)
     if(choice==='mine'){
       await f.locator('#next').click()
       assert.match(await f.locator('#step').innerText(),/对手应对/)
       assert.equal(await f.locator('#board svg g.reply').count(),1)
       await f.locator('#prev').click()
     }else{
       assert.match(await f.locator('#step').innerText(),/g5.*守住 e6/)
       assert.equal(await f.locator('#board svg g.relation').count(),1)
     }
     await f.locator('#marks').uncheck()
     assert.equal(await f.locator('#board svg,#board .target,#board .origin').count(),0)
     await f.locator('#marks').check()
     await p.evaluate(()=>document.querySelector('.orientation-white').className='orientation-black')
     await f.waitForFunction(()=>document.querySelector('#board b')?.textContent==='h1')
     assert.match(await f.locator('#step').innerText(),/已走 1/)
     assert.match(await f.locator('#board svg g').first().getAttribute('transform'),/^translate\(150 350\)/)
     await p.setViewportSize({width:600,height:800})
     const aligned=await f.evaluate(()=>{const b=document.querySelector('#board').getBoundingClientRect(),v=document.querySelector('#board svg').getBoundingClientRect();return Math.abs(b.width-v.width)<1 && Math.abs(b.height-v.height)<1})
     assert.ok(aligned)
     await p.evaluate(()=>document.querySelector('.orientation-black').className='orientation-white')
     await f.waitForFunction(()=>document.querySelector('#board b')?.textContent==='a8')
     await f.locator('#prev').click()
     assert.match(await f.locator('#step').innerText(),/尚未走/)
   }
   console.log('PASS i6EKz / Qf4+');await ctx.close();process.exit(0)
 }
 assert.equal(await f.locator('option').count(),4)
 await f.locator('select').selectOption('1');await f.locator('[data-tab=mine]').click()
 await f.locator('#board i').first().waitFor();assert.equal(await f.locator('#board i').count(),64)
 const panelElement=await f.frameElement()
 const panelVisible=()=>panelElement.evaluate(el=>el.isConnected && !el.hidden && el.getBoundingClientRect().width>0)
 const why=await f.locator('article').innerText()
 await p.mouse.click(400,400)
 await p.locator('#pocket-chess-tutor').click()
 assert.ok(await panelVisible(),'outside click and repeated launcher click keep panel open')
 await p.evaluate(()=>document.querySelector('main').classList.remove('puzzle-play'))
 await status.filter({hasText:'正在等待'}).waitFor()
 assert.ok(await panelVisible())
 await p.evaluate(()=>document.querySelector('main').classList.add('puzzle-play'))
 await status.filter({hasText:'白方走棋'}).waitFor()
 assert.equal(await f.locator('article').innerText(),why)
 assert.ok(await f.locator('#board').isVisible())
 console.log('PASS panel survives transient puzzle redraw with analysis intact')
 await f.locator('[data-tab=best]').click();await f.locator('#board:visible').waitFor()
 assert.match(await f.locator('article').innerText(),/将杀/);await f.locator('#next').click()
 assert.match(await f.locator('#step').innerText(),/f7/)
 await p.evaluate(()=>{document.querySelector('.orientation-white').className='orientation-black';document.querySelector('.infos a').setAttribute('href','/training/123ab')})
 await status.filter({hasText:'123ab'}).waitFor();assert.equal(await f.locator('option').count(),1)
 await p.evaluate(path=>{
  document.querySelector('move.active').classList.remove('active')
  const child=document.createElement('move');child.className='active good';child.setAttribute('p',path+'dd');child.textContent='Qh4';document.querySelector('.tview2').append(child)
 },path)
 await status.filter({hasText:'黑方走棋 · 已推进 1 半回合'}).waitFor()
 await f.locator('[data-tab=best]').click();await f.locator('#board:visible').waitFor()
 assert.equal(await f.locator('#board b').first().textContent(),'h1')
 await f.locator('#close').click()
 await p.waitForFunction(()=>sessionStorage.getItem('pocket-chess-tutor:panel-open')==='0')
 assert.equal(await panelVisible(),false)
 await p.evaluate(()=>document.querySelector('.infos a').setAttribute('href','/training/456cd'))
 await f.waitForFunction(()=>document.querySelector('#status').textContent.includes('456cd'))
 assert.equal(await panelVisible(),false)
 await p.locator('#pocket-chess-tutor').click()
 assert.ok(await panelVisible())
 assert.equal(await f.locator('#board i').count(),0)
 console.log('PASS explicit close, closed puzzle switch, reopen without stale analysis')
 await p.evaluate(()=>document.querySelector('move.hist,move[p]').remove())
 await status.filter({hasText:'尚未取得完整走棋记录'}).waitFor()
 await p.evaluate(()=>document.querySelector('main').classList.add('puzzle--streak'))
 await p.locator('#pocket-chess-tutor').waitFor({state:'detached'})
 // Actual anonymous public puzzle API response, retrieved 2026-12-19.
 const actual='e4 c6 f4 d5 exd5 cxd5 Nf3 Nc6 d3 Nf6 Be2 Qc7 O-O e5 fxe5 Nxe5 Nxe5 Qxe5 Bf4 Qxb2 Nd2 Bc5+ Kh1 O-O Nb3 Bb6 Bd6 Rd8 Be7 Rd7 Bxf6 gxf6 Rf3 Rc7 Rg3+ Kh8 Bh5 Bf5 Bxf7 Rxf7 Qh5 Be6 Re1 Re7 Qh6 Bf2 Rxe6 Bxg3'.split(' ')
 const c=new Chess();actual.forEach(m=>c.move(m))
 const baseline=c.fen()
 await p.evaluate(moves=>{
   const tree=document.querySelector('.tview2');tree.replaceChildren()
   for(const [i,san] of moves.entries()){const n=document.createElement('move');n.setAttribute('p','aa'.repeat(i+1));n.textContent=san;if(i===moves.length-1)n.className='current active';tree.append(n)}
   document.querySelector('.infos a').setAttribute('href','/training/00008')
   document.querySelector('main').classList.remove('puzzle--streak')
 },actual)
 await p.locator('#pocket-chess-tutor').click()
 const fresh=await (async()=>{for(let i=0;i<50;i++){const q=p.frames().find(x=>x.url().endsWith('/panel.html'));if(q)return q;await p.waitForTimeout(50)}})()
 await fresh.locator('#status').filter({hasText:'00008'}).waitFor()
 await fresh.locator('[data-tab=best]').click();await fresh.locator('#board:visible').waitFor()
 for(const u of ['e6e7','b2b1','b3c1','b1c1','h6c1'])c.move(u)
 console.log('PASS real public puzzle PGN (48 plies), engine panel ready, full official solution legal. Root:',baseline)
 await p.goto('https://lichess.org/abcd1234');assert.equal(await p.locator('#pocket-chess-tutor').count(),0)
 console.log('PASS unpacked MV3 capture x3, rollback, real Worker/WASM, replay, switch puzzle, game exclusion')
}finally{await ctx.close()}

