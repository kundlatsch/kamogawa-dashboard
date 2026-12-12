from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("training", "0016_class_tracking"),
    ]

    operations = [
        migrations.AddField(
            model_name="checkin",
            name="late",
            field=models.BooleanField(default=False),
        ),
    ]
