from datetime import date

import pytest

from training.models import Assignment, Drill, TrainingSession


@pytest.fixture
def board(make_user, gym):
    return {
        "session": TrainingSession.objects.create(gym=gym, date=date(2026, 11, 16)),
        "bag": Drill.objects.create(gym=gym, name="Heavy bag"),
        "tap": Drill.objects.create(gym=gym, name="Shoulder tap"),
        "a": make_user("a"),
        "b": make_user("b"),
        "c": make_user("c"),
    }


def create(client, board, drill, participants=(), broadcast=False):
    return client.post(
        "/api/assignments/",
        {
            "session": board["session"].id,
            "drill": board[drill].id,
            "participants": [board[p].id for p in participants],
            "is_broadcast": broadcast,
        },
        format="json",
    )


def test_solo_pair_and_broadcast_coexist_in_one_session(coach, api_as, board):
    client = api_as(coach)
    assert create(client, board, "bag", ["a"]).status_code == 201
    assert create(client, board, "tap", ["b", "c"]).status_code == 201
    assert create(client, board, "bag", broadcast=True).status_code == 201
    pair = Assignment.objects.get(drill=board["tap"])
    assert set(pair.participants.all()) == {board["b"], board["c"]}
    assert list(board["session"].assignments.values_list("order", flat=True)) == [0, 1, 2]


def test_assignment_needs_students_or_broadcast(coach, api_as, board):
    assert create(api_as(coach), board, "bag").status_code == 400


def test_broadcast_cannot_have_participants(coach, api_as, board):
    assert create(api_as(coach), board, "bag", ["a"], broadcast=True).status_code == 400


def test_coaches_cannot_be_participants(coach, api_as, board):
    response = api_as(coach).post(
        "/api/assignments/",
        {"session": board["session"].id, "drill": board["bag"].id, "participants": [coach.id]},
        format="json",
    )
    assert response.status_code == 400


def test_add_participant_turns_solo_into_pair(coach, api_as, board):
    client = api_as(coach)
    assignment_id = create(client, board, "tap", ["b"]).json()["id"]
    response = client.post(f"/api/assignments/{assignment_id}/add-participant/", {"student": board["c"].id})
    assert sorted(response.json()["participants"]) == sorted([board["b"].id, board["c"].id])


def test_removing_last_participant_deletes_assignment(coach, api_as, board):
    client = api_as(coach)
    assignment_id = create(client, board, "bag", ["a"]).json()["id"]
    response = client.post(f"/api/assignments/{assignment_id}/remove-participant/", {"student": board["a"].id})
    assert response.status_code == 204
    assert not Assignment.objects.exists()


def test_reorder_sets_routine_order(coach, api_as, board):
    client = api_as(coach)
    first = create(client, board, "bag", ["a"]).json()["id"]
    second = create(client, board, "tap", ["a"]).json()["id"]
    response = client.post(
        "/api/assignments/reorder/", {"session": board["session"].id, "ids": [second, first]}, format="json"
    )
    assert [item["id"] for item in response.json()] == [second, first]


def test_reorder_requires_every_assignment(coach, api_as, board):
    client = api_as(coach)
    first = create(client, board, "bag", ["a"]).json()["id"]
    create(client, board, "tap", ["a"])
    response = client.post(
        "/api/assignments/reorder/", {"session": board["session"].id, "ids": [first]}, format="json"
    )
    assert response.status_code == 400


def test_students_cannot_edit_assignments(api_as, board):
    assert create(api_as(board["a"]), board, "bag", ["a"]).status_code == 403


def create_with_new_drill(client, board, name, participants=(), broadcast=False, **extra):
    return client.post(
        "/api/assignments/with-drill/",
        {
            "session": board["session"].id,
            "drill": {"name": name, "emoji": "🥊", "color": "#d62828", **extra},
            "participants": [board[p].id for p in participants],
            "is_broadcast": broadcast,
        },
        format="json",
    )


def test_new_drill_from_the_board_joins_the_library_and_the_class(coach, api_as, board):
    response = create_with_new_drill(api_as(coach), board, "Escada de pés", ["a"], default_rounds=3)
    assert response.status_code == 201
    body = response.json()
    assert body["drill_detail"]["name"] == "Escada de pés"
    assert body["drill_detail"]["default_rounds"] == 3
    assert body["participants"] == [board["a"].id]
    drill = Drill.objects.get(name="Escada de pés")
    assert drill.gym == board["session"].gym
    assert drill.created_by == coach


