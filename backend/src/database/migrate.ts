import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

// La CLI Prisma est lancée par node, sans npx : l'image de production ne contient pas npm.
const prismaCli = fileURLToPath(
  new URL('../../../node_modules/prisma/build/index.js', import.meta.url),
)

export async function migrateDatabase(): Promise<void> {
  const backendDir = fileURLToPath(new URL('../../', import.meta.url))
  await execFileAsync(process.execPath, [prismaCli, 'migrate', 'deploy'], { cwd: backendDir })
}
