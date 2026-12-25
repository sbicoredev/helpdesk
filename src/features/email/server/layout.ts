/**
 * The design system, as far as a mail client can take it. Clients read neither
 * CSS variables nor oklch(), so these are the tokens of src/styles/globals.css
 * converted to hex. The Auth templates in supabase/templates share this look:
 * change both together.
 */
const FONT =
  "'Schibsted Grotesk',ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif";

// Light values are inline on each element; this overrides them where the
// client follows a dark system theme.
const DARK_STYLES = `@media (prefers-color-scheme: dark) {
  .canvas { background-color: #10141c !important; }
  .card { background-color: #171c25 !important; border-color: #29313d !important; }
  .text { color: #eceff3 !important; }
  .muted { color: #9ea8b9 !important; }
  .mark, .button { background-color: #65a7fa !important; color: #0a1326 !important; }
  .link { color: #65a7fa !important; }
}`;

const ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/gu, (character) => ENTITIES[character] as string);

export type EmailLayout = {
  appName: string;
  heading: string;
  paragraphs: string[];
  action: { label: string; url: string };
  footnote: string;
};

/** Every value is escaped here, so callers pass plain text. */
export function renderLayout({
  appName,
  heading,
  paragraphs,
  action,
  footnote,
}: EmailLayout): string {
  const name = escapeHtml(appName);
  const url = escapeHtml(action.url);
  const body = paragraphs
    .map(
      (paragraph) =>
        `<p class="text" style="margin:0 0 16px;font-size:15px;line-height:24px;color:#121c32">${escapeHtml(paragraph)}</p>`
    )
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escapeHtml(heading)}</title>
<style>${DARK_STYLES}</style>
</head>
<body class="canvas" style="margin:0;padding:0;background-color:#f4f6fa;font-family:${FONT}">
<table role="presentation" class="canvas" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f4f6fa">
<tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;text-align:left">
<tr><td style="padding:0 0 16px">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td class="mark" width="28" height="28" align="center" bgcolor="#1565d7" style="border-radius:7px;color:#ffffff;font-size:16px;font-weight:700">${escapeHtml(appName.charAt(0).toUpperCase())}</td>
<td class="text" style="padding-left:10px;font-size:18px;font-weight:700;letter-spacing:-0.4px;color:#121c32">${name}</td>
</tr></table>
</td></tr>
<tr><td class="card" bgcolor="#ffffff" style="padding:32px 28px;border:1px solid #e0e4eb;border-radius:14px">
<h1 class="text" style="margin:0 0 16px;font-size:22px;line-height:28px;font-weight:700;letter-spacing:-0.5px;color:#121c32">${escapeHtml(heading)}</h1>
${body}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px"><tr>
<td class="button" bgcolor="#1565d7" style="border-radius:8px">
<a class="button" href="${url}" style="display:inline-block;padding:12px 20px;border-radius:8px;background-color:#1565d7;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none">${escapeHtml(action.label)}</a>
</td></tr></table>
<p class="muted" style="margin:0 0 4px;font-size:13px;line-height:20px;color:#596477">If the button does not work, open this address:</p>
<p style="margin:0 0 16px;font-size:13px;line-height:20px;word-break:break-all"><a class="link" href="${url}" style="color:#1565d7">${url}</a></p>
<p class="muted" style="margin:0;font-size:13px;line-height:20px;color:#596477">${escapeHtml(footnote)}</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
`;
}
