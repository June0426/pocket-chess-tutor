import {it,expect} from 'vitest'
import {contrast} from '../src/contrast'
import {examples} from '../src/position'
it('对比真正的回吃机会，不把失去保护等同于败局',()=>{
  expect(contrast(examples[4].fen,['d1a1','d8d4'],['d1d2'])).toContain('白车可以从 d2 回吃')
})
it('区分不将军、将军有解和另一种将杀',()=>{
  expect(contrast(examples[0].fen,['h5h4'],['h5f7'])).toContain('没有将军')
  expect(contrast(examples[7].fen,['d1d4'],['d1h1'])).toContain('合法应手')
  expect(contrast(examples[7].fen,['d1h5'],['d1h1'])).toContain('任选一种')
})
it('相同首着不重复解释',()=>{
  expect(contrast(examples[0].fen,['h5f7'],['h5f7'])).toBe('')
})
