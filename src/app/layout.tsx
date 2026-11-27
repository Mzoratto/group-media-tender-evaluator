import type { Metadata } from "next";
import localFont from "next/font/local";
import { AppFooter, Sidebar } from "@/components/shell/sidebar";
import "./globals.css";

// Inter, self-hosted from the @fontsource-variable/inter package (OFL-1.1): no request to Google (D47).
const inter = localFont({
  src: [
    { path: "../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2", weight: "100 900", style: "normal" },
    { path: "../../node_modules/@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2", weight: "100 900", style: "normal" },
  ],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Group Media & Marketing Tender Evaluator",
  description: "Portfolio demo with fictional data: comparing media and marketing agency offers across countries.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full bg-page text-ink lg:flex">
        <Sidebar />
        <div className="flex min-h-full min-w-0 flex-1 flex-col">
          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 print:max-w-none print:p-0">{children}</main>
          <AppFooter />
        </div>
      </body>
    </html>
  );
}
