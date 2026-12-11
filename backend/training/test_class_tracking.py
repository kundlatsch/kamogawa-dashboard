"""Running a class: the coach's tracking and each student's are independent of each other."""
import pytest
from django.utils import timezone

from accounts.models import User
from training.models import Assignment, Drill, StudentExerciseProgress, TrainingSession


@pytest.fixture
def lesson(make_user, gym):
    session = TrainingSession.objects.create(
        gym=gym, date=timezone.localdate(), status=TrainingSession.Status.PUBLISHED
    )
    ana, bia = make_user("ana"), make_user("bia")

    def assign(name, order, *students):
        drill = Drill.objects.create(gym=gym, name=name)
        assignment = Assignment.objects.create(session=session, drill=drill, is_broadcast=not students, order=order)
        assignment.participants.set(students)
        return assignment

    return {
        "session": session,
        "ana": ana,
        "bia": bia,
        "rope": assign("Jump rope", 0),
        "pair": assign("Shoulder tap", 1, ana, bia),
        "bag": assign("Heavy bag", 2, bia),
    }


def routine(client):
    [session] = client.get("/api/me/routine/").json()["sessions"]
    return session["routine"]


def tracking(client):
    """The student's own tracking as {name: (done, class_order)}."""
    return {item["drill"]["name"]: (item["done"], item["class_order"]) for item in routine(client)}


def coach_tracking(client, lesson):
    rows = client.get(f"/api/assignments/?session={lesson['session'].id}").json()
    return {row["drill_detail"]["name"]: (row["done"], row["class_order"]) for row in rows}


def tick(client, lesson, name, done=True):
    url = f"/api/me/sessions/{lesson['session'].id}/exercises/{lesson[name].id}/"
    return client.patch(url, {"done": done}, format="json")


def sort(client, lesson, *names):
    url = f"/api/me/sessions/{lesson['session'].id}/order/"
    return client.post(url, {"ids": [lesson[n].id for n in names]}, format="json")


def coach_sort(client, lesson, *names):
    body = {"session": lesson["session"].id, "ids": [lesson[n].id for n in names]}
    return client.post("/api/assignments/class-order/", body, format="json")


def test_student_tracking_touches_nobody_else(coach, api_as, lesson):
    ana = api_as(lesson["ana"])
    assert tick(ana, lesson, "pair").status_code == 200
    assert sort(ana, lesson, "pair", "rope").status_code == 204
    assert tracking(ana) == {"Jump rope": (False, 1), "Shoulder tap": (True, 0)}
    # Not even the partner in the same exercise, nor the coach.
    untouched = {"Jump rope": (False, None), "Shoulder tap": (False, None), "Heavy bag": (False, None)}
    assert tracking(api_as(lesson["bia"])) == untouched
    assert coach_tracking(api_as(coach), lesson) == untouched


def test_students_see_the_coach_ticks_but_keep_their_own_tracking(coach, api_as, lesson):
    client = api_as(coach)
    assert client.patch(f"/api/assignments/{lesson['pair'].id}/", {"done": True}, format="json").status_code == 200
    assert coach_sort(client, lesson, "bag", "pair", "rope").status_code == 204
    assert coach_tracking(client, lesson) == {
        "Jump rope": (False, 2),
        "Shoulder tap": (True, 1),
        "Heavy bag": (False, 0),
    }
    ana = api_as(lesson["ana"])
    assert tracking(ana) == {"Jump rope": (False, None), "Shoulder tap": (False, None)}
    assert {item["drill"]["name"]: item["coach_done"] for item in routine(ana)} == {
        "Jump rope": False,
        "Shoulder tap": True,
    }
    assert [item["order"] for item in routine(ana)] == [0, 1]  # the plan did not move


def test_student_can_untick_and_reorder_without_losing_ticks(api_as, lesson):
    ana = api_as(lesson["ana"])
    tick(ana, lesson, "rope")
    sort(ana, lesson, "pair", "rope")
    sort(ana, lesson, "rope", "pair")
    assert tracking(ana) == {"Jump rope": (True, 0), "Shoulder tap": (False, 1)}
    tick(ana, lesson, "rope", done=False)
    assert tracking(ana)["Jump rope"] == (False, 0)
    assert StudentExerciseProgress.objects.count() == 2


def test_student_only_tracks_their_own_exercises(api_as, lesson):
    ana = api_as(lesson["ana"])
    assert tick(ana, lesson, "bag").status_code == 404
    assert sort(ana, lesson, "rope", "bag").status_code == 400
    lesson["session"].status = TrainingSession.Status.DRAFT
    lesson["session"].save()
    assert tick(ana, lesson, "rope").status_code == 404
    assert sort(ana, lesson, "rope").status_code == 404
    assert not StudentExerciseProgress.objects.exists()


def test_order_needs_known_exercises_once_each(coach, api_as, lesson):
    ana = api_as(lesson["ana"])
    for ids in [[], "x", None, [{}], [lesson["rope"].id] * 2, [999999]]:
        body = {"session": lesson["session"].id, "ids": ids}
        assert api_as(coach).post("/api/assignments/class-order/", body, format="json").status_code == 400, ids
        url = f"/api/me/sessions/{lesson['session'].id}/order/"
        assert ana.post(url, {"ids": ids}, format="json").status_code == 400, ids


def test_each_role_uses_its_own_endpoints(coach, api_as, lesson):
    assert coach_sort(api_as(lesson["ana"]), lesson, "rope").status_code == 403
    assert tick(api_as(coach), lesson, "rope").status_code == 403
    assert sort(api_as(coach), lesson, "rope").status_code == 403


def test_replanning_the_board_replaces_the_coach_class_order_only(coach, api_as, lesson):
    client, ana = api_as(coach), api_as(lesson["ana"])
    coach_sort(client, lesson, "bag", "pair", "rope")
    sort(ana, lesson, "pair", "rope")
    ids = [lesson[n].id for n in ["pair", "rope", "bag"]]
    client.post("/api/assignments/reorder/", {"session": lesson["session"].id, "ids": ids}, format="json")
    assert {order for _, order in coach_tracking(client, lesson).values()} == {None}
    assert tracking(ana) == {"Shoulder tap": (False, 0), "Jump rope": (False, 1)}


def test_other_gyms_cannot_track_this_class(make_user, api_as, other_gym, lesson):
    rival = api_as(make_user("rival", gym=other_gym))
    rival_coach = api_as(make_user("rival_coach", User.Role.COACH, gym=other_gym))
    assert tick(rival, lesson, "rope").status_code == 404
    assert sort(rival, lesson, "rope").status_code == 404
    assert coach_sort(rival_coach, lesson, "rope").status_code == 400
    lesson["rope"].refresh_from_db()
    assert lesson["rope"].class_order is None
