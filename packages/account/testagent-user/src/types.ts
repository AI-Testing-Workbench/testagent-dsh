// test-workbench_change - new file
/** Enterprise TestAgent user identity stored in external-user.json. */

/** The enterprise user fields shared with the VS Code workbench and CLI implementations. */
export interface TestAgentUser {
  /** Stable user identifier; mirrors `employeeId` when the login response uses that name. */
  readonly userId?: string
  /** Display name returned by the enterprise sign-in service. */
  readonly userName?: string
  /** Employee identifier returned by the enterprise sign-in service. */
  readonly employeeId?: string
  /** SAP identifier of the signed-in employee. */
  readonly sapId?: string
  /** Open identifier of the signed-in employee. */
  readonly openId?: string
  /** Organization path identifier used by enterprise remote services. */
  readonly originPathId?: string
  /** Human-readable organization path. */
  readonly pathName?: string
  /** Enterprise access token. */
  readonly token?: string
  /** Optional identity token returned by the sign-in service. */
  readonly idToken?: string
  /** Optional refresh token returned by the sign-in service. */
  readonly refreshToken?: string
  /** Organization path identifier returned by the sign-in service. */
  readonly pathId?: string
  /** Real-time communication identifier returned by the sign-in service. */
  readonly rtcId?: string
  /** Enterprise identifier returned by the sign-in service. */
  readonly enterpriseId?: string
  /** Enterprise name returned by the sign-in service. */
  readonly enterpriseName?: string
  /** Joined enterprise identifiers returned by the sign-in service. */
  readonly joinedEnterpriseIds?: string
  /** Network environment name returned by the sign-in service. */
  readonly netEnv?: string
  /** Optional directory identifier returned by the sign-in service. */
  readonly ystId?: string
}

/** Browser-safe enterprise user fields shared with the DSH client. */
export interface TestAgentUserView {
  /** Stable user identifier; mirrors employeeId when the source uses that name. */
  readonly userId?: string | undefined
  /** Employee identifier returned by the enterprise sign-in service. */
  readonly employeeId?: string | undefined
  /** Display name returned by the enterprise sign-in service. */
  readonly userName?: string | undefined
  /** SAP identifier of the signed-in employee. */
  readonly sapId?: string | undefined
  /** Open identifier of the signed-in employee. */
  readonly openId?: string | undefined
  /** Organization path identifier. */
  readonly originPathId?: string | undefined
  /** Human-readable organization path. */
  readonly pathName?: string | undefined
}

/** Latest enterprise user snapshot delivered to the DSH client. */
export interface TestAgentUserSnapshot {
  /** Current user, or null when no enterprise user is signed in. */
  readonly user: TestAgentUserView | null
}

/** Login response body accepted from the enterprise relate-token endpoint. */
export interface TestAgentLoginResponse {
  /** Business result code; `SUC0000` marks an authorized login. */
  returnCode?: string
  /** Stored user payload returned after authorization. */
  body?: unknown
}

/** Fields copied from external-user.json and login responses. */
const USER_FIELDS = [
  'userId', 'userName', 'employeeId', 'sapId', 'openId', 'originPathId', 'pathName',
  'token', 'idToken', 'refreshToken', 'pathId', 'rtcId', 'enterpriseId', 'enterpriseName',
  'joinedEnterpriseIds', 'netEnv', 'ystId',
] as const

type UserField = (typeof USER_FIELDS)[number]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Keep the known non-empty string user fields and normalize the user/employee aliases.
 * @param raw - parsed JSON object from the user file, environment, or login response.
 * @returns the normalized user fields.
 */
export function normalizeUserFields(raw: Record<string, unknown>): TestAgentUser {
  const normalized: Partial<Record<UserField, string>> = {}
  for (const field of USER_FIELDS) {
    const value = raw[field]
    if (typeof value === 'string' && value.length > 0) normalized[field] = value
  }
  if (normalized.userId === undefined && normalized.employeeId !== undefined) normalized.userId = normalized.employeeId
  if (normalized.employeeId === undefined && normalized.userId !== undefined) normalized.employeeId = normalized.userId
  return normalized
}

/**
 * Keep the known non-empty string user fields for one untrusted JSON value.
 * @param raw - parsed JSON object from the user file, environment, or login response.
 * @returns the normalized user fields, or `undefined` when the input is not an object.
 */
export function normalizeTestAgentUser(raw: unknown): TestAgentUser | undefined {
  if (!isRecord(raw)) return undefined
  return normalizeUserFields(raw)
}

/**
 * Whether the user carries the minimum identity injected into the environment.
 * @param user - normalized user fields.
 * @returns true when a user identifier and display name are present.
 */
export function hasTestAgentIdentity(user: TestAgentUser | undefined): user is TestAgentUser {
  return user !== undefined
    && (user.userId !== undefined || user.employeeId !== undefined)
    && user.userName !== undefined
}

/**
 * Validate a user record read from external-user.json or received from login.
 * @param raw - parsed JSON value.
 * @returns the normalized user when it carries token, sapId, and identity fields.
 */
export function validateTestAgentUser(raw: unknown): TestAgentUser | undefined {
  const user = normalizeTestAgentUser(raw)
  if (user === undefined || !hasTestAgentIdentity(user)) return undefined
  if (user.token === undefined || user.sapId === undefined) return undefined
  return user
}
