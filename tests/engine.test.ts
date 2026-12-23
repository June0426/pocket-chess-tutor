import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { createInterface } from 'node:readline'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Chess, DEFAULT_POSITION } from 'chess.js'
import { Engine, compare, type Score } from '../src/engine'

const cp = (value: number): Score => ({ type: 'cp', value })
const mate = (value: number): Score => ({ type: 'mate', value })
const start = DEFAULT_POSITION
let engine: Engine

class MockWorker {
  static last: MockWorker
  commands: string[] = []
  onmessage!: (event: { data: string }) => void
  onerror!: () => void
  terminated = false

  constructor() { MockWorker.last = this }
  postMessage(command: string) { this.commands.push(command) }
  terminate() { this.terminated = true }
  emit(data: string) { this.onmessage({ data }) }
  start() { this.emit('uciok\nreadyok') }
}

beforeEach(() => {
  vi.stubGlobal('Worker', MockWorker)
  engine = new Engine('stockfish-19-lite-single.js')
})

afterEach(() => {
  engine.destroy()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('UCI 引擎与错误恢复', () => {
  it('同一根局面按相同深度串行搜索，忽略估值边界，复用已验证线路', async () => {
    const best = engine.analyze(start)
    const attempt = engine.analyze(start, 'd2d4')
    const w = MockWorker.last
    expect(w.commands).toEqual(['uci'])
    w.start()
    expect(w.commands.slice(-2)).toEqual(['position fen ' + start, 'go depth 13'])
    w.emit('info depth 13 score cp 25 nodes 5000 pv e2e4 e7e5')
    w.emit('info depth 13 score cp 45 upperbound pv d2d4')
    w.emit('bestmove e2e4 ponder e7e5')
    expect((await best).score).toEqual(cp(25))
    expect(w.commands.slice(-2)).toEqual(['ucinewgame', 'isready'])
    w.emit('readyok')
    expect(w.commands.slice(-2)).toEqual(['position fen ' + start, 'go depth 13 searchmoves d2d4'])
    w.emit('info depth 13 score cp 20 pv d2d4 d7d5\nbestmove d2d4')
    expect((await attempt).moves).toEqual(['d2d4', 'd7d5'])
    const count = w.commands.length
    expect((await engine.analyze(start)).moves[0]).toBe('e2e4')
    expect(w.commands.length).toBe(count)
  })

  it('拒绝非法候选、已结束局面和非法后续着法', async () => {
    await expect(engine.analyze(start, 'e2e5')).rejects.toThrow('不合法')
    await expect(engine.analyze('7k/6Q1/5K2/8/8/8/8/8 b - - 0 1')).rejects.toThrow('结束')
    const task = engine.analyze(start)
    const w = MockWorker.last
    w.start()
    w.emit('info depth 13 score cp 0 pv e2e4 e7e3\nbestmove e2e4')
    await expect(task).rejects.toThrow('合法性')
  })

  it('拒绝未按要求限定的首着和与棋盘矛盾的将杀评分', async () => {
    const task = engine.analyze(start, 'e2e4')
    MockWorker.last.start()
    MockWorker.last.emit('info depth 13 score cp 0 pv d2d4\nbestmove d2d4')
    await expect(task).rejects.toThrow('首着')
    const second = engine.analyze(start)
    MockWorker.last.start()
    MockWorker.last.emit('info depth 13 score mate 1 pv e2e4\nbestmove e2e4')
    await expect(second).rejects.toThrow('将杀评分')
  })

  it('取消时同时释放当前搜索和排队的搜索，过时消息无效', async () => {
    const tasks = Promise.allSettled([engine.analyze(start), engine.analyze(start, 'e2e4')])
    const old = MockWorker.last
    engine.cancel()
    for (const result of await tasks) expect(result).toMatchObject({ status: 'rejected', reason: { name: 'AbortError' } })
    expect(old.terminated).toBe(true)
    const task = engine.analyze(start)
    old.emit('bestmove e2e4')
    MockWorker.last.start()
    MockWorker.last.emit('info depth 13 score cp 10 pv g1f3\nbestmove g1f3')
    expect((await task).moves).toEqual(['g1f3'])
  })

  it.each(['加载', '分析'])('%s超时后销毁 Worker 并允许重试', async stage => {
    vi.useFakeTimers()
    const timeout = expect(engine.analyze(start)).rejects.toThrow('超时')
    const old = MockWorker.last
    if (stage === '分析') old.start()
    await vi.advanceTimersByTimeAsync(21_000)
    await timeout
    expect(old.terminated).toBe(true)
    const task = engine.analyze(start)
    expect(MockWorker.last).not.toBe(old)
    MockWorker.last.onerror()
    await expect(task).rejects.toThrow('WASM')
  })
})

describe('区分普通分值和将杀距离', () => {
  it('等价将杀、更慢的将杀、相近分数和仍然大优的走法都不误判为失误', () => {
    expect(compare(mate(1), mate(1)).kind).toBe('equal')
    expect(compare(mate(2), mate(4)).kind).toBe('good')
    expect(compare(cp(30), cp(18)).kind).toBe('equal')
    expect(compare(cp(920), cp(600)).kind).toBe('good')
    expect(compare(cp(0), cp(180)).kind).toBe('good')
  })

  it('区分错过己方将杀、送对方将杀与延缓败局', () => {
    expect(compare(mate(1), cp(0)).kind).toBe('mistake')
    expect(compare(cp(20), mate(-2)).kind).toBe('blunder')
    expect(compare(mate(-4), mate(-1)).kind).toBe('mistake')
    expect(compare(mate(-4), mate(-4)).kind).toBe('equal')
  })
})

// Run the distribution's actual JS + WASM in its command-line mode. Only the
// message transport is adapted here; the browser test uses native Web Workers.
class LocalStockfish {
  private child = spawn(process.execPath, [createRequire(import.meta.url)('stockfish').findEngine('lite-single')])
  onmessage!: (event: { data: string }) => void
  onerror!: () => void
  constructor() {
    createInterface({ input: this.child.stdout }).on('line', data => this.onmessage({ data }))
    this.child.on('error', () => this.onerror())
  }
  postMessage(command: string) { this.child.stdin.write(command + '\n') }
  terminate() { this.child.kill() }
}

it('真实 Stockfish WASM：黑方评分、两步杀、等价将杀与逐着合法性', async () => {
  vi.stubGlobal('Worker', LocalStockfish)
  const black = 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq g3 0 2'
  expect(await engine.analyze(black)).toMatchObject({ score: mate(1), moves: ['d8h4'] })
  const beforeBlunder = new Chess()
  beforeBlunder.move('f3')
  beforeBlunder.move('e5')
  const loss = await engine.analyze(beforeBlunder.fen(), 'g2g4')
  expect(loss).toMatchObject({ score: mate(-1), moves: ['g2g4', 'd8h4'] })

  const two = '7k/8/5K2/8/8/8/8/3Q4 w - - 0 1'
  const line = await engine.analyze(two)
  expect(line.score).toEqual(mate(2))
  const check = new Chess(two)
  for (const move of line.moves) check.move(move)
  expect(check.isCheckmate()).toBe(true)
  const choices = '7k/5K2/8/8/8/8/8/3Q4 w - - 0 1'
  const first = await engine.analyze(choices, 'd1h5')
  const second = await engine.analyze(choices, 'd1h1')
  expect(first.score).toEqual(mate(1))
  expect(second.score).toEqual(mate(1))
  expect(compare(first.score, second.score).kind).toBe('equal')
}, 25_000)
