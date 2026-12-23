import { Chess, SQUARES, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import { names, pieces, placement, side } from './position'

export interface Lesson {
  title: string
  body: string
  tags: string[]
  steps: string[]
  watch: string
  idea: string
}

const order = { k: 100, q: 9, r: 5, b: 3, n: 3, p: 1 }
const center: Square[] = ['d4', 'e4', 'd5', 'e5']
const other = (color: Color) => color === 'w' ? 'b' : 'w'
const man = (color: Color, type: PieceSymbol) => side(color)[0] + names[type]
const king = (board: Chess, color: Color) => board.findPiece({ color, type: 'k' })[0]
const castle = (move: Move) => move.isKingsideCastle() || move.isQueensideCastle()
const capturedAt = (move: Move) => move.isEnPassant() ? (move.to[0] + move.from[1]) as Square : move.to

function at(board: Chess, square: Square) {
  const piece = board.get(square)!
  return `${square} 的${man(piece.color, piece.type)}`
}

function play(board: Chess, token: string) {
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(token)) throw Error('走法格式错误。')
  const move = board.move({ from: token.slice(0, 2), to: token.slice(2, 4), promotion: token[4] })
  if (move.lan !== token) throw Error('走法与实际局面不符。')
  return move
}

function label(move: Move) {
  const promotion = move.promotion ? '，升变为' + names[move.promotion] : ''
  return `${man(move.color, move.piece)} ${move.from} → ${move.to}${promotion}`
}

export function describe(fen: string, uci: string) {
  return label(play(new Chess(fen), uci))
}

// Geometric attacks include pinned pieces. For a hypothetical capture or defence,
// move the attacker onto the target and test its own king. Actual replies below
// always come from the legal move generator, including en passant and promotions.
function safeTransfer(board: Chess, from: Square, to: Square) {
  const setup = pieces(board)
  const mover = setup[from]!
  const target = setup[to]
  if (target?.type === 'k') return mover.color !== target.color
  delete setup[from]
  setup[to] = mover
  const copy = new Chess(placement(setup) + ' ' + mover.color + ' - - 0 1', { skipValidation: true })
  return !copy.isAttacked(king(copy, mover.color), other(mover.color))
}

function targets(board: Chess, from: Square) {
  const color = board.get(from)!.color
  return SQUARES.filter(sq => board.get(sq)?.color === other(color) &&
    board.attackers(sq, color).includes(from) && safeTransfer(board, from, sq))
    .sort((a, b) => order[board.get(b)!.type] - order[board.get(a)!.type])
}

// A discovered attack needs an unchanged slider and a previously blocked ray.
// A newly unpinned piece alone does not qualify, nor does the rook in castling.
function discovery(before: Chess, after: Chess, move: Move) {
  if (castle(move)) return
  for (const sq of SQUARES) {
    const piece = after.get(sq)
    if (!piece || piece.color !== other(move.color) || 'kp'.includes(piece.type)) continue
    const previous = before.attackers(sq, move.color)
    for (const from of after.attackers(sq, move.color)) {
      if (from === move.to || previous.includes(from) || !'brq'.includes(after.get(from)!.type)) continue
      if (safeTransfer(after, from, sq)) return { from, target: sq }
    }
  }
}

// Find the next occupied square strictly beyond a target, on the same ray.
function behind(board: Chess, from: Square, target: Square) {
  const dx = Math.sign(target.charCodeAt(0) - from.charCodeAt(0))
  const dy = Math.sign(Number(target[1]) - Number(from[1]))
  let x = target.charCodeAt(0) + dx
  let y = Number(target[1]) + dy
  while (x >= 97 && x <= 104 && y > 0 && y < 9) {
    const sq = (String.fromCharCode(x) + y) as Square
    if (board.get(sq)) return sq
    x += dx
    y += dy
  }
}

function xray(board: Chess, from: Square, front: Square[], replies: Move[]) {
  const attacker = board.get(from)!
  if (!['q', 'r', 'b'].includes(attacker.type)) return
  for (const first of front) {
    const next = behind(board, from, first)
    if (!next || board.get(next)!.color === attacker.color) continue
    const near = board.get(first)!.type
    const far = board.get(next)!.type
    if (far === 'k') {
      return { tag: '绝对牵制', text: `${at(board, from)}把${at(board, first)}钉在${at(board, next)}前面。若直接让开这条线，${man(board.turn(), 'k')}就会被将军。` }
    }
    if (order[near] === order[far] || far === 'p') continue
    // An apparent skewer isn't enough. Exhibit a legal sidestep and legal capture.
    const sidestep = replies.find(r => {
      if (r.from !== first || r.to === from) return false
      return new Chess(r.after).moves({ square: from, verbose: true }).some(m => m.to === next)
    })
    if (!sidestep) continue
    const tag = order[near] > order[far] ? '串击' : '相对牵制'
    return { tag, text: `${at(board, from)}瞄准${at(board, first)}，后面还有${at(board, next)}。例如${label(sidestep)}，就可沿线吃掉${at(board, next)}。` }
  }
}

