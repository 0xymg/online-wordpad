"use client";

import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useT } from "./I18nProvider";
import { SignOut, UserCircle } from "./icons";
import { toast } from "./toast";

type AccountMenuProps = {
  user: { name: string; email: string; initials: string };
  expanded?: boolean;
  onOpenProfile: () => Promise<void>;
  onLogout: () => Promise<void>;
};

export default function AccountMenu({ user, expanded, onOpenProfile, onLogout }: AccountMenuProps) {
  const t = useT();
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      toast.error(error instanceof Error && error.message || t.auth.errGeneric);
    } finally {
      setBusy(false);
    }
  }

  const item = "flex w-full items-center gap-2 rounded-sm px-2 py-2 text-start text-sm hover:bg-accent disabled:opacity-60";
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" aria-label={t.header.account} title={user.name}
          className={expanded ? "flex max-w-full items-center gap-2.5 rounded px-2.5 py-1.5 hover:bg-accent" : "rounded-full"}>
          {expanded && <span className="min-w-0 text-end">
            <span className="block max-w-[220px] truncate text-sm font-medium">{user.name}</span>
            <span className="block max-w-[220px] truncate text-xs text-muted-foreground">{user.email}</span>
          </span>}
          <span className={`flex shrink-0 select-none items-center justify-center bg-primary font-semibold text-primary-foreground ${expanded ? "h-9 w-9 text-xs" : "h-6 w-6 rounded-full text-[10px]"}`}>
            {user.initials}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={6} aria-label={t.header.account} className="z-[1450] w-56 p-1">
        <div className="mb-1 border-b border-border px-2 py-2">
          <div className="truncate text-sm font-medium">{user.name}</div>
          <div className="truncate text-xs text-muted-foreground">{user.email}</div>
        </div>
        <button type="button" className={item} disabled={busy} onClick={() => run(onOpenProfile)}>
          <UserCircle size={16} /> {t.profile.title}
        </button>
        <button type="button" className={item} disabled={busy} onClick={() => run(onLogout)}>
          <SignOut size={16} /> {t.header.logOut}
        </button>
      </PopoverContent>
    </Popover>
  );
}
