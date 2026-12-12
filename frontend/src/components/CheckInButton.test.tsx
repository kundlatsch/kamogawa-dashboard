import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { api } from "../api/client";
import type { CheckInState } from "../api/types";
import CheckInButton from "./CheckInButton";

const noPain = { id: 1, has_pain: false, pain_location: "", pain_level: null, notes: "", created_at: "" };
const inTwoHours = new Date(Date.now() + 2 * 3600_000).toISOString();

function renderButton(state: CheckInState) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CheckInButton sessionId={7} state={state} />
    </QueryClientProvider>,
  );
}

describe("CheckInButton", () => {
  it("sends a pain report when checking in", async () => {
    const put = vi.spyOn(api, "put").mockResolvedValue({ data: {} });
    renderButton({ deadline: inTwoHours, deadline_minutes: 120, open: true, late_open: false, mine: null });
    fireEvent.click(screen.getByRole("button", { name: /Confirmar presença/ }));
    fireEvent.click(screen.getByRole("radio", { name: /Estou com dor/ }));
    fireEvent.change(screen.getByLabelText("Onde?"), { target: { value: " Ombro " } });
    fireEvent.change(screen.getByRole("slider"), { target: { value: "6" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith("/me/checkins/7/", {
        has_pain: true,
        pain_location: "Ombro",
        pain_level: 6,
        notes: "",
      }),
    );
  });

  it("shows the confirmation and no actions once check-in is closed", () => {
    renderButton({
      deadline: inTwoHours,
      deadline_minutes: 120,
      open: false,
      late_open: false,
      mine: { ...noPain, late: false },
    });
    expect(screen.getByText(/Presença confirmada/)).toBeInTheDocument();
    expect(screen.getByText(/Check-in encerrado/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("lets a student check in late after the deadline, with a warning", async () => {
    const put = vi.spyOn(api, "put").mockResolvedValue({ data: {} });
    renderButton({ deadline: inTwoHours, deadline_minutes: 120, open: false, late_open: true, mine: null });
    expect(screen.getByText(/no mínimo 2 horas antes/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Confirmar presença atrasado/ }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(put).toHaveBeenCalledWith("/me/checkins/7/", expect.anything()));
  });

  it("tells the student their check-in was late", () => {
    renderButton({ deadline: inTwoHours, deadline_minutes: 90, open: false, late_open: true, mine: { ...noPain, late: true } });
    expect(screen.getByRole("status")).toHaveTextContent("Você fez o check-in atrasado. Da próxima vez, faça no mínimo 90 minutos antes do treino.");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