function checkDescription(board: Chess, checks: Square[], replies: Move[]) {
  const checked = man(board.turn(), 'k')
  const sources = checks.map(s => at(board, s)).join('和')
  if (!replies.length) {
    const attacker = checks[0]
    const enemy = other(board.turn())
    const adjacent = board.attackers(attacker, board.turn()).includes(king(board, board.turn()))
    const guard = board.attackers(attacker, enemy)[0]
    if (adjacent && guard) {
      return `${at(board, guard)}照应 ${attacker}，${checked}不能吃${names[board.get(attacker)!.type]}。贴身将军无法挡，${checked}也无路可逃。`
    }
    if (checks.length > 1) return `${sources}同时将军，${checked}只能亲自应将，却没有安全落点。`
    if (board.get(attacker)!.type === 'n') return `马的将军不能挡。${checked}无路可逃，也没有棋子能吃掉${sources}解将。`
    const blocked = SQUARES.filter(sq => board.get(sq)?.color === board.turn() &&
      board.attackers(sq, board.turn()).includes(king(board, board.turn())))
    const reason = blocked.length ? `${blocked.join('、')} 被${side(board.turn())}自己的棋子占住，其他邻格都不安全` : `${checked}没有安全落点`
    return `${reason}。面对${sources}的将军，也没有能解围的吃子或挡将。`
  }
  const escapes = replies.filter(m => m.piece === 'k').map(m => m.to)
  const options = escapes.length ? `${checked}可走${escapes.join('、')}` : `${checked}没有安全落点`
  const response = replies.find(r => r.piece !== 'k')
  const extra = response ? `${escapes.length ? '，也' : '，但'}能用${label(response)}${checks.includes(capturedAt(response)) ? '吃掉将军的子' : '挡将'}` : ''
  return `${options}${extra}。`
}

function danger(before: Chess, board: Chess, move: Move, replies: Move[]) {
  // Never infer that a capture wins a piece: check whether a same-square
  // recapture exists, and say only what this specific branch demonstrates.
  const captures = replies.filter(r => r.captured).map(reply => {
    const sq = capturedAt(reply)
    const guarded = (b: Chess, from: Square) =>
      b.attackers(sq, move.color).includes(from) && safeTransfer(b, from, sq)
    const lost = sq !== move.to && before.get(sq)?.color === move.color &&
      guarded(before, move.from) && !guarded(board, move.to)
    return { reply, lost }
  }).sort((a, b) => Number(b.lost) - Number(a.lost) || order[b.reply.captured!] - order[a.reply.captured!])
  for (const { reply, lost } of captures) {
    const victim = capturedAt(reply)
    const position = new Chess(reply.after)
    const defenders = position.attackers(reply.to, move.color)
    if (defenders.some(from => position.moves({ square: from, verbose: true }).some(m => m.to === reply.to))) continue
    const piece = at(board, victim)
    const exposed = lost ? `${label(move)}，${piece}失去了它的保护。` : ''
    const pinned = defenders.find(s => position.get(s)!.type !== 'k' && !safeTransfer(position, s, reply.to))
    const why = pinned ? `${at(position, pinned)}若回吃会让自己的王受攻` : `${side(move.color)}不能在 ${reply.to} 直接回吃`
    const reason = reply.isEnPassant() ? '通过吃过路兵带走' : '吃掉'
    return { tag: lost ? '失去保护' : '注意反击', pinned: Boolean(pinned),
      text: `${exposed}${label(reply)} 能${reason}${piece}，${why}。` }
  }
}

