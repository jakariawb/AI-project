import json
import subprocess
from django.conf import settings
from django.contrib.auth import get_user_model
from django.utils import timezone
from django.utils.dateparse import parse_datetime

from .models import (
    AuditLog,
    AutomationTask,
    EmailCampaignRecord,
    ManagedContact,
    MongoUser,
    VoiceMessageRecord,
)


def _parse_dt(value):
    if not value:
        return None
    return parse_datetime(str(value))


def fetch_mongodb_snapshot() -> dict:
    bridge_script = settings.REPO_ROOT / 'backend' / 'scripts' / 'adminBridge.js'
    if not bridge_script.exists():
        raise FileNotFoundError(f'Bridge script not found at {bridge_script}')

    proc = subprocess.run(
        ['node', str(bridge_script)],
        cwd=str(settings.REPO_ROOT / 'backend'),
        capture_output=True,
        text=True,
        timeout=25,
        encoding='utf-8',
    )
    raw = (proc.stdout or '').strip()
    if not raw:
        raise RuntimeError(proc.stderr.strip() or 'Empty response from MongoDB bridge.')

    data = json.loads(raw)
    if not data.get('success'):
        raise RuntimeError(data.get('error') or proc.stderr.strip() or 'MongoDB export failed.')
    return data


def push_block_status_to_mongodb(mongo_id: str, blocked: bool, reason: str = '') -> dict:
    bridge_script = settings.REPO_ROOT / 'backend' / 'scripts' / 'adminBridge.js'
    if not bridge_script.exists():
        raise FileNotFoundError(f'Bridge script not found at {bridge_script}')

    proc = subprocess.run(
        ['node', str(bridge_script), '--stdin'],
        cwd=str(settings.REPO_ROOT / 'backend'),
        input=json.dumps({
            'action': 'set_block',
            'mongoId': mongo_id,
            'blocked': bool(blocked),
            'reason': str(reason or '').strip(),
        }),
        capture_output=True,
        text=True,
        timeout=25,
        encoding='utf-8',
    )
    raw = (proc.stdout or '').strip()
    if not raw:
        raise RuntimeError(proc.stderr.strip() or 'Empty response from MongoDB bridge.')

    data = json.loads(raw)
    if not data.get('success'):
        raise RuntimeError(data.get('error') or proc.stderr.strip() or 'Failed to update block status in MongoDB.')
    return data


def set_mongo_user_blocked(
    mongo_user: MongoUser,
    blocked: bool,
    reason: str = '',
    actor=None,
    sync_remote: bool = True,
) -> MongoUser:
    clean_reason = str(reason or '').strip() if blocked else ''
    remote_user = {}
    if sync_remote and mongo_user.mongo_id:
        res = push_block_status_to_mongodb(mongo_user.mongo_id, blocked, clean_reason)
        remote_user = res.get('user') or {}

    mongo_user.is_blocked = bool(blocked)
    mongo_user.blocked_reason = remote_user.get('blockedReason', clean_reason) if blocked else ''
    mongo_user.blocked_at = (
        _parse_dt(remote_user.get('blockedAt')) or timezone.now()
        if blocked
        else None
    )
    mongo_user.save(update_fields=['is_blocked', 'blocked_reason', 'blocked_at', 'synced_at'])

    AuditLog.objects.create(
        actor=actor,
        action='user_blocked' if blocked else 'user_unblocked',
        target_model='MongoUser',
        detail=f'{mongo_user.email} ({mongo_user.mongo_id})' + (f' - {mongo_user.blocked_reason}' if mongo_user.blocked_reason else ''),
    )
    return mongo_user


