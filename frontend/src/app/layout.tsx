import type { Metadata } from "next";
import { Cairo, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { Footer } from "@/components/Footer";
import { GlobalSearch } from "@/components/GlobalSearch";
import { KeyboardShortcuts } from "@/components/KeyboardShortcuts";
import { Sidebar } from "@/components/Sidebar";
import { ThemeProvider } from "@/components/ThemeProvider";
import { ToastContainer } from "@/components/Toast";
import { Topbar } from "@/components/Topbar";
import "./globals.css";

const cairo = Cairo({
  variable: "--font-cairo",
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "شركة الطيب للأثاث المكتبي | بوابة الموظفين",
  description:
    "البوابة الداخلية لموظفي شركة الطيب للأثاث المكتبي — تم التطوير بواسطة علي صفوت وشركة الطيب للأثاث المكتبي",
  icons: {
    icon: "/favicon.ico",
    shortcut: "/favicon.ico",
    apple: "/logo.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ar"
      dir="rtl"
      suppressHydrationWarning
      className={`${cairo.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
        <ThemeProvider>
          <div className="min-h-screen flex flex-col lg:flex-row">
            <Suspense fallback={null}>
              <Sidebar />
            </Suspense>
            <div className="flex-1 flex flex-col min-w-0">
              <Suspense fallback={null}>
                <GlobalSearch />
              </Suspense>
              <Suspense fallback={null}>
                <Topbar />
              </Suspense>
              <div className="flex-1">{children}</div>
              <Suspense fallback={null}>
                <Footer />
              </Suspense>
            </div>
          </div>
          <ToastContainer />
          <Suspense fallback={null}>
            <KeyboardShortcuts />
          </Suspense>
        </ThemeProvider>
      </body>
    </html>
  );
}
