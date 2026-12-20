import { SignIn } from "@clerk/nextjs"

export default function Page() {
  return (
    <main className="flex min-h-[75vh] items-center justify-center px-4 py-8">
      <SignIn fallbackRedirectUrl="/" />
    </main>
  )
}
