from datetime import date

from django.db import transaction
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from accounts.models import User
from accounts.permissions import IsCoach, IsCoachOrReadOnly
from notifications.models import Notification
from notifications.services import notify_session_cancelled, notify_session_published

from .models import Assignment, CheckIn, Drill, DrillCategory, TrainingSession, WeeklySchedule
from .scheduling import apply_schedule_times, generate_regular_sessions
from .serializers import (
    AssignmentSerializer,
    CheckInSerializer,
    ClassOrderSerializer,
    DrillCategorySerializer,
    DrillSerializer,
    TrainingSessionSerializer,
    WeeklyScheduleSerializer,
)


def parse_date(value, field):
    try:
        return date.fromisoformat(value)
    except (TypeError, ValueError):
        raise ValidationError({field: "Use the YYYY-MM-DD format."})


class GymScopedViewSet(viewsets.ModelViewSet):
    """Every query is limited to the requesting user's gym; new rows are created in it."""

    permission_classes = [IsCoach]

    @property
    def gym(self):
        return self.request.user.gym

    def perform_create(self, serializer):
        serializer.save(gym=self.gym)


class DrillCategoryViewSet(GymScopedViewSet):
    serializer_class = DrillCategorySerializer
    permission_classes = [IsCoachOrReadOnly]

    def get_queryset(self):
        return DrillCategory.objects.filter(gym=self.gym)


class DrillViewSet(GymScopedViewSet):
    """Drill library. Deleting archives the drill so past sessions keep their history."""

    serializer_class = DrillSerializer

    def get_queryset(self):
        queryset = Drill.objects.filter(gym=self.gym).select_related("category")
        if self.request.query_params.get("include_archived") != "true":
            queryset = queryset.filter(archived=False)
        return queryset

    def perform_create(self, serializer):
        serializer.save(gym=self.gym, created_by=self.request.user)

    def perform_destroy(self, instance):
        instance.archived = True
        instance.save(update_fields=["archived", "updated_at"])


