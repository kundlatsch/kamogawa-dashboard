import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { AxiosError, AxiosHeaders } from "axios";

import { api } from "../api/client";
import type { CheckInState } from "../api/types";
import CheckInButton from "./CheckInButton";

const noPain = { id: 1, has_pain: false, pain_location: "", pain_level: null, notes: "", added_by_coach: false, created_at: "" };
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
    renderButton({ deadline: inTwoHours, deadline_minutes: 120, open: true, late_open: false, cancel_open: true, mine: null });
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
      cancel_open: false,
      mine: { ...noPain, late: false },
    });
    expect(screen.getByText(/Presença confirmada/)).toBeInTheDocument();
    expect(screen.getByText(/Check-in encerrado/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("lets a student check in late after the deadline, with a warning", async () => {
    const put = vi.spyOn(api, "put").mockResolvedValue({ data: {} });
    renderButton({ deadline: inTwoHours, deadline_minutes: 120, open: false, late_open: true, cancel_open: true, mine: null });
    expect(screen.getByText(/no mínimo 2 horas antes/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Confirmar presença atrasado/ }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(put).toHaveBeenCalledWith("/me/checkins/7/", expect.anything()));
  });

  it("tells the student their check-in was late", () => {
    renderButton({ deadline: inTwoHours, deadline_minutes: 90, open: false, late_open: true, cancel_open: true, mine: { ...noPain, late: true } });
    expect(screen.getByRole("status")).toHaveTextContent("Você fez o check-in atrasado. Da próxima vez, faça no mínimo 90 minutos antes do treino.");
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Cancelar presença"]);
  });

  it("shows when the coach checked the student in, leaving only cancel after the deadline", () => {
    renderButton({ deadline: inTwoHours, deadline_minutes: 120, open: false, late_open: true, cancel_open: true, mine: { ...noPain, added_by_coach: true, late: false } });
    expect(screen.getByText(/Presença confirmada/)).toHaveTextContent("pelo treinador");
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Cancelar presença"]);
  });

  it("cancels a check-in after the student confirms, warning that the coach is notified", async () => {
    const remove = vi.spyOn(api, "delete").mockResolvedValue({ data: {} });
    renderButton({ deadline: inTwoHours, deadline_minutes: 120, open: false, late_open: true, cancel_open: true, mine: { ...noPain, late: false } });
    fireEvent.click(screen.getByRole("button", { name: "Cancelar presença" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("O treinador vai receber um aviso.");
    expect(screen.getByRole("dialog")).toHaveTextContent("fica marcado como atrasado");
    fireEvent.click(screen.getByRole("button", { name: "Manter presença" }));
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar presença" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Cancelar presença" })[1]);
    await waitFor(() => expect(remove).toHaveBeenCalledWith("/me/checkins/7/"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("closes the form and says so when the student turns out to be checked in already", async () => {
    const conflict = new AxiosError("Conflict", "409", undefined, undefined, {
      status: 409,
      statusText: "Conflict",
      data: { code: "already_checked_in" },
      headers: {},
      config: { headers: new AxiosHeaders() },
    });
    vi.spyOn(api, "put").mockRejectedValue(conflict);
    renderButton({ deadline: inTwoHours, deadline_minutes: 120, open: false, late_open: true, cancel_open: true, mine: null });
    fireEvent.click(screen.getByRole("button", { name: /Confirmar presença atrasado/ }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByText(/Não foi possível salvar/)).not.toBeInTheDocument();
  });

  it("says check-in is closed when the server says so", async () => {
    const closed = new AxiosError("Bad Request", "400", undefined, undefined, {
      status: 400,
      statusText: "Bad Request",
      data: { detail: "Check-in for this class is closed.", code: "closed" },
      headers: {},
      config: { headers: new AxiosHeaders() },
    });
    vi.spyOn(api, "put").mockRejectedValue(closed);
    renderButton({ deadline: inTwoHours, deadline_minutes: 120, open: true, late_open: false, cancel_open: true, mine: null });
    fireEvent.click(screen.getByRole("button", { name: /Confirmar presença/ }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByText("O check-in deste treino está encerrado.")).toBeInTheDocument();
  });
});
