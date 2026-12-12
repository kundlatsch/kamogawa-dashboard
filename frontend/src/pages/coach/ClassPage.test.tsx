import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { api } from "../../api/client";
import { todayISO } from "../../lib/dates";
import ClassPage from "./ClassPage";

const drill = (id: number, name: string) => ({ id, name, description: "", emoji: "🥊", color: "#c00" });
const assignments = [
  { id: 1, block: 2, is_broadcast: false, participants: [7, 8], order: 0, done: false, drill_detail: drill(1, "Jab drill") },
  { id: 2, block: 2, is_broadcast: true, participants: [], order: 1, done: false, drill_detail: drill(2, "Shadow boxing") },
  { id: 3, block: 1, is_broadcast: true, participants: [], order: 2, done: true, drill_detail: drill(3, "Hip circles") },
  // Cris isn't checked in: hidden until the coach asks to see it.
  { id: 4, block: 2, is_broadcast: false, participants: [9], order: 3, done: false, drill_detail: drill(4, "Bag work") },
];
const checkIns = [{ id: 1, session: 5, student: 7 }];
const blocks = [
  { id: 1, name: "Mobilidade", color: "#0a0", mode: "COLLECTIVE", start_offset_minutes: null },
  { id: 2, name: "Escola de boxe", color: "#00a", mode: "INDIVIDUAL", start_offset_minutes: null },
];
const students = [
  { id: 7, username: "ana.k", display_name: "Ana", color: "#f00", avatar_emoji: "🥊" },
  { id: 8, username: "bia", display_name: "Bia", color: "#0f0", avatar_emoji: "🥊" },
  { id: 9, username: "cris", display_name: "Cris", color: "#00f", avatar_emoji: "🥊" },
];

function renderPage() {
  const session = { id: 5, date: todayISO(), status: "PUBLISHED", kind: "REGULAR", start_time: "19:00:00", title: "", objective: "" };
  vi.spyOn(api, "post").mockResolvedValue({ data: {} });
  vi.spyOn(api, "get").mockImplementation(async (url: string) => {
    const data = { "/sessions/": [session], "/session-blocks/": blocks, "/students/": students, "/assignments/": assignments, "/checkins/": checkIns };
    return { data: data[url as keyof typeof data] ?? [] };
  });
  const patch = vi.spyOn(api, "patch").mockResolvedValue({ data: {} });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <ClassPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return patch;
}

describe("Coach ClassPage", () => {
  it("lists blocks in order and opens one, exercises for everyone first", async () => {
    renderPage();
    const headers = await screen.findAllByRole("button", { expanded: false });
    expect(headers.map((h) => h.textContent)).toEqual([expect.stringContaining("Mobilidade"), expect.stringContaining("Escola de boxe")]);
    expect(screen.queryByText("Jab drill")).toBeNull();
    fireEvent.click(headers[1]);
    expect(screen.getAllByText(/Shadow boxing|Jab drill/).map((n) => n.textContent)).toEqual(["Shadow boxing", "Jab drill"]);
    expect(screen.getByText("📣 Geral")).toBeTruthy();
    expect(screen.getByText("ana.k")).toBeTruthy();
    expect(screen.queryByText("Bag work")).toBeNull();
  });

  it("shows and hides the exercises of students who aren't in class", async () => {
    renderPage();
    const toggle = await screen.findByRole("button", { name: /1 exercício de alunos que não estão na aula/ });
    fireEvent.click(toggle);
    fireEvent.click(screen.getAllByRole("button", { expanded: false })[1]);
    expect(screen.getByText("Bag work")).toBeTruthy();
    fireEvent.click(toggle);
    expect(screen.queryByText("Bag work")).toBeNull();
  });

  it("ticks an exercise off", async () => {
    const patch = renderPage();
    fireEvent.click((await screen.findAllByRole("button", { expanded: false }))[1]);
    fireEvent.click(screen.getByRole("checkbox", { name: "Marcar Shadow boxing como concluído" }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith("/assignments/2/", { done: true }));
  });

  it("saves the order the coach drags the exercises into", async () => {
    renderPage();
    fireEvent.click((await screen.findAllByRole("button", { expanded: false }))[1]);
    // jsdom has no layout: give the list and each card a place on the screen to move over.
    const cards = screen.getAllByRole("checkbox").map((box) => box.closest("li")!);
    cards.forEach((card, index) => {
      card.getBoundingClientRect = () => new DOMRect(0, index * 100, 300, 90);
    });
    cards[0].parentElement!.getBoundingClientRect = () => new DOMRect(0, 0, 300, 200);
    const handle = screen.getByRole("button", { name: "Mudar a posição de Shadow boxing" });
    handle.focus();
    fireEvent.keyDown(handle, { code: "Space" });
    await screen.findByText("Shadow boxing na posição 1.");
    fireEvent.keyDown(handle, { code: "ArrowDown" });
    await screen.findByText("Shadow boxing na posição 2.");
    fireEvent.keyDown(handle, { code: "Space" });
    await waitFor(() => expect(api.post).toHaveBeenCalledWith("/assignments/class-order/", { session: 5, ids: [1, 2] }));
  });
});
