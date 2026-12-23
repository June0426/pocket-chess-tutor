import {Chess,type Move} from 'chess.js'
import {names,side} from './position'

const who=(m:Move)=>side(m.color)[0]+names[m.piece]
const action=(m:Move)=>who(m)+'走到 '+m.to+(m.promotion?' 升为'+names[m.promotion]:'')
// Try the *same reply* on each board before claiming that a defensive resource changed.
// These statements concern the next move only, not the final outcome of the position.
export function contrast(fen:string, played:string[], recommended:string[]){
  if(!played.length||!recommended.length||played[0]===recommended[0])return ''
  const mine=new Chess(fen), best=new Chess(fen)
  const m=mine.move(played[0]),b=best.move(recommended[0])
  if(mine.isCheckmate())return best.isCheckmate()?'两种走法都让对方没有合法应手。任选一种都能立即将杀。':''
  if(best.isCheckmate()){
    const responses=mine.moves()
    const outcome=mine.isGameOver()?'形成和棋':mine.isCheck()?'虽有将军，对方仍有 '+responses.length+' 种合法应手':'没有将军，给了对方应对的机会'
    return action(m)+'后，'+outcome+'。'+action(b)+'则直接将杀。'
  }
  if(mine.isGameOver()||best.isGameOver()||!played[1])return ''
  const reply=mine.move(played[1])
  const options=best.moves({verbose:true})
  const alt=options.find(r=>r.lan===reply.lan)
  if(reply.captured&&!reply.isEnPassant()){
    const loss=names[reply.captured],target=reply.to
    const recapture=mine.moves({verbose:true}).some(r=>r.to===target)
    if(!recapture&&alt?.captured===reply.captured){
      const canTake=new Chess(alt.after).moves({verbose:true}).find(r=>r.to===target)
      if(canTake)return '改成'+action(b)+'，如果'+who(reply)+'仍在 '+target+' 吃'+loss+'，'+who(canTake)+'可以从 '+canTake.from+' 回吃。'
    }
    if(!recapture&&!alt&&best.get(target)?.type===reply.captured&&best.get(target)?.color===b.color){
      return action(b)+'后，'+who(reply)+'不能再从 '+reply.from+' 合法地吃掉 '+target+' 的'+loss+'。'
    }
  }
  if(mine.inCheck()&&!alt)return action(b)+'后，对手就不能再走 '+reply.from+' → '+reply.to+' 这步将军。'
  return ''
}
export function habit(tags:string[]){
  if(tags.includes('一步将杀风险'))return '每次走之前，先替对手找一遍能将军的棋子。'
  if(tags.includes('失去保护')||tags.includes('注意反击'))return '移开棋子前，看看它正保护谁。假设对手马上吃子，你能用谁回吃？'
  if(tags.includes('两步将杀'))return '先数王的退路。有时不急着将军，先封住逃跑的格子更有用。'
  if(tags.includes('将杀'))return '先找能将军的落点，再检查逃王、吃子和挡将能否解围。'
  if(tags.includes('双攻'))return '从两个目标反推，找一格能让同一枚棋子同时攻击它们。'
  if(tags.some(t=>t.includes('牵制')||t==='串击'))return '沿着车、象、后的进攻线多看一格，留意前后排列的目标。'
  if(tags.some(t=>['闪击','闪将','双将'].includes(t)))return '看看己方哪些棋子挡住了车、象或后。移开它时还能制造什么威胁？'
  return ''
}
