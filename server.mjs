import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
const files = new Map([['/', 'index.html'], ['/analysis.js','analysis.js']])
createServer((req,res)=>{
  const file=files.get(req.url)
  if(!file) return res.writeHead(404).end()
  res.setHeader('Content-Type', (file.endsWith('js')?'text/javascript':'text/html')+'; charset=utf-8')
  res.end(readFileSync(new URL(file,import.meta.url)))
}).listen(4173,'127.0.0.1',()=>console.log('http://127.0.0.1:4173'))
