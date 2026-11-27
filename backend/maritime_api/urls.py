from django.urls import path
from .views import maritime_dashboard_view, draft_survey_calculator_view

urlpatterns = [
    path("maritime-dashboard/", maritime_dashboard_view, name="maritime-dashboard"),
    path("draft-survey-calculator/", draft_survey_calculator_view, name="draft-survey-calculator"),
]
