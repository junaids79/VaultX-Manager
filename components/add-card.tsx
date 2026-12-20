"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { cardSchema as formSchema } from "@/lib/entry-schemas"
import type { z } from "zod"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import PasswordInput from "@/components/password-input"
import { Input } from "@/components/ui/input"
import { useVault } from "@/context/vault-context"
import toast from "react-hot-toast"

// Groups raw digits into "xxxx xxxx xxxx xxxx" for display only
function formatCardNumber(digits: string) {
  return digits
    .replace(/\D/g, "")
    .slice(0, 19)
    .match(/.{1,4}/g)
    ?.join(" ") ?? ""
}

export default function AddCard() {
  const { addCard, busy } = useVault()

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      cardNo: "",
      expiry: "",
      cvv: "",
    },
  })

  async function onSubmit(values: z.infer<typeof formSchema>) {
    try {
      await addCard(values)
      toast.success("Card Added!")
      form.reset()
    } catch {
          console.error("Add card failed:", Error) // 👈 add this

      toast.error("Failed to add card")
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Add New Card</CardTitle>
      </CardHeader>
      <CardContent>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="cardNo"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Card Number</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      placeholder="xxxx xxxx xxxx xxxx"
                      inputMode="numeric"
                      value={formatCardNumber(field.value)}
                      onChange={(e) => {
                        const rawDigits = e.target.value
                          .replace(/\D/g, "")
                          .slice(0, 19)
                        field.onChange(rawDigits)
                      }}
                      maxLength={23}
                      className="tracking-widest"
                    />
                  </FormControl>
                  <FormDescription>This is your Card Number.</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="expiry"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Expiry Date</FormLabel>
                  <FormControl>
                    <Input placeholder="MM/YY" {...field} />
                  </FormControl>
                  <FormDescription>Enter expiry date in MM/YY format.</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="cvv"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>CVV</FormLabel>
                  <FormControl>
                    <PasswordInput inputMode="numeric" maxLength={4} placeholder="Your Card CVV" {...field} />
                  </FormControl>
                  <FormDescription>3-digit or 4-digit CVV.</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <Button type="submit" disabled={busy || form.formState.isSubmitting}>Save card</Button>
          </form>
        </Form>
      </CardContent>
    </Card>
  )
}
