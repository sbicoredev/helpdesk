"use client";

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
import { toast } from "~/components/ui/toast";

import { useRevokeTicketLinks } from "../hooks/use-revoke-ticket-links";

export const RevokeTicketLinksButton = ({ ticketId }: { ticketId: string }) => {
  const { mutateAsync, isPending } = useRevokeTicketLinks();
  const [confirming, setConfirming] = useState(false);

  const revoke = async () => {
    const { serverError } = await mutateAsync({ ticketId });
    setConfirming(false);
    toast.add(
      serverError
        ? { type: "error", description: serverError }
        : { type: "success", description: "Customer links revoked." }
    );
  };

  const openDialog = () => setConfirming(true);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <p className="text-muted-foreground">
          Anyone with a link to this ticket can read it and reply.
        </p>
        <Button onClick={openDialog} size="sm" type="button" variant="outline">
          Revoke customer links
        </Button>
      </div>

      <Dialog onOpenChange={setConfirming} open={confirming}>
        <DialogContent>
          <DialogTitle>Revoke the customer&apos;s links?</DialogTitle>
          <DialogDescription>
            Every link to this ticket stops working at once. The customer can
            ask for a new one on the page, and it is sent to the address on the
            ticket.
          </DialogDescription>
          <DialogFooter className="gap-2">
            <DialogClose render={<Button variant="secondary" />}>
              Cancel
            </DialogClose>
            <ButtonSpinner
              onClick={revoke}
              spin={isPending}
              type="button"
              variant="destructive"
            >
              {isPending ? "Revoking..." : "Revoke links"}
            </ButtonSpinner>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
