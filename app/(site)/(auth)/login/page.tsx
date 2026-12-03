import type { Metadata } from "next";
import AuthPageClient from "../AuthPageClient";
import { googleEnabled } from "@/lib/auth-flags";

export const metadata: Metadata = {
  title: "Log in",
  description: "Sign in to EDTRDocs to access your documents on any device.",
  alternates: { canonical: "https://wordpad.info/login" },
  robots: { index: false, follow: true },
};

export default async function LoginPage({ searchParams }: {
  searchParams: Promise<{ error?: string | string[]; next?: string }>;
}) {
  const { error, next } = await searchParams;
  const oauthError = Array.isArray(error) ? error[error.length - 1] : error;
  return (
    <AuthPageClient
      initialMode="login"
      destination={next === "accounts" ? "/accounts" : "/pad"}
      googleEnabled={googleEnabled}
      oauthError={oauthError}
    />
  );
}
