import { parentPort } from 'node:worker_threads'
import { loadEncoder } from './model.js'
import { analyse, extractEvidence } from './semantic.js'

let encode, source
parentPort.on('message', async (input) => {
  try {
    if (!encode) {
      try {
        encode = await loadEncoder()
      } catch {
        parentPort.postMessage({
          error:
            'Local AI is not set up. Run npm ci --ignore-scripts and npm run setup:ai in Job Desk, then try again.',
        })
        return
      }
    }
    if (source?.revision !== input.revision) {
      source = null
      const extracted = await extractEvidence(input)
      if (!extracted.passages.length) {
        parentPort.postMessage({
          error:
            'No readable evidence. Attach a text PDF or paste your work history in Profile → Experience.',
        })
        return
      }
      const vectors = await encode(extracted.passages.map((p) => p.text))
      source = { ...extracted, vectors, revision: input.revision }
    }
    const matches = []
    for (const role of input.roles)
      matches.push(await analyse(role, source, encode))
    parentPort.postMessage({
      matches,
      warning: source.warning,
      revision: input.revision,
    })
  } catch {
    parentPort.postMessage({
      error:
        'Could not analyse these roles locally. Check the CV and try again.',
    })
  }
})
