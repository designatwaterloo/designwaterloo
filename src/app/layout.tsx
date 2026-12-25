import type { Metadata, Viewport } from "next";
import "./globals.css";
import skipLinkStyles from "./SkipLink.module.css";
import { Analytics } from "@vercel/analytics/react";
import ConsoleEasterEgg from "@/components/ConsoleEasterEgg";
import UnsavedChangesProvider from "@/components/UnsavedChanges";
import Header from "@/components/Header";
import OnboardingFinale from "@/components/OnboardingFinale";
import InitialEntrance from "@/components/InitialEntrance";
import { AuthRecovery } from "@/components/auth/AuthRecovery";
import { AuthProvider } from "@/components/auth/AuthProvider";
import ImpersonationBanner from "@/components/ImpersonationBanner";

// The CDN keeps a page this many seconds. Without it, pages like /about are kept for
// a year, and Railway doesn't reliably clear them when a new version goes live.
export const revalidate = 60;

export const metadata: Metadata = {
  metadataBase: new URL('https://designwaterloo.com'),
  title: "Design Waterloo",
  description: "Design Waterloo is a collective and directory of student designers, artists, filmmakers, engineers, and creatives from the University of Waterloo and Wilfrid Laurier University.",
  openGraph: {
    title: "Design Waterloo",
    description: "Design Waterloo is a collective and directory of student designers, artists, filmmakers, engineers, and creatives from the University of Waterloo and Wilfrid Laurier University.",
    images: [
      {
        url: '/ogimage.png',
        width: 1200,
        height: 630,
        alt: 'Design Waterloo',
      }
    ],
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: "Design Waterloo",
    description: "Design Waterloo is a collective and directory of student designers, artists, filmmakers, engineers, and creatives from the University of Waterloo and Wilfrid Laurier University.",
    images: ['/ogimage.png'],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
};

export default function RootLayout({
  children,
  auth,
}: Readonly<{
  children: React.ReactNode;
  auth: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://rsms.me/" crossOrigin="anonymous" />
        <link rel="stylesheet" href="https://rsms.me/inter/inter.css" />
        <meta name="apple-mobile-web-app-title" content="Waterloo" />
      </head>
      <body className="antialiased">
        <AuthProvider>
          <UnsavedChangesProvider>
          <OnboardingFinale>
          <ImpersonationBanner />
          <ConsoleEasterEgg />
          <InitialEntrance />
          <a href="#main-content" className={skipLinkStyles.link}>Skip to main content</a>
          <Header />
          <div id="main-content" tabIndex={-1}><AuthRecovery>{children}</AuthRecovery></div>
          {auth}
          </OnboardingFinale>
          </UnsavedChangesProvider>
        </AuthProvider>
        <Analytics />
      </body>
    </html>
  );
}
