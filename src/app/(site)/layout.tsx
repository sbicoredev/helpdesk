import { ThemeProvider } from "~/components/theme-provider";
/**
 * No `cookies()`/`headers()`/session read here — see `src/app/layout.tsx`
 * for why that matters. Dark/light mode comes from `@wrksz/themes`
 * (`ThemeProvider`), which is client-only and doesn't block rendering.
 * `suppressHydrationWarning` is required on `<html>` because @wrksz/themes
 * sets the `dark` class before React hydrates.
 */
export default function SiteGroupLayout({ children }: React.PropsWithChildren) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
