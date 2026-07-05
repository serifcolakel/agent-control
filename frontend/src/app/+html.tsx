import { ScrollViewStyleReset } from "expo-router/html";

export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>Agent Control · Office Visualizer v0.1</title>
        <link rel="icon" href="/favicon.ico" type="image/x-icon" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Space+Grotesk:wght@500;600;700&family=JetBrains+Mono:wght@400;500;700&display=swap"
          rel="stylesheet"
        />
        <meta name="description" content="Agent Control — 3D office visualizer for managing AI agents" />
        <meta name="theme-color" content="#080F18" />
        <ScrollViewStyleReset />
        <style
          // biome-ignore lint/security/noDangerouslySetInnerHtml: NOP
          dangerouslySetInnerHTML={{
            __html: `
              html, body { margin: 0; padding: 0; background: #080F18; overflow: hidden; }
              ::-webkit-scrollbar { width: 6px; }
              ::-webkit-scrollbar-track { background: #080F18; }
              ::-webkit-scrollbar-thumb { background: rgba(129,236,255,0.15); border-radius: 3px; }
              ::-webkit-scrollbar-thumb:hover { background: rgba(129,236,255,0.3); }
            `,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
