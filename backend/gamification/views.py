from django.db import transaction
from django.db.models import Count, Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response

from accounts.avatars import InvalidImage, process_badge
from accounts.models import User
from accounts.permissions import IsCoach, IsGymMember
from accounts.serializers import PublicUserSerializer
from training.cycle_views import ArchivableListViewSet
from training.absences import week_start
from training.models import CheckIn, WeeklyAbsence

from .models import FighterClass
from .serializers import FighterClassSerializer


class FighterClassViewSet(ArchivableListViewSet):
    serializer_class = FighterClassSerializer
    model = FighterClass

    @action(detail=True, methods=["post", "delete"], parser_classes=[MultiPartParser])
    def image(self, request, pk=None):
        """Upload (multipart field `image`) or remove a custom picture for the class."""
        fighter_class = self.get_object()
        if request.method == "DELETE":
            if fighter_class.image:
                fighter_class.image.delete(save=True)
        else:
            upload = request.FILES.get("image")
            if upload is None:
                raise ValidationError({"image": "Send an image in the `image` field."})
            try:
                content = process_badge(upload)
            except InvalidImage as error:
                raise ValidationError({"image": str(error)})
            old = fighter_class.image.name if fighter_class.image else None
            fighter_class.image.save(content.name, content, save=True)
            if old:
                fighter_class.image.storage.delete(old)
        return Response(self.get_serializer(fighter_class).data)


@api_view(["GET"])
@permission_classes([IsCoach])
def leaderboard(request):
    """Every active student with fighter class and attendance (the UI sorts the ranking)."""
    return Response(ranking_rows(request.user.gym))


@api_view(["POST"])
@permission_classes([IsCoach])
def set_absences(request):
    """Set a student's absence count (`{"student": id, "absences": n}`); later absences add to it."""
    student = get_object_or_404(
        User, pk=request.data.get("student"), gym=request.user.gym, role=User.Role.STUDENT, is_active=True
    )
    try:
        absences = int(request.data.get("absences"))
    except (TypeError, ValueError):
        raise ValidationError({"absences": "Send a whole number."})
    if absences < 0:
        raise ValidationError({"absences": "Absences cannot be negative."})
    computed = computed_absences([student])[student.id]
    User.objects.filter(pk=student.pk).update(absence_adjustment=absences - computed)
    student.refresh_from_db()
    return Response(ranking_row(student, attendance_by_student(request.user.gym, [student])[student.id]))


@api_view(["POST"])
@permission_classes([IsCoach])
@transaction.atomic
def reset_absences(request):
    """Start every student of the coach's gym from zero absences."""
    students = list(User.objects.filter(gym=request.user.gym, role=User.Role.STUDENT, is_active=True))
    computed = computed_absences(students)
    for student in students:
        User.objects.filter(pk=student.pk).update(absence_adjustment=-computed[student.id])
    return Response(ranking_rows(request.user.gym))


@api_view(["GET"])
@permission_classes([IsGymMember])
def ranking(request):
    """Read-only ranking for students: the same rows as the coach sees."""
    return Response(ranking_rows(request.user.gym))


def ranking_rows(gym) -> list[dict]:
    students = User.objects.filter(gym=gym, role=User.Role.STUDENT, is_active=True).order_by("display_name")
    attendance = attendance_by_student(gym, students)
    return [ranking_row(student, attendance[student.id]) for student in students]


def ranking_row(student, attendance: dict) -> dict:
    return {
        "student": PublicUserSerializer(student).data,
        "fighter_class": student.fighter_class_id,
        **attendance,
    }


def attendance_by_student(gym, students) -> dict[int, dict]:
    """Classes attended and absences per student.

    A check-in for a class up to today counts as attended unless the coach marked it as missed.
    Absences are the weekly totals recorded every Sunday (committed classes minus attended, see
    training/absences.py) plus classes the coach marked as missed in weeks not closed yet, plus the
    coach's correction (`User.absence_adjustment`, set by editing or resetting the count).
    """
    today = timezone.localdate()
    ids = [student.id for student in students]
    attended = dict(
        CheckIn.objects.filter(student_id__in=ids, session__gym=gym, session__date__lte=today)
        .exclude(attended=False)
        .values("student")
        .annotate(n=Count("id"))
        .values_list("student", "n")
    )
    computed = computed_absences(students)
    return {
        student.id: {
            "attended": attended.get(student.id, 0),
            "absences": max(computed[student.id] + student.absence_adjustment, 0),
        }
        for student in students
    }


def computed_absences(students) -> dict[int, int]:
    """Absences from the records alone, before the coach's correction."""
    ids = [student.id for student in students]
    recorded = dict(
        WeeklyAbsence.objects.filter(student_id__in=ids)
        .values("student")
        .annotate(n=Sum("missed"))
        .values_list("student", "n")
    )
    closed_weeks = set(WeeklyAbsence.objects.filter(student_id__in=ids).values_list("student", "week_start"))
    open_misses: dict[int, int] = {}
    for student_id, day in CheckIn.objects.filter(student_id__in=ids, attended=False).values_list(
        "student", "session__date"
    ):
        if (student_id, week_start(day)) not in closed_weeks:
            open_misses[student_id] = open_misses.get(student_id, 0) + 1
    return {student.id: (recorded.get(student.id) or 0) + open_misses.get(student.id, 0) for student in students}
