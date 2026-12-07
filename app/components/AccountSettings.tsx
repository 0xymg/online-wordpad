"use client";

import "./welcome.css";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleNotch, SignOut, Warning } from "./icons";
import { authClient } from "@/lib/auth-client";
import { useT } from "@edtr/docs-core";
import { toast, Toaster } from "./toast";

interface AccountSettingsProps {
  user: { name: string; email: string; emailVerified: boolean };
  hasPassword: boolean;
}

const INPUT =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-ring";
const SECTION = "border-t border-border pt-5";
export default function AccountSettings({ user, hasPassword }: AccountSettingsProps) {
  const t = useT();
  const router = useRouter();
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState<"profile" | "password" | "delete" | "logout" | null>(null);

  const errText = (e: unknown, fallback: string) =>
    (e instanceof Error && e.message) || fallback;

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("profile");
    try {
      const cleanName = name.trim();
      if (cleanName && cleanName !== user.name) {
        const { error } = await authClient.updateUser({ name: cleanName });
        if (error) throw new Error(error.message);
      }
      const cleanEmail = email.trim().toLowerCase();
      if (cleanEmail && cleanEmail !== user.email) {
        const { error } = await authClient.changeEmail({ newEmail: cleanEmail, callbackURL: "/accounts" });
        if (error) throw new Error(error.message);
        // A verified address only changes once the link in the new inbox is used.
        toast.success(user.emailVerified ? t.profile.emailPending : t.profile.saved);
      } else {
        toast.success(t.profile.saved);
      }
      router.refresh();
    } catch (err) {
      toast.error(errText(err, t.profile.saveFailed));
    } finally {
      setBusy(null);
    }
  };

  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("password");
    try {
      if (hasPassword) {
        const { error } = await authClient.changePassword({
          currentPassword,
          newPassword,
          revokeOtherSessions: true,
        });
        if (error) throw new Error(error.message);
      } else {
        // Google-only account: there is no current password to check, so this
        // sets the first one and email/password sign-in becomes available too.
        const { error } = await authClient.requestPasswordReset({ email: user.email, redirectTo: "/reset-password" });
        if (error) throw new Error(error.message);
        toast.success(t.profile.passwordEmailSent);
        setBusy(null);
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      toast.success(t.profile.passwordChanged);
    } catch (err) {
      toast.error(errText(err, t.profile.passwordFailed));
    } finally {
      setBusy(null);
    }
  };

  const deleteAccount = async () => {
    setBusy("delete");
    try {
      const { error } = await authClient.deleteUser(
        hasPassword ? { password: deletePassword } : {}
      );
      if (error) throw new Error(error.message);
      toast.success(t.profile.accountDeleted);
      window.location.replace("/");
    } catch (err) {
      toast.error(errText(err, t.profile.deleteFailed));
    } finally {
      setBusy(null);
    }
  };

  async function logout() {
    setBusy("logout");
    try {
      const { error } = await authClient.signOut();
      if (error) throw new Error(error.message);
      window.location.replace("/pad");
    } catch (error) {
      toast.error(errText(error, t.auth.errGeneric));
      setBusy(null);
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="welcome-classic-header border-b border-border">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-4">
          <Link href="/" className="font-brand font-bold">EDTR <span className="text-sm text-muted-foreground">DOCS</span></Link>
          <Link href="/pad" className="text-sm font-medium hover:underline">{t.landing.openEditor}</Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-2xl px-5 py-8 sm:py-12">
        <h1 className="font-serif text-3xl tracking-tight">{t.profile.title}</h1>
        <div className="my-6 flex flex-wrap items-center justify-between gap-3 border-y border-border py-4">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{user.name}</p>
            <p className="truncate text-sm text-muted-foreground">{user.email}</p>
          </div>
          <button type="button" onClick={logout} disabled={busy !== null}
            className="flex items-center gap-2 rounded-md border border-input px-3 py-2 text-sm hover:bg-accent disabled:opacity-60">
            <SignOut size={16} /> {t.header.logOut}
          </button>
        </div>
        {/* Profile */}
        <form onSubmit={saveProfile} className="space-y-3">
          <div className="space-y-1">
            <label htmlFor="profile-name" className="text-xs font-medium text-muted-foreground">{t.profile.name}</label>
            <input id="profile-name" className={INPUT} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </div>
          <div className="space-y-1">
            <label htmlFor="profile-email" className="text-xs font-medium text-muted-foreground">{t.profile.email}</label>
            <input id="profile-email" className={INPUT} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
            {!user.emailVerified && <p className="text-[11px] text-muted-foreground">{t.profile.emailUnverified}</p>}
          </div>
          <button
            type="submit"
            disabled={busy !== null}
            className="flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
          >
            {busy === "profile" && <CircleNotch size={15} className="animate-spin" />}
            {t.dialog.save}
          </button>
        </form>

        {/* Password */}
        <form onSubmit={savePassword} className={`mt-6 space-y-3 ${SECTION}`}>
          <h2 className="text-sm font-medium">{t.profile.passwordTitle}</h2>
          {hasPassword ? (
            <>
              <input
                className={INPUT}
                type="password"
                placeholder={t.profile.currentPassword}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
                autoComplete="current-password"
              />
              <input
                className={INPUT}
                type="password"
                placeholder={t.profile.newPassword}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                minLength={8}
                autoComplete="new-password"
              />
            </>
          ) : (
            <p className="text-xs text-muted-foreground">{t.profile.noPasswordYet}</p>
          )}
          <button
            type="submit"
            disabled={busy !== null}
            className="flex items-center gap-2 rounded-md border border-input px-3 py-2 text-sm font-medium hover:bg-accent disabled:opacity-60"
          >
            {busy === "password" && <CircleNotch size={15} className="animate-spin" />}
            {hasPassword ? t.profile.changePassword : t.profile.setPassword}
          </button>
        </form>

        {/* Danger zone */}
        <div className={`mt-6 ${SECTION}`}>
          <h2 className="flex items-center gap-1.5 text-sm font-medium text-destructive">
            <Warning size={15} weight="fill" /> {t.profile.dangerZone}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">{t.profile.deleteWarning}</p>
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="mt-3 rounded-md border border-destructive/40 px-3 py-2 text-sm font-medium text-destructive hover:bg-destructive/10"
            >
              {t.profile.deleteAccount}
            </button>
          ) : (
            <div className="mt-3 space-y-3 rounded-md border border-destructive/40 bg-destructive/5 p-3">
              <p className="text-xs font-medium">{t.profile.deleteConfirm}</p>
              {hasPassword && (
                <input
                  className={INPUT}
                  type="password"
                  placeholder={t.profile.currentPassword}
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  autoComplete="current-password"
                />
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={deleteAccount}
                  disabled={busy !== null || (hasPassword && !deletePassword)}
                  className="flex items-center gap-2 rounded-md bg-destructive px-3 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60"
                >
                  {busy === "delete" && <CircleNotch size={15} className="animate-spin" />}
                  {t.profile.deletePermanently}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="rounded-md border border-input px-3 py-2 text-sm hover:bg-accent"
                >
                  {t.dialog.cancel}
                </button>
              </div>
            </div>
          )}
        </div>
      </main>
      <Toaster />
    </div>
  );
}
