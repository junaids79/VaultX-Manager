import { saveRecoveryKey, saveVaultData } from "@/actions/action"
import {
  decryptData, deriveKey, encryptData, generateSalt, parseEncrypted, serializeEncrypted,
  unwrapVaultKey, wrapVaultKey, type EncryptedPayload,
} from "@/lib/crypto"
import { readCards, readPasswords } from "@/lib/vault-data"
import type { VaultData, VaultMetadata } from "@/lib/types"

export interface VaultSession {
  key: CryptoKey
  salt: string
  revision: string
  data: VaultData
  encryptedPasswords: EncryptedPayload
}

export class VaultConflict extends Error {}
export class VaultCollectionMismatch extends Error {}
export class RecoveryUnavailable extends Error {}
export class SamePassword extends Error {}

function withVaultLock<T>(write: () => Promise<T>) {
  return navigator.locks ? navigator.locks.request("vaultx-save", write) : write()
}

async function save(data: VaultData, key: CryptoKey, salt: string, revision: string): Promise<VaultSession> {
  const [passwords, cards] = await Promise.all([
    encryptData(data.passwords, key),
    encryptData(data.cards, key),
  ])
  const write = () => saveVaultData({
    vaultSalt: salt,
    encryptedPasswords: serializeEncrypted(passwords),
    encryptedCards: serializeEncrypted(cards),
  }, revision)
  // Serialize the read/check/write on the server across tabs of this browser.
  const result = await withVaultLock(write)
  if (result.conflict) throw new VaultConflict()
  return { data, key, salt, revision: result.revision, encryptedPasswords: passwords }
}

export function saveChanges(session: VaultSession, data: VaultData) {
  return save(data, session.key, session.salt, session.revision)
}

export async function setMasterPassword(data: VaultData, password: string, revision: string) {
  if (password.length < 8) throw new Error("Master password is too short")
  const salt = generateSalt()
  return save(data, await deriveKey(password, salt), salt, revision)
}

const authenticationFailed = Symbol("authentication failed")

async function authenticate(payload: EncryptedPayload, key: CryptoKey) {
  try {
    return await decryptData<unknown>(payload, key)
  } catch (error) {
    if (error instanceof Error && error.name === "OperationError") return authenticationFailed
    throw error
  }
}

export async function matchesMasterPassword(session: VaultSession, password: string) {
  const candidate = await deriveKey(password, session.salt)
  return await authenticate(session.encryptedPasswords, candidate) !== authenticationFailed
}

export async function enrollRecovery(session: VaultSession, password: string, code: string) {
  if (!await matchesMasterPassword(session, password)) return null
  const wrapped = await wrapVaultKey(password, session.salt, code)
  const result = await withVaultLock(() => saveRecoveryKey(wrapped, session.revision))
  if (result.conflict) throw new VaultConflict()
  return { ...session, revision: result.revision }
}

export async function recoverVault(meta: VaultMetadata, code: string, newPassword: string) {
  if (!meta.wrappedVaultKey) throw new RecoveryUnavailable()
  // Recovery must never initialize a vault or migrate a partial snapshot.
  if (!meta.vaultSalt || !meta.encryptedPasswords || !meta.encryptedCards) {
    throw new Error("Incomplete vault")
  }
  const key = await unwrapVaultKey(code, meta.wrappedVaultKey)
  if (!key) return null
  const session = await openWithKey(meta, key)
  if (!session) return null
  if (await matchesMasterPassword(session, newPassword)) throw new SamePassword()
  return setMasterPassword(session.data, newPassword, session.revision)
}

function parsePayload(raw?: string) {
  if (raw === undefined) return null
  const payload = parseEncrypted(raw)
  if (!payload) throw new Error("Invalid vault payload")
  return payload
}

export async function openVault(meta: VaultMetadata, password: string): Promise<VaultSession | null> {
  if (!meta.vaultSalt) throw new Error("Incomplete vault")
  return openWithKey(meta, await deriveKey(password, meta.vaultSalt))
}

async function openWithKey(meta: VaultMetadata, key: CryptoKey): Promise<VaultSession | null> {
  const salt = meta.vaultSalt
  const passwords = parsePayload(meta.encryptedPasswords)
  const cards = parsePayload(meta.encryptedCards)
  if (!salt || (!passwords && !cards)) throw new Error("Incomplete vault")

  // Authenticate every existing collection before migrating or changing anything.
  const [passwordData, cardData] = await Promise.all([
    passwords ? authenticate(passwords, key) : meta.legacyPasswords ?? [],
    cards ? authenticate(cards, key) : meta.legacyCards ?? [],
  ])
  const passwordsFailed = passwordData === authenticationFailed
  const cardsFailed = cardData === authenticationFailed
  if (passwords && cards && passwordsFailed !== cardsFailed) {
    throw new VaultCollectionMismatch()
  }
  if (passwordsFailed || cardsFailed) return null
  const data: VaultData = {
    passwords: readPasswords(passwordData),
    cards: readCards(cardData),
  }

  if (!passwords || !cards) return save(data, key, salt, meta.revision)
  return { key, salt, data, revision: meta.revision, encryptedPasswords: passwords }
}
