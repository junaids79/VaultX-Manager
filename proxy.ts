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
}, {
  // Vercel's shared domain uses the app's own sign-in pages in production.
  ...(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith("pk_live_") && {
    signInUrl: "/sign-in",
    signUpUrl: "/sign-up",
  }),

  frontendApiProxy: {
    enabled: true,
  },
})

export const config = {
  matcher: [
    // Include Clerk's proxied scripts even when their paths end in .js.
    "/__clerk/:path*",
    // Skip Next.js internals and all static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
}
