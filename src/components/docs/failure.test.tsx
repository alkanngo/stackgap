import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Failure } from "./failure";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Failure", () => {
  it("offers a retry and the log reference, not the error message", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const retry = vi.fn();
    const error = Object.assign(new Error("connection string here"), { digest: "abc123" });
    const { container } = render(<Failure error={error} retry={retry} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();
    expect(container.textContent).toContain("abc123");
    expect(container.textContent).not.toContain("connection string");
  });
});
