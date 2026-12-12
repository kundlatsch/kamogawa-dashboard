from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("notifications", "0003_session_cancelled_kind"),
    ]

    operations = [
        migrations.AlterField(
            model_name="notification",
            name="kind",
            field=models.CharField(
                choices=[
                    ("SESSION_PUBLISHED", "Session published"),
                    ("SPARRING", "Sparring announced"),
                    ("INJURY_REPORTED", "Pain or injury reported at check-in"),
                    ("SESSION_CANCELLED", "Class cancelled"),
                    ("LATE_CHECKIN", "Student checked in after the deadline"),
                ],
                max_length=32,
            ),
        ),
    ]
