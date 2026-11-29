import { GraphQLError } from 'graphql';

/** The `extensions.code` values clients branch on. */
export const ErrorCode = {
  Unauthenticated: 'UNAUTHENTICATED',
  NotFound: 'NOT_FOUND',
  BadUserInput: 'BAD_USER_INPUT',
  TooManyRequests: 'TOO_MANY_REQUESTS',
  Forbidden: 'FORBIDDEN',
  QueryTooComplex: 'QUERY_TOO_COMPLEX',
  Conflict: 'CONFLICT',
} as const;
export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

/**
 * Makes an error factory for one code.
 *
 * @param code - The `extensions.code` value.
 * @returns A function from message to GraphQLError.
 */
const withCode =
  (code: ErrorCode) =>
  (message: string): GraphQLError =>
    new GraphQLError(message, { extensions: { code } });

/** Arguments the caller can fix. */
export const badInput = withCode(ErrorCode.BadUserInput);
/** An operation that is too deep, too aliased or too costly to run. */
export const tooComplex = withCode(ErrorCode.QueryTooComplex);
/** This kind of caller may never do this. About the instance, never about a row someone else owns. */
export const forbidden = withCode(ErrorCode.Forbidden);
/** The instance is already set up another way, which has to be undone first. */
export const conflict = withCode(ErrorCode.Conflict);

/**
 * Builds a refusal that says more than its code: why, for a client that says what to do next.
 *
 * @param message - Client-readable message.
 * @param code - The `extensions.code` value.
 * @param extensions - The rest of `extensions`, such as a `reason`.
 * @returns The error, for the caller to throw.
 */
export const refusal = (message: string, code: ErrorCode, extensions: Record<string, unknown>): GraphQLError =>
  new GraphQLError(message, { extensions: { ...extensions, code } });

/**
 * Builds the refusal for too many attempts inside one window.
 *
 * @param message - Client-readable message.
 * @param retryAfter - Seconds until the next attempt will be counted.
 * @returns The error, with `extensions.retryAfter`.
 */
export const rateLimited = (message: string, retryAfter: number): GraphQLError =>
  new GraphQLError(message, { extensions: { code: ErrorCode.TooManyRequests, retryAfter } });

/**
 * Builds the signed-out refusal.
 *
 * @param [message] - Client-readable message.
 * @returns The error, for the caller to throw.
 */
export const unauthenticated = (message = 'Not authenticated'): GraphQLError =>
  new GraphQLError(message, { extensions: { code: ErrorCode.Unauthenticated } });

/**
 * Reads the signed-in user's id.
 *
 * @param ctx - Request context.
 * @returns The user's id.
 * @throws UNAUTHENTICATED when nobody is signed in: the id is missing, null or empty.
 */
export function requireAuth(ctx: { userId?: string | null }): string {
  const { userId } = ctx;
  const isSignedOut = userId === undefined || userId === null || userId === '';
  if (isSignedOut) {
    throw unauthenticated();
  }
  return userId;
}

/**
 * Reads the message of any caught value.
 *
 * @param error - Whatever was thrown.
 * @returns `error.message` for an Error, otherwise `String(error)`.
 */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
