import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { GuestBanner } from "./GuestBanner";

const { authState } = vi.hoisted(() => ({ authState: { isAnonymous: true } }));
vi.mock("../context/AuthContext", () => ({ useAuth: () => authState }));

describe("GuestBanner", () => {
  it("shows sync hint for guest sessions", () => {
    authState.isAnonymous = true;
    render(
      <MemoryRouter>
        <GuestBanner />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Guest session — data is saved on this device/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Sign in" })).toBeTruthy();
  });

  it("renders nothing for authenticated users", () => {
    authState.isAnonymous = false;
    const { container } = render(
      <MemoryRouter>
        <GuestBanner />
      </MemoryRouter>,
    );
    expect(container.firstChild).toBeNull();
  });
});
