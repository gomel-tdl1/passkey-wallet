import { Inject, Injectable } from '@nestjs/common'
import { z } from 'zod'
import { CONFIG, type Config } from '../config.ts'
import { JSON_RPC_VERSION } from './json-rpc.ts'

// What the bundler answered. An error from the bundler is an answer, not a failure of ours.
export type JsonRpcResponse =
  { result: unknown } | { error: { code: number; message: string; data?: unknown } }

// We do not know what the bundler decided: a network error, a timeout, or an answer that is not
// JSON-RPC. Callers must not assume the call failed, so they must not send it again.
export class BundlerUnreachableError extends Error {
  constructor(message = 'The bundler could not be reached') {
    super(message)
    this.name = 'BundlerUnreachableError'
  }
}

// Sends JSON-RPC calls to the bundler. Only the API calls it, and only for the allowed methods.
export abstract class BundlerService {
  abstract request(method: string, params: unknown[]): Promise<JsonRpcResponse>
}

// A bundler slower than this is treated as unreachable.
const BUNDLER_TIMEOUT_MS = 10_000

const errorSchema = z.object({
  code: z.number(),
  message: z.string(),
  data: z.unknown().optional(),
})

// The bundler's answer is a result or an error. Anything else is not JSON-RPC.
function toAnswer(body: unknown): JsonRpcResponse | undefined {
  if (typeof body !== 'object' || body === null) return undefined
  if ('error' in body) {
    const error = errorSchema.safeParse(body.error)
    return error.success ? { error: error.data } : undefined
  }
  if ('result' in body) return { result: body.result }
  return undefined
}

@Injectable()
export class HttpBundlerService extends BundlerService {
  // Public so the tests can make the timeout short. The API keeps the default.
  timeoutMs = BUNDLER_TIMEOUT_MS
  private readonly url: string
  private nextId = 1

  constructor(@Inject(CONFIG) config: Config) {
    super()
    this.url = config.bundlerUrl
  }

  async request(method: string, params: unknown[]): Promise<JsonRpcResponse> {
    let body: unknown
    try {
      const response = await fetch(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: JSON_RPC_VERSION, id: this.nextId++, method, params }),
        signal: AbortSignal.timeout(this.timeoutMs),
      })
      if (!response.ok) {
        throw new BundlerUnreachableError(`The bundler answered with HTTP ${response.status}`)
      }
      body = await response.json()
    } catch (error) {
      if (error instanceof BundlerUnreachableError) throw error
      // A network error or a timeout: the call may or may not have reached the bundler.
      throw new BundlerUnreachableError()
    }

    const answer = toAnswer(body)
    if (!answer) throw new BundlerUnreachableError('The bundler answer is not JSON-RPC')
    return answer
  }
}
