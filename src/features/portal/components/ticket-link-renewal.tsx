"use client";

import { AlertTriangleIcon, MailCheckIcon } from "lucide-react";
import { useState } from "react";

import { ButtonSpinner } from "~/components/button-spinner";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";

import { useRenewTicketLink } from "../hooks/use-renew-ticket-link";

/**
 * Shown instead of a ticket when its link has expired or was revoked. The new
 * link can only go to the address the ticket has, so the page asks for
 * nothing and says nothing about the ticket but the company's name.
 */
export const TicketLinkRenewal = ({
  company,
  token,
}: {
  company: string;
  token: string;
}) => {
  const { mutateAsync, isPending } = useRenewTicketLink();
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const requestLink = async () => {
    setError(undefined);
    const { serverError } = await mutateAsync({ token });
    if (serverError) {
      setError(serverError);
    } else {
      setSent(true);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h1 className="text-2xl font-medium wrap-break-word whitespace-normal lg:text-2xl">
            This link no longer works
          </h1>
        </CardTitle>
        <CardDescription>
          The link to your request to {company} has expired or was taken back.
          We can send a new one to the email address on the request.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {error ? (
          <Alert className="border border-red-500/20 bg-red-500/10">
            <AlertTriangleIcon />
            <AlertTitle>Request Error</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        {sent ? (
          <Alert>
            <MailCheckIcon />
            <AlertTitle>Check your email</AlertTitle>
            <AlertDescription>
              If this request exists, a new link was sent to the address on it.
              It can take a few minutes.
            </AlertDescription>
          </Alert>
        ) : (
          <ButtonSpinner
            className="w-fit"
            onClick={requestLink}
            spin={isPending}
            type="button"
          >
            {isPending ? "Sending…" : "Email me a new link"}
          </ButtonSpinner>
        )}
      </CardContent>
    </Card>
  );
};
