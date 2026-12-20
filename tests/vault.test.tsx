import { webcrypto } from "node:crypto"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { getVaultMetadata, saveVaultData } from "@/actions/action"
import VaultContent from "@/components/vault-content"
import { deriveKey, encryptData, generateSalt, serializeEncrypted } from "@/lib/crypto"
import { openVault, saveChanges, VaultCollectionMismatch, VaultConflict } from "@/lib/vault-session"
import type { EncryptedVault } from "@/lib/types"

const owner = "user_fixture"
const mock = vi.hoisted(() => ({
  user: vi.fn(),
  update: vi.fn(),
  auth: vi.fn(),
}))
vi.mock("@clerk/nextjs", () => ({ useAuth: mock.auth }))
vi.mock("@clerk/nextjs/server", () => ({
  currentUser: mock.user,
  clerkClient: async () => ({ users: { updateUserMetadata: mock.update } }),
}))

const first = "sample master one"
const second = "sample master two"
const login = { username: "person@example.org", website: "https://example.org", password: "fixture-pass", tags: ["Work"] }
const card = { cardNo: "1234567890123456789", expiry: "11/35", cvv: "007" }
let metadata: Record<string, unknown>

beforeEach(() => {
  vi.stubGlobal("crypto", webcrypto)
  metadata = { unrelated: "preserve" }
  mock.auth.mockReturnValue({ userId: owner })
  mock.user.mockImplementation(async () => ({ id: owner, privateMetadata: metadata }))
  mock.update.mockImplementation(async (id, { privateMetadata }) => {
    expect(id).toBe(owner)
    for (const [key, value] of Object.entries(privateMetadata)) {
      if (value === null) delete metadata[key]
      else metadata[key] = value
    }
    return { id, privateMetadata: metadata }
  })
})

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}
function click(name: string) {
  fireEvent.click(screen.getByRole("button", { name }))
}
function newPassword(value: string, confirmation = value) {
  fill("New master password", value)
  fill("Confirm master password", confirmation)
}
async function setup() {
  render(<VaultContent userId={owner} needsSetup />)
  newPassword(first)
  click("Create Vault")
  await screen.findByText("Vault unlocked")
}
async function unlock(value: string) {
  fill("Master password", value)
  click("Unlock")
  await screen.findByText("Vault unlocked")
}

test("setup, live edits, rotation and re-lock keep both collections with the new password only", async () => {
  await setup()
  fill("Card Number", card.cardNo)
  fill("Expiry Date", card.expiry)
  fill("CVV", card.cvv)
  click("Save card")
  await screen.findByText(card.expiry)
  fill("Website", login.website)
  fill("Username", login.username)
  fill("Password", login.password)
  fill("Tags", "Work")
  click("Add")
  click("Save password")
  await screen.findByText(login.username)

  const salt = metadata.vaultSalt
  click("Lock Vault")
  await unlock(first)
  expect(screen.getByText(login.username)).toBeDefined()
  click("Change master password")
  newPassword(second, first)
  click("Save new master password")
  expect(screen.getByText("Passwords do not match.")).toBeDefined()
  newPassword(first)
  click("Save new master password")
  await screen.findByText("Choose a different master password.")
  expect(mock.update).toHaveBeenCalledTimes(3)
  newPassword(second)
  click("Save new master password")
  await screen.findByRole("button", { name: "Change master password" })
  expect(metadata.vaultSalt).not.toBe(salt)
  expect(metadata.unrelated).toBe("preserve")
  const changes = JSON.stringify(mock.update.mock.calls)
  for (const secret of [first, second, login.password, card.cardNo]) {
    expect(changes).not.toContain(secret)
  }
  click("Lock Vault")
  expect(screen.queryByText(login.username)).toBeNull()
  fill("Master password", first)
  click("Unlock")
  await screen.findByText(/Could not decrypt/)
  await unlock(second)
  const session = await openVault(await getVaultMetadata(owner), second)
  expect(session?.data).toEqual({ cards: [card], passwords: [login] })
})

