import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "~/components/ui/field";
import { Input } from "~/components/ui/input";

import { publicPageUrl } from "../public-page-url";
import type { Membership } from "../types";
import { DeleteWorkspaceDialog } from "./delete-workspace-dialog";

export const WorkspaceSettings = ({
  membership,
}: {
  membership: Membership;
}) => (
  <div className="space-y-4">
    <Card>
      <CardHeader>
        <CardTitle>Workspace</CardTitle>
        <CardDescription>
          Your company as your customers see it.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="workspace-name">Company name</FieldLabel>
            <Input
              id="workspace-name"
              readOnly
              value={membership.organizationName}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="workspace-url">Public page</FieldLabel>
            <Input
              id="workspace-url"
              readOnly
              value={publicPageUrl(membership.organizationSlug)}
            />
            <FieldDescription>
              Your customers send their requests to this address.
            </FieldDescription>
          </Field>
        </FieldGroup>
      </CardContent>
    </Card>

    {membership.role === "owner" ? (
      <Card className="border border-destructive">
        <CardHeader>
          <CardTitle>Delete workspace</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="mb-4 text-sm">
            Deleting the workspace is non-reversible. It also has to happen
            before you can delete your account.
          </p>
          <DeleteWorkspaceDialog
            organizationName={membership.organizationName}
          />
        </CardContent>
      </Card>
    ) : null}
  </div>
);
