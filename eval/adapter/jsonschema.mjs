// Minimal JSON Schema (2020-12 subset) validator, enough for eval/schema.json. No dependencies.
// Supports: type, const, enum, pattern, minimum, minItems, uniqueItems, items, properties, required,
// additionalProperties:false, anyOf, allOf, if/then, local $ref.
const typeOf = v => v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v
const isType = (v, t) => t === 'number' ? typeof v === 'number' && Number.isFinite(v) : t === 'integer' ? Number.isInteger(v) : typeOf(v) === t
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

export function validate(schema, value, root = schema, path = '$') {
  const errs = []
  if (schema.$ref) {
    const target = schema.$ref.replace(/^#\//, '').split('/').reduce((o, k) => o?.[k], root)
    if (!target) return [`${path}: unresolved $ref ${schema.$ref}`]
    errs.push(...validate(target, value, root, path))
  }
  if (schema.type && ![].concat(schema.type).some(t => isType(value, t))) return [...errs, `${path}: expected ${schema.type}, got ${typeOf(value)}`]
  if ('const' in schema && !same(schema.const, value)) errs.push(`${path}: must equal ${JSON.stringify(schema.const)}`)
  if (schema.enum && !schema.enum.some(e => same(e, value))) errs.push(`${path}: must be one of ${schema.enum.join(', ')}`)
  if (typeof value === 'string' && schema.pattern && !new RegExp(schema.pattern, 'u').test(value)) errs.push(`${path}: does not match ${schema.pattern}`)
  if (typeof value === 'number' && 'minimum' in schema && value < schema.minimum) errs.push(`${path}: below minimum ${schema.minimum}`)
  if (Array.isArray(value)) {
    if ('minItems' in schema && value.length < schema.minItems) errs.push(`${path}: needs at least ${schema.minItems} items`)
    if (schema.uniqueItems && new Set(value.map(v => JSON.stringify(v))).size !== value.length) errs.push(`${path}: items must be unique`)
    if (schema.items) value.forEach((v, i) => errs.push(...validate(schema.items, v, root, `${path}[${i}]`)))
  }
  if (typeOf(value) === 'object') {
    for (const k of schema.required || []) if (!(k in value)) errs.push(`${path}: missing required "${k}"`)
    for (const [k, v] of Object.entries(value)) {
      if (schema.properties?.[k]) errs.push(...validate(schema.properties[k], v, root, `${path}.${k}`))
      else if (schema.additionalProperties === false) errs.push(`${path}: unexpected property "${k}"`)
    }
  }
  if (schema.anyOf && !schema.anyOf.some(s => validate(s, value, root, path).length === 0)) errs.push(`${path}: matches none of anyOf`)
  for (const s of schema.allOf || []) errs.push(...validate(s, value, root, path))
  if (schema.if && validate(schema.if, value, root, path).length === 0 && schema.then) errs.push(...validate(schema.then, value, root, path))
  return errs
}
