import { type Address, formatEther, isAddress, parseEther, zeroAddress } from 'viem'

// One wei is 10^-18 ETH, so an amount can have at most 18 decimal places.
const ETH_DECIMALS = 18

const NUMBER_PATTERN = /^\d+(\.\d+)?$/

export type Check<T> = ({ ok: true } & T) | { ok: false; message: string }

// Checks the recipient before anything is signed. The zero address is never a real recipient.
export function checkRecipient(text: string): Check<{ address: Address }> {
  if (!isAddress(text)) return { ok: false, message: 'Enter a valid Ethereum address.' }
  if (text.toLowerCase() === zeroAddress) {
    return { ok: false, message: 'Enter a recipient other than the zero address.' }
  }
  return { ok: true, address: text }
}

// Reads an amount in ETH as wei. Zero is refused: a transfer must send something.
export function parseAmount(text: string): Check<{ wei: bigint }> {
  if (!NUMBER_PATTERN.test(text)) {
    return { ok: false, message: 'Enter an amount in ETH, such as 0.01.' }
  }
  const [, fraction = ''] = text.split('.')
  if (fraction.length > ETH_DECIMALS) {
    return { ok: false, message: 'Enter an amount in ETH, with at most 18 decimal places.' }
  }
  const wei = parseEther(text)
  if (wei === 0n) return { ok: false, message: 'The amount must be more than zero.' }
  return { ok: true, wei }
}

// The recipient and amount of the form, checked together.
export function parseTransferForm(
  recipient: string,
  amount: string,
): Check<{ to: Address; value: bigint }> {
  const to = checkRecipient(recipient)
  if (!to.ok) return to
  const value = parseAmount(amount)
  if (!value.ok) return value
  return { ok: true, to: to.address, value: value.wei }
}

// The wallet must hold the amount and, once the fee is known, the most the fee can cost. Otherwise
// the message says why. Before the fee is known, only the amount is checked, so the shortfall shows
// even when the fee cannot be worked out.
export function checkAffordable({
  balance,
  amount,
  maxFee,
}: {
  balance: bigint
  amount: bigint
  maxFee?: bigint
}): Check<object> {
  const needed = amount + (maxFee ?? 0n)
  if (needed <= balance) return { ok: true }
  const balanceText = `the wallet has ${formatEther(balance)} ETH`
  if (maxFee === undefined) {
    return {
      ok: false,
      message: `Not enough ETH. The amount is ${formatEther(amount)} ETH, and ${balanceText}.`,
    }
  }
  return {
    ok: false,
    message: `Not enough ETH. This transfer needs up to ${formatEther(needed)} ETH (${formatEther(amount)} ETH plus the network fee of up to ${formatEther(maxFee)} ETH), and ${balanceText}.`,
  }
}
