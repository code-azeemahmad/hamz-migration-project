// HM-031: honeypot and form-start signals for public forms.
import { act, render, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HoneypotField, useBotTrap } from "@/components/public/bot-trap";

describe("HoneypotField", () => {
  it("is hidden from assistive tech and unreachable by keyboard", () => {
    const { container } = render(<HoneypotField id="hp" value="" onChange={() => {}} />);
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.getAttribute("aria-hidden")).toBe("true");
    const input = container.querySelector("input#hp") as HTMLInputElement;
    expect(input.tabIndex).toBe(-1);
    expect(input.autocomplete).toBe("off");
    expect(container.querySelector('label[for="hp"]')).not.toBeNull();
  });
});

describe("useBotTrap", () => {
  it("reports the form start time and omits an empty honeypot", () => {
    const before = Date.now();
    const { result } = renderHook(() => useBotTrap());
    const payload = result.current.payload();
    expect(payload.website).toBeUndefined();
    expect(payload.form_started_at).toBeGreaterThanOrEqual(before);
  });

  it("includes a filled honeypot", () => {
    const { result } = renderHook(() => useBotTrap());
    act(() => result.current.setWebsite("http://spam.example"));
    expect(result.current.payload().website).toBe("http://spam.example");
  });
});
