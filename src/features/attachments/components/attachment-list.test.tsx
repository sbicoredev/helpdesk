import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AttachmentList } from "./attachment-list";

const INVOICE_NAME = /invoice\.pdf/u;
const SHOT_NAME = /shot\.png/u;

describe("AttachmentList", () => {
  it("shows nothing for a message without files", () => {
    const { container } = render(<AttachmentList attachments={[]} />);

    expect(container).toBeEmptyDOMElement();
  });

  it("links each file to its download with its name and size", () => {
    render(
      <AttachmentList
        attachments={[
          {
            id: "a8000000-0000-4000-8000-000000000001",
            fileName: "invoice.pdf",
            mimeType: "application/pdf",
            sizeBytes: 2048,
          },
          {
            id: "a8000000-0000-4000-8000-000000000002",
            fileName: "shot.png",
            mimeType: "image/png",
            sizeBytes: 100,
          },
        ]}
      />
    );

    expect(screen.getByRole("link", { name: INVOICE_NAME })).toHaveAttribute(
      "href",
      "/api/attachments/a8000000-0000-4000-8000-000000000001"
    );
    expect(screen.getByText("2 KB")).toBeVisible();
    expect(screen.getByRole("link", { name: SHOT_NAME })).toBeVisible();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("carries the ticket link's token on a customer's download links", () => {
    render(
      <AttachmentList
        attachments={[
          {
            id: "a8000000-0000-4000-8000-000000000001",
            fileName: "invoice.pdf",
            mimeType: "application/pdf",
            sizeBytes: 100,
          },
        ]}
        token="abc-DEF_123"
      />
    );

    expect(screen.getByRole("link", { name: INVOICE_NAME })).toHaveAttribute(
      "href",
      "/api/attachments/a8000000-0000-4000-8000-000000000001?token=abc-DEF_123"
    );
  });
});
