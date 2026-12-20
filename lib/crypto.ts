const PBKDF2_ITERATIONS = 100_000
const SALT_LENGTH = 16
const IV_LENGTH = 12

export interface EncryptedPayload {
  v: 1
  iv: string
  data: string
}

function bufferToBase64(buffer: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(buffer)))
}

function base64ToBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes.buffer
}

export function generateSalt(): string {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH))
  return bufferToBase64(salt.buffer)
}

async function deriveVaultKey(
  masterPassword: string,
  saltBase64: string,
  extractable: boolean
): Promise<CryptoKey> {
  const encoder = new TextEncoder()
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(masterPassword),
    "PBKDF2",
    false,
    ["deriveKey"]
  )

  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: new Uint8Array(base64ToBuffer(saltBase64)),
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    extractable,
    ["encrypt", "decrypt"]
  )
}

export function deriveKey(password: string, salt: string) {
  return deriveVaultKey(password, salt, false)
}

// Only a temporary key for recovery enrollment is extractable. The active
// session key stays non-extractable and the server only receives wrapped bytes.
export function generateRecoveryCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("")
  return hex.match(/.{8}/g)!.join("-")
}

function recoveryKey(code: string, usage: "wrapKey" | "unwrapKey") {
  const hex = code.replace(/[-\s]/g, "")
  if (!/^[0-9a-f]{64}$/i.test(hex)) return null
  const bytes = Uint8Array.from(hex.match(/../g)!, pair => parseInt(pair, 16))
  return crypto.subtle.importKey("raw", bytes, "AES-KW", false, [usage])
}

export async function wrapVaultKey(password: string, salt: string, code: string) {
  const wrappingKey = await recoveryKey(code, "wrapKey")
  if (!wrappingKey) throw new Error("Invalid recovery key")
  const key = await deriveVaultKey(password, salt, true)
  return bufferToBase64(await crypto.subtle.wrapKey("raw", key, wrappingKey, "AES-KW"))
}

export function isWrappedKey(value: unknown): value is string {
  try {
    return typeof value === "string" && value.length === 56 && atob(value).length === 40
  } catch {
    return false
  }
}

export async function unwrapVaultKey(code: string, wrapped: string) {
  const wrappingKey = await recoveryKey(code, "unwrapKey")
  if (!wrappingKey || !isWrappedKey(wrapped)) return null
  try {
    return await crypto.subtle.unwrapKey(
      "raw", base64ToBuffer(wrapped), wrappingKey, "AES-KW",
      { name: "AES-GCM", length: 256 }, false, ["decrypt"]
    )
  } catch (error) {
    if (error instanceof Error && error.name === "OperationError") return null
    throw error
  }
}

export async function encryptData<T>(
  data: T,
  key: CryptoKey
): Promise<EncryptedPayload> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH))
  const encoded = new TextEncoder().encode(JSON.stringify(data))
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoded
  )

  return {
    v: 1,
    iv: bufferToBase64(iv.buffer),
    data: bufferToBase64(ciphertext),
  }
}

export async function decryptData<T>(
  payload: EncryptedPayload,
  key: CryptoKey
): Promise<T> {
  const iv = new Uint8Array(base64ToBuffer(payload.iv))
  const ciphertext = base64ToBuffer(payload.data)
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    key,
    ciphertext
  )
  return JSON.parse(new TextDecoder().decode(decrypted)) as T
}

export function serializeEncrypted(payload: EncryptedPayload): string {
  return JSON.stringify(payload)
}

export function parseEncrypted(raw: string): EncryptedPayload | null {
  try {
    const parsed = JSON.parse(raw) as EncryptedPayload
    if (
      parsed.v === 1 &&
      typeof parsed.iv === "string" && atob(parsed.iv).length === IV_LENGTH &&
      typeof parsed.data === "string" && atob(parsed.data).length > 16
    ) {
      return parsed
    }
    return null
  } catch {
    return null
  }
}

export function isVaultSalt(value: unknown): value is string {
  try {
    return typeof value === "string" && atob(value).length === SALT_LENGTH
  } catch {
    return false
  }
}
