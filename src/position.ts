import { Chess, DEFAULT_POSITION, SQUARES, validateFen, type Color, type Piece, type Square, type Move } from 'chess.js'

export const examples = [
  { name:'一步将杀', goal:'白方先走。找到能一步将杀黑王的走法。', fen:'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4' },
  { name:'马的双重攻击', goal:'用马将军，同时瞄准另一枚重子。', fen:'r3k3/8/8/1N6/8/8/6PP/6K1 w - - 0 1' },
  { name:'黑方反击', goal:'轮到黑方，寻找白王身边的空隙。', fen:'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq g3 0 2' },
  { name:'两步将杀', goal:'先限制黑王的退路，寻找下一步的将杀。', fen:'7k/8/5K2/8/8/8/8/3Q4 w - - 0 1' },
  { name:'保护与脱防', goal:'白象正被车攻击。移开白车会怎样？', fen:'3r2k1/8/8/8/3B4/8/6PP/3R2K1 w - - 0 1' },
  { name:'绝对牵制', goal:'试着移动白马，看看身后的王。', fen:'4r1k1/5ppp/8/8/8/8/4NPPP/4K3 w - - 0 1' },
  { name:'兵的升变', goal:'让白兵走到最后一排，选择升变棋子。', fen:'6k1/P4ppp/8/8/8/8/6PP/6K1 w - - 0 1' },
  { name:'不止一种将杀', goal:'试试不同的走法，能找到两种将杀吗？', fen:'7k/5K2/8/8/8/8/8/3Q4 w - - 0 1' },
  { name:'王车易位', goal:'选中白王，试试向左或向右移动两格。', fen:'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1' },
  { name:'吃过路兵', goal:'黑兵刚从 d7 跳到 d5。白兵现在能吃它吗？', fen:'6k1/8/8/3pP3/8/8/8/6K1 w - d6 0 2' },
  { name:'初始局面',goal:'从标准开局开始，尝试你自己的走法。',fen: DEFAULT_POSITION },
]
export type Setup = Partial<Record<Square, Piece>>
export const side = (color:Color) => color === 'w' ? '白方' : '黑方'
export const names={k:'王',q:'后',r:'车',b:'象',n:'马',p:'兵'}
export const image=(p:Piece)=>'./pieces/'+p.color+p.type.toUpperCase()+'.svg'
export const uci=(m:Move)=>m.from+m.to+(m.promotion||'')
export const fenOf=(c:Chess)=>c.fen({forceEnpassantSquare:true})
export function pieces(c:Chess):Setup {
  const out:Setup={}
  for(const sq of SQUARES) if(c.get(sq)) out[sq]=c.get(sq)
  return out
}
export function placement(grid:Setup): string {
  const rows:string[]=[]
  for(let i=0;i<64;i+=8) {
    const row=SQUARES.slice(i,i+8).map(s=>{
      const p=grid[s]
      return !p ? '.' : p.color==='w'?p.type.toUpperCase():p.type
    }).join('')
    rows.push(row.replace(/\.+/g, v=>String(v.length)))
  }
  return rows.join('/')
}
// chess.js validates the syntax. Also reject illegal boards before handing them to native WASM.
export function parsePosition(raw:string):string {
  const clean=raw.trim().replace(/\s+/g,' ')
  const parts=clean.split(' ')
  if(parts.length!==6) throw Error('请输入完整 FEN，包含棋盘、走棋方、易位权、过路格和两个计数。')
  const [pos,t,castle,ep,half,full]=parts
  if(!/^[wb]$/.test(t)||!/^(-|K?Q?k?q?)$/.test(castle)||!/^(-|[a-h][36])$/.test(ep)||!/^\d{1,5}$/.test(half)||!/^\d{1,6}$/.test(full)||!Number(full))
    throw Error('请检查走棋方、易位权（KQkq）、过路格和回合数。')
  if(!validateFen(clean).ok||!/^([prnbqkPRNBQK1-8]+\/){7}[prnbqkPRNBQK1-8]+$/.test(pos))
    throw Error('棋盘有误。每方须有一个王，兵不能在底线，过路格须匹配走棋方。')
  const c=new Chess(clean)
  for(const color of ['w','b'] as const){
    const men=SQUARES.map(s=>c.get(s)).filter(p=>p?.color===color)
    const count=(p:string)=>men.filter(m=>m?.type===p).length
    const promotions=['q','r','b','n'].reduce((sum,p)=>sum+Math.max(0,count(p)-(p==='q'?1:2)),0)
    if(men.length>16||count('p')+promotions>8)throw Error(side(color)+'棋子过多，请检查兵和升变棋子。')
    const king=SQUARES.find(s=>c.get(s)?.color===color&&c.get(s)?.type==='k')!
    if(color!==t&&c.isAttacked(king,t as Color)) throw Error('非走棋方的王已被将军，请改走棋方或调整王的位置。')
    if(c.attackers(king,color==='w'?'b':'w').length>2)throw Error('王同时受到过多攻击，请调整棋子。')
  }
  for(const letter of castle.replace('-','')){
    const w=letter===letter.toUpperCase(), rank=w?'1':'8',col=w?'w':'b'
    const rook=c.get(((letter.toUpperCase()==='K'?'h':'a')+rank) as Square),king=c.get(('e'+rank) as Square)
    if(rook?.color!==col||rook.type!=='r'||king?.color!==col||king.type!=='k') throw Error('易位权与王、车所处的初始格不一致。')
  }
  if(ep!=='-'){
    const pawn=c.get((ep[0]+(t==='w'?'5':'4')) as Square)
    if(pawn?.type!=='p'||pawn.color===t||c.get(ep as Square)||c.get((ep[0]+(t==='w'?'7':'2')) as Square)||Number(half)!==0)
      throw Error('过路格与刚走两格的兵不匹配，半回合数也须为 0。')
  }
  return clean
}
export function ending(c:Chess){
  if(c.isCheckmate()) return side(c.turn())+'已被将杀'
  if(c.isStalemate()) return '和棋 · 无子可动且没有被将军'
  if(c.isInsufficientMaterial()) return '和棋 · 子力不足'
  if(c.isDrawByFiftyMoves()) return '和棋 · 五十回合规则'
  if(c.isThreefoldRepetition()) return '和棋 · 三次重复'
  return ''
}
export function illegal(c:Chess,from:Square,to:Square){
  const p=c.get(from)
  if(!p||p.color!==c.turn())return '请先选中'+side(c.turn())+'的棋子。'
  if(p.type==='k'&&from===(p.color==='w'?'e1':'e8')&&from[1]===to[1]&&Math.abs(from.charCodeAt(0)-to.charCodeAt(0))===2)
    return '无法易位。请检查易位权、王车之间的空格和王途经的格子是否安全。'
  const g=pieces(c)
  delete g[from];g[to]=p
  if(p.type==='p'&&to===fenOf(c).split(' ')[3])delete g[(to[0]+from[1]) as Square]
  const k=SQUARES.find(s=>g[s]?.type==='k'&&g[s]?.color===p.color)
  if(k){
    const test=new Chess(placement(g)+' '+c.turn()+' - - 0 1',{skipValidation:true})
    const enemy=test.attackers(k,p.color==='w'?'b':'w')[0]
    if(enemy)return '这步不合法。这样走，'+enemy+' 的'+names[test.get(enemy)!.type]+'会攻击 '+k+' 的王。必须先确保王安全。'
  }
  return '这步不合法。请检查棋子的走法和沿途阻挡，圆点或圆环标出了合法落点。'
}