function basicComment(board: Chess, move: Move, prev?: Move) {
  if (castle(move)) {
    const rank = move.to[1]
    const rook = move.isKingsideCastle() ? 'f' : 'd'
    return `${move.isKingsideCastle() ? '短' : '长'}易位，车同时移到 ${rook}${rank}`
  }
  if (move.isEnPassant()) return `吃过路兵，移走 ${capturedAt(move)} 的兵`
  if (move.captured) {
    const recapture = prev?.captured && prev.to === move.to
    return `${recapture ? '回吃' : '吃掉'}${man(other(move.color), move.captured)}`
  }
  if (move.promotion) return `兵到达底线，接下来按${names[move.promotion]}的方式行动`
  if (prev?.san.endsWith('+')) return move.piece === 'k' ? '王离开受攻击的格子' : '挡住将军的线路'
  if (center.includes(move.to)) return `占住中心格 ${move.to}`
  const controlled = center.filter(s => board.attackers(s, move.color).includes(move.to))
  if (controlled.length) return `从 ${move.to} 控制中心的 ${controlled.join('、')}`
  const targetsNow = targets(board, move.to)
  if (targetsNow.length) return `从 ${move.to} 攻击${at(board, targetsNow[0])}`
  const guards = board.attackers(move.to, move.color)
  if (guards.length && move.piece !== 'k' && safeTransfer(board, guards[0], move.to)) {
    return `落点有${at(board, guards[0])}照应`
  }
  const destinations = SQUARES.filter(s => !board.get(s) && board.attackers(s, move.color).includes(move.to))
  if (destinations.length) return `走后控制 ${destinations.slice(0, 2).join('、')}${destinations.length > 2 ? ' 等格' : ''}`
  return `${move.from} 已经腾空，留意经过这一格的线路`
}

function step(board: Chess, move: Move, prev?: Move) {
  let detail: string
  if (board.isCheckmate()) detail = (move.captured ? basicComment(board, move, prev) + '并' : '') + '将杀，对方没有合法应手'
  else if (board.isStalemate()) detail = '逼和，轮到对方却无棋可走，王也没被将军'
  else if (board.isInsufficientMaterial()) detail = '剩余子力不足以将杀，和棋'
  else if (board.isThreefoldRepetition()) detail = '局面第三次出现，和棋'
  else if (board.isDrawByFiftyMoves()) detail = '达到五十回合规则的和棋条件'
  else if (board.inCheck()) {
    const checkers = board.attackers(king(board, board.turn()), move.color)
    const check = checkers.length > 1 ? '双将' : '将军'
    detail = move.captured ? basicComment(board, move, prev) + '并' + check : check
  } else detail = basicComment(board, move, prev)
  return `${label(move)}，${detail}。`
}

function hints(tags: string[]) {
  if (tags.includes('一步将杀风险')) return ['先检查自己王周围的安全格。', '每试一步，都替对手找一次能直接结束棋局的将军。']
  if (tags.includes('将杀')) return ['先数对方王能安全到达的格子。', '逐一排除逃王、吃掉进攻子和挡将这三种应对。']
  if (tags.includes('两步将杀')) return ['留意对方王还有哪几条退路。', '先压缩对手的选择，再看每种应手之后能否将杀。']
  if (tags.includes('失去保护') || tags.includes('注意反击')) return ['找出己方哪些子正被攻击。', '移动前先看它在保护谁，再检查对方吃子后能不能回吃。']
  if (tags.includes('闪击') || tags.includes('闪将')) return ['观察远程棋子的直线和斜线。', '想想哪枚己方棋子让路后，身后的子就能参与进攻。']
  if (tags.includes('双攻')) return ['有哪些值得攻击的目标？', '找一个能同时威胁两个目标的位置，再算对手的应对。']
  if (tags.some(t => t.includes('牵制') || t === '串击')) return ['留意同一直线或斜线上的两个目标。', '设想前面的棋子让开，看看后面会暴露什么。']
  if (tags.includes('升变')) return ['观察接近底线的兵。', '比较不同升变选择带来的将军、攻击和逼和可能。']
  if (tags.includes('将军')) return ['先看对方王周围的空间。', '试着限制应手，逐一计算对方还有哪些解将办法。']
  if (tags.includes('吃过路兵')) return ['上一手有没有兵一次走了两格？', '有一种吃法只在紧接着的一手有效。']
  if (tags.includes('王车易位')) return ['看看自己的王是否适合留在原处。', '检查王经过和到达的格子是否都安全。']
  if (tags.includes('吃子')) return ['对方有哪些棋子正受到攻击？', '把对方能回吃的子也算进去，再比较交换结果。']
  return ['先看双方的王，再找没有照应的棋子。', '想好落点后，检查新控制的格子和原来留下的空当。']
}

