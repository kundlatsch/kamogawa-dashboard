import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { api } from "../../../api/client";
import type { Drill, SessionBlock, TrainingSession, User } from "../../../api/types";
import AddDrillSheet from "./AddDrillSheet";

const session = { id: 7, date: "2026-12-01" } as TrainingSession;
const blocks = [{ id: 4, name: "Aquecimento" }, { id: 5, name: "Combate" }] as SessionBlock[];
const students = [
  { id: 1, username: "Ana", display_name: "Ana", avatar_emoji: "🥊", avatar_url: null, color: "#d62828" },
  { id: 2, username: "Bia", display_name: "Bia", avatar_emoji: "🔥", avatar_url: null, color: "#2a9d8f" },
] as User[];
const drills = [
  {
    id: 10,
    name: "Sombra",
    emoji: "🥊",
    color: "#d62828",
    category: null,
    default_rounds: 3,
    default_duration_minutes: null,
  },
] as Drill[];

function renderSheet(targets: number[]) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <AddDrillSheet
        session={session}
        blocks={blocks}
        activeBlock={4}
        students={students}
        drills={drills}
        categories={[]}
        targets={{ isBroadcast: targets.length === 0, students: targets }}
        onClose={() => {}}
      />
    </QueryClientProvider>,
  );
}

describe("AddDrillSheet", () => {
  it("puts a library exercise in the student's column", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} });
    renderSheet([1]);

    fireEvent.click(await screen.findByRole("button", { name: /Sombra/ }));

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("/assignments/", {
        session: 7,
        is_broadcast: false,
        participants: [1],
        block: 4,
        drill: 10,
      }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent("Sombra adicionado à aula.");
  });

  it("links another student in class into the same exercise", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} });
    renderSheet([1]);

    fireEvent.click(screen.getByRole("button", { name: /Bia/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Sombra/ }));

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("/assignments/", expect.objectContaining({ participants: [1, 2] })),
    );
  });

  it("creates a new exercise and places it in the class in one request", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} });
    renderSheet([]);

    fireEvent.click(screen.getByRole("tab", { name: "Novo exercício" }));
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Escada de pés" } });
    fireEvent.change(screen.getByLabelText("Descrição"), { target: { value: "  Pés em escada  " } });
    fireEvent.change(screen.getByLabelText("Rounds"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar e adicionar" }));

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("/assignments/with-drill/", {
        session: 7,
        is_broadcast: true,
        participants: [],
        block: 4,
        drill: {
          name: "Escada de pés",
          description: "Pés em escada",
          emoji: "🥊",
          color: "#d62828",
          category: null,
          default_rounds: 3,
          default_duration_minutes: null,
        },
        rounds: 3,
        duration_minutes: null,
      }),
    );
  });

  it("does not add anything until a student is picked", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} });
    renderSheet([1]);

    fireEvent.click(screen.getByRole("button", { name: /Ana/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Sombra/ }));

    expect(post).not.toHaveBeenCalled();
  });
});