class AssignmentViewSet(GymScopedViewSet):
    serializer_class = AssignmentSerializer

    def get_queryset(self):
        queryset = (
            Assignment.objects.filter(session__gym=self.gym)
            .select_related("drill", "drill__category")
            .prefetch_related("participants")
        )
        if "session" in self.request.query_params:
            queryset = queryset.filter(session_id=self.request.query_params["session"])
        return queryset

    def perform_create(self, serializer):
        serializer.save()  # the gym comes from the (gym-scoped) session

    def _student(self, request):
        try:
            return User.objects.get(
                pk=request.data.get("student"), gym=self.gym, role=User.Role.STUDENT, is_active=True
            )
        except (User.DoesNotExist, ValueError, TypeError):
            raise ValidationError({"student": "Unknown student."})

    def _session(self, value):
        try:
            return TrainingSession.objects.get(pk=value, gym=self.gym)
        except (TrainingSession.DoesNotExist, ValueError, TypeError):
            raise ValidationError({"session": "Unknown class."})

    @action(detail=False, methods=["post"], url_path="with-drill")
    @transaction.atomic
    def create_with_drill(self, request):
        """Create an exercise and place it in the class in one request (the phone flow).

        The exercise also joins the library. An active exercise with the same name is reused
        instead of duplicated, so typing "Sombra" again does not fill the library with copies.
        """
        session = self._session(request.data.get("session"))
        drill_data = request.data.get("drill")
        if not isinstance(drill_data, dict):
            raise ValidationError({"drill": "Send the new exercise as an object."})
        name = str(drill_data.get("name", "")).strip()
        if not name:
            raise ValidationError({"drill": {"name": "Give the exercise a name."}})
        drill = Drill.objects.filter(gym=self.gym, archived=False, name__iexact=name).first()
        if drill is None:
            drill_serializer = DrillSerializer(data={**drill_data, "name": name}, context=self.get_serializer_context())
            drill_serializer.is_valid(raise_exception=True)
            drill = drill_serializer.save(gym=self.gym, created_by=request.user)
        elif not drill.description and str(drill_data.get("description", "")).strip():
            # Reusing a library exercise that had no description: keep the one just typed.
            drill.description = str(drill_data["description"]).strip()
            drill.save(update_fields=["description", "updated_at"])
        payload = {
            "session": session.id,
            "drill": drill.id,
            "is_broadcast": bool(request.data.get("is_broadcast", False)),
            "participants": request.data.get("participants") or [],
            "block": request.data.get("block"),
            "notes": request.data.get("notes", ""),
        }
        for field in ("rounds", "duration_minutes"):
            if request.data.get(field) is not None:
                payload[field] = request.data[field]
        serializer = self.get_serializer(data=payload)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"], url_path="add-participant")
    def add_participant(self, request, pk=None):
        """Join a student to an existing drill (turns a solo drill into a pair or group)."""
        assignment = self.get_object()
        if assignment.is_broadcast:
            raise ValidationError("Broadcast assignments already include everyone.")
        assignment.participants.add(self._student(request))
        return Response(self.get_serializer(assignment).data)

    @action(detail=True, methods=["post"], url_path="remove-participant")
    def remove_participant(self, request, pk=None):
        """Remove a student; the assignment is deleted when nobody is left."""
        assignment = self.get_object()
        assignment.participants.remove(self._student(request))
        if not assignment.is_broadcast and not assignment.participants.exists():
            assignment.delete()
            return Response(status=status.HTTP_204_NO_CONTENT)
        return Response(self.get_serializer(assignment).data)

    @action(detail=False, methods=["post"])
    @transaction.atomic
    def reorder(self, request):
        """Set the routine order of a session: `{"session": id, "ids": [assignment ids in order]}`."""
        session_id = request.data.get("session")
        ids = request.data.get("ids")
        if not isinstance(ids, list):
            raise ValidationError({"ids": "Send the ordered list of assignment ids."})
        assignments = {a.id: a for a in self.get_queryset().filter(session_id=session_id)}
        if not assignments or set(ids) != set(assignments):
            raise ValidationError({"ids": "The list must contain every assignment of the session."})
        for position, assignment_id in enumerate(ids):
            assignments[assignment_id].order = position
            assignments[assignment_id].class_order = None  # a new plan replaces the order set in class
        Assignment.objects.bulk_update(assignments.values(), ["order", "class_order"])
        return Response(self.get_serializer(self.get_queryset().filter(session_id=session_id), many=True).data)

    @action(detail=False, methods=["post"], url_path="class-order")
    @transaction.atomic
    def class_order(self, request):
        """Set the order the coach runs exercises in: `{"session": id, "ids": [...]}`.

        Usually one block of the class. The plan (`order`) and the students' routines stay as they are.
        """
        session = self._session(request.data.get("session"))
        assignments = {a.id: a for a in session.assignments.all()}
        serializer = ClassOrderSerializer(data=request.data, context={"allowed_ids": set(assignments)})
        serializer.is_valid(raise_exception=True)
        ordered = [assignments[assignment_id] for assignment_id in serializer.validated_data["ids"]]
        for position, assignment in enumerate(ordered):
            assignment.class_order = position
        Assignment.objects.bulk_update(ordered, ["class_order"])
        return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(["GET", "PUT"])
