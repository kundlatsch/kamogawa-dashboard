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
];
const blocks = [
  { id: 1, name: "Mobilidade", color: "#0a0", mode: "COLLECTIVE", start_offset_minutes: null },
  { id: 2, name: "Escola de boxe", color: "#00a", mode: "INDIVIDUAL", start_offset_minutes: null },
];
const students = [
  { id: 7, display_name: "Ana", color: "#f00", avatar_emoji: "🥊" },
  { id: 8, display_name: "Bia", color: "#0f0", avatar_emoji: "🥊" },
];

function renderPage() {
  const session = { id: 5, date: todayISO(), status: "PUBLISHED", kind: "REGULAR", start_time: "19:00:00", title: "", objective: "" };
  vi.spyOn(api, "post").mockResolvedValue({ data: {} });
  vi.spyOn(api, "get").mockImplementation(async (url: string) => {
    const data = { "/sessions/": [session], "/session-blocks/": blocks, "/students/": students, "/assignments/": assignments };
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
  it("lists blocks in order and opens one into general and partner exercises", async () => {
    renderPage();
    const headers = await screen.findAllByRole("button", { expanded: false });
    expect(headers.map((h) => h.textContent)).toEqual([expect.stringContaining("Mobilidade"), expect.stringContaining("Escola de boxe")]);
    expect(screen.queryByText("Jab drill")).toBeNull();
    fireEvent.click(headers[1]);
    const names = screen.getAllByText(/Shadow boxing|Jab drill|Geral|Combinados entre alunos/).map((n) => n.textContent);
    expect(names).toEqual(["📣 Geral", "Shadow boxing", "🤝 Combinados entre alunos", "Jab drill"]);
    expect(screen.getByText("Ana")).toBeTruthy();
  });

  it("ticks an exercise off", async () => {
    const patch = renderPage();
    fireEvent.click((await screen.findAllByRole("button", { expanded: false }))[1]);
    fireEvent.click(screen.getByRole("checkbox", { name: "Marcar Shadow boxing como concluído" }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith("/assignments/2/", { done: true }));
  });
});
