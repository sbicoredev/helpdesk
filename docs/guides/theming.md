# Theming

The app has one design system in a light and a dark version. Pages open light;
the toggle in the site, sign-in and dashboard headers switches to dark or follows
the system (the choice also applies to the customer pages). There is no
theme customizer: a change to the look is a change to the code.

## The pieces

| What          | Where                                                                         |
| ------------- | ----------------------------------------------------------------------------- |
| Colour tokens | `:root` and `.dark` in `src/styles/globals.css`, in `oklch()`                 |
| Fonts         | `src/styles/fonts.css`: Schibsted Grotesk for everything, Geist Mono for code |
| Theme switch  | `src/shared/components/theme-provider.tsx` and `theme-toggle.tsx`             |
| Logo          | `src/shared/components/logo.tsx`, with the same drawing in `public/icon.svg`  |
| UI primitives | `src/shared/components/ui/` (shadcn/ui on Base UI)                            |
| Page titles   | `src/shared/components/page-header.tsx`                                       |
| Landing page  | `src/app/(site)/page.tsx` and `src/shared/components/landing/`                |

## What the colours mean

- `primary` (blue) is for things that can be acted on, and for the current item.
- `note` (amber) means "careful": private notes, warnings, a colleague typing.
- `success` and `destructive` are for targets that were met or missed, and for
  actions that delete.
- Colour never carries meaning alone. A status has its word, a private note has
  a lock, a dashed border and a sentence.

Use the tokens (`bg-note`, `text-success`) rather than Tailwind's own palette
(`bg-amber-500`), so both themes stay right.

## Changing the brand colour

Edit `--primary`, `--ring`, `--accent` and the `--sidebar-*` values in both
blocks. Then update the places that cannot read CSS variables:

- `public/icon.svg`, `logo.svg` and the PNG and ICO icons made from it
- `theme_color` in `src/app/manifest.ts`
- the button colour in `public/widget.js`, which runs on other people's sites
- the emails (below)

## Email

Mail clients read neither CSS variables nor `oklch()`, so the emails hold the
light and dark tokens as hex. A change to the tokens, font or radius goes into
both places:

- `src/features/email/server/layout.ts`, for the mail the app sends
- the five files in `supabase/templates/`, for the Auth mail (on a hosted
  project, paste them into the dashboard again)

Schibsted Grotesk shows only where the reader has it installed; elsewhere the
system font stands in. The Auth templates spell out the name "Helpdesk" and its
initial, because they cannot read `NEXT_PUBLIC_APP_NAME`.

## Fonts

Fonts are self-hosted through Fontsource, so builds never need Google Fonts
(useful for air-gapped Docker builds). To change one, `pnpm add` its
`@fontsource-variable/<name>` package, import it in `src/styles/fonts.css` and
change the `--font-*` value there.

## Branding checklist

- `NEXT_PUBLIC_APP_NAME` and `NEXT_PUBLIC_APP_URL` (build time)
- `src/configs/site-config.ts`: `description`, and `repositoryUrl` for the source
  links on the landing page
- the logo and icon files listed above
- the name in the five files in `supabase/templates/`
- `public/landing/`: the dashboard pictures on the landing page, 1280 x 900,
  one light and one dark
