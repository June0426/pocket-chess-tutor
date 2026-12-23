import {build} from 'esbuild'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {dirname} from 'node:path'
import {zipSync} from 'fflate'

const read = readFileSync
const dir = 'release/pocket-chess-tutor-extension'
const manifest = JSON.parse(read('extension/manifest.json'))
if (manifest.version !== JSON.parse(read('package.json')).version) throw Error('Version mismatch')
const files = {}, source = {}
const add = path => source[path] = read(path)
add('LICENSE')
for (const path of ['package.json','package-lock.json','.npmrc','README.md','CHANGELOG.md','THIRD_PARTY.md','extension/build.mjs','extension/check.mjs']) add(path)
for (const name of ['position','contrast','engine','teach','board-frame']) {
  if (name !== 'board-frame') add('src/'+name+'.ts')
  add('tests/'+name+'.test.ts')
}
add('extension/board-frame.ts')
for (const name of ['manifest.json','relay.js','panel.html','panel.css','engine-host.html']) files[name] = add('extension/'+name)
for (const name of ['capture','panel','engine-host']) {
  const entry = 'extension/'+name+'.ts'
  add(entry)
  const result = await build({entryPoints:[entry],write:false,bundle:true,format:'iife',target:'chrome116',
    tsconfigRaw:{compilerOptions:{alwaysStrict:true}}})
  files[name+'.js'] = result.outputFiles[0].contents
}
for (const side of 'wb') for (const piece of 'KQRBNP') {
  const path = 'pieces/'+side+piece+'.svg'
  files[path] = add('public/'+path)
}
for (const license of ['chess.js.txt','GPL-3.0.txt']) files['licenses/'+license] = add('public/licenses/'+license)
for (const suffix of ['js','wasm']) {
  const name = 'stockfish-19-lite-single.'+suffix
  files['engine/'+name] = read('node_modules/stockfish/bin/'+name)
}
files['credits.txt'] = source['THIRD_PARTY.md']
const pack = entries => zipSync(entries,{mtime:new Date(2020,0,1)})
files['source.zip'] = pack(source)
for (const [name,data] of Object.entries(files)) {
  mkdirSync(dirname(dir+'/'+name),{recursive:true})
  writeFileSync(dir+'/'+name,data)
}
mkdirSync('packages',{recursive:true})
writeFileSync('packages/pocket-chess-tutor-extension-v'+manifest.version+'.zip',pack(files))
console.log(dir)
