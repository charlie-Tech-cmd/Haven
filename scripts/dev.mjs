import { spawn } from 'node:child_process'

const server = spawn(process.execPath, ['--env-file-if-exists=.env', 'server.js'], {
  stdio: 'inherit',
})
const vite = spawn(
  process.execPath,
  ['node_modules/vite/bin/vite.js', '--bypass-lock'],
  { stdio: 'inherit' },
)

function stop() {
  server.kill('SIGTERM')
  vite.kill('SIGTERM')
}

process.on('SIGINT', stop)
process.on('SIGTERM', stop)
server.on('exit', (code) => {
  if (code !== 0) vite.kill('SIGTERM')
})
vite.on('exit', (code) => {
  if (code !== 0) server.kill('SIGTERM')
})