@permission_classes([IsCoach])
def weekly_schedule(request):
    schedule = WeeklySchedule.for_gym(request.user.gym)
    if request.method == "PUT":
        serializer = WeeklyScheduleSerializer(schedule, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        apply_schedule_times(request.user.gym, timezone.localdate())
    return Response(WeeklyScheduleSerializer(schedule).data)


class TrainingSessionViewSet(GymScopedViewSet):
    serializer_class = TrainingSessionSerializer

    def get_queryset(self):
        queryset = TrainingSession.objects.filter(gym=self.gym)
        params = self.request.query_params
        if "from" in params:
            queryset = queryset.filter(date__gte=parse_date(params["from"], "from"))
        if "to" in params:
            queryset = queryset.filter(date__lte=parse_date(params["to"], "to"))
        return queryset

    def perform_create(self, serializer):
        serializer.save(gym=self.gym, created_by=self.request.user)

    @action(detail=True, methods=["post"])
    def publish(self, request, pk=None):
        """Make the session visible to students."""
        session = self.get_object()
        if session.status != TrainingSession.Status.PUBLISHED:
            session.status = TrainingSession.Status.PUBLISHED
            session.published_at = timezone.now()
            session.save(update_fields=["status", "published_at"])
            notify_session_published(session)
        return Response(self.get_serializer(session).data)

    @action(detail=True, methods=["post"])
    def unpublish(self, request, pk=None):
        session = self.get_object()
        session.status = TrainingSession.Status.DRAFT
        session.save(update_fields=["status"])
        return Response(self.get_serializer(session).data)

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        """Cancel a class with a reason (holiday, trip...): check-in closes and students are told."""
        session = self.get_object()
        reason = str(request.data.get("reason", "")).strip()[:200]
        if not reason:
            raise ValidationError({"reason": "Say why the class is cancelled."})
        if session.status != TrainingSession.Status.CANCELLED:
            session.status_before_cancel = session.status
            session.status = TrainingSession.Status.CANCELLED
        session.cancel_reason = reason
        session.save(update_fields=["status", "status_before_cancel", "cancel_reason"])
        Notification.objects.filter(session=session, kind=Notification.Kind.SESSION_CANCELLED).delete()
        notify_session_cancelled(session)
        return Response(self.get_serializer(session).data)

    @action(detail=True, methods=["post"])
    def restore(self, request, pk=None):
        """Undo a cancellation: the class goes back to draft or published, as it was."""
        session = self.get_object()
        if session.status == TrainingSession.Status.CANCELLED:
            session.status = session.status_before_cancel or TrainingSession.Status.DRAFT
            session.status_before_cancel = ""
            session.cancel_reason = ""
            session.save(update_fields=["status", "status_before_cancel", "cancel_reason"])
            Notification.objects.filter(session=session, kind=Notification.Kind.SESSION_CANCELLED).delete()
        return Response(self.get_serializer(session).data)

    @action(detail=True, methods=["post"], url_path="convert")
    def convert(self, request, pk=None):
        """Turn a class into sparring (or back into a regular class), keeping its drills.

        Converting a published class to sparring sends the sparring alert right away.
        """
        session = self.get_object()
        kind = request.data.get("kind")
        if kind not in TrainingSession.Kind.values:
            raise ValidationError({"kind": "Unknown session kind."})
        session.kind = kind
        session.save(update_fields=["kind"])
        if kind == TrainingSession.Kind.SPARRING and session.status == TrainingSession.Status.PUBLISHED:
            notify_session_published(session)
        return Response(self.get_serializer(session).data)

    @action(detail=False, methods=["post"])
    def sparring(self, request):
        """Dedicated entry point for sparring sessions (students get a special alert on publish)."""
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        # Sparring takes over the day: an untouched regular draft on that date is replaced.
        self.get_queryset().filter(
            date=serializer.validated_data["date"],
            kind=TrainingSession.Kind.REGULAR,
            status=TrainingSession.Status.DRAFT,
            assignments__isnull=True,
        ).delete()
        serializer.save(gym=self.gym, created_by=request.user, kind=TrainingSession.Kind.SPARRING)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=["post"])
    def generate(self, request):
        """Materialize regular sessions from the weekly schedule for a date range."""
        start = parse_date(request.data.get("from"), "from")
        end = parse_date(request.data.get("to"), "to")
        created = generate_regular_sessions(self.gym, start, end, created_by=request.user)
        return Response(
            TrainingSessionSerializer(created, many=True).data, status=status.HTTP_201_CREATED
        )


class CheckInViewSet(GymScopedViewSet):
    """Who is coming to a class (`?session=`), their pain reports, and attendance confirmation."""

    serializer_class = CheckInSerializer

    def get_queryset(self):
        queryset = CheckIn.objects.filter(session__gym=self.gym)
        if "session" in self.request.query_params:
            queryset = queryset.filter(session_id=self.request.query_params["session"])
        return queryset

    def perform_create(self, serializer):
        serializer.save(added_by_coach=True)
