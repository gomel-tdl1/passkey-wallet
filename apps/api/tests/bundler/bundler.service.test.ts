import type { IncomingMessage } from 'node:http'
import { afterEach, describe, expect, it } from 'vitest'
import { BundlerUnreachableError, HttpBundlerService } from '../../src/bundler/bundler.service.ts'
import { testConfig } from '../helpers/config.ts'
import { closeServers, serve } from '../helpers/http.ts'

// No test reaches a real bundler. The servers are local, see helpers/http.ts.
const RPC_PATH = '/rpc'

function serviceFor(baseUrl: string, timeoutMs?: number): HttpBundlerService {
  const service = new HttpBundlerService({ ...testConfig, bundlerUrl: `${baseUrl}${RPC_PATH}` })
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

afterEach(closeServers)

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
    await closeServers()

    await expect(serviceFor(url).request('eth_chainId', [])).rejects.toBeInstanceOf(
      BundlerUnreachableError,
    )
  })
})
