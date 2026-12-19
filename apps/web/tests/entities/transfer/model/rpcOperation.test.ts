import { buildOperation, encodeInitData, FACTORY_ADDRESS } from '@passkey-wallet/shared'
import { TEST_GAS_AND_FEES } from '@passkey-wallet/shared/testing'
import { expect, it } from 'vitest'
import { toRpcOperation } from '@/entities/transfer/model/rpcOperation.ts'

const MIXED_CASE_SENDER = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed'
const RECIPIENT = `0x${'11'.repeat(20)}` as const
const SIGNATURE = '0x1234'
const X = `0x${'01'.repeat(32)}` as const
const Y = `0x${'02'.repeat(32)}` as const

function transfer(deploy?: { initData: `0x${string}` }) {
  return buildOperation({
    sender: MIXED_CASE_SENDER,
    nonce: 0n,
    to: RECIPIENT,
    value: 10_000_000_000_000_000n,
    ...TEST_GAS_AND_FEES,
    deploy,
  })
}

it('writes every number as a lower-case hex quantity with no leading zeros', () => {
  const rpc = toRpcOperation({ ...transfer(), signature: SIGNATURE })

  expect(rpc.nonce).toBe('0x0')
  expect(rpc.callGasLimit).toBe('0x493e0')
  expect(rpc.maxFeePerGas).toBe('0x77359400')
  expect(rpc.maxPriorityFeePerGas).toBe('0x3b9aca00')
})

it('writes the sender in lower case, as the API keeps it', () => {
  const rpc = toRpcOperation({ ...transfer(), signature: SIGNATURE })

  expect(rpc.sender).toBe('0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed')
})

it('sends the factory fields only for a first operation that deploys the wallet', () => {
  const first = toRpcOperation({
    ...transfer({ initData: encodeInitData(X, Y) }),
    signature: SIGNATURE,
  })
  const later = toRpcOperation({ ...transfer(), signature: SIGNATURE })

  expect(first.factory).toBe(FACTORY_ADDRESS.toLowerCase())
  expect(first.factoryData?.startsWith('0x')).toBe(true)
  expect(later.factory).toBeUndefined()
  expect(later.factoryData).toBeUndefined()
})

it('keeps the signature exactly as given', () => {
  const rpc = toRpcOperation({ ...transfer(), signature: SIGNATURE })

  expect(rpc.signature).toBe(SIGNATURE)
})
