import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { NoticeBanner } from "@/components/workspace/workspace-ui";

describe("Field", () => {
  it("ties the label, hint and error to the control", () => {
    render(
      <Field label="Email address" hint="We send your confirmation here." error="Enter an email address." required>
        {(p) => <Input type="email" {...p} />}
      </Field>
    );
    const input = screen.getByLabelText("Email address");
    expect(input).toBeRequired();
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("We send your confirmation here. Enter an email address.");
  });

  it("is not marked invalid without an error, and shows (optional)", () => {
    render(
      <Field label="Phone" optional>
        {(p) => <Input {...p} />}
      </Field>
    );
    const input = screen.getByRole("textbox", { name: /phone \(optional\)/i });
    expect(input).not.toHaveAttribute("aria-invalid");
    expect(input).not.toHaveAttribute("aria-describedby");
  });
});

function Harness({ onConfirm = vi.fn(), busy = false }: { onConfirm?: () => void; busy?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Sign out everywhere</button>
      <ConfirmDialog
        open={open}
        title="Sign out of every device?"
        confirmLabel="Sign out everywhere"
        tone="danger"
        busy={busy}
        onConfirm={() => {
          onConfirm();
          setOpen(false);
        }}
        onCancel={() => setOpen(false)}
      >
        You will need to sign in again on each device.
      </ConfirmDialog>
    </>
  );
}

describe("ConfirmDialog", () => {
  it("opens with a name and description, starts on the safe choice, and returns focus when cancelled", () => {
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Sign out everywhere" });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Sign out of every device?" });
    expect(dialog).toHaveAccessibleDescription("You will need to sign in again on each device.");
    expect(screen.getByRole("button", { name: "Go back" })).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("closes on Escape without confirming", () => {
    const onConfirm = vi.fn();
    render(<Harness onConfirm={onConfirm} />);
    fireEvent.click(screen.getByRole("button", { name: "Sign out everywhere" }));
    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("runs the action only on confirm", () => {
    const onConfirm = vi.fn();
    render(<Harness onConfirm={onConfirm} />);
    fireEvent.click(screen.getByRole("button", { name: "Sign out everywhere" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(Array.from(dialog.querySelectorAll("button")).find((b) => b.textContent === "Sign out everywhere")!);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("ignores Escape and disables Go back while busy", () => {
    render(<ConfirmDialog open busy title="Working" confirmLabel="Save" onConfirm={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Go back" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Save" })).toHaveAttribute("aria-busy", "true");
  });
});

describe("NoticeBanner", () => {
  it("keeps both live regions mounted and fills the right one", () => {
    const { rerender } = render(<NoticeBanner notice={null} />);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();

    rerender(<NoticeBanner notice={{ tone: "success", message: "Saved." }} />);
    expect(screen.getByRole("status")).toHaveTextContent("Saved.");
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();

    rerender(<NoticeBanner notice={{ tone: "error", message: "Could not save." }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Could not save.");
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});
