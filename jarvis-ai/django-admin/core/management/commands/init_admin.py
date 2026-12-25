import os
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

from core.models import AutomationTask, ManagedContact, SystemSetting


class Command(BaseCommand):
    help = 'Create initial Django admin superuser and starter records if none exist.'

    def handle(self, *args, **options):
        User = get_user_model()
        username = os.getenv('DJANGO_ADMIN_USER', 'admin')
        email = os.getenv('DJANGO_ADMIN_EMAIL', 'admin@personal-assistant.local')
        password = os.getenv('DJANGO_ADMIN_PASSWORD', 'Admin@12345')

        user, created = User.objects.get_or_create(
            username=username,
            defaults={'email': email, 'is_staff': True, 'is_superuser': True},
        )
        if created:
            user.set_password(password)
            user.save()
            self.stdout.write(self.style.SUCCESS(f'Created superuser "{username}".'))
        else:
            self.stdout.write(f'Superuser "{username}" already exists.')

        if not ManagedContact.objects.filter(owner=user).exists():
            ManagedContact.objects.create(
                owner=user,
                name='My Phone',
                aliases='self, phone, আমার ফোন',
                preferred_channel='phone_link',
                is_self_phone=True,
            )

        if not AutomationTask.objects.filter(owner=user).exists():
            AutomationTask.objects.create(
                owner=user,
                title='Review daily assistant tasks',
                description='Verify voice-to-phone and email automation queues.',
                priority='medium',
                status='pending',
                alarm_enabled=False,
            )

        SystemSetting.objects.get_or_create(
            key='VOICE_DEFAULT_LANGUAGE',
            defaults={'value': 'bn-BD', 'description': 'Default SpeechRecognition locale'},
        )
        SystemSetting.objects.get_or_create(
            key='EMAIL_DEFAULT_PROVIDER',
            defaults={'value': 'gmail_api', 'description': 'Default email delivery transport'},
        )