test("unlock uses the visible field after a silent autofill and a Clerk account migration", async () => {
  const salt = generateSalt()
  const password = "  fixture master password  "
  const key = await deriveKey(password, salt)
  metadata.vaultSalt = salt
  metadata.encryptedPasswords = serializeEncrypted(await encryptData([login], key))
  metadata.encryptedCards = serializeEncrypted(await encryptData([card], key))
  const original = await getVaultMetadata(owner)
  const migrated = "user_production_fixture"
  mock.auth.mockReturnValue({ userId: migrated })
  mock.user.mockResolvedValue({ id: migrated, privateMetadata: { ...metadata } })
  expect((await getVaultMetadata(migrated)).revision).not.toBe(original.revision)
  render(<VaultContent userId={migrated} needsSetup={false} />)
  fill("Master password", "stale sign-in value")
  // A browser can replace the field without firing a React change event.
  const input = screen.getByLabelText<HTMLInputElement>("Master password")
  input.value = password
  click("Unlock")
  await screen.findByText(login.username)
  expect(screen.getByText(card.expiry)).toBeDefined()
  expect(mock.update).not.toHaveBeenCalled()
})

test("a failed rotation preserves the old key and does not commit the proposed password", async () => {
  metadata.passwords = [login]
  await setup()
  const original = { ...metadata }
  mock.update.mockRejectedValueOnce(new Error("offline"))
  click("Change master password")
  newPassword(second)
  click("Save new master password")
  await screen.findByText(/Could not confirm/)
  expect(metadata).toEqual(original)
  click("Cancel")
  click("Lock Vault")
  await unlock(first)
  expect(screen.getByText(login.username)).toBeDefined()
})

test("migrates legacy data and keeps the edited row when a preceding entry is deleted", async () => {
  vi.stubGlobal("confirm", () => true)
  metadata.passwords = [{ ...login, username: "old" }, login, { ...login, username: "last" }]
  metadata.cards = [{ cardNo: card.cardNo, expiryDate: card.expiry, cvv: 123 }]
  await setup()
  expect(metadata).not.toHaveProperty("passwords")
  expect(metadata).not.toHaveProperty("cards")
  fireEvent.click(screen.getAllByRole("button", { name: "Edit password" })[1])
  fireEvent.change(screen.getByDisplayValue(login.username), { target: { value: "updated" } })
  fireEvent.click(screen.getAllByRole("button", { name: "Delete password" })[0])
  await waitFor(() => expect(screen.queryByText("old")).toBeNull())
  click("Save")
  await screen.findByText("updated")
  const session = await openVault(await getVaultMetadata(owner), first)
  expect(session?.data.passwords.map((entry) => entry.username)).toEqual(["updated", "last"])
  expect(session?.data.cards[0]).toMatchObject({ expiry: card.expiry, cvv: "123" })
})

test("an unreadable collection cannot be replaced by setup or partially decrypted data", async () => {
  const salt = generateSalt()
  const key = await deriveKey(first, salt)
  const other = await deriveKey(second, salt)
  metadata.encryptedPasswords = serializeEncrypted(await encryptData([login], key))
  metadata.encryptedCards = serializeEncrypted(await encryptData([card], other))
  await expect(getVaultMetadata(owner)).rejects.toThrow("Incomplete")
  metadata.vaultSalt = salt
  const meta = await getVaultMetadata(owner)
  await expect(openVault(meta, first)).rejects.toThrow(VaultCollectionMismatch)
  await expect(openVault(meta, second)).rejects.toThrow(VaultCollectionMismatch)
  expect(await openVault(meta, "unrelated fixture")).toBeNull()
  render(<VaultContent userId={owner} needsSetup />)
  newPassword(second)
  click("Create Vault")
  await screen.findByText("Unlock Vault")
  fill("Master password", first)
  click("Unlock")
  await screen.findByText(/opened only part/)
  expect(screen.queryByText(login.username)).toBeNull()
  expect(screen.queryByText(card.expiry)).toBeNull()
  expect(mock.update).not.toHaveBeenCalled()
})

