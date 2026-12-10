# BlindStats branding and landing page (v51.1)

## Master logo

`public/brand/blindstats-logo.svg` is the canonical, approved vector artwork: a white outlined head, a black blindfold and two white capital sigmas. Use the master SVG instead of recreating or tracing the logo. It contains only geometric paths and a rectangle; it requires no font or external resources. Preserve its aspect ratio and sufficient clear space.

The website uses the master in `src/components/brand/BrandLink.tsx`. The landing and login pages use one brand mark in the header; the landing hero does not repeat the mark. The existing `src/app/favicon.ico` is replaced by a multi-resolution raster derivative of the same SVG, cropped with a safe margin for legibility. For print or presentations, use the SVG wherever supported, or render a transparent PNG at the required resolution. The master and a 1024px PNG have also been saved to the BlindStats Branding folder in the owner's ChatGPT Library.

## Landing page

- `/` renders the public landing page for visitors without a verified session; a valid Supabase subject redirects to `/studies` using the existing server-side claims check. No new cookies or storage are introduced.
- `/login` remains the direct sign-in route. `?mode=signup` opens the existing account creation action with display name and new-password autofill. Login, signup, confirmation, reset and sign-out actions are unchanged.
- Pricing, terms, privacy and the research-preview restriction remain linked to `/policies`. Hosted research materials must remain synthetic only; the public landing page does not relax this restriction.
- Public profiles and project addresses, authorization, research workflows, membership, Stripe, AI, OpenPayables and Supabase schemas are unchanged.

Validation: run the existing application tests (two workers), TypeScript, lint and Next.js build. Protected Preview acceptance should verify the new landing page visually and the authenticated root redirect; no registration, research workflow or payment exercise is required. Production release requires separate explicit authorization.
