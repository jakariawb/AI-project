from django.conf import settings
from django.db import models


class MongoUser(models.Model):
    mongo_id = models.CharField(max_length=64, unique=True)
    name = models.CharField(max_length=100)
    email = models.EmailField(unique=True)
    auth_provider = models.CharField(max_length=24, default='local')
    preferred_language = models.CharField(max_length=40, default='English')
    is_blocked = models.BooleanField(default=False)
    blocked_reason = models.CharField(max_length=300, blank=True)
    blocked_at = models.DateTimeField(null=True, blank=True)
    phone_number = models.CharField(max_length=32, blank=True)
    personality = models.CharField(max_length=32, default='professional')
    total_messages = models.PositiveIntegerField(default=0)
    total_tokens = models.PositiveIntegerField(default=0)
    last_active_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(null=True, blank=True)
    synced_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at', 'email']
        verbose_name = 'Database User (MongoDB)'
        verbose_name_plural = 'Database Users (MongoDB)'

    def __str__(self) -> str:
        return f'{self.name} <{self.email}>'


class ManagedContact(models.Model):
    CHANNEL_CHOICES = [
        ('auto', 'Auto'),
        ('phone_link', 'Phone Link'),
        ('telegram', 'Telegram'),
        ('ntfy', 'ntfy Push'),
        ('whatsapp', 'WhatsApp'),
        ('sms', 'SMS'),
    ]

    mongo_id = models.CharField(max_length=64, null=True, blank=True, unique=True)
    mongo_user = models.ForeignKey(
        MongoUser,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='contacts',
    )
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='managed_contacts',
    )
    name = models.CharField(max_length=80)
    aliases = models.CharField(max_length=255, blank=True, help_text='Comma-separated aliases (e.g. friend, বন্ধু)')
    phone_number = models.CharField(max_length=32, blank=True)
    telegram_chat_id = models.CharField(max_length=80, blank=True)
    ntfy_topic = models.CharField(max_length=120, blank=True)
    preferred_channel = models.CharField(max_length=20, choices=CHANNEL_CHOICES, default='auto')
    is_self_phone = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-is_self_phone', 'name']
        verbose_name = 'Phone Contact'
        verbose_name_plural = 'Phone Contacts'

    def __str__(self) -> str:
        return f'{self.name} ({self.preferred_channel})'


class AutomationTask(models.Model):
    PRIORITY_CHOICES = [
        ('low', 'Low'),
        ('medium', 'Medium'),
        ('high', 'High'),
        ('urgent', 'Urgent'),
    ]
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('in_progress', 'In Progress'),
        ('completed', 'Completed'),
    ]
    REPEAT_CHOICES = [
        ('none', 'One-Time'),
        ('hourly', 'Hourly'),
        ('daily', 'Daily'),
        ('weekdays', 'Weekdays'),
    ]

    mongo_id = models.CharField(max_length=64, null=True, blank=True, unique=True)
    mongo_user = models.ForeignKey(
        MongoUser,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='tasks',
    )
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='automation_tasks',
    )
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    priority = models.CharField(max_length=16, choices=PRIORITY_CHOICES, default='medium')
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='pending')
    alarm_at = models.DateTimeField(null=True, blank=True)
    repeat_interval = models.CharField(max_length=16, choices=REPEAT_CHOICES, default='none')
    alarm_enabled = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']
        verbose_name = 'Automation Task'
        verbose_name_plural = 'Automation Tasks'

    def __str__(self) -> str:
        return f'{self.title} [{self.status}]'


class VoiceMessageRecord(models.Model):
    MODE_CHOICES = [('text', 'Text'), ('voice', 'Voice Audio')]
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('sent', 'Sent'),
        ('delivered', 'Delivered'),
        ('failed', 'Failed'),
    ]

    mongo_id = models.CharField(max_length=64, null=True, blank=True, unique=True)
    mongo_user = models.ForeignKey(
        MongoUser,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='voice_messages',
    )
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='voice_records',
    )
    contact = models.ForeignKey(
        ManagedContact,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='message_records',
    )
    recipient_name = models.CharField(max_length=80)
    message_text = models.TextField()
    mode = models.CharField(max_length=12, choices=MODE_CHOICES, default='text')
    channel = models.CharField(max_length=20, default='auto')
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default='pending')
    delivery_detail = models.CharField(max_length=300, blank=True)
    error_message = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        verbose_name = 'Voice-to-Phone Message'
        verbose_name_plural = 'Voice-to-Phone Messages'

    def __str__(self) -> str:
        return f'{self.recipient_name} ({self.mode} - {self.status})'


class EmailCampaignRecord(models.Model):
    PROVIDER_CHOICES = [('smtp', 'Gmail / Custom SMTP'), ('gmail_api', 'Gmail REST API')]
    STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('completed', 'Completed'),
        ('partial', 'Partial'),
        ('failed', 'Failed'),
    ]

    mongo_id = models.CharField(max_length=64, null=True, blank=True, unique=True)
    mongo_user = models.ForeignKey(
        MongoUser,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='email_campaigns',
    )
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='email_campaigns',
    )
    job_role = models.CharField(max_length=120, blank=True)
    subject = models.CharField(max_length=240)
    body = models.TextField()
    cv_filename = models.CharField(max_length=255, blank=True)
    provider = models.CharField(max_length=20, choices=PROVIDER_CHOICES, default='smtp')
    recipients_csv = models.TextField(help_text='Comma or newline separated recipient addresses')
    total_recipients = models.PositiveIntegerField(default=0)
    sent_count = models.PositiveIntegerField(default=0)
    failed_count = models.PositiveIntegerField(default=0)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default='pending')
    error_message = models.CharField(max_length=400, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        verbose_name = 'Email Campaign'
        verbose_name_plural = 'Email Campaigns'

    def __str__(self) -> str:
        return f'{self.subject} ({self.sent_count}/{self.total_recipients})'


class SystemSetting(models.Model):
    key = models.CharField(max_length=80, unique=True)
    value = models.TextField(blank=True)
    is_secret = models.BooleanField(default=False)
    description = models.CharField(max_length=255, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['key']
        verbose_name = 'System Setting'
        verbose_name_plural = 'System Settings'

    def __str__(self) -> str:
        return self.key


class AuditLog(models.Model):
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='audit_logs',
    )
    action = models.CharField(max_length=80)
    target_model = models.CharField(max_length=80, blank=True)
    detail = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        verbose_name = 'Admin Audit Log'
        verbose_name_plural = 'Admin Audit Logs'

    def __str__(self) -> str:
        return f'{self.action} ({self.target_model})'
