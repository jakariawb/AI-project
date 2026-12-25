import os
import platform
import shutil
import sys
from pathlib import Path

import requests
from django import template
from django.conf import settings
from django.db.models import Sum

from core.models import (
    AuditLog,
    AutomationTask,
    EmailCampaignRecord,
    ManagedContact,
    MongoUser,
    VoiceMessageRecord,
)

register = template.Library()


def _pct(part: int, total: int) -> int:
    if not total:
        return 0
    return min(100, max(0, round((part / total) * 100)))


@register.simple_tag
def get_dashboard_metrics():
    total_users = MongoUser.objects.count()
    blocked_users = MongoUser.objects.filter(is_blocked=True).count()
    active_users = max(0, total_users - blocked_users)

    total_tasks = AutomationTask.objects.count()
    completed_tasks = AutomationTask.objects.filter(status='completed').count()
    pending_tasks = max(0, total_tasks - completed_tasks)

    total_voice = VoiceMessageRecord.objects.count()
    delivered_voice = VoiceMessageRecord.objects.filter(status__in=['sent', 'delivered']).count()
    failed_voice = VoiceMessageRecord.objects.filter(status='failed').count()

    total_campaigns = EmailCampaignRecord.objects.count()
    email_agg = EmailCampaignRecord.objects.aggregate(
        total=Sum('total_recipients'),
        sent=Sum('sent_count'),
        failed=Sum('failed_count'),
    )
    emails_total = int(email_agg['total'] or 0)
    emails_sent = int(email_agg['sent'] or 0)
    emails_failed = int(email_agg['failed'] or 0)

    # System resources (Disk + SQLite + Backend ping)
    disk = shutil.disk_usage(str(settings.BASE_DIR))
    disk_total_gb = round(disk.total / (1024 ** 3), 1)
    disk_used_gb = round(disk.used / (1024 ** 3), 1)
    disk_pct = _pct(disk.used, disk.total)

    db_path = Path(settings.DATABASES['default']['NAME'])
    db_size_kb = round(db_path.stat().st_size / 1024, 1) if db_path.exists() else 0.0

    backend_online = False
    backend_db_ok = False
    try:
        r = requests.get(f'{settings.NEXUS_BACKEND_URL}/api/health', timeout=0.8)
        if r.ok:
            backend_online = True
            backend_db_ok = bool(r.json().get('databaseConnected', False))
    except Exception:
        pass

    return {
        'total_users': total_users,
        'active_users': active_users,
        'blocked_users': blocked_users,
        'active_user_pct': _pct(active_users, total_users),
        'blocked_user_pct': _pct(blocked_users, total_users),
        'total_contacts': ManagedContact.objects.count(),
        'total_tasks': total_tasks,
        'completed_tasks': completed_tasks,
        'pending_tasks': pending_tasks,
        'task_pct': _pct(completed_tasks, total_tasks),
        'total_voice': total_voice,
        'delivered_voice': delivered_voice,
        'failed_voice': failed_voice,
        'voice_pct': _pct(delivered_voice, total_voice),
        'total_campaigns': total_campaigns,
        'emails_total': emails_total,
        'emails_sent': emails_sent,
        'emails_failed': emails_failed,
        'email_pct': _pct(emails_sent, emails_total),
        'total_audit_logs': AuditLog.objects.count(),
        'resources': {
            'python_version': sys.version.split()[0],
            'os_name': f'{platform.system()} {platform.release()}',
            'disk_used_gb': disk_used_gb,
            'disk_total_gb': disk_total_gb,
            'disk_pct': disk_pct,
            'db_size_kb': db_size_kb,
            'backend_online': backend_online,
            'backend_db_ok': backend_db_ok,
            'backend_url': settings.NEXUS_BACKEND_URL,
        },
        'recent_users': list(MongoUser.objects.all()[:6]),
        'recent_tasks': list(AutomationTask.objects.all()[:5]),
        'recent_audits': list(AuditLog.objects.select_related('actor').all()[:6]),
    }
