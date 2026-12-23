import { Chess } from 'chess.js'

/** Both scores always refer to the player to move in the original FEN. */
export type Score = { type: 'cp' | 'mate'; value: number }
export type Line = { moves: string[]; score: Score; depth: number }
type Verdict = { kind: 'equal' | 'good' | 'inaccurate' | 'mistake' | 'blunder'; text: string }
type Request = {
  key: string
  fen: string
  move?: string
  depth: number
  line?: Line
  resolve: (line: Line) => void
  reject: (error: Error) => void
}

const uci = /^[a-h][1-8][a-h][1-8][qrbn]?$/

function parseInfo(text: string): Line | undefined {
  // Bounds are not exact scores and must not be compared with a finished search.
  if (/\b(upperbound|lowerbound|string)\b/.test(text)) return
  const depth = text.match(/\bdepth (\d+)/)
  const score = text.match(/\bscore (cp|mate) (-?\d+)\b/)
  const pv = text.match(/\bpv (.+)$/)
  if (!depth || !score || !pv) return
  return {
    depth: Number(depth[1]),
    score: { type: score[1] as Score['type'], value: Number(score[2]) },
    moves: pv[1].split(/\s+/),
  }
}

function checkedLine(request: Request, bestmove: string): Line {
  const { line, move, fen } = request
  if (!line || line.moves[0] !== bestmove || (move && bestmove !== move)) {
    throw new Error('引擎未返回与首着一致的线路，请重试。')
  }
  const game = new Chess(fen)
  const moves: string[] = []
  for (const token of line.moves) {
    // Stockfish may continue past an automatic draw under the trainer's rules.
    if (game.isInsufficientMaterial() || game.isDrawByFiftyMoves() || game.isThreefoldRepetition()) break
    if (!uci.test(token)) throw new Error('引擎走法格式异常，已停止演示。')
    try {
      const played = game.move({ from: token.slice(0, 2), to: token.slice(2, 4), promotion: token[4] })
      if (played.lan !== token) throw new Error()
    } catch {
      throw new Error('引擎线路未通过合法性检查，请重试。')
    }
    moves.push(token)
  }
  if (line.score.type === 'mate') {
    const n = line.score.value
    const plies = n > 0 ? 2 * n - 1 : -2 * n
    // A PV can end early, but a reported mate on the displayed ply must be real.
    if (!n || moves.length > plies || (moves.length === plies && !game.isCheckmate()) ||
        (moves.length < plies && game.isGameOver())) {
      throw new Error('将杀评分与棋盘不符，已停止演示。')
    }
  }
  return { ...line, moves }
}

/** One classic Worker, one UCI search at a time. No shared memory or cross-origin headers. */
export class Engine {
  private worker?: Worker
  private timer?: ReturnType<typeof setTimeout>
  private readonly queue: Request[] = []
  private readonly cache = new Map<string, Line>()
  private stage: 'loading' | 'ready' | 'searching' | 'idle' = 'idle'
  private readonly url: string

  constructor(url: string, private readonly onProtocol?: (line:string)=>void) {
    this.url = url
  }

  async analyze(fen: string, move?: string, depth = 13): Promise<Line> {
    if (!Number.isInteger(depth) || depth < 1 || depth > 64) throw new Error('分析深度无效。')
    const game = new Chess(fen)
    if (game.isGameOver()) throw new Error('这盘棋已经结束，请撤销或换一个局面。')
    if (move !== undefined && (!uci.test(move) || !game.moves({ verbose: true }).some(m => m.lan === move))) {
      throw new Error('这步走法不合法。')
    }
    // Round-trip through chess.js, so raw editor input never becomes a UCI command.
    fen = game.fen({ forceEnpassantSquare: true })
    const key = JSON.stringify([fen, move, depth])
    const hit = this.cache.get(key)
    if (hit) return hit
    return new Promise<Line>((resolve, reject) => {
      this.queue.push({ key, fen, move, depth, resolve, reject })
      if (this.queue.length === 1) this.begin()
    })
  }

  private begin() {
    try {
      if (!this.worker) {
        this.stage = 'loading'
        const worker = this.worker = new Worker(this.url)
        worker.onmessage = ({ data }) => {
          for (const message of String(data).split(/\r?\n/)) {
            if (this.worker !== worker) return
            try { this.receive(worker, message.trim()) }
            catch (error) { this.reset(error as Error) }
          }
        }
        worker.onerror = worker.onmessageerror = (event?: Event) => {
          const err=event as ErrorEvent | undefined
          const detail=err?.message || err?.error?.message || event?.type || '浏览器未提供异常详情'
          console.error('[Stockfish JS/WASM]',this.stage,this.url,detail,event)
          if (this.worker === worker) this.reset(new Error('Stockfish JS/WASM ['+this.stage+'] '+detail+' '+(err?.filename||this.url)+(err?.lineno?':'+err.lineno:'')))
        }
        this.watchdog('引擎加载超时，请检查网络或静态文件后重试。')
        worker.postMessage('uci')
      } else {
        this.prepare(this.worker)
      }
    } catch (error) {
      this.reset(new Error('Stockfish Worker '+this.url+' · '+String(error)))
    }
  }