def sync_mongodb_snapshot(actor=None, snapshot: dict | None = None) -> dict:
    data = snapshot if snapshot is not None else fetch_mongodb_snapshot()
    User = get_user_model()
    fallback_owner = actor or User.objects.filter(is_superuser=True).first() or User.objects.first()

    mongo_user_map: dict[str, MongoUser] = {}
    for u in data.get('users', []):
        obj, _ = MongoUser.objects.update_or_create(
            mongo_id=u['mongoId'],
            defaults={
                'name': str(u.get('name') or 'User')[:100],
                'email': str(u.get('email') or f"{u['mongoId']}@local").lower(),
                'auth_provider': str(u.get('authProvider') or 'local')[:24],
                'preferred_language': str(u.get('preferredLanguage') or 'English')[:40],
                'is_blocked': bool(u.get('isBlocked', False)),
                'blocked_reason': str(u.get('blockedReason') or '')[:300],
                'blocked_at': _parse_dt(u.get('blockedAt')),
                'phone_number': str(u.get('phoneNumber') or '')[:32],
                'personality': str(u.get('personality') or 'professional')[:32],
                'total_messages': int(u.get('totalMessages') or 0),
                'total_tokens': int(u.get('totalTokens') or 0),
                'last_active_at': _parse_dt(u.get('lastActiveAt')),
                'created_at': _parse_dt(u.get('createdAt')),
            },
        )
        mongo_user_map[u['mongoId']] = obj

    for c in data.get('contacts', []):
        ManagedContact.objects.update_or_create(
            mongo_id=c['mongoId'],
            defaults={
                'mongo_user': mongo_user_map.get(c.get('userId')),
                'owner': fallback_owner,
                'name': str(c.get('name') or 'Contact')[:80],
                'aliases': str(c.get('aliases') or '')[:255],
                'phone_number': str(c.get('phoneNumber') or '')[:32],
                'telegram_chat_id': str(c.get('telegramChatId') or '')[:80],
                'ntfy_topic': str(c.get('ntfyTopic') or '')[:120],
                'preferred_channel': str(c.get('preferredChannel') or 'auto')[:20],
                'is_self_phone': bool(c.get('isSelfPhone', False)),
            },
        )

    for t in data.get('tasks', []):
        AutomationTask.objects.update_or_create(
            mongo_id=t['mongoId'],
            defaults={
                'mongo_user': mongo_user_map.get(t.get('userId')),
                'owner': fallback_owner,
                'title': str(t.get('title') or 'Untitled Task')[:200],
                'description': str(t.get('description') or ''),
                'priority': str(t.get('priority') or 'medium')[:16],
                'status': str(t.get('status') or 'pending')[:20],
                'alarm_at': _parse_dt(t.get('alarmAt')),
                'repeat_interval': str(t.get('alarmRepeat') or 'none')[:16],
                'alarm_enabled': bool(t.get('alarmEnabled', False)),
            },
        )

    for m in data.get('voiceMessages', []):
        VoiceMessageRecord.objects.update_or_create(
            mongo_id=m['mongoId'],
            defaults={
                'mongo_user': mongo_user_map.get(m.get('userId')),
                'owner': fallback_owner,
                'recipient_name': str(m.get('recipientName') or 'My Phone')[:80],
                'message_text': str(m.get('messageText') or ''),
                'mode': 'voice' if m.get('mode') == 'voice' else 'text',
                'channel': str(m.get('channel') or 'auto')[:20],
                'status': str(m.get('status') or 'pending')[:16],
                'delivery_detail': str(m.get('deliveryDetail') or '')[:300],
                'error_message': str(m.get('errorMessage') or '')[:300],
            },
        )

    for e in data.get('emailCampaigns', []):
        EmailCampaignRecord.objects.update_or_create(
            mongo_id=e['mongoId'],
            defaults={
                'mongo_user': mongo_user_map.get(e.get('userId')),
                'owner': fallback_owner,
                'job_role': str(e.get('jobRole') or '')[:120],
                'subject': str(e.get('subject') or 'Campaign')[:240],
                'body': str(e.get('body') or ''),
                'cv_filename': str(e.get('cvOriginalName') or '')[:255],
                'provider': 'gmail_api' if e.get('provider') == 'gmail_api' else 'smtp',
                'recipients_csv': str(e.get('recipientsCsv') or ''),
                'total_recipients': int(e.get('totalRecipients') or 0),
                'sent_count': int(e.get('sentCount') or 0),
                'failed_count': int(e.get('failedCount') or 0),
                'status': str(e.get('status') or 'pending')[:16],
                'error_message': str(e.get('errorMessage') or '')[:400],
            },
        )

    summary = {
        'users': len(data.get('users', [])),
        'contacts': len(data.get('contacts', [])),
        'tasks': len(data.get('tasks', [])),
        'voice_messages': len(data.get('voiceMessages', [])),
        'email_campaigns': len(data.get('emailCampaigns', [])),
    }

    AuditLog.objects.create(
        actor=fallback_owner,
        action='mongo_sync',
        target_model='MongoUser',
        detail=json.dumps(summary),
    )
    return summary
