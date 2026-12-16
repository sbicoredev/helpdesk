"use client";

import { EllipsisIcon, ShieldIcon, UserMinusIcon } from "lucide-react";
import { useState } from "react";

import { ButtonSpinner } from "~/components/button-spinner";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "~/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { toast } from "~/components/ui/toast";

import { useChangeMemberRole } from "../hooks/use-change-member-role";
import { useRemoveMember } from "../hooks/use-remove-member";
import type { InvitableRole } from "../types";

export const MemberActions = ({
  userId,
  name,
  role,
  canChangeRole,
}: {
  userId: string;
  name: string;
  role: InvitableRole;
  canChangeRole: boolean;
}) => {
  const changeRole = useChangeMemberRole();
  const remove = useRemoveMember();
  const [confirming, setConfirming] = useState(false);
  const otherRole = role === "admin" ? "agent" : "admin";

  const switchRole = async () => {
    const { serverError } = await changeRole.mutateAsync({
      userId,
      role: otherRole,
    });
    toast.add(
      serverError
        ? { type: "error", description: serverError }
        : { type: "success", description: `${name} is now an ${otherRole}.` }
    );
  };

  const confirmRemoval = async () => {
    const { serverError } = await remove.mutateAsync({ userId });
    setConfirming(false);
    toast.add(
      serverError
        ? { type: "error", description: serverError }
        : { type: "success", description: `${name} was removed.` }
    );
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              aria-label={`Actions for ${name}`}
              disabled={changeRole.isPending || remove.isPending}
              size="icon-sm"
              variant="ghost"
            />
          }
        >
          <EllipsisIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-52">
          {canChangeRole ? (
            <DropdownMenuItem onClick={switchRole}>
              <ShieldIcon />
              Make {otherRole}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            onClick={() => setConfirming(true)}
            variant="destructive"
          >
            <UserMinusIcon />
            Remove from workspace
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog onOpenChange={setConfirming} open={confirming}>
        <DialogContent>
          <DialogTitle>Remove {name}?</DialogTitle>
          <DialogDescription>
            They lose access to this workspace. Their account is kept, and you
            can invite them again.
          </DialogDescription>
          <DialogFooter className="gap-2">
            <DialogClose render={<Button variant="secondary" />}>
              Cancel
            </DialogClose>
            <ButtonSpinner
              onClick={confirmRemoval}
              spin={remove.isPending}
              type="button"
              variant="destructive"
            >
              {remove.isPending ? "Removing..." : "Remove member"}
            </ButtonSpinner>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
