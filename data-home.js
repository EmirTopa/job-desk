import { mkdirSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, relative, isAbsolute, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
export function dataHome() {
  const dir = process.env.JOB_DESK_HOME || join(homedir(), '.job-desk')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const actual = realpathSync(dir)
  const rel = relative(
    realpathSync(fileURLToPath(new URL('.', import.meta.url))),
    actual,
  )
  if (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep))
    throw Error('Keep JOB_DESK_HOME outside the project')
  return actual
}
