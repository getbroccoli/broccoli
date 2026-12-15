import { useFragment } from "@apollo/client/react";
import { CaretUp, Key, SignOut, User } from "@phosphor-icons/react";
import { Link, useRouteContext } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Avatar } from "@getbroccoli/web-sdk/people";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Skeleton,
} from "@getbroccoli/web-sdk/ui";

import { ProfileMenu_EmployeeFragmentDoc } from "@/__generated__/graphql";
import { PasswordDialog, passwordMenuItem, signOut } from "@/features/auth";
import { t } from "@/i18n";
import { useReloadOnIdentityChange } from "@/lib/useIdentityChange";
import { useSessionChange } from "@/lib/useSessionChange";

import { useMenuFinalFocus } from "./useMenuFinalFocus";

/** Tells this browser's other tabs of a sign-out, as their pages read the session from the cache. */
const SIGN_OUT_CHANNEL = "broccoli-sign-out";

/** The signed-in user's button and menu at the bottom of the left menu: their profile and signing out. */
export function ProfileMenu() {
  const { me, demoExpiresAt, mode, setupStep } = useRouteContext({ from: "__root__" });
  if (!me) throw new Error("The profile menu shows only to a signed-in user");
  const { onOpenChange, finalFocus } = useMenuFinalFocus();
  const [signOutFailed, setSignOutFailed] = useState(false);
  const [passwordDialog, setPasswordDialog] = useState<{ userId: string } | null>(null);
  const suppressMenuFinalFocus = useRef(false);
  // The gate then sends the signed-out user to the login page.
  const [signOutAndReload, signingOut] = useSessionChange(async () => {
    setSignOutFailed(false);
    const signedOut = await signOut();
    setSignOutFailed(!signedOut);
    if (signedOut) {
      const channel = new BroadcastChannel(SIGN_OUT_CHANNEL);
      channel.postMessage("signed out");
      channel.close();
    }
    return signedOut;
  });
  useReloadOnIdentityChange(SIGN_OUT_CHANNEL);
  // From the cache, so edits to your own panel show here at once.
  const employee = useFragment({ fragment: ProfileMenu_EmployeeFragmentDoc, from: me.employee });
  // A user without a person record, such as the owner, goes by their email. One whose record is
  // still being read shows a placeholder, so the menu never shows an id or another value instead.
  const person =
    employee.complete && employee.data
      ? employee.data
      : me.employee
        ? null
        : { firstName: me.email, lastName: "", jobTitle: null, avatarUrl: null };
  const name = person ? `${person.firstName} ${person.lastName}`.trim() : "";
  const avatar = person ? (
    <Avatar url={person.avatarUrl} firstName={person.firstName} lastName={person.lastName} />
  ) : (
    <Skeleton className="size-8 shrink-0 rounded-full" />
  );
  const passwordAction = passwordMenuItem({
    mode,
    setupStep,
    actingAs: me.actingAs !== null,
    demoExpiresAt,
    hasPassword: me.hasPassword,
  });
  const passwordDialogOpen = passwordDialog?.userId === me.id && passwordAction !== null;
  if (passwordDialog !== null && !passwordDialogOpen) {
    setPasswordDialog(null);
  }

  return (
    <div className="shrink-0 md:mt-auto">
      {signOutFailed && (
        <p role="alert" className="px-2 text-sm text-destructive">
          {t("auth.signOutFailed")}
        </p>
      )}
      <DropdownMenu
        onOpenChange={(open) => {
          if (open) suppressMenuFinalFocus.current = false;
          onOpenChange(open);
        }}
      >
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              className="group/profile flex w-full items-center gap-2 rounded-md px-1 py-2 text-left transition-colors hover:bg-foreground/5 aria-expanded:bg-foreground/5"
            >
              {avatar}
              {/* Narrow screens show the avatar only. */}
              <span className="flex min-w-0 flex-1 flex-col max-md:sr-only">
                {person ? (
                  <span className="truncate text-xs font-medium">{name}</span>
                ) : (
                  <Skeleton className="h-3 w-24" />
                )}
                {person?.jobTitle && (
                  <span className="truncate text-[11px] text-muted-foreground">
                    {person.jobTitle}
                  </span>
                )}
              </span>
              <CaretUp
                size={11}
                weight="bold"
                className="text-muted-foreground transition-transform group-aria-expanded/profile:rotate-180 max-md:hidden"
              />
            </button>
          }
        />
        <DropdownMenuContent
          align="start"
          side="top"
          sideOffset={8}
          className="w-60"
          finalFocus={() => !suppressMenuFinalFocus.current && finalFocus()}
        >
          <DropdownMenuGroup>
            <DropdownMenuLabel className="flex items-center gap-2 px-2 py-2">
              {avatar}
              <span className="flex min-w-0 flex-1 flex-col">
                {person ? (
                  <span className="truncate text-[13px] font-semibold text-foreground">{name}</span>
                ) : (
                  <Skeleton className="h-3 w-24" />
                )}
                {/* The sign-in email is the signed-in user's, not the person acted as. */}
                {me.employee && !me.actingAs && (
                  <span className="truncate text-[11px] text-muted-foreground">{me.email}</span>
                )}
              </span>
            </DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem render={<Link to="/me" />}>
            <User size={14} />
            {t("nav.myProfile")}
          </DropdownMenuItem>
          {passwordAction && (
            <DropdownMenuItem
              onClick={() => {
                suppressMenuFinalFocus.current = true;
                setPasswordDialog({ userId: me.id });
              }}
            >
              <Key size={14} />
              {t("auth.password.menu")}
            </DropdownMenuItem>
          )}
          {/* The demo's provisional owner has no password, so signing out would lock them out. */}
          {!demoExpiresAt && (
            <DropdownMenuItem disabled={signingOut} onClick={() => signOutAndReload()}>
              <SignOut size={14} />
              {t("auth.signOut")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {passwordDialogOpen && passwordAction && (
        <PasswordDialog
          key={`${me.id}:${passwordAction}`}
          mode={passwordAction}
          email={me.email}
          onClose={() => setPasswordDialog(null)}
        />
      )}
    </div>
  );
}
