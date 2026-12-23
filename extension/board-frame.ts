import { Chess, type Square, type Move } from 'chess.js'
import { names, side } from '../src/position'

type Role = 'wrong' | 'best' | 'reply' | 'relation'
type Arrow = { from: Square; to: Square; role: Role }

function description(move: Move) {
  const opponent = move.color === 'w' ? '黑' : '白'
  let text = side(move.color)[0] + names[move.piece] + '从 ' + move.from + ' 到 ' + move.to
  if (move.captured) {
    const square = move.isEnPassant() ? move.to[0] + move.from[1] : move.to
    text += '，吃掉 ' + square + ' 的' + opponent + names[move.captured]
    if (move.isEnPassant()) text += '（吃过路兵）'
  }
  if (move.promotion) text += '，升变为' + names[move.promotion]
  if (move.isKingsideCastle() || move.isQueensideCastle()) {
    const rank = move.from[1]
    text += '，王车易位，车从 ' + (move.isKingsideCastle() ? 'h' + rank + ' 到 f' : 'a' + rank + ' 到 d') + rank
  }
  if (move.san.endsWith('#')) text += '，将杀'
  else if (move.san.endsWith('+')) text += '，将军'
  return text + '。'
}

export function boardFrame(fen: string, moves: string[], cursor: number, wrong: boolean) {
  const board = new Chess(fen)
  const ply = Math.max(1, cursor)
  if (!moves.length || cursor < 0 || cursor > moves.length) throw Error('没有可演示的合法走法。')
  for (const token of moves.slice(0, ply - 1)) board.move(token)
  const move = board.move(moves[ply - 1])
  const role = ply % 2 === 0 ? 'reply' : ply === 1 && wrong ? 'wrong' : 'best'
  const arrows: Arrow[] = [{ from: move.from, to: move.to, role }]
  const label = role === 'reply' ? '对手应对' : role === 'wrong' ? '谜题错着' : ply === 1 ? '推荐走法' : '本方续着'
  let caption = (cursor ? '已走 ' + cursor + '/' + moves.length : '预演 · 尚未走') + '｜' + label + '：' + description(move)
  if (!cursor) board.undo()
  else if (board.isCheck()) {
    const king = board.findPiece({color: board.turn(), type:'k'})[0]
    const checkers = board.attackers(king, move.color)
    const adjacent = Math.abs(king.charCodeAt(0) - move.to.charCodeAt(0)) <= 1 && Math.abs(+king[1] - +move.to[1]) <= 1
    const guard = adjacent && checkers.includes(move.to) && board.attackers(move.to, move.color)[0]
    if (guard) {
      arrows.push({from: guard, to: move.to, role:'relation'})
      caption += guard + ' 的' + names[board.get(guard)!.type] + '守住 ' + move.to + '，对方王不能吃掉这枚将军的棋子。'
    } else {
      const checker = checkers.find(square => square !== move.to) ?? checkers[0]
      if (checker) {
        arrows.push({from: checker, to: king, role:'relation'})
        caption += checker + ' 的' + names[board.get(checker)!.type] + '正在攻击 ' + king + ' 的王。'
      }
    }
  }
  return {board, arrows, caption}
}

export function arrowLayer(arrows: Arrow[], squares: readonly Square[], pending: boolean) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns,'svg')
  svg.setAttribute('viewBox','0 0 800 800')
  svg.setAttribute('aria-hidden','true')
  const center = (s: Square) => {
    const i = squares.indexOf(s)
    return [100*(i%8)+50,100*Math.floor(i/8)+50]
  }
  for (const {from,to,role} of arrows) {
    const [x,y] = center(from), [endX,endY] = center(to)
    const distance = Math.hypot(endX-x,endY-y)
    const group = document.createElementNS(ns,'g')
    group.setAttribute('class',role)
    group.setAttribute('transform','translate('+x+' '+y+') rotate('+Math.atan2(endY-y,endX-x)*180/Math.PI+')')
    const shaft = document.createElementNS(ns,'line')
    shaft.setAttribute('x1','19'); shaft.setAttribute('x2',String(distance-28))
    if (pending) shaft.setAttribute('stroke-dasharray','15 9')
    const head = document.createElementNS(ns,'path')
    head.setAttribute('d','M '+(distance-34)+' -16 l 25 16 -25 16 Z')
    group.append(shaft,head); svg.append(group)
  }
  return svg
}
