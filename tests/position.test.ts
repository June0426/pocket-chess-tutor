import { Chess, DEFAULT_POSITION } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { ending, examples, fenOf, illegal, parsePosition, pieces, placement, side, uci } from '../src/position'

const load = (name: string) => new Chess(parsePosition(examples.find(p => p.name === name)!.fen))
const moves = (game: Chess) => game.moves({ verbose: true }).map(uci)
const mates = (game: Chess) => game.moves({ verbose: true }).filter(m => m.san.endsWith('#')).map(uci).sort()

describe('局面导入与手动摆棋', () => {
  it.each(examples)('$name 可以从编辑器无损往返，至少有一个合法走法', ({ fen }) => {
    const game = new Chess(parsePosition('  ' + fen.replace(/ /g, '  ') + '\n'))
    expect(fenOf(game)).toBe(fen)
    expect(placement(pieces(game))).toBe(fen.split(' ')[0])
    expect(ending(game)).toBe('')
    expect(moves(game).length).toBeGreaterThan(0)
  })

  it('棋盘方向、颜色、手动摆放、走棋方、计数和撤销', () => {
    const game = load('初始局面')
    const grid = pieces(game)
    expect(Object.keys(grid)).toHaveLength(32)
    expect(grid.a8).toEqual({ color: 'b', type: 'r' })
    expect(grid.d1).toEqual({ color: 'w', type: 'q' })
    expect(moves(game)).toHaveLength(20)
    grid.e4 = grid.e2
    delete grid.e2
    // chess.js omits a newly generated en passant target without an adjacent enemy pawn.
    const edited = parsePosition(placement(grid) + ' b KQkq - 0 1')
    game.move('e2e4')
    expect(side(game.turn())).toBe('黑方')
    expect(fenOf(game)).toBe(edited)
    game.move('e7e5')
    expect(side(game.turn())).toBe('白方')
    expect(fenOf(game)).toMatch(/ w KQkq - 0 2$/)
    game.undo()
    expect(fenOf(game)).toBe(edited)
    game.undo()
    expect(fenOf(game)).toBe(DEFAULT_POSITION)
  })

  it.each([
    ['缺少字段', '8/8/8/8/8/8/8/8 w - -'],
    ['没有黑王', '8/8/8/8/8/8/8/4K3 w - - 0 1'],
    ['重复白王', '4k3/8/8/8/8/8/8/3KK3 w - - 0 1'],
    ['两王相邻', '8/8/8/8/8/8/4k3/4K3 b - - 0 1'],
    ['底线有兵', '4k3/8/8/8/8/8/8/1P2K3 w - - 0 1'],
    ['非走棋方被将军', '4k3/8/8/8/8/8/4R3/K7 w - - 0 1'],
    ['三子同时将军', '4r1k1/8/8/8/1b6/8/2n5/4K3 w - - 0 1'],
    ['八兵加双后', '4k3/8/8/8/8/8/PPPPPPPP/QQ2K3 w - - 0 1'],
    ['易位权无对应车', '4k3/8/8/8/8/8/8/4K3 w K - 0 1'],
    ['过路格后无兵', '4k3/8/8/8/8/8/8/4K3 w - d6 0 2'],
    ['过路兵原位被占', '4k3/3p4/8/3pP3/8/8/8/4K3 w - d6 0 2'],
    ['过路格与计数矛盾', '4k3/8/8/3pP3/8/8/8/4K3 w - d6 1 2'],
    ['回合不是正整数', '4k3/8/8/8/8/8/8/4K3 b - - 0 0'],
    ['混入其他指令', DEFAULT_POSITION + '\ngo depth 1'],
  ])('拒绝%s', (_, fen) => {
    expect(() => parsePosition(fen)).toThrow()
  })
})