test("an encrypted cards-only vault authenticates before migrating missing passwords", async () => {
  const salt = generateSalt()
  metadata.vaultSalt = salt
  metadata.encryptedCards = serializeEncrypted(await encryptData([card], await deriveKey(first, salt)))
  metadata.passwords = [login]
  const meta = await getVaultMetadata(owner)
  expect(await openVault(meta, second)).toBeNull()
  expect(mock.update).not.toHaveBeenCalled()
  const session = await openVault(meta, first)
  expect(session?.data).toEqual({ passwords: [login], cards: [card] })
  expect(metadata).not.toHaveProperty("passwords")
})

test("rejects unauthorized reads, cross-account writes, malformed data and stale revisions", async () => {
  const { revision } = await getVaultMetadata(owner)
  const invalid = {} as EncryptedVault
  await expect(saveVaultData(invalid, revision)).rejects.toThrow("Invalid")
  await expect(getVaultMetadata("someone_else")).rejects.toThrow()
  mock.user.mockResolvedValueOnce(null)
  await expect(saveVaultData(invalid, revision)).rejects.toThrow()
  mock.user.mockResolvedValueOnce({ id: "another", privateMetadata: metadata })
  expect(await saveVaultData(invalid, revision)).toEqual({ conflict: true })
  await setup()
  expect(await saveVaultData(metadata as unknown as EncryptedVault, revision)).toEqual({ conflict: true })
  expect(mock.update).toHaveBeenCalledTimes(1)
})

test("an account switch hides the unlocked vault and clears its session", async () => {
  metadata.passwords = [login]
  const view = render(<VaultContent userId={owner} needsSetup />)
  newPassword(first)
  click("Create Vault")
  await screen.findByText(login.username)
  mock.auth.mockReturnValue({ userId: "another" })
  view.rerender(<VaultContent userId={owner} needsSetup={false} />)
  expect(screen.queryByText(login.username)).toBeNull()
  mock.auth.mockReturnValue({ userId: owner })
  view.rerender(<VaultContent userId={owner} needsSetup={false} />)
  expect(screen.getByText("Unlock Vault")).toBeDefined()
})

test("stale tabs cannot replace the rotated vault, and subsequent edits use the new key", async () => {
  await setup()
  const stale = await openVault(await getVaultMetadata(owner), first)
  if (!stale) throw new Error("Test vault did not open")
  click("Change master password")
  newPassword(second)
  click("Save new master password")
  await screen.findByRole("button", { name: "Change master password" })
  await expect(saveChanges(stale, { passwords: [], cards: [card] })).rejects.toThrow(VaultConflict)
  fill("Website", login.website)
  fill("Username", login.username)
  fill("Password", login.password)
  click("Save password")
  await screen.findByText(login.username)
  click("Lock Vault")
  await unlock(second)
  expect(screen.getByText(login.username)).toBeDefined()
  expect(screen.getByText("No cards found")).toBeDefined()
})

test("locking while a save is in flight never reopens the vault", async () => {
  await setup()
  let finish!: () => void
  const pending = new Promise<void>((resolve) => { finish = resolve })
  const update = mock.update.getMockImplementation()!
  mock.update.mockImplementationOnce(async (...args) => {
    await pending
    return update(...args)
  })
  click("Change master password")
  newPassword(second)
  click("Save new master password")
  await waitFor(() => expect(mock.update).toHaveBeenCalledTimes(2))
  click("Lock Vault")
  finish()
  await screen.findByRole("button", { name: "Unlock" })
  expect(screen.queryByText("Vault unlocked")).toBeNull()
  await unlock(second)
})
