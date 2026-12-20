import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server"

const isProtectedRoute = createRouteMatcher(["/", "/dashboard(.*)", "/forum(.*)"])

export default clerkMiddleware(async (auth, req) => {
  if (!isProtectedRoute(req)) return
  // On the first keyless visit Clerk needs to render a public page to initialize.
  if (req.method === "GET" && !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) {
    await auth.protect({ unauthenticatedUrl: new URL("/sign-in", req.url).href })
  } else {
    await auth.protect()
  }
})

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
}
