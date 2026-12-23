import { Chess, DEFAULT_POSITION } from 'chess.js'
import { describe as suite, expect, it } from 'vitest'
import { describe, explain } from '../src/teach'

function played(...moves: string[]) {
  const board = new Chess()
  for (const move of moves) board.move(move)
  return board.fen()
}

const scholar = played('e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6')
const knight = 'r3k3/8/8/1N6/8/8/6PP/6K1 w - - 0 1'
const openFile = '4k3/8/8/8/8/8/4B3/4R1K1 w - - 0 1'
const looseBishop = '3r2k1/8/8/8/3B4/8/6PP/3R2K1 w - - 0 1'
const ep = '6k1/8/8/3pP3/8/8/8/6K1 w - d6 0 2'
const promotion = '8/P5k1/8/8/8/8/8/6K1 w - - 0 1'

suite('逐着复盘与提示', () => {
  it('依照当前局面标注黑白双方及坐标', () => {
    expect(describe(DEFAULT_POSITION, 'g1f3')).toBe('白马 g1 → f3')
    expect(describe(played('g1f3'), 'g8f6')).toBe('黑马 g8 → f6')
    expect(explain(DEFAULT_POSITION, ['e2e4', 'c7c5', 'g1f3']).steps)
      .toEqual([expect.stringContaining('白兵 e2 → e4'), expect.stringContaining('黑兵 c7 → c5'), expect.stringContaining('白马 g1 → f3')])
  })
  it('不为非法着、空线路和无效升变生成解释', () => {
    expect(() => explain(DEFAULT_POSITION, [])).toThrow()
    expect(() => explain(DEFAULT_POSITION, ['e2e4', 'e7e4'])).toThrow()
    expect(() => describe(DEFAULT_POSITION, 'g1f3q')).toThrow()
    expect(() => describe(promotion, 'a7a8')).toThrow()
  })
  it('两层提示不泄露具体着法', () => {
    for (const [fen, uci] of [[scholar, 'h5f7'], [knight, 'b5c7'], [openFile, 'e2b5'],
      [looseBishop, 'd1a1'], [ep, 'e5d6'], [promotion, 'a7a8q'], [DEFAULT_POSITION, 'd2d4']]) {
      const { watch, idea } = explain(fen, [uci])
      expect(watch).toBeTruthy()
      expect(idea).toBeTruthy()
      expect(watch).not.toBe(idea)
      expect(watch + idea).not.toMatch(/[a-h][1-8]|→/)
    }
  })
})

suite('将军、将杀和终局', () => {
  it('说明学者将杀中黑王不能吃后的具体原因', () => {
    const result = explain(scholar, ['h5f7'])
    expect(result.title).toBe('一步将杀')
    expect(result.body).toContain('c4 的白象照应 f7')
    expect(result.body).toContain('黑王不能吃后')
    expect(result.body).toContain('贴身将军无法挡')
    expect(result.body).toContain('无路可逃')
  })
  it('主动查找未提供的对手一步杀，也能识别黑方将杀', () => {
    const before = played('f2f3', 'e7e5')
    const bad = explain(before, ['g2g4'])
    expect(bad.tags).toContain('一步将杀风险')
    expect(bad.body).toContain('黑后 d8 → h4')
    expect(explain(played('f2f3', 'e7e5', 'g2g4'), ['d8h4']).tags).toContain('将杀')
  })
  it('双将只有王能走，闪将不得误判双将', () => {
    const both = explain(openFile, ['e2b5'])
    expect(both.tags).toEqual(expect.arrayContaining(['双将', '闪将']))
    expect(both.body).toContain('黑王可走')
    expect(both.body).not.toContain('挡将')
    const single = explain(openFile, ['e2c4'])
    expect(single.tags).toContain('闪将')
    expect(single.tags).not.toContain('双将')
  })
  it('无路可走但未受将军，是逼和', () => {
    const draw = explain('7k/5K2/8/8/8/8/8/6Q1 w - - 0 1', ['g1g6'])
    expect(draw.title).toBe('逼和')
    expect(draw.tags).not.toContain('将杀')
  })
  it('有且仅有一种应手的两步杀会指出强制应手', () => {
    const mate = explain('7k/8/5K2/8/8/8/8/3Q4 w - - 0 1', ['f6g6', 'h8g8', 'd1d8'])
    expect(mate.title).toBe('两步将杀')
    expect(mate.body).toContain('只有一种合法应对')
    expect(mate.body).toContain('白后 d1 → d8')
    expect(mate.watch + mate.idea).not.toMatch(/[a-h][1-8]|→/)
  })
  it('提供的路线能将杀，其他应手能防守时不宣称强制两步杀', () => {
    const sample = explain(played('e2e4', 'e7e5', 'f1c4', 'b8c6'), ['d1h5', 'g8f6', 'h5f7'])
    expect(sample.tags).not.toContain('两步将杀')
    expect(sample.steps[2]).toContain('将杀')
  })
})

