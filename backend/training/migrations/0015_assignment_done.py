from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("training", "0014_cancelled_sessions"),
    ]

    operations = [
        migrations.AddField(
            model_name="assignment",
            name="done",
            field=models.BooleanField(default=False),
        ),
    ]
