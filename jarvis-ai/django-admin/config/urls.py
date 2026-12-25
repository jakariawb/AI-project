from django.contrib import admin
from django.urls import include, path
from django.views.generic import RedirectView
from drf_spectacular.views import SpectacularAPIView, SpectacularRedocView, SpectacularSwaggerView
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from core.api_views import (
    AuditLogViewSet,
    AutomationTaskViewSet,
    EmailCampaignRecordViewSet,
    ManagedContactViewSet,
    MongoUserViewSet,
    SystemSettingViewSet,
    VoiceMessageRecordViewSet,
)
from core.views import (
    diagnostics_view,
    export_mongo_users_view,
    sync_mongodb_view,
    toggle_mongo_user_block_view,
)

router = DefaultRouter()
router.register(r'mongo-users', MongoUserViewSet, basename='mongo-user')
router.register(r'contacts', ManagedContactViewSet, basename='contact')
router.register(r'tasks', AutomationTaskViewSet, basename='task')
router.register(r'voice-messages', VoiceMessageRecordViewSet, basename='voice-message')
router.register(r'email-campaigns', EmailCampaignRecordViewSet, basename='email-campaign')
router.register(r'settings', SystemSettingViewSet, basename='setting')
router.register(r'audit-logs', AuditLogViewSet, basename='audit-log')

urlpatterns = [
    path('', RedirectView.as_view(url='/admin/', permanent=False)),
    path('admin/diagnostics/', diagnostics_view, name='admin-diagnostics'),
    path('admin/sync-mongodb/', sync_mongodb_view, name='admin-sync-mongodb'),
    path('admin/mongo-users/<int:pk>/toggle-block/', toggle_mongo_user_block_view, name='admin-toggle-mongo-user-block'),
    path('admin/mongo-users/export/<str:fmt>/', export_mongo_users_view, name='admin-export-mongo-users'),
    path('admin/', admin.site.urls),
    path('api/', include(router.urls)),
    path('api/token/', TokenObtainPairView.as_view(), name='token_obtain_pair'),
    path('api/token/refresh/', TokenRefreshView.as_view(), name='token_refresh'),
    path('api/schema/', SpectacularAPIView.as_view(), name='schema'),
    path('api/docs/', SpectacularSwaggerView.as_view(url_name='schema'), name='swagger-ui'),
    path('api/redoc/', SpectacularRedocView.as_view(url_name='schema'), name='redoc'),
]