def test_new_drill_keeps_its_description(coach, api_as, board):
    client = api_as(coach)
    response = create_with_new_drill(client, board, "Escola de combate", ["a"], description="A controla a distância")
    assert response.status_code == 201
    assert response.json()["drill_detail"]["description"] == "A controla a distância"


def test_reused_drill_without_description_takes_the_new_one(coach, api_as, board):
    client = api_as(coach)
    create_with_new_drill(client, board, "Sombra", ["a"])
    create_with_new_drill(client, board, "sombra", ["c"], description="Jab e direto")
    assert Drill.objects.filter(name__iexact="sombra").count() == 1
    assert Drill.objects.get(name="Sombra").description == "Jab e direto"
    create_with_new_drill(client, board, "Sombra", ["a"], description="Outra")
    assert Drill.objects.get(name="Sombra").description == "Jab e direto"


def test_new_drill_can_be_linked_with_a_partner(coach, api_as, board):
    response = create_with_new_drill(api_as(coach), board, "Dupla no saco", ["a", "c"])
    assert response.status_code == 201
    assert sorted(response.json()["participants"]) == sorted([board["a"].id, board["c"].id])


def test_new_drill_can_go_to_everyone(coach, api_as, board):
    response = create_with_new_drill(api_as(coach), board, "Aquecimento novo", broadcast=True)
    assert response.status_code == 201
    assert response.json()["is_broadcast"] is True
    assert response.json()["participants"] == []


def test_new_drill_reuses_a_library_exercise_with_the_same_name(coach, api_as, board):
    Drill.objects.filter(pk=board["bag"].pk).update(default_rounds=5)
    response = create_with_new_drill(api_as(coach), board, "heavy bag", ["a"])
    assert response.status_code == 201
    assert response.json()["drill"] == board["bag"].id
    assert Drill.objects.filter(name__iexact="Heavy bag").count() == 1


def test_new_drill_needs_a_name(coach, api_as, board):
    assert create_with_new_drill(api_as(coach), board, "   ", ["a"]).status_code == 400


def test_new_drill_needs_a_target_or_broadcast(coach, api_as, board):
    assert create_with_new_drill(api_as(coach), board, "Sombra").status_code == 400


def test_new_drill_ignores_another_gyms_exercise_with_the_same_name(coach, api_as, board, other_gym):
    other = Drill.objects.create(gym=other_gym, name="Escada de pés")
    response = create_with_new_drill(api_as(coach), board, "Escada de pés", ["a"])
    assert response.status_code == 201
    assert response.json()["drill"] != other.id


def test_new_drill_cannot_target_another_gyms_class(api_as, board, coach, other_gym):
    rival_session = TrainingSession.objects.create(gym=other_gym, date=date(2026, 11, 16))
    response = api_as(coach).post(
        "/api/assignments/with-drill/",
        {"session": rival_session.id, "drill": {"name": "X"}, "participants": [board["a"].id]},
        format="json",
    )
    assert response.status_code == 400
    assert not Drill.objects.filter(name="X").exists()


def test_students_cannot_create_drills_from_the_board(api_as, board):
    assert create_with_new_drill(api_as(board["a"]), board, "X", ["a"]).status_code == 403


def test_coach_ticks_an_exercise_off_while_teaching(coach, api_as, board):
    client = api_as(coach)
    pair = client.post(
        "/api/assignments/",
        {"session": board["session"].id, "drill": board["tap"].id, "participants": [board["a"].id, board["b"].id]},
        format="json",
    ).json()
    assert pair["done"] is False
    response = client.patch(f"/api/assignments/{pair['id']}/", {"done": True}, format="json")
    assert response.status_code == 200
    assert response.json()["done"] is True
    assert response.json()["participants"] == [board["a"].id, board["b"].id]
    assert client.patch(f"/api/assignments/{pair['id']}/", {"done": False}, format="json").json()["done"] is False


def test_students_cannot_tick_exercises_off(api_as, board):
    assignment = Assignment.objects.create(session=board["session"], drill=board["bag"], is_broadcast=True)
    response = api_as(board["a"]).patch(f"/api/assignments/{assignment.id}/", {"done": True}, format="json")
    assert response.status_code == 403
    assignment.refresh_from_db()
    assert assignment.done is False
