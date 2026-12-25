from django.contrib import admin, messages
from django.urls import reverse
from django.utils.html import format_html
from .exports import export_queryset_to_pdf, export_queryset_to_xlsx
from .models import (
    AuditLog,
    AutomationTask,
    EmailCampaignRecord,
    ManagedContact,
    MongoUser,
    SystemSetting,
    VoiceMessageRecord,
)
from .mongo_sync import set_mongo_user_blocked

STATUS_COLORS = {
    'active': '#22c55e',
    'blocked': '#ef4444',
    'completed': '#22c55e',
    'delivered': '#22c55e',
    'sent': '#06b6d4',
    'in_progress': '#3b82f6',
    'partial': '#f59e0b',
    'pending': '#f59e0b',
    'failed': '#ef4444',
    'urgent': '#ef4444',
    'high': '#f59e0b',
    'medium': '#06b6d4',
    'low': '#94a3b8',
}


def render_badge(value: str) -> str:
    color = STATUS_COLORS.get(str(value).lower(), '#64748b')
    return format_html(
        '<span style="background:{};color:#0b1120;padding:2px 8px;border-radius:10px;'
        'font-weight:700;font-size:11px;text-transform:uppercase;">{}</span>',
        color,
        value,
    )


class AuditTrackedAdmin(admin.ModelAdmin):
    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        AuditLog.objects.create(
            actor=request.user,
            action='admin_update' if change else 'admin_create',
            target_model=obj.__class__.__name__,
            detail=str(obj),
        )

    def delete_model(self, request, obj):
        detail = str(obj)
        model_name = obj.__class__.__name__
        super().delete_model(request, obj)
        AuditLog.objects.create(
            actor=request.user,
            action='admin_delete',
            target_model=model_name,
            detail=detail,
        )


@admin.register(MongoUser)
class MongoUserAdmin(admin.ModelAdmin):
    list_display = (
        'name',
        'email',
        'account_status_badge',
        'toggle_block_button',
        'auth_badge',
        'total_messages',
        'blocked_at',
        'synced_at',
    )
    list_filter = ('is_blocked', 'auth_provider', 'preferred_language', 'personality')
    search_fields = ('name', 'email', 'mongo_id', 'phone_number', 'blocked_reason')
    readonly_fields = ('mongo_id', 'blocked_at', 'created_at', 'last_active_at', 'synced_at')
    actions = (
        'block_selected_users',
        'unblock_selected_users',
        'export_mongo_users_xlsx',
        'export_mongo_users_pdf',
    )

    @admin.display(description='Account Status')
    def account_status_badge(self, obj):
        return render_badge('blocked' if obj.is_blocked else 'active')

    @admin.display(description='Block / Unblock')
    def toggle_block_button(self, obj):
        url = reverse('admin-toggle-mongo-user-block', args=[obj.pk])
        if obj.is_blocked:
            return format_html(
                '<a class="button" style="background:#22c55e;color:#0b1120;padding:3px 10px;'
                'border-radius:6px;font-weight:700;text-decoration:none;" href="{}">Unblock</a>',
                url,
            )
        return format_html(
            '<a class="button" style="background:#ef4444;color:#ffffff;padding:3px 10px;'
            'border-radius:6px;font-weight:700;text-decoration:none;" href="{}">Block</a>',
            url,
        )

    @admin.display(description='Auth')
    def auth_badge(self, obj):
        return render_badge(obj.auth_provider)

    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        if change and ('is_blocked' in form.changed_data or 'blocked_reason' in form.changed_data):
            try:
                set_mongo_user_blocked(
                    obj,
                    blocked=obj.is_blocked,
                    reason=obj.blocked_reason,
                    actor=request.user,
                    sync_remote=True,
                )
            except Exception as exc:
                self.message_user(
                    request,
                    f'Saved locally, but MongoDB sync failed: {exc}',
                    level=messages.WARNING,
                )

    @admin.action(description='Block selected database users')
    def block_selected_users(self, request, queryset):
        count = 0
        for u in queryset:
            try:
                set_mongo_user_blocked(u, blocked=True, reason='Blocked by administrator', actor=request.user)
                count += 1
            except Exception as exc:
                self.message_user(request, f'Failed to block {u.email}: {exc}', level=messages.ERROR)
        if count:
            self.message_user(request, f'Blocked {count} user(s) in MongoDB and Admin.')

    @admin.action(description='Unblock selected database users')
    def unblock_selected_users(self, request, queryset):
        count = 0
        for u in queryset:
            try:
                set_mongo_user_blocked(u, blocked=False, reason='', actor=request.user)
                count += 1
            except Exception as exc:
                self.message_user(request, f'Failed to unblock {u.email}: {exc}', level=messages.ERROR)
        if count:
            self.message_user(request, f'Unblocked {count} user(s) in MongoDB and Admin.')

    @admin.action(description='Export selected database users to Excel (.xlsx)')
    def export_mongo_users_xlsx(self, request, queryset):
        headers = ['Name', 'Email', 'Blocked', 'Provider', 'Language', 'Messages', 'Tokens', 'Mongo ID']
        rows = [
            [u.name, u.email, u.is_blocked, u.auth_provider, u.preferred_language, u.total_messages, u.total_tokens, u.mongo_id]
            for u in queryset
        ]
        return export_queryset_to_xlsx('DatabaseUsers', headers, rows, 'mongodb_users.xlsx')

    @admin.action(description='Export selected database users to PDF')
    def export_mongo_users_pdf(self, request, queryset):
        headers = ['Name', 'Email', 'Blocked', 'Provider', 'Messages']
        rows = [
            [u.name, u.email, u.is_blocked, u.auth_provider, u.total_messages]
            for u in queryset
        ]
        return export_queryset_to_pdf('MongoDB Users Report', headers, rows, 'mongodb_users.pdf')


