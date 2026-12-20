import { saveVaultData } from "@/actions/action"
import {
  decryptData, deriveKey, encryptData, generateSalt, parseEncrypted, serializeEncrypted,
  type EncryptedPayload,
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
  const result = navigator.locks
    ? await navigator.locks.request("vaultx-save", write)
    : await write()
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

export async function matchesMasterPassword(session: VaultSession, password: string) {
  const candidate = await deriveKey(password, session.salt)
  try {
    await decryptData(session.encryptedPasswords, candidate)
    return true
  } catch (error) {
    if (error instanceof Error && error.name === "OperationError") return false
    throw error
  }
}

function parsePayload(raw?: string) {
  if (raw === undefined) return null
  const payload = parseEncrypted(raw)
  if (!payload) throw new Error("Invalid vault payload")
  return payload
}

export async function openVault(meta: VaultMetadata, password: string): Promise<VaultSession | null> {
  const salt = meta.vaultSalt
  const passwords = parsePayload(meta.encryptedPasswords)
  const cards = parsePayload(meta.encryptedCards)
  if (!salt || (!passwords && !cards)) throw new Error("Incomplete vault")
  const key = await deriveKey(password, salt)

  // Authenticate every existing collection before migrating or changing anything.
  let data: VaultData
  try {
    data = {
      passwords: passwords
        ? readPasswords(await decryptData(passwords, key))
        : meta.legacyPasswords ?? [],
      cards: cards
        ? readCards(await decryptData(cards, key))
        : meta.legacyCards ?? [],
    }
  } catch (error) {
    if (error instanceof Error && error.name === "OperationError") return null
    throw error
  }

  if (!passwords || !cards) return save(data, key, salt, meta.revision)
  return { key, salt, data, revision: meta.revision, encryptedPasswords: passwords }
}