  private prepare(worker: Worker) {
    this.stage = 'ready'
    this.watchdog('引擎准备超时，请重试。')
    // Clear search history before *both* candidates, keeping depth and root perspective identical.
    worker.postMessage('ucinewgame')
    worker.postMessage('isready')
  }

  private receive(worker: Worker, text: string) {
    const job = this.queue[0]
    if(/^(uciok|readyok|bestmove )/.test(text))this.onProtocol?.(text)
    if (!job) return
    if (text === 'uciok' && this.stage === 'loading') {
      this.prepare(worker)
    } else if (text === 'readyok' && this.stage === 'ready') {
      this.stage = 'searching'
      this.watchdog('本次分析超时，请重试或换一个局面。')
      worker.postMessage('position fen ' + job.fen)
      // searchmoves consumes all remaining tokens, so it must come last.
      worker.postMessage('go depth ' + job.depth + (job.move ? ' searchmoves ' + job.move : ''))
    } else if (this.stage === 'searching' && text.startsWith('info ')) {
      const next = parseInfo(text)
      if (next && next.depth >= (job.line?.depth ?? 0)) job.line = next
    } else if (this.stage === 'searching' && text.startsWith('bestmove ')) {
      const line = checkedLine(job, text.split(/\s+/)[1])
      clearTimeout(this.timer)
      this.stage = 'idle'
      if (this.cache.size >= 64) this.cache.delete(this.cache.keys().next().value!)
      this.cache.set(job.key, line)
      this.queue.shift()
      job.resolve(line)
      if (this.queue.length) this.begin()
    }
  }

  private watchdog(message: string) {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.reset(new Error(message)), 20_000)
  }

  private reset(error: Error) {
    clearTimeout(this.timer)
    this.worker?.terminate()
    this.worker = undefined
    this.stage = 'idle'
    for (const request of this.queue.splice(0)) request.reject(error)
  }

  cancel() {
    // A single-threaded WASM build may not process "stop" until after search.
    if (this.queue.length) this.reset(new DOMException('已取消分析', 'AbortError'))
  }

  destroy() {
    this.cancel()
    this.worker?.terminate()
    this.worker = undefined
    this.cache.clear()
  }
}

/** Evaluation labels describe the search only. Tactical causes require evidence on the board. */
export function compare(best: Score, attempt: Score): Verdict {
  const a = best.value, b = attempt.value
  if (attempt.type === 'mate' && b > 0) {
    if (best.type === 'mate' && a === b) {
      return { kind: 'equal', text: `同样能在己方第 ${b} 步将杀，这步也成立。` }
    }
    return { kind: 'good', text: best.type === 'mate' && a > 0 && b > a
      ? `这步也能将杀，只比推荐走法多用 ${b - a} 步。`
      : `这步能在己方第 ${b} 步将杀，完全可行。` }
  }
  if (best.type === 'mate' && a < 0) {
    if (attempt.type !== 'mate') return { kind: 'good', text: '两次搜索对将杀的判断不一致，暂不能说这步更差。' }
    if (b > a) return { kind: 'mistake', text: `对方能提前 ${b - a} 步将杀。推荐走法可以多抵抗几步。` }
    return { kind: 'equal', text: '引擎在两条线中都找到了对方的强制将杀，建议回看更早的防守机会。' }
  }
  if (attempt.type === 'mate') {
    return { kind: 'blunder', text: `走完这步，对方能在第 ${-b} 步将杀。先看对方的第一步反击。` }
  }
  if (best.type === 'mate') {
    return { kind: b >= 400 ? 'good' : b > 100 ? 'inaccurate' : 'mistake',
      text: `推荐走法能在己方第 ${a} 步将杀。这步${b >= 400 ? '仍明显占优，但' : ''}在当前深度没有找到同样的将杀。` }
  }
  const gap = a - b
  if (gap < -25) return { kind: 'good', text: '限定首着后评分更高，当前深度看不出这步更差。' }
  if (gap <= 25) return { kind: 'equal', text: '两条线的评分很接近，当前深度看不出明显差别。' }
  if (gap <= 60) return { kind: 'good', text: '这步也可行。推荐走法的评分只略高一些。' }
  if (b >= 400) return { kind: 'good', text: '这步仍明显占优，推荐走法的优势更大。' }
  if (a <= -400) return { kind: 'inaccurate', text: '两条线都明显不利，推荐走法的评分相对好些。' }
  if (gap <= 120) return { kind: 'inaccurate', text: '引擎略倾向推荐走法，可以比较两条线中对手的回应。' }
  return { kind: gap >= 250 ? 'blunder' : 'mistake', text: '这步的评分明显较低。先看对方的反击，再比较推荐线路。' }
}
