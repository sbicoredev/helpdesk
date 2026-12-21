import { beforeEach, describe, expect, it, vi } from "vitest";

const uploadCustomerAttachmentAction = vi.fn();
const attachFirstFilesAction = vi.fn();
vi.mock("./actions/portal-action", () => ({
  attachFirstFilesAction,
  uploadCustomerAttachmentAction,
}));

const { sendFirstFiles } = await import("./send-first-files");

const file = (name: string) => new File(["x"], name);

describe("sendFirstFiles", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    attachFirstFilesAction.mockResolvedValue({ data: undefined });
  });

  it("uploads each file with the token, one after the other, and attaches them", async () => {
    uploadCustomerAttachmentAction
      .mockResolvedValueOnce({ data: { id: "id-1" } })
      .mockResolvedValueOnce({ data: { id: "id-2" } });

    const failed = await sendFirstFiles("tok", [file("a.png"), file("b.pdf")]);

    expect(failed).toEqual([]);
    const forms = uploadCustomerAttachmentAction.mock.calls.map(
      ([form]) => form as FormData
    );
    expect(forms.map((form) => form.get("token"))).toEqual(["tok", "tok"]);
    expect(forms.map((form) => (form.get("file") as File).name)).toEqual([
      "a.png",
      "b.pdf",
    ]);
    expect(attachFirstFilesAction).toHaveBeenCalledExactlyOnceWith({
      token: "tok",
      attachmentIds: ["id-1", "id-2"],
    });
  });

  it("reports a refused file and still sends the rest", async () => {
    uploadCustomerAttachmentAction
      .mockResolvedValueOnce({
        serverError: "Attach a PNG, JPEG, WebP or PDF file.",
      })
      .mockResolvedValueOnce({ data: { id: "id-2" } });

    const failed = await sendFirstFiles("tok", [
      file("bad.txt"),
      file("ok.png"),
    ]);

    expect(failed).toEqual(["bad.txt"]);
    expect(attachFirstFilesAction).toHaveBeenCalledExactlyOnceWith({
      token: "tok",
      attachmentIds: ["id-2"],
    });
  });

  it("treats a request that throws as a failed file", async () => {
    uploadCustomerAttachmentAction.mockRejectedValue(new Error("offline"));

    const failed = await sendFirstFiles("tok", [file("a.png")]);

    expect(failed).toEqual(["a.png"]);
    expect(attachFirstFilesAction).not.toHaveBeenCalled();
  });

  it("reports every stored file when they cannot be attached", async () => {
    uploadCustomerAttachmentAction
      .mockResolvedValueOnce({ data: { id: "id-1" } })
      .mockResolvedValueOnce({ data: { id: "id-2" } });
    attachFirstFilesAction.mockResolvedValue({ serverError: "closed" });

    const failed = await sendFirstFiles("tok", [file("a.png"), file("b.png")]);

    expect(failed).toEqual(["a.png", "b.png"]);
  });

  it("reports them too when attaching throws", async () => {
    uploadCustomerAttachmentAction.mockResolvedValue({ data: { id: "id-1" } });
    attachFirstFilesAction.mockRejectedValue(new Error("offline"));

    expect(await sendFirstFiles("tok", [file("a.png")])).toEqual(["a.png"]);
  });
});
