export interface CardEntry {
  cardNo: string
  expiry: string
  cvv: string
}

export interface PasswordEntry {
  website: string
  username: string
  password: string
  tags: string[]
}

export interface EncryptedVault {
  vaultSalt: string
  encryptedPasswords: string
  encryptedCards: string
}

export type VaultSlot = "original" | "recovered"

export interface VaultMetadata extends Partial<EncryptedVault> {
  revision: string
  wrappedVaultKey?: string
  legacyPasswords?: PasswordEntry[]
  legacyCards?: CardEntry[]
}

export interface VaultData {
  passwords: PasswordEntry[]
  cards: CardEntry[]
}
