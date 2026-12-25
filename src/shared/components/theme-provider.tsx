import { ThemeProvider as Themes } from "@wrksz/themes";

/**
 * Light by default, with dark and "system" a click away. Client-only, so pages
 * that use it stay eligible for static rendering. `<html>` needs
 * `suppressHydrationWarning`: the class is set before React hydrates.
 */
export const ThemeProvider = ({ children }: React.PropsWithChildren) => (
  <Themes
    attribute="class"
    defaultTheme="light"
    disableTransitionOnChange
    enableSystem
  >
    {children}
  </Themes>
);
