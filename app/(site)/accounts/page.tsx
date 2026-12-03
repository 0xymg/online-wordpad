import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import AccountSettings from "@/app/components/AccountSettings";
import { auth } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Account settings",
  robots: { index: false, follow: false },
};

export default async function AccountsPage() {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) redirect("/login?next=accounts");

  const accounts = await auth.api.listUserAccounts({ headers: requestHeaders });
  const { name, email, emailVerified } = session.user;
  return (
    <AccountSettings
      user={{ name, email, emailVerified }}
      hasPassword={accounts.some((account) => account.providerId === "credential")}
    />
  );
}
