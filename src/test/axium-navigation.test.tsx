import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgencyNavigation } from "@/components/bizos/bizos-app";

afterEach(cleanup);
const props = () => ({
  live: true, owner: true, ready: true, multiple: true, inPortfolio: false,
  view: "bridge" as const, organisation: "Organisation de recette", consoleHref: "/os/console",
  onView: vi.fn(), onPortfolio: vi.fn(), onDecision: vi.fn(), onMission: vi.fn(), onProject: vi.fn(),
});

describe("AXIUM agency navigation", () => {
  it("uses the existing authenticated marketing, sales and data routes", () => {
    render(<AgencyNavigation {...props()} />);
    expect(screen.getByRole("link", { name: "Marketing" })).toHaveAttribute("href", "/app");
    expect(screen.getByRole("link", { name: "CRM / ventes" })).toHaveAttribute("href", "/sales");
    expect(screen.getByRole("link", { name: "Données" })).toHaveAttribute("href", "/data");
  });
  it("allows the owner to issue decisions and open Studio and Core", () => {
    const p = props();
    render(<AgencyNavigation {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "Acter une décision" }));
    fireEvent.click(screen.getByRole("button", { name: "Construction" }));
    fireEvent.click(screen.getByRole("button", { name: "Agents IA" }));
    expect(p.onDecision).toHaveBeenCalledOnce();
    expect(p.onView.mock.calls).toEqual([["loukas"], ["agents"]]);
  });
  it("does not grant owner controls to a collaborator", () => {
    render(<AgencyNavigation {...props()} owner={false} />);
    expect(screen.queryByRole("button", { name: "Acter une décision" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Agents IA" })).toBeDisabled();
    expect(screen.queryByRole("link", { name: "Administration" })).not.toBeInTheDocument();
  });
  it("labels the demo and does not send its visitors to live marketing", () => {
    render(<AgencyNavigation {...props()} live={false} />);
    expect(screen.getByText(/Démonstration : aucune donnée de production/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Marketing" })).not.toBeInTheDocument();
  });
});
