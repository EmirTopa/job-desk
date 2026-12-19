import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter(Boolean)
const privateFile =
  /(?:^|\/)(?:\.env(?:\..*)?|\.job-desk|backups|exports|data|career(?:[.-].*)?\.md|(?:cv|resume|résumé)\.(?:txt|html)|id_(?:rsa|ed25519)|credentials\.json)(?:\/|$)|\.(?:sqlite\d*|db)(?:-wal|-shm|-journal)?$|\.(?:bak|csv|docx?|pdf|log|jsonl|pem|p12|key)$/i
const sensitive =
  /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----|\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[\w]{40,}|sk-[\w-]{32,}|AKIA[A-Z0-9]{16})\b|(?:[A-Z]:[\\/]Users[\\/]|\/(?:Users|home)\/)[^\\/\s]+[\\/]/i

for (const file of files) {
  const bytes = readFileSync(file)
  if (
    privateFile.test(file) ||
    (!bytes.includes(0) && sensitive.test(bytes.toString()))
  ) {
    // Never include a matching line or credential in public CI logs.
    console.error(
      'Review possible personal data or credential in tracked file',
      file,
    )
    process.exitCode = 1
  }
  if (/\.[cm]?js$/.test(file))
    execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' })
}