@admin.register(ManagedContact)
class ManagedContactAdmin(AuditTrackedAdmin):
    list_display = ('name', 'owner', 'preferred_channel', 'phone_number', 'is_self_phone', 'updated_at')
    list_filter = ('preferred_channel', 'is_self_phone')
    search_fields = ('name', 'aliases', 'phone_number', 'telegram_chat_id', 'ntfy_topic')
    actions = ('export_contacts_xlsx',)

    @admin.action(description='Export selected contacts to Excel (.xlsx)')
    def export_contacts_xlsx(self, request, queryset):
        headers = ['Name', 'Channel', 'Phone', 'Telegram ID', 'ntfy Topic', 'Self Phone']
        rows = [
            [c.name, c.preferred_channel, c.phone_number, c.telegram_chat_id, c.ntfy_topic, c.is_self_phone]
            for c in queryset
        ]
        return export_queryset_to_xlsx('Contacts', headers, rows, 'contacts.xlsx')


@admin.register(AutomationTask)
class AutomationTaskAdmin(AuditTrackedAdmin):
    list_display = ('title', 'owner', 'priority_badge', 'status_badge', 'alarm_enabled', 'alarm_at', 'repeat_interval')
    list_filter = ('status', 'priority', 'alarm_enabled', 'repeat_interval')
    search_fields = ('title', 'description')
    actions = ('mark_completed', 'export_tasks_xlsx', 'export_tasks_pdf')

    @admin.display(description='Priority')
    def priority_badge(self, obj):
        return render_badge(obj.priority)

    @admin.display(description='Status')
    def status_badge(self, obj):
        return render_badge(obj.status)

    @admin.action(description='Mark selected tasks as completed')
    def mark_completed(self, request, queryset):
        updated = queryset.update(status='completed')
        AuditLog.objects.create(
            actor=request.user,
            action='bulk_complete_tasks',
            target_model='AutomationTask',
            detail=f'Marked {updated} task(s) completed',
        )
        self.message_user(request, f'{updated} task(s) marked completed.')

    @admin.action(description='Export selected tasks to Excel (.xlsx)')
    def export_tasks_xlsx(self, request, queryset):
        headers = ['Title', 'Priority', 'Status', 'Alarm Enabled', 'Alarm Time', 'Repeat']
        rows = [
            [t.title, t.priority, t.status, t.alarm_enabled, t.alarm_at or '', t.repeat_interval]
            for t in queryset
        ]
        return export_queryset_to_xlsx('Tasks', headers, rows, 'automation_tasks.xlsx')

    @admin.action(description='Export selected tasks to PDF')
    def export_tasks_pdf(self, request, queryset):
        headers = ['Title', 'Priority', 'Status', 'Alarm', 'Repeat']
        rows = [[t.title, t.priority, t.status, t.alarm_enabled, t.repeat_interval] for t in queryset]
        return export_queryset_to_pdf('Automation Tasks Report', headers, rows, 'automation_tasks.pdf')


