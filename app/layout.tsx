import type { Metadata, Viewport } from "next";
import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppShell } from "@/components/workspace/app-shell";
import { WorkspaceProvider } from "@/components/workspace/workspace-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Commit Watch", template: "%s · Commit Watch" },
  description: "A private weekly GitHub contribution monitor for student classes.",
  icons: { icon: "/favicon.svg", shortcut: "/favicon.svg" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f6f8" },
    { media: "(prefers-color-scheme: dark)", color: "#0e1117" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <TooltipProvider delayDuration={200}>
            <WorkspaceProvider>
              <AppShell>{children}</AppShell>
            </WorkspaceProvider>
          </TooltipProvider>
          <Toaster position="bottom-right" richColors={false} closeButton />
        </ThemeProvider>
      </body>
    </html>
  );
}
