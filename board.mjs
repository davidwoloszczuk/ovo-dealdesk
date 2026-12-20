import { DatabaseSync } from 'node:sqlite'
const db = new DatabaseSync('.team.sqlite')
db.exec(`PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS jobs (
 id TEXT PRIMARY KEY, area TEXT UNIQUE, dependency TEXT,
 owner TEXT, status TEXT DEFAULT 'ready', handoff TEXT);
INSERT OR IGNORE INTO jobs(id,area,dependency) VALUES
 ('ui','index.html',NULL),('logic','analysis.js',NULL),
 ('tests','tests/',NULL),('integration','integration/','logic'),
 ('demo','docs/','integration'),
 ('eval-engine','eval/runner/ + eval/metrics/',NULL),('eval-data','eval/data-tools/',NULL),
 ('eval-qa','tests/evaluation/',NULL);`)
const [action='list', actor, id, ...parts] = process.argv.slice(2)
const note = parts.join(' ').trim()
const available = "status='ready' AND (dependency IS NULL OR dependency IN (SELECT id FROM jobs WHERE status='done'))"
db.exec('BEGIN IMMEDIATE')
try {
  const update = (sql,...args) => {
    if (!db.prepare('UPDATE jobs SET '+sql).run(...args).changes)
      throw Error('Unavailable task, missing dependency or wrong owner. Run node board.mjs')
  }
  if (action !== 'list' && !actor) throw Error('Supply an agent name')
  switch(action) {
    case 'list': break
    case 'claim':
      update("owner=?,status='active' WHERE id=? AND "+available,actor,id)
      break
    case 'next':
      update("owner=?,status='active' WHERE id=(SELECT id FROM jobs WHERE "+available+" ORDER BY rowid LIMIT 1)",actor)
      break
    case 'submit':
      if (!note) throw Error('Provide changes, verification and remaining risks')
      update("status='review',handoff=? WHERE owner=? AND id=? AND status='active'",note,actor,id)
      break
    case 'approve':
      if(actor!=='lead') throw Error('Lead review required')
      update("status='done' WHERE id=? AND status='review' AND length(handoff)>0",id)
      break
    case 'reopen': // lead sends approved work back to its same owner for a correction
      if(actor!=='lead') throw Error('Lead review required')
      update("status='active',handoff=NULL WHERE id=? AND status='done' AND owner IS NOT NULL",id)
      break
    case 'release':
      update("status='ready',owner=NULL WHERE id=? AND owner=? AND status='active'",id,actor)
      break
    default: throw Error('Unknown command')
  }
  db.exec('COMMIT')
  console.table(db.prepare("SELECT id,area,dependency,owner,CASE WHEN status='ready' AND NOT ("+available+") THEN 'blocked' ELSE status END AS state,handoff FROM jobs").all())
} catch(e) {
  db.exec('ROLLBACK')
  console.error(e.message)
  process.exitCode=1
}
