import { homedir } from 'node:os'
import { join, dirname } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { readFile, mkdir, writeFile, rename } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const revision = '751bff37182d3f1213fa05d7196b954e230abad9'
const root = join(homedir(), '.job-desk-models')
const manifest = {
  'config.json':
    '7135149f7cffa1a573466c6e4d8423ed73b62fd2332c575bf738a0d033f70df7',
  'tokenizer.json':
    'da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0',
  'tokenizer_config.json':
    '9261e7d79b44c8195c1cada2b453e55b00aeb81e907a6664974b4d7776172ab3',
  'onnx/model_quantized.onnx':
    'afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1',
}
const hash = (buf) => createHash('sha256').update(buf).digest('hex')
async function verify(install = false) {
  for (const [name, expected] of Object.entries(manifest)) {
    const path = join(root, revision, name)
    const current = await readFile(path).catch(() => null)
    if (current && hash(current) === expected) continue
    if (!install) throw Error('Missing or damaged model')
    const response = await fetch(
      'https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/' +
        revision +
        '/' +
        name,
      { signal: AbortSignal.timeout(120000) },
    )
    if (!response.ok) throw Error('Model download failed: ' + response.status)
    const data = Buffer.from(await response.arrayBuffer())
    if (hash(data) !== expected) throw Error('Checksum mismatch for ' + name)
    await mkdir(dirname(path), { recursive: true })
    const tmp = path + '.' + randomUUID()
    await writeFile(tmp, data)
    await rename(tmp, path)
  }
}
export async function loadEncoder() {
  await verify()
  const { pipeline, env } = await import('@huggingface/transformers')
  env.allowRemoteModels = false
  env.localModelPath = root + '/'
  env.useFSCache = false
  const model = await pipeline('feature-extraction', revision, {
    dtype: 'q8',
    local_files_only: true,
    session_options: { intraOpNumThreads: 2 },
  })
  return async (texts) => {
    const out = []
    for (let i = 0; i < texts.length; i += 8) {
      const tensor = await model(texts.slice(i, i + 8), {
        normalize: true,
        pooling: 'mean',
      })
      out.push(...tensor.tolist())
      tensor.dispose()
    }
    return out
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await verify(true)
  console.log('Local MiniLM model verified.')
}
