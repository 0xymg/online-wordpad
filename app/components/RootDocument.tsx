import { DEV_SERVICE_WORKER_RESET } from "@/lib/dev-service-worker-reset";
import { ORGANIZATION_ID, SITE_URL, SOCIAL_IMAGE, WEBSITE_ID } from "@/lib/landing-seo";
import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { TooltipProvider } from "@/components/ui/tooltip";
import { I18nProvider } from "./SiteI18nProvider";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import Script from "next/script";
import "../globals.css";
import "./docs-theme.css";
// The start screen's surfaces and transitions (package CSS, shared with the auth pages and account
// settings). Loaded here with the global styles, not by each component, so it adds no CSS request.
import "./welcome.css";
import ArabicI18nProvider from "./ArabicI18nProvider";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "EDTRDocs — Online WordPad & Free Browser Word Processor",
    template: "%s | EDTRDocs",
  },
  description:
    "EDTRDocs is a free online WordPad: a browser-based word processor with rich text, tables, images, export to DOCX/RTF/HTML/TXT, and print. No install, no login required.",
  metadataBase: new URL("https://wordpad.info"),
  robots: { index: true, follow: true },
  verification: {
    other: { "msvalidate.01": "42A53046E5D2A6675BBAE6009BE747A7" },
  },
  openGraph: {
    images: [SOCIAL_IMAGE],
    siteName: "EDTRDocs",
    type: "website",
  },
  twitter: {
    images: [SOCIAL_IMAGE.url],
    card: "summary_large_image",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ffffff",
};

const jsonLdSite = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": ORGANIZATION_ID,
      name: "EDTRDocs",
      url: SITE_URL,
      logo: `${SITE_URL}/logo.png`,
    },
    {
      "@type": "WebSite",
      "@id": WEBSITE_ID,
      name: "EDTRDocs",
      alternateName: "Online WordPad",
      url: SITE_URL,
      publisher: { "@id": ORGANIZATION_ID },
      inLanguage: ["en", "ar"],
    },
  ],
};

export default function RootLayout({
  children,
  locale = "en",
}: Readonly<{
  children: React.ReactNode;
  locale?: "en" | "ar";
}>) {
  const LocaleProvider = locale === "ar" ? ArabicI18nProvider : I18nProvider;
  return (
    <html lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <head>
        {process.env.NODE_ENV === "development" && (
          <script dangerouslySetInnerHTML={{ __html: DEV_SERVICE_WORKER_RESET }} />
        )}
        <link rel="describedby" href={`${SITE_URL}/llms.txt`} type="text/plain" />
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem('wordpad-theme')==='dark')document.documentElement.classList.add('dark')}catch(e){}`,
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdSite).replace(/</g, "\\u003c") }}
        />
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <LocaleProvider>
          <TooltipProvider delayDuration={400}>
            {children}
          </TooltipProvider>
        </LocaleProvider>
        <Analytics />
        <SpeedInsights />
        <Script src="https://www.googletagmanager.com/gtag/js?id=G-7NJ9KXXNT7" strategy="afterInteractive" />
        <Script id="ga4" strategy="afterInteractive">
          {`window.dataLayer = window.dataLayer || [];
        function gtag(){dataLayer.push(arguments);}
        gtag('js', new Date());
        gtag('config', 'G-7NJ9KXXNT7');`}
        </Script>
      </body>
    </html>
  );
}