export function explain(fen: string, line: string[]): Lesson {
  if (!line.length) throw Error('请提供至少一步合法走法。')
  const board = new Chess(fen)
  const moves: Move[] = []
  const steps = line.map(token => {
    const prev = moves.at(-1)
    const move = play(board, token)
    moves.push(move)
    return step(board, move, prev)
  })
  const [move, reply, follow] = moves
  const before = new Chess(fen)
  const after = new Chess(move.after)
  const replies = after.moves({ verbose: true })
  const checks = after.attackers(king(after, after.turn()), move.color)
  const direct = targets(after, move.to)
  const fork = direct.filter(s => after.get(s)!.type !== 'p')
  const tags: string[] = []
  const rays = xray(after, move.to, direct, replies)
  const discovered = checks.find(s => s !== move.to && !castle(move))
  const revealed = !discovered && discovery(before, after, move)
  if (move.san.endsWith('#')) tags.push('将杀')
  if (checks.length > 1) tags.push('双将')
  if (discovered) tags.push('闪将')
  if (revealed) tags.push('闪击')
  if (fork.length >= 2) tags.push('双攻')
  if (rays) tags.push(rays.tag)
  if (move.promotion) tags.push('升变')
  if (move.isEnPassant()) tags.push('吃过路兵')
  if (castle(move)) tags.push('王车易位')
  if (checks.length) tags.push('将军')
  if (move.captured) tags.push('吃子')

  const terminal = after.isGameOver()
  const mateReply = terminal ? undefined : reply?.san.endsWith('#') ? reply : replies.find(r => r.san.endsWith('#'))
  // A winning example alone does not prove a forced mate. Check all defences
  // and rule out terminal draws before using the stronger wording.
  const mateInTwo = !terminal && follow?.san.endsWith('#') && replies.every(r => {
    const response = new Chess(r.after)
    return !response.isGameOver() && response.moves().some(san => san.endsWith('#'))
  })
  const exchange = move.captured && reply?.captured && capturedAt(reply) === move.to
  if (exchange) tags.push('子力交换')
  const risk = terminal || mateReply ? undefined : danger(before, after, move, replies)
  const opening = label(move)
  let title = tags[0] ?? '观察落点'
  let body = steps[0]
  if (after.isCheckmate()) {
    title = '一步将杀'
    body = steps[0] + checkDescription(after, checks, replies)
  } else if (terminal) {
    title = after.isStalemate() ? '逼和' : '和棋'
    tags.unshift(title)
  } else if (mateReply) {
    title = '小心对手一步将杀'
    tags.unshift('一步将杀风险')
    const mated = new Chess(mateReply.after)
    const sources = mated.attackers(king(mated, mated.turn()), mateReply.color)
    body = `${opening}后，${label(mateReply)}就能将杀。` + checkDescription(mated, sources, [])
  } else if (mateInTwo) {
    title = '两步将杀'
    tags.unshift(title)
    const forced = replies.length === 1
      ? `${side(reply.color)}只有一种合法应对，${label(reply)}`
      : `${side(reply.color)}的 ${replies.length} 种应对都挡不住下一步将杀，例如${label(reply)}`
    body = `${opening}后，${forced}。${steps[2]}`
  } else if (risk && !exchange && (risk.tag === '失去保护' || !checks.length && !move.captured && !rays && !revealed && fork.length < 2)) {
    title = risk.tag
    tags.unshift(risk.tag)
    if (risk.pinned) tags.push('回吃受限')
    body = (risk.tag === '失去保护' ? '' : opening + '。') + risk.text
  } else if (discovered) {
    body = `${opening}，让${at(after, discovered)}的线路畅通，形成${checks.length > 1 ? '双将' : '闪将'}。`
    body += checkDescription(after, checks, replies)
  } else if (revealed) {
    body = `${opening}${checks.length ? '将军' : ''}，让${at(after, revealed.from)}可以攻击${at(after, revealed.target)}。`
    if (checks.length) body += checkDescription(after, checks, replies)
  } else if (rays) {
    body = opening + '。' + rays.text
  } else if (fork.length >= 2) {
    body = `${opening}，同时攻击${at(after, fork[0])}和${at(after, fork[1])}。`
    if (checks.length) body += checkDescription(after, checks, replies)
  } else if (checks.length) {
    body += checkDescription(after, checks, replies)
  }

  if (!mateReply && !mateInTwo && !terminal && !tags.includes('失去保护') && !tags.includes('注意反击')) {
    if (reply && (exchange || (!rays && (!checks.length || follow?.captured || follow?.san.endsWith('#'))))) {
      body += `这条线路里，${steps[1]}`
      if (follow && (follow.captured || follow.san.endsWith('#'))) body = body.slice(0, -1) + '，接着' + steps[2]
    } else if (!checks.length && !rays && risk) {
      body += risk.text
    } else if (!checks.length && !rays && !reply) {
      const counter = replies.find(r => r.san.endsWith('+')) ?? replies.find(r => r.captured)
      if (counter) body += `还要算一算${label(counter)}${counter.san.endsWith('+') ? '将军' : '吃子'}后怎么应对。`
      else body += '对方目前没有能立即将军或吃子的走法。'
    }
  }
  const [watch, idea] = hints(tags)
  return { title, body, tags, steps, watch, idea }
}
