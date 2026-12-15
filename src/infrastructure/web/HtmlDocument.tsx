import type { PropsWithChildren } from 'react';
import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';

const DESCRIPTION = 'Split bills with friends by the item, scan receipts, and settle up with payment QRs. Groups, friends and live balance links.';

/**
 * The page around every pre-rendered web route (the web build only; never runs in the browser or the apps).
 * Link previews (iMessage, Messenger, WhatsApp, Slack) get one card for every URL. Image source: assets/brand/og-image.svg
 */
export function HtmlDocument({ children }: PropsWithChildren) {
  // The app's scripts, styles and fonts for this page, which Expo hands over to place here.
  const { bodyAttributes, bodyNodes, htmlAttributes, headNodes } = useServerDocumentContext();
  return (
    <html lang="en" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="fracX" />
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="manifest" href="/manifest.json" />
        <title>fracX</title>
        <meta name="description" content={DESCRIPTION} />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="fracX" />
        <meta property="og:title" content="fracX, split bills without the maths" />
        <meta property="og:description" content={DESCRIPTION} />
        <meta property="og:url" content="https://fracx.vercel.app/" />
        <meta property="og:image" content="https://fracx.vercel.app/og-image.png" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta property="og:image:alt" content="fracX: Split bills, by the item, and settle up without the maths" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:image" content="https://fracx.vercel.app/og-image.png" />
        <meta name="theme-color" content="#090909" />
        <ScrollViewStyleReset />
        <style>{'html,body{background:#090909;color-scheme:dark}'}</style>
        {headNodes}
        {/* Vercel Speed Insights: anonymous page-load timings, no cookies (described in the privacy policy) */}
        <script defer src="/_vercel/speed-insights/script.js" />
      </head>
      <body {...bodyAttributes}>{children}{bodyNodes}</body>
    </html>
  );
}
