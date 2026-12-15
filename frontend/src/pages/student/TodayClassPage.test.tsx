import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { api } from "../../api/client";
import type { MyRoutine } from "../../api/types";
import TodayClassPage from "./TodayClassPage";

const block = { id: 2, name: "Escola de boxe", color: "#00a", mode: "INDIVIDUAL", start_offset_minutes: null, order: 1 };
const item = (id: number, name: string) => ({
  id,
  block,
  drill: { id, name, description: "", emoji: "🥊", color: "#c00" },
  is_broadcast: false,
  order: id,
  notes: "",
  partners: [],
  done: false,
  class_order: null,
  coach_done: false,
});
const checkin = { deadline: "2099-01-01T12:00:00Z", deadline_minutes: 120, open: true, late_open: false, cancel_open: true, mine: null };
const session = { id: 5, date: "2026-12-10", kind: "REGULAR", start_time: "19:00:00", title: "", notes: "", objective: "", checkin, routine: [item(1, "Jab"), item(2, "Direto")] };

/** Renders the page over a fake server that remembers ticks, like the real one. */
function renderPage(routine: object) {
  let data = routine as MyRoutine;
  const get = vi.spyOn(api, "get").mockImplementation(async () => ({ data }));
  const patch = vi.spyOn(api, "patch").mockImplementation(async (url: string, body) => {
    const id = Number(url.split("/").at(-2));
    data = {
      ...data,
      sessions: data.sessions.map((s) => ({
        ...s,
        routine: s.routine.map((i) => (i.id === id ? { ...i, ...(body as object) } : i)),
      })),
    };
    return { data: {} };
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <TodayClassPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { get, patch };
}

const names = () => screen.getAllByRole("checkbox").map((box) => box.getAttribute("aria-label"));

describe("Student TodayClassPage", () => {
  it("ticks an exercise in the student's own tracking and moves it to the bottom", async () => {
    const { get, patch } = renderPage({ date: "2026-12-10", sessions: [session] });
    fireEvent.click(await screen.findByRole("checkbox", { name: "Marcar Jab como concluído" }));
    await waitFor(() => expect(names()).toEqual(["Marcar Direto como concluído", "Marcar Jab como concluído"]));
    expect(screen.getByRole("checkbox", { name: "Marcar Jab como concluído" })).toBeChecked();
    expect(screen.getByText("Feito")).toBeInTheDocument();
    expect(patch).toHaveBeenCalledWith("/me/sessions/5/exercises/1/", { done: true });
    expect(get.mock.calls.every(([url]) => url === "/me/routine/")).toBe(true); // never the coach's data
  });

  it("shows what the coach ticked off as done, without letting the student untick it", async () => {
    const coachDone = { ...session, routine: [{ ...item(1, "Jab"), coach_done: true }, item(2, "Direto")] };
    renderPage({ date: "2026-12-10", sessions: [coachDone] });
    const jab = await screen.findByRole("checkbox", { name: "Marcar Jab como concluído" });
    expect(jab).toBeChecked();
    expect(jab).toBeDisabled();
    expect(screen.queryByText("Feito")).toBeNull(); // only the gold check, no label
    expect(names()).toEqual(["Marcar Direto como concluído", "Marcar Jab como concluído"]);
  });

  it("says when there is no class or it isn't published yet", async () => {
    renderPage({ date: "2026-12-10", sessions: [], drafts: [{ id: 9 }] });
    expect(await screen.findByText("O treinador ainda não publicou a aula de hoje.")).toBeInTheDocument();
  });
});
