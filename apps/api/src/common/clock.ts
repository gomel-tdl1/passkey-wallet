// Milliseconds since 1970, like Date.now(). Injected so tests can move time forward.
export type Clock = { now(): number }
export const CLOCK = Symbol('CLOCK')
export const systemClock: Clock = { now: () => Date.now() }
