import { fireEvent, render, screen } from "@testing-library/react";

import type { Assignment, Drill, User } from "../../../api/types";
import MobileBoard from "./MobileBoard";

const ana = { id: 1, username: "Ana", display_name: "Ana", avatar_emoji: "🥊", avatar_url: null, color: "#d62828" } as User;
const bia = { id: 2, username: "Bia", display_name: "Bia", avatar_emoji: "🔥", avatar_url: null, color: "#2a9d8f" } as User;
const drill = {
  id: 10,
  name: "Sombra",
  description: "Jab e direto na frente do espelho",
  emoji: "🥊",
  color: "#d62828",
  default_rounds: 3,
} as Drill;

const assignments = [
  { id: 1, drill_detail: drill, participants: [1], is_broadcast: false, notes: "", rounds: 4, duration_minutes: null },
  { id: 2, drill_detail: { ...drill, id: 11, name: "Corda", description: "" }, participants: [], is_broadcast: true, notes: "", rounds: null, duration_minutes: 5 },
] as Assignment[];

function setup(target = 1) {
  const props = {
    assignments,
    students: [ana, bia],
    studentsById: new Map([ana, bia].map((student) => [student.id, student])),
    checkInOf: () => undefined,
    traitsOf: () => null,
    target,
    onTarget: vi.fn(),
    onOpen: vi.fn(),
    onRemove: vi.fn(),
    onAddPartner: vi.fn(),
    onAdd: vi.fn(),
  };
  render(<MobileBoard {...props} />);
  return props;
}

describe("MobileBoard", () => {
  it("shows the selected student's drills with their rounds", () => {
    setup();
    expect(screen.getByText("Sombra")).toBeInTheDocument();
    expect(screen.getByText(/4 rounds/)).toBeInTheDocument();
    expect(screen.queryByText("Corda")).not.toBeInTheDocument();
  });

  it("switches to everyone's drills from the tabs", () => {
    const props = setup();
    fireEvent.click(screen.getByRole("tab", { name: /Todos/ }));
    expect(props.onTarget).toHaveBeenCalledWith(0);
  });

  it("adds an exercise for the selected student", () => {
    const props = setup();
    fireEvent.click(screen.getByRole("button", { name: /Adicionar exercício · Ana/ }));
    expect(props.onAdd).toHaveBeenCalledWith({ isBroadcast: false, students: [1] });
  });

  it("links another student in class into the drill", () => {
    const props = setup();
    fireEvent.change(screen.getByLabelText("Chamar aluno…"), { target: { value: "2" } });
    expect(props.onAddPartner).toHaveBeenCalledWith(assignments[0], 2);
  });

  it("opens the exercise only from its description", () => {
    const props = setup();
    fireEvent.click(screen.getByText("Sombra"));
    expect(props.onOpen).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Jab e direto na frente do espelho"));
    expect(props.onOpen).toHaveBeenCalledWith(assignments[0]);
  });

  it("offers to add a description when the exercise has none", () => {
    const props = setup(0);
    fireEvent.click(screen.getByRole("button", { name: "Editar exercício" }));
    expect(props.onOpen).toHaveBeenCalledWith(assignments[1]);
  });

  it("removes the drill from the student's workout", () => {
    const props = setup();
    fireEvent.click(screen.getByRole("button", { name: "Remover exercício" }));
    expect(props.onRemove).toHaveBeenCalledWith(assignments[0]);
  });
});
