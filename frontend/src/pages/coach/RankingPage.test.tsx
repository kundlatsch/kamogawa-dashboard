import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { api } from "../../api/client";
import type { LeaderboardEntry } from "../../api/types";
import RankingPage from "./RankingPage";

const row = { student: { id: 3, display_name: "Ana" }, fighter_class: null, attended: 2, absences: 4 } as LeaderboardEntry;

function renderPage() {
  vi.spyOn(api, "get").mockImplementation(async (url: string) => ({ data: url === "/leaderboard/" ? [row] : [] }));
  const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <RankingPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return post;
}

describe("RankingPage absences", () => {
  it("sets a student's absence count", async () => {
    const post = renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Editar faltas de Ana" }));
    fireEvent.change(screen.getByLabelText("Faltas de Ana"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/leaderboard/absences/", { student: 3, absences: 1 }));
  });

  it("zeroes one student", async () => {
    const post = renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Editar faltas de Ana" }));
    fireEvent.click(screen.getByRole("button", { name: /Zerar$/ }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/leaderboard/absences/", { student: 3, absences: 0 }));
  });

  it("resets everyone only after confirming", async () => {
    const post = renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Zerar faltas de todos/ }));
    expect(post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Sim, zerar" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/leaderboard/absences/reset/"));
  });
});
