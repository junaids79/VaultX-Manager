import { z } from "zod"

export function needsVaultSetup(meta: Record<string, unknown>) {
  if (meta.encryptedPasswords != null || meta.encryptedCards != null) return false
  return meta.vaultSalt == null || Array.isArray(meta.passwords) || Array.isArray(meta.cards)
}

// Read previous vault formats without applying today's form rules to older entries.
const passwords = z.array(z.object({
  website: z.string(),
  username: z.string(),
  password: z.string(),
  tags: z.array(z.string()).nullish().transform((tags) => tags ?? []),
}).passthrough())

const cards = z.array(z.object({
  cardNo: z.union([z.string(), z.number().int().safe()]).transform(String),
  expiry: z.string().optional(),
  expiryDate: z.string().optional(),
  cvv: z.union([z.string(), z.number().int()]).transform(String),
}).passthrough().transform((card) => ({
  ...card,
  expiry: card.expiry ?? card.expiryDate ?? "",
})))

export function readPasswords(value: unknown) {
  return passwords.parse(value)
}

export function readCards(value: unknown) {
  return cards.parse(value)
}
