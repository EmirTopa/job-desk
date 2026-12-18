import { Worker } from 'node:worker_threads'

// Keep PDF parsing and CPU inference off the local HTTP server's event loop.
export function createMatcher(profile) {
  let worker,
    busy = false,
    idle
  function stop() {
    clearTimeout(idle)
    const old = worker
    worker = null
    if (old) void old.terminate()
  }
  return async (input) => {
    const reject = (status, message) => {
      throw Object.assign(Error(message), { status })
    }
    if (
      !Array.isArray(input?.roles) ||
      !input.roles.length ||
      input.roles.length > 8 ||
      input.roles.some(
        (r) =>
          !r ||
          typeof r.title !== 'string' ||
          typeof r.text !== 'string' ||
          r.title.length > 300 ||
          r.text.length > 16000,
      )
    )
      reject(400, 'Choose up to eight roles per request.')
    if (busy)
      reject(429, 'Another local analysis is running. Try again in a moment.')
    const user = profile.read()
    if (user.revision !== input.revision)
      reject(409, 'Profile changed. Refresh your matches.')
    if (!user.hasCv && !user.experience && !user.skills && !user.headline)
      reject(400, 'Add a CV, skills or experience in Profile first.')
    busy = true
    clearTimeout(idle)
    try {
      worker ??= new Worker(new URL('./match-worker.js', import.meta.url), {
        resourceLimits: { maxOldGenerationSizeMb: 512 },
      })
      worker.ref()
      const result = await new Promise((resolve, fail) => {
        const timeout = setTimeout(() => done(null), 60000)
        const done = (message) => {
          clearTimeout(timeout)
          worker.off('message', done)
          worker.off('error', failed)
          worker.off('exit', failed)
          if (message) resolve(message)
          else {
            stop()
            fail(
              Object.assign(
                Error(
                  'Local AI was interrupted. Try a shorter PDF or use profile experience.',
                ),
                { status: 503 },
              ),
            )
          }
        }
        const failed = () => done(null)
        worker.once('message', done)
        worker.once('error', failed)
        worker.once('exit', failed)
        worker.postMessage({
          roles: input.roles,
          revision: user.revision,
          cv: profile.cv(),
          experience: user.experience,
          skills: user.skills,
          headline: user.headline,
        })
      })
      if (profile.revision() !== user.revision)
        reject(409, 'Profile changed. Refresh your matches.')
      if (result.error) reject(422, result.error)
      return result
    } finally {
      busy = false
      worker?.unref()
      idle = setTimeout(stop, 300000)
      idle.unref()
    }
  }
}
