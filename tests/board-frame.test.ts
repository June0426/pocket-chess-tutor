import {describe,expect,it} from 'vitest'
import {Chess} from 'chess.js'
import {boardFrame} from '../extension/board-frame'

describe('教学棋盘与走法说明',()=>{
 const game=new Chess()
 for(const san of 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Bd7 dxc5 Bxc5 b4 Bb6 b5 Na5 Bd3 Ne7 O-O Rc8 Re1 Qc7 a4 O-O Bxh7+ Kxh7 Ng5+ Kg6 Qg4 f5 exf6 Kxf6 Rxe6+ Bxe6'.split(' '))game.move(san)
 const fen=game.fen()
 it('预演保留原局面，只标出错着；执行后同一步才画攻击关系',()=>{
   const pending=boardFrame(fen,['g4f4'],0,true)
   expect(pending.board.fen()).toBe(fen)
   expect(pending.arrows).toEqual([{from:'g4',to:'f4',role:'wrong'}])
   const played=boardFrame(fen,['g4f4'],1,true)
   expect(played.board.get('f4')?.type).toBe('q')
   expect(played.arrows[1]).toEqual({from:'f4',to:'f6',role:'relation'})
 })
 it('将杀后标出真实护后马',()=>{
   const frame=boardFrame(fen,['g4e6'],1,false)
   expect(frame.board.isCheckmate()).toBe(true)
   expect(frame.arrows[1]).toEqual({from:'g5',to:'e6',role:'relation'})
   expect(frame.caption).toMatch(/白后从 g4 到 e6，吃掉 e6 的黑象，将杀/)
 })
 it('黑方先行和应对颜色均由线路决定',()=>{
   const start='6k1/5pp1/8/8/8/8/5PP1/6K1 b - - 0 1'
   expect(boardFrame(start,['f7f6'],1,false).caption).toContain('黑兵')
   expect(boardFrame(start,['f7f6','g2g3'],2,false).arrows[0].role).toBe('reply')
 })
 it('吃过路兵、吃子升变和易位描述准确',()=>{
   expect(boardFrame('6k1/8/8/3pP3/8/8/8/6K1 w - d6 0 2',['e5d6'],1,false).caption).toContain('吃掉 d5 的黑兵（吃过路兵）')
   expect(boardFrame('1r4k1/P7/8/8/8/8/8/6K1 w - - 0 1',['a7b8n'],1,false).caption).toContain('吃掉 b8 的黑车，升变为马')
   expect(boardFrame('4k3/8/8/8/8/8/8/4K2R w K - 0 1',['e1g1'],1,false).caption).toContain('车从 h1 到 f1')
 })
 it('非法着法无法生成标记',()=>expect(()=>boardFrame(fen,['g4g8'],0,false)).toThrow())
})
