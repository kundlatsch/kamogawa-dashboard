import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import type { User } from "../api/types";
import AppShell, { type NavItem } from "./AppShell";

const student: User = {
  id: 1,
  username: "ana",
  display_name: "Ana",
  avatar_emoji: "🥊",
  avatar_url: null,
  fighter_class: null,
  secondary_fighter_class: null,
  focus_text: "",
  language: "",
  level: "",
  color: "#d62828",
  handedness: "UNSPECIFIED",
  limitations: "",
  weekly_classes: null,
  role: "STUDENT",
  gym: { id: 1, name: "Chacão Boxing Team", slug: "chacao-boxing-team", color: "#d62828", assessment_scale_min: 1, assessment_scale_max: 10 },
  is_active: true,
};

let user: User = student;
vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ user, logout: vi.fn() }) }));
vi.mock("./NotificationBell", () => ({ default: () => null }));

const nav: NavItem[] = [
  { to: "/", labelKey: "nav.today", icon: "🥊" },
  { to: "/ranking", labelKey: "nav.ranking", icon: "🏆" },
];

function renderShell() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/ranking"]}>
        <AppShell nav={nav} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("AppShell", () => {
  it("gives students a bottom tab bar with every section", () => {
    user = student;
    renderShell();
    const tabBar = screen.getByRole("navigation", { name: "Navegação principal" });
    expect(within(tabBar).getByRole("link", { name: /Hoje/ })).toHaveAttribute("href", "/");
    expect(within(tabBar).getByRole("link", { name: /Ranking/ })).toHaveAttribute("aria-current", "page");
  });

  it("keeps the coach header without the student tab bar", () => {
    user = { ...student, role: "COACH" };
    renderShell();
    expect(screen.queryByRole("navigation", { name: "Navegação principal" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sair" })).toBeInTheDocument();
  });

  it("puts every coach section in the phone menu", () => {
    user = { ...student, role: "COACH" };
    renderShell();
    fireEvent.click(screen.getByRole("button", { name: "Abrir menu" }));

    const panel = document.getElementById("phone-menu")!;
    const menu = within(panel).getByRole("navigation", { name: "Navegação principal" });
    expect(within(menu).getAllByRole("link").map((link) => link.textContent)).toEqual(["Hoje", "Ranking"]);
    expect(within(panel).getByRole("link", { name: "Configurações" })).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: "Meu perfil" })).toBeInTheDocument();
    expect(within(panel).getByRole("button", { name: "Sair" })).toBeInTheDocument();
  });

  it("closes the phone menu on a section link and on Escape", () => {
    user = { ...student, role: "COACH" };
    renderShell();
    fireEvent.click(screen.getByRole("button", { name: "Abrir menu" }));
    fireEvent.click(within(screen.getByRole("navigation", { name: "Navegação principal" })).getByRole("link", { name: "Hoje" }));
    expect(screen.queryByRole("navigation", { name: "Navegação principal" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Abrir menu" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("navigation", { name: "Navegação principal" })).not.toBeInTheDocument();
  });

  it("keeps the students' phone navigation in the bottom tab bar instead of a menu", () => {
    user = student;
    renderShell();
    expect(screen.queryByRole("button", { name: "Abrir menu" })).not.toBeInTheDocument();
  });
});
