import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

// Every server here listens on 127.0.0.1 only. No test reaches a real service.
const servers: Server[] = []

export type Handler = (request: IncomingMessage, response: ServerResponse) => void

// Starts a local server for one test and returns its base URL, such as http://127.0.0.1:4321.
export async function serve(handler: Handler): Promise<string> {
  const server = createServer(handler)
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return `http://127.0.0.1:${port}`
}

// Stops every server that serve started. Call it after each test.
export async function closeServers(): Promise<void> {
  for (const server of servers.splice(0)) {
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}
