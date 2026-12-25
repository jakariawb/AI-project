from rest_framework import serializers
from .models import (
    AutomationTask,
    AuditLog,
    EmailCampaignRecord,
    ManagedContact,
    MongoUser,
    SystemSetting,
    VoiceMessageRecord,
)


class MongoUserSerializer(serializers.ModelSerializer):
    class Meta:
        model = MongoUser
        fields = '__all__'


class ManagedContactSerializer(serializers.ModelSerializer):
    class Meta:
        model = ManagedContact
        fields = '__all__'
        read_only_fields = ('owner', 'created_at', 'updated_at')


class AutomationTaskSerializer(serializers.ModelSerializer):
    class Meta:
        model = AutomationTask
        fields = '__all__'
        read_only_fields = ('owner', 'created_at', 'updated_at')


class VoiceMessageRecordSerializer(serializers.ModelSerializer):
    class Meta:
        model = VoiceMessageRecord
        fields = '__all__'
        read_only_fields = ('owner', 'created_at')


class EmailCampaignRecordSerializer(serializers.ModelSerializer):
    class Meta:
        model = EmailCampaignRecord
        fields = '__all__'
        read_only_fields = ('owner', 'created_at')


class SystemSettingSerializer(serializers.ModelSerializer):
    value = serializers.SerializerMethodField()

    class Meta:
        model = SystemSetting
        fields = ('id', 'key', 'value', 'is_secret', 'description', 'updated_at')

    def get_value(self, obj):
        return '********' if obj.is_secret and obj.value else obj.value


class AuditLogSerializer(serializers.ModelSerializer):
    actor_username = serializers.CharField(source='actor.username', read_only=True)

    class Meta:
        model = AuditLog
        fields = ('id', 'actor', 'actor_username', 'action', 'target_model', 'detail', 'created_at')