describe('特殊走法与非法走法', () => {
  it('白方短易位、黑方长易位，王和车落位，易位权随走棋和撤销更新', () => {
    const game = load('王车易位')
    const original = fenOf(game)
    expect(moves(game)).toEqual(expect.arrayContaining(['e1g1', 'e1c1']))
    game.move('e1g1')
    expect(game.get('g1')).toMatchObject({ color: 'w', type: 'k' })
    expect(game.get('f1')).toMatchObject({ color: 'w', type: 'r' })
    expect(fenOf(game).split(' ')[2]).toBe('kq')
    game.move('e8c8')
    expect(game.get('c8')).toMatchObject({ color: 'b', type: 'k' })
    expect(game.get('d8')).toMatchObject({ color: 'b', type: 'r' })
    expect(fenOf(game).split(' ')[2]).toBe('-')
    game.undo()
    game.undo()
    expect(fenOf(game)).toBe(original)
  })

  it.each([
    '4kr2/8/8/8/8/8/8/4K2R w K - 0 1', // f1 被攻击
    '4r1k1/8/8/8/8/8/8/4K2R w K - 0 1', // 正在被将军
    '4k3/8/8/8/8/8/8/4K2R w - - 0 1', // 已失去易位权
  ])('禁止不符合条件的易位 %s', fen => {
    const game = new Chess(parsePosition(fen))
    expect(moves(game)).not.toContain('e1g1')
    expect(illegal(game, 'e1', 'g1')).toContain('易位')
  })

  it('白黑双方吃过路兵：移除正确的兵，只保留一回合的权利', () => {
    const game = load('吃过路兵')
    const previous = new Chess(parsePosition('6k1/3p4/8/4P3/8/8/8/6K1 b - - 0 1'))
    previous.move('d7d5')
    expect(fenOf(previous)).toBe(fenOf(game))
    expect(game.move('e5d6').isEnPassant()).toBe(true)
    expect(game.get('d5')).toBeUndefined()
    expect(game.get('d6')).toEqual({ color: 'w', type: 'p' })
    game.undo()
    game.move('g1f1')
    expect(fenOf(game).split(' ')[3]).toBe('-')
    game.move('g8f8')
    expect(moves(game)).not.toContain('e5d6')
    const black = new Chess(parsePosition('6k1/8/8/8/3pP3/8/8/6K1 b - e3 0 2'))
    expect(black.move('d4e3').isEnPassant()).toBe(true)
    expect(black.get('e4')).toBeUndefined()
  })

  it('过路兵离开后会露王，不能只凭兵的攻击范围就允许吃子', () => {
    const game = new Chess(parsePosition('8/8/8/4KPpr/8/8/8/6k1 w - g6 0 2'))
    expect(game.attackers('g6', 'w')).toContain('f5')
    expect(moves(game)).not.toContain('f5g6')
    expect(illegal(game, 'f5', 'g6')).toMatch(/h5.*车.*e5/)
  })

  it('升变四选一，不能省略棋种，升后和升车均将杀', () => {
    const game = load('兵的升变')
    const choices = game.moves({ verbose: true, square: 'a7' }).map(uci).sort()
    expect(choices).toEqual(['a7a8b', 'a7a8n', 'a7a8q', 'a7a8r'])
    expect(() => game.move({ from: 'a7', to: 'a8' })).toThrow()
    for (const choice of choices) {
      game.move(choice)
      expect(game.get('a8')?.type).toBe(choice[4])
      expect(game.isCheckmate()).toBe(['q', 'r'].includes(choice[4]))
      game.undo()
    }
  })

  it('绝对牵制、非己方棋子与错误走法，均不修改局面', () => {
    const game = load('绝对牵制')
    const original = fenOf(game)
    expect(game.attackers('c3', 'w')).toContain('e2')
    expect(game.moves({ square: 'e2' })).toEqual([])
    expect(illegal(game, 'e2', 'c3')).toMatch(/e8.*车.*e1/)
    expect(illegal(game, 'e8', 'e7')).toContain('白方')
    expect(illegal(game, 'f2', 'f5')).toContain('不合法')
    expect(fenOf(game)).toBe(original)
  })
})

describe('内置战术与终局', () => {
  it.each([
    ['一步将杀', ['h5f7'], '黑方已被将杀'],
    ['黑方反击', ['d8h4'], '白方已被将杀'],
    ['不止一种将杀', ['d1h1', 'd1h5'], '黑方已被将杀'],
  ] as const)('%s：枚举全部一步杀，不漏掉等价走法', (name, answers, result) => {
    const game = load(name)
    expect(mates(game)).toEqual(answers)
    for (const move of answers) {
      game.move(move)
      expect(ending(game)).toBe(result)
      expect(moves(game)).toHaveLength(0)
      game.undo()
    }
  })

  it('两步将杀：整棵短变化树中每一种合法应对都必须有一步杀', () => {
    const game = load('两步将杀')
    expect(mates(game)).toEqual([])
    const forcing = moves(game).filter(first => {
      game.move(first)
      const winning = !game.isGameOver() && moves(game).every(reply => {
        game.move(reply)
        const finish = mates(game).length > 0
        game.undo()
        return finish
      })
      game.undo()
      return winning
    })
    expect(forcing.sort()).toEqual(['d1d7', 'd1g1', 'd1g4', 'f6f7', 'f6g6'])
  })

  it('马叉将军，黑王每种合法应对后白马都能吃车', () => {
    const game = load('马的双重攻击')
    game.move('b5c7')
    expect(game.isCheck()).toBe(true)
    expect(game.attackers('a8', 'w')).toContain('c7')
    expect(moves(game).length).toBeGreaterThan(1)
    for (const reply of moves(game)) {
      game.move(reply)
      expect(moves(game)).toContain('c7a8')
      game.undo()
    }
  })

  it('车离开 d 线以后，黑车能吃象，白方不能立即回吃', () => {
    const game = load('保护与脱防')
    expect(game.attackers('d4', 'w')).toContain('d1')
    game.move('d1a1')
    expect(game.attackers('d4', 'w')).toEqual([])
    expect(game.move('d8d4').captured).toBe('b')
    expect(game.moves({ verbose: true }).some(m => m.to === 'd4')).toBe(false)
  })

  it('不会把逼和、子力不足、五十回合或三次重复误报成将杀', () => {
    expect(ending(new Chess('7k/5Q2/5K2/8/8/8/8/8 b - - 0 1'))).toContain('无子可动')
    expect(ending(new Chess('7k/8/5K2/8/8/8/8/8 b - - 0 1'))).toContain('子力不足')
    expect(ending(new Chess('7k/8/5K2/8/8/8/8/3Q4 w - - 100 51'))).toContain('五十回合')
    const game = new Chess()
    for (const move of ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8']) game.move(move)
    expect(ending(game)).toContain('三次重复')
  })
})