@admin.register(VoiceMessageRecord)
class VoiceMessageRecordAdmin(AuditTrackedAdmin):
    list_display = ('recipient_name', 'owner', 'mode', 'channel', 'status_badge', 'created_at')
    list_filter = ('mode', 'channel', 'status')
    search_fields = ('recipient_name', 'message_text', 'delivery_detail', 'error_message')
    actions = ('export_messages_xlsx',)

    @admin.display(description='Status')
    def status_badge(self, obj):
        return render_badge(obj.status)

    @admin.action(description='Export selected voice logs to Excel (.xlsx)')
    def export_messages_xlsx(self, request, queryset):
        headers = ['Recipient', 'Mode', 'Channel', 'Status', 'Message', 'Created']
        rows = [
            [m.recipient_name, m.mode, m.channel, m.status, m.message_text[:120], m.created_at]
            for m in queryset
        ]
        return export_queryset_to_xlsx('VoiceMessages', headers, rows, 'voice_messages.xlsx')


@admin.register(EmailCampaignRecord)
class EmailCampaignRecordAdmin(AuditTrackedAdmin):
    list_display = ('subject', 'job_role', 'provider', 'status_badge', 'sent_count', 'total_recipients', 'created_at')
    list_filter = ('provider', 'status')
    search_fields = ('subject', 'job_role', 'recipients_csv', 'cv_filename')
    actions = ('export_campaigns_pdf', 'export_campaigns_xlsx')

    @admin.display(description='Status')
    def status_badge(self, obj):
        return render_badge(obj.status)

    @admin.action(description='Export selected campaigns to Excel (.xlsx)')
    def export_campaigns_xlsx(self, request, queryset):
        headers = ['Subject', 'Role', 'Provider', 'Status', 'Sent', 'Total', 'CV']
        rows = [
            [c.subject, c.job_role, c.provider, c.status, c.sent_count, c.total_recipients, c.cv_filename]
            for c in queryset
        ]
        return export_queryset_to_xlsx('EmailCampaigns', headers, rows, 'email_campaigns.xlsx')

    @admin.action(description='Export selected campaigns to PDF')
    def export_campaigns_pdf(self, request, queryset):
        headers = ['Subject', 'Role', 'Provider', 'Status', 'Sent/Total']
        rows = [
            [c.subject, c.job_role, c.provider, c.status, f'{c.sent_count}/{c.total_recipients}']
            for c in queryset
        ]
        return export_queryset_to_pdf('Email Campaigns Report', headers, rows, 'email_campaigns.pdf')


@admin.register(SystemSetting)
class SystemSettingAdmin(AuditTrackedAdmin):
    list_display = ('key', 'masked_value', 'is_secret', 'updated_at')
    search_fields = ('key', 'description')

    @admin.display(description='Value')
    def masked_value(self, obj):
        return '••••••••' if obj.is_secret and obj.value else obj.value[:80]


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ('action', 'target_model', 'actor', 'created_at')
    list_filter = ('action', 'target_model')
    search_fields = ('detail', 'actor__username')
    readonly_fields = ('actor', 'action', 'target_model', 'detail', 'created_at')

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False
