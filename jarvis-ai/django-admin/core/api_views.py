from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from .models import (
    AutomationTask,
    AuditLog,
    EmailCampaignRecord,
    ManagedContact,
    MongoUser,
    SystemSetting,
    VoiceMessageRecord,
)
from .mongo_sync import set_mongo_user_blocked
from .serializers import (
    AuditLogSerializer,
    AutomationTaskSerializer,
    EmailCampaignRecordSerializer,
    ManagedContactSerializer,
    MongoUserSerializer,
    SystemSettingSerializer,
    VoiceMessageRecordSerializer,
)


class OwnerScopedModelViewSet(viewsets.ModelViewSet):
    """Scopes queryset to the logged-in user unless staff/superuser."""

    def get_queryset(self):
        qs = super().get_queryset()
        if self.request.user.is_staff or self.request.user.is_superuser:
            return qs
        return qs.filter(owner=self.request.user)

    def perform_create(self, serializer):
        instance = serializer.save(owner=self.request.user)
        AuditLog.objects.create(
            actor=self.request.user,
            action='api_create',
            target_model=instance.__class__.__name__,
            detail=str(instance),
        )


class ManagedContactViewSet(OwnerScopedModelViewSet):
    queryset = ManagedContact.objects.all()
    serializer_class = ManagedContactSerializer
    filterset_fields = ('preferred_channel', 'is_self_phone')
    search_fields = ('name', 'aliases', 'phone_number')


class AutomationTaskViewSet(OwnerScopedModelViewSet):
    queryset = AutomationTask.objects.all()
    serializer_class = AutomationTaskSerializer
    filterset_fields = ('status', 'priority', 'alarm_enabled')
    search_fields = ('title', 'description')


class VoiceMessageRecordViewSet(OwnerScopedModelViewSet):
    queryset = VoiceMessageRecord.objects.all()
    serializer_class = VoiceMessageRecordSerializer
    filterset_fields = ('mode', 'channel', 'status')
    search_fields = ('recipient_name', 'message_text')


class EmailCampaignRecordViewSet(OwnerScopedModelViewSet):
    queryset = EmailCampaignRecord.objects.all()
    serializer_class = EmailCampaignRecordSerializer
    filterset_fields = ('provider', 'status')
    search_fields = ('subject', 'job_role', 'recipients_csv')


class MongoUserViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = MongoUser.objects.all()
    serializer_class = MongoUserSerializer
    permission_classes = [permissions.IsAdminUser]
    filterset_fields = ('is_blocked', 'auth_provider', 'preferred_language')
    search_fields = ('name', 'email', 'mongo_id')

    @action(detail=True, methods=['post'])
    def block(self, request, pk=None):
        user_obj = self.get_object()
        reason = request.data.get('reason', 'Blocked by administrator')
        try:
            updated = set_mongo_user_blocked(user_obj, blocked=True, reason=reason, actor=request.user)
            return Response(self.get_serializer(updated).data)
        except Exception as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_502_BAD_GATEWAY)

    @action(detail=True, methods=['post'])
    def unblock(self, request, pk=None):
        user_obj = self.get_object()
        try:
            updated = set_mongo_user_blocked(user_obj, blocked=False, reason='', actor=request.user)
            return Response(self.get_serializer(updated).data)
        except Exception as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_502_BAD_GATEWAY)


class SystemSettingViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = SystemSetting.objects.all()
    serializer_class = SystemSettingSerializer
    permission_classes = [permissions.IsAdminUser]


class AuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = AuditLog.objects.select_related('actor').all()
    serializer_class = AuditLogSerializer
    permission_classes = [permissions.IsAdminUser]
