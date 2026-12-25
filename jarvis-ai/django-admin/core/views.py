import json
import py_compile
import subprocess
import sys
from importlib import metadata
from pathlib import Path

import requests
from django.conf import settings
from django.contrib import admin, messages
from django.contrib.admin.views.decorators import staff_member_required
from django.shortcuts import get_object_or_404, redirect, render

from .exports import export_queryset_to_pdf, export_queryset_to_xlsx
from .models import (
    AuditLog,
    AutomationTask,
    EmailCampaignRecord,
    ManagedContact,
    MongoUser,
    VoiceMessageRecord,
)
from .mongo_sync import set_mongo_user_blocked, sync_mongodb_snapshot


def _package_version(dist_name: str) -> str:
    try:
        return metadata.version(dist_name)
    except metadata.PackageNotFoundError:
        return 'not installed'


def _check_python_script(script_path: Path) -> dict:
    exists = script_path.exists()
    compiled = False
    error = ''
    if exists:
        try:
            py_compile.compile(str(script_path), doraise=True)
            compiled = True
        except Exception as exc:
            error = str(exc)
    return {
        'name': script_path.name,
        'path': str(script_path),
        'exists': exists,
        'compiled': compiled,
        'error': error,
    }


@staff_member_required
def diagnostics_view(request):
    voice_script = settings.REPO_ROOT / 'python-voice-phone' / 'voice_phone_service.py'
    email_script = settings.REPO_ROOT / 'python-email-automation' / 'email_automation_service.py'

    smoke_result = None
    if request.method == 'POST':
        target = request.POST.get('test_target')
        try:
            if target == 'voice_parse' and voice_script.exists():
                proc = subprocess.run(
                    [sys.executable, str(voice_script), '--mode', 'parse', '--stdin'],
                    input=json.dumps({
                        'command': 'Nexus, আমার বন্ধুকে একটি মেসেজ পাঠাও। তাকে বলো, আমি ১০ মিনিটের মধ্যে আসছি।',
                        'contacts': [{'_id': 'c1', 'name': 'Friend', 'aliases': ['বন্ধু'], 'isSelfPhone': False}],
                    }),
                    text=True,
                    capture_output=True,
                    timeout=15,
                    encoding='utf-8',
                )
                smoke_result = {'target': 'Python Voice-to-Phone Parser', 'code': proc.returncode, 'output': proc.stdout or proc.stderr}
            elif target == 'email_parse' and email_script.exists():
                proc = subprocess.run(
                    [sys.executable, str(email_script), '--mode', 'parse', '--stdin'],
                    input=json.dumps({
                        'command': 'এই ২টি Email Address-এ Junior Web Developer পদের জন্য আমার CV পাঠাও।',
                        'extraEmailsText': 'hr@example.com, jobs@example.org',
                        'senderName': request.user.get_full_name() or request.user.username,
                        'hasCv': True,
                    }),
                    text=True,
                    capture_output=True,
                    timeout=15,
                    encoding='utf-8',
                )
                smoke_result = {'target': 'Python Email Automation Parser', 'code': proc.returncode, 'output': proc.stdout or proc.stderr}
        except Exception as exc:
            smoke_result = {'target': target or 'smoke_test', 'code': 1, 'output': str(exc)}

    backend_health = {'reachable': False, 'detail': 'Not checked'}
    try:
        resp = requests.get(f'{settings.NEXUS_BACKEND_URL}/api/health', timeout=2.5)
        backend_health = {
            'reachable': resp.ok,
            'status_code': resp.status_code,
            'detail': resp.json() if resp.headers.get('content-type', '').startswith('application/json') else resp.text[:200],
        }
    except Exception as exc:
        backend_health = {'reachable': False, 'detail': str(exc)}

    packages = [
        ('Django', _package_version('Django')),
        ('django-jazzmin', _package_version('django-jazzmin')),
        ('djangorestframework', _package_version('djangorestframework')),
        ('SpeechRecognition', _package_version('SpeechRecognition')),
        ('gTTS', _package_version('gTTS')),
        ('openpyxl', _package_version('openpyxl')),
        ('reportlab', _package_version('reportlab')),
        ('requests', _package_version('requests')),
    ]

    context = {
        **admin.site.each_context(request),
        'title': 'Python & Personal Assistant Diagnostics',
        'python_version': sys.version.split()[0],
        'packages': packages,
        'scripts': [_check_python_script(voice_script), _check_python_script(email_script)],
        'backend_url': settings.NEXUS_BACKEND_URL,
        'backend_health': backend_health,
        'counts': {
            'mongo_users': MongoUser.objects.count(),
            'contacts': ManagedContact.objects.count(),
            'tasks': AutomationTask.objects.count(),
            'voice_messages': VoiceMessageRecord.objects.count(),
            'email_campaigns': EmailCampaignRecord.objects.count(),
            'audit_logs': AuditLog.objects.count(),
        },
        'smoke_result': smoke_result,
    }
    return render(request, 'admin/diagnostics.html', context)


@staff_member_required
def sync_mongodb_view(request):
    try:
        summary = sync_mongodb_snapshot(actor=request.user)
        messages.success(
            request,
            f"Synced from MongoDB: {summary['users']} user(s), {summary['contacts']} contact(s), "
            f"{summary['tasks']} task(s), {summary['voice_messages']} voice message(s), "
            f"{summary['email_campaigns']} email campaign(s).",
        )
    except Exception as exc:
        messages.error(request, f'MongoDB sync failed: {exc}')
    return redirect('/admin/core/mongouser/')


@staff_member_required
def toggle_mongo_user_block_view(request, pk: int):
    mongo_user = get_object_or_404(MongoUser, pk=pk)
    target_blocked = not mongo_user.is_blocked
    reason = 'Blocked by administrator' if target_blocked else ''
    try:
        set_mongo_user_blocked(mongo_user, blocked=target_blocked, reason=reason, actor=request.user)
        verb = 'blocked' if target_blocked else 'unblocked'
        messages.success(request, f'User {mongo_user.email} has been {verb} in MongoDB and Admin.')
    except Exception as exc:
        messages.error(request, f'Could not update user status for {mongo_user.email}: {exc}')
    return redirect(request.META.get('HTTP_REFERER') or '/admin/core/mongouser/')


@staff_member_required
def export_mongo_users_view(request, fmt: str):
    qs = MongoUser.objects.all()
    if fmt == 'pdf':
        headers = ['Name', 'Email', 'Blocked', 'Provider', 'Messages']
        rows = [[u.name, u.email, u.is_blocked, u.auth_provider, u.total_messages] for u in qs]
        return export_queryset_to_pdf('MongoDB Users Report', headers, rows, 'mongodb_users.pdf')

    headers = ['Name', 'Email', 'Blocked', 'Provider', 'Language', 'Messages', 'Tokens', 'Mongo ID']
    rows = [
        [u.name, u.email, u.is_blocked, u.auth_provider, u.preferred_language, u.total_messages, u.total_tokens, u.mongo_id]
        for u in qs
    ]
    return export_queryset_to_xlsx('DatabaseUsers', headers, rows, 'mongodb_users.xlsx')
