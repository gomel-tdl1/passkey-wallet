// The part of the Express response that a controller uses to choose the status code.
export type StatusSetter = { status(code: number): unknown }
