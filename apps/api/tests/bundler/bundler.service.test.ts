import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { BundlerUnreachableError, HttpBundlerService } from '../../src/bundler/bundler.service.ts'
import type { Config } from '../../src/config.ts'

// Every server here listens on 127.0.0.1 only. No test reaches a real bundler.
const servers: Server[] = []

type Handler = (request: IncomingMessage, response: ServerResponse) => void

async function serve(handler: Handler): Promise<string> {
  const server = createServer(handler)
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return `http://127.0.0.1:${port}/rpc`
}

function serviceFor(bundlerUrl: string, timeoutMs?: number): HttpBundlerService {
  const config: Config = {
    databaseUrl: 'postgres://fake',
    sepoliaRpcUrl: 'https://rpc.example.invalid/fake',
    bundlerUrl,
    apiPort: 3001,
  }
  const service = new HttpBundlerService(config)
  if (timeoutMs !== undefined) service.timeoutMs = timeoutMs
  return service
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let data = ''
    request.on('data', (chunk: Buffer) => {
      data += chunk.toString()
    })
    request.on('end', () => resolve(data))
  })
}

afterEach(async () => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

describe('HttpBundlerService', () => {
  it('sends a JSON-RPC request and returns the result', async () => {
    let received: unknown
    const url = await serve(async (request, response) => {
      received = JSON.parse(await readBody(request))
      response.setHeader('Content-Type', 'application/json')
      response.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: '0x14a34' }))
    })

    const answer = await serviceFor(url).request('eth_chainId', [])

    expect(answer).toEqual({ result: '0x14a34' })
    expect(received).toMatchObject({ jsonrpc: '2.0', method: 'eth_chainId', params: [] })
  })

  it('returns a JSON-RPC error answer as an answer, not as a failure', async () => {
    const url = await serve((_request, response) => {
      response.setHeader('Content-Type', 'application/json')
      response.end(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          error: { code: -32500, message: "AA21 didn't pay prefund" },
        }),
      )
    })

    const answer = await serviceFor(url).request('eth_sendUserOperation', [])

    expect(answer).toEqual({ error: { code: -32500, message: "AA21 didn't pay prefund" } })
  })

  it('throws BundlerUnreachableError for an HTTP 500 answer', async () => {
    const url = await serve((_request, response) => {
      response.statusCode = 500
      response.end('internal error')
    })

    await expect(serviceFor(url).request('eth_chainId', [])).rejects.toBeInstanceOf(
      BundlerUnreachableError,
    )
  })

  it('throws BundlerUnreachableError for an answer that is not JSON-RPC', async () => {
    const url = await serve((_request, response) => {
      response.setHeader('Content-Type', 'text/html')
      response.end('<html>not json</html>')
    })

    await expect(serviceFor(url).request('eth_chainId', [])).rejects.toBeInstanceOf(
      BundlerUnreachableError,
    )
  })

  it('throws BundlerUnreachableError when the server never answers, within the timeout', async () => {
    // The handler never responds, so only the timeout can end the call.
    const url = await serve(() => {})
    const started = Date.now()

    await expect(serviceFor(url, 150).request('eth_chainId', [])).rejects.toBeInstanceOf(
      BundlerUnreachableError,
    )
    expect(Date.now() - started).toBeLessThan(5_000)
  })

  it('throws BundlerUnreachableError when nothing listens at the address', async () => {
    const url = await serve((_request, response) => response.end())
    // Stop the server first, so its port is closed when the request is made.
    const server = servers.pop()
    await new Promise<void>((resolve) => server?.close(() => resolve()))

    await expect(serviceFor(url).request('eth_chainId', [])).rejects.toBeInstanceOf(
      BundlerUnreachableError,
    )
  })
})
