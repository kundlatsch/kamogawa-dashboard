from django.urls import path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("fighter-classes", views.FighterClassViewSet, basename="fighter-class")

urlpatterns = [
    path("leaderboard/", views.leaderboard, name="leaderboard"),
    path("leaderboard/absences/", views.set_absences, name="leaderboard-set-absences"),
    path("leaderboard/absences/reset/", views.reset_absences, name="leaderboard-reset-absences"),
    path("ranking/", views.ranking, name="ranking"),
    *router.urls,
]