suite('攻防与交换', () => {
  it('马将军兼攻车，后续吃车只按给定分支讲解', () => {
    const result = explain(knight, ['b5c7', 'e8d7', 'c7a8'])
    expect(result.tags).toContain('双攻')
    expect(result.body).toContain('e8 的黑王')
    expect(result.body).toContain('a8 的黑车')
    expect(result.body).toContain('黑王 e8 → d7')
    expect(result.steps[2]).toContain('吃掉黑车')
    expect(explain(knight, ['b5c7']).body).not.toMatch(/必得|稳赢|必胜|赢得/)
  })
  it('非将军的闪击必须确实打开一条新线路', () => {
    const result = explain('4q1k1/8/8/8/8/8/4B3/4R1K1 w - - 0 1', ['e2c4'])
    expect(result.tags).toContain('闪击')
    expect(result.tags).not.toContain('闪将')
    expect(result.body).toMatch(/e1 的白车.*e8 的黑后/)
    const existing = explain('4q1k1/8/8/8/8/8/1B6/4R1K1 w - - 0 1', ['b2c3'])
    expect(existing.tags).not.toContain('闪击')
  })
  it('区分以王为后盾的牵制、相对牵制和串击', () => {
    const pin = explain('4k3/8/8/4n3/8/8/8/R5K1 w - - 0 1', ['a1e1'])
    expect(pin.tags).toContain('绝对牵制')
    const relative = explain('4q2k/8/8/4n3/8/8/8/R5K1 w - - 0 1', ['a1e1'])
    expect(relative.tags).toContain('相对牵制')
    const skewer = explain('4q3/8/8/4k3/8/8/8/R5K1 w - - 0 1', ['a1e1'])
    expect(skewer.tags).toContain('串击')
    expect(skewer.body).toMatch(/黑王.*e8 的黑后/)
  })
  it('脱防时给出具体验证的吃子，仍在保护就不报脱防', () => {
    const result = explain(looseBishop, ['d1a1'])
    expect(result.tags).toContain('失去保护')
    expect(result.body).toContain('黑车 d8 → d4')
    expect(result.body).toContain('不能在 d4 直接回吃')
    expect(explain(looseBishop, ['d1d2']).tags).not.toContain('失去保护')
  })
  it('被钉的马虽然攻击目标格，却不是合法回吃', () => {
    const result = explain('3rr1k1/8/8/8/3B4/8/4N1PP/3RK3 w - - 0 1', ['d1a1'])
    expect(result.tags).toContain('失去保护')
    expect(result.tags).toContain('回吃受限')
    expect(result.body).toContain('e2 的白马若回吃会让自己的王受攻')
  })
  it('不能把仍被钉在王前的棋子算成能吃子的双攻', () => {
    const result = explain('4r1k1/8/8/8/4R3/q6r/8/4K3 w - - 0 1', ['e4e3'])
    expect(result.tags).not.toContain('双攻')
  })
  it('交换只列出真实吃子与回吃，不宣称必然净赚', () => {
    const result = explain(played('e2e4', 'd7d5'), ['e4d5', 'd8d5'])
    expect(result.tags).toContain('子力交换')
    expect(result.body).toContain('吃掉黑兵')
    expect(result.body).toContain('黑后 d8 → d5，回吃白兵')
    expect(result.body).not.toMatch(/必得|净赚|必胜/)
  })
})

suite('特殊走法', () => {
  it('吃过路兵移走相邻格的兵', () => {
    const result = explain(ep, ['e5d6'])
    expect(result.tags).toContain('吃过路兵')
    expect(result.steps[0]).toContain('移走 d5 的兵')
  })
  it('升变选择影响名称和后续将军判定', () => {
    expect(describe(promotion, 'a7a8n')).toContain('升变为马')
    expect(explain(promotion, ['a7a8q']).tags).toContain('升变')
    expect(explain('6k1/P4ppp/8/8/8/8/6PP/6K1 w - - 0 1', ['a7a8q']).tags).toContain('将杀')
    expect(explain('6k1/P4ppp/8/8/8/8/6PP/6K1 w - - 0 1', ['a7a8n']).tags).not.toContain('将军')
  })
  it('长短易位都说明车的落点', () => {
    const fen = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1'
    expect(explain(fen, ['e1g1']).steps[0]).toContain('短易位，车同时移到 f1')
    expect(explain(fen, ['e1c1']).steps[0]).toContain('长易位，车同时移到 d1')
  })
})
