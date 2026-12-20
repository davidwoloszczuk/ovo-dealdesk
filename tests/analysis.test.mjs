import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze } from '../analysis.js'
test('quotes terms verbatim',()=>{
 const text='Offer $3,000 for two TikToks by January 12 with perpetual rights'
 const result=analyze(text)
 assert.equal(result.status,'Review terms')
 assert.equal(result.fields.Deliverables,'two TikToks')
 for(const value of Object.values(result.fields)) if(value) assert.ok(text.includes(value))
})
test('missing compensation prompts a question',()=>{
 assert.match(analyze('3 Reels').draft,/budget/)
})
test('withholds risky and promotional replies',()=>{
 for(const text of ['processing fee of $80','gift cards','shop now']) assert.equal(analyze(text).draft,'')
})
