from django.core.management.base import BaseCommand
from core.mongo_sync import sync_mongodb_snapshot


class Command(BaseCommand):
    help = 'Sync users, contacts, tasks, voice messages, and email campaigns from MongoDB.'

    def handle(self, *args, **options):
        summary = sync_mongodb_snapshot()
        self.stdout.write(self.style.SUCCESS(f'Synced MongoDB snapshot: {summary}'))
