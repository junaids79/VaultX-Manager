import { z } from "zod"

export const cardSchema = z.object({
  cardNo: z.string().regex(/^\d{16,19}$/, "Card number must contain 16 to 19 digits."),
  expiry: z.string().regex(/^(0[1-9]|1[0-2])\/\d{2}$/, "Expiry date must be in MM/YY format."),
  cvv: z.string().regex(/^\d{3,4}$/, "CVV must be 3 or 4 digits."),
})

export const websiteSchema = z.string().url("Enter a valid URL.").regex(
  /^https?:\/\//i, "Enter an http:// or https:// URL."
)

export const passwordSchema = z.object({
  username: z.string().trim().min(1, "Username is required.").max(254),
  website: websiteSchema,
  password: z.string().min(8, "Password must be at least 8 characters.").max(100),
  tags: z.array(z.string()),
})
