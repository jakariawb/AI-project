from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient

from core.models import AuditLog, AutomationTask, ManagedContact, MongoUser, SystemSetting
from core.mongo_sync import set_mongo_user_blocked, sync_mongodb_snapshot


class DjangoAdminPanelTests(TestCase):
    def setUp(self):
        self.User = get_user_model()
        self.admin_user = self.User.objects.create_superuser(
            username='testadmin',
            email='testadmin@example.com',
            password='StrongPassword!2026',
        )
        self.contact = ManagedContact.objects.create(
            owner=self.admin_user,
            name='Friend',
            aliases='বন্ধু',
            preferred_channel='telegram',
        )
        self.task = AutomationTask.objects.create(
            owner=self.admin_user,
            title='Send CV to HR',
            priority='high',
            status='pending',
        )
        self.secret_setting = SystemSetting.objects.create(
            key='SAMPLE_SECRET',
            value='super-secret-value',
            is_secret=True,
        )

    def test_diagnostics_requires_staff_and_renders_when_logged_in(self):
        anon_res = self.client.get(reverse('admin-diagnostics'))
        self.assertEqual(anon_res.status_code, 302)

        self.client.force_login(self.admin_user)
        admin_res = self.client.get('/admin/')
        self.assertEqual(admin_res.status_code, 200)
        self.assertContains(admin_res, 'Results &amp; Delivery Analytics')
        self.assertContains(admin_res, 'System Resources &amp; Health')

        xlsx_export = self.client.get(reverse('admin-export-mongo-users', args=['xlsx']))
        self.assertEqual(xlsx_export.status_code, 200)
        self.assertIn('spreadsheetml', xlsx_export['Content-Type'])

        pdf_export = self.client.get(reverse('admin-export-mongo-users', args=['pdf']))
        self.assertEqual(pdf_export.status_code, 200)
        self.assertEqual(pdf_export['Content-Type'], 'application/pdf')

        diag_res = self.client.get(reverse('admin-diagnostics'))
        self.assertEqual(diag_res.status_code, 200)
        self.assertContains(diag_res, 'Python Runtime')

    def test_admin_xlsx_and_pdf_export_actions(self):
        self.client.force_login(self.admin_user)
        changelist_url = reverse('admin:core_automationtask_changelist')

        xlsx_res = self.client.post(
            changelist_url,
            {'action': 'export_tasks_xlsx', '_selected_action': [str(self.task.pk)]},
        )
        self.assertEqual(xlsx_res.status_code, 200)
        self.assertIn('spreadsheetml', xlsx_res['Content-Type'])

        pdf_res = self.client.post(
            changelist_url,
            {'action': 'export_tasks_pdf', '_selected_action': [str(self.task.pk)]},
        )
        self.assertEqual(pdf_res.status_code, 200)
        self.assertEqual(pdf_res['Content-Type'], 'application/pdf')
        self.assertTrue(pdf_res.content.startswith(b'%PDF'))

    def test_rest_api_auth_and_secret_masking(self):
        api = APIClient()
        unauth = api.get('/api/tasks/')
        self.assertEqual(unauth.status_code, 401)

        api.force_authenticate(user=self.admin_user)
        tasks_res = api.get('/api/tasks/')
        self.assertEqual(tasks_res.status_code, 200)
        self.assertEqual(tasks_res.data['count'], 1)

        settings_res = api.get('/api/settings/')
        self.assertEqual(settings_res.status_code, 200)
        self.assertEqual(settings_res.data['results'][0]['value'], '********')

    def test_init_admin_command_is_idempotent(self):
        call_command('init_admin')
        call_command('init_admin')
        self.assertTrue(self.User.objects.filter(username='admin', is_superuser=True).exists())

    def test_sync_mongodb_snapshot_is_idempotent_and_accessible_in_admin(self):
        snapshot = {
            'success': True,
            'users': [
                {
                    'mongoId': '6b25632a50fc97408514e9dc',
                    'name': 'Jakaria',
                    'email': 'jakaria@example.com',
                    'authProvider': 'firebase',
                    'preferredLanguage': 'Bangla & English',
                    'totalMessages': 12,
                    'totalTokens': 3400,
                }
            ],
            'contacts': [
                {
                    'mongoId': '6b25632a50fc97408514e9dd',
                    'userId': '6b25632a50fc97408514e9dc',
                    'name': 'My Phone',
                    'aliases': 'phone',
                    'preferredChannel': 'phone_link',
                    'isSelfPhone': True,
                }
            ],
            'tasks': [],
            'voiceMessages': [],
            'emailCampaigns': [],
        }
        summary1 = sync_mongodb_snapshot(actor=self.admin_user, snapshot=snapshot)
        summary2 = sync_mongodb_snapshot(actor=self.admin_user, snapshot=snapshot)
        self.assertEqual(summary1['users'], 1)
        self.assertEqual(summary2['users'], 1)
        self.assertEqual(MongoUser.objects.count(), 1)
        self.assertEqual(ManagedContact.objects.filter(mongo_id='6b25632a50fc97408514e9dd').count(), 1)

        self.client.force_login(self.admin_user)
        res = self.client.get('/admin/core/mongouser/')
        self.assertEqual(res.status_code, 200)
        self.assertContains(res, 'jakaria@example.com')

    def test_user_block_and_unblock_updates_status_and_audit_log(self):
        mongo_user = MongoUser.objects.create(
            mongo_id='6b25632a50fc97408514e9de',
            name='Blocked Test',
            email='blocked-test@example.com',
        )
        set_mongo_user_blocked(
            mongo_user,
            blocked=True,
            reason='Policy violation',
            actor=self.admin_user,
            sync_remote=False,
        )
        mongo_user.refresh_from_db()
        self.assertTrue(mongo_user.is_blocked)
        self.assertEqual(mongo_user.blocked_reason, 'Policy violation')
        self.assertIsNotNone(mongo_user.blocked_at)
        self.assertTrue(AuditLog.objects.filter(action='user_blocked').exists())

        set_mongo_user_blocked(
            mongo_user,
            blocked=False,
            reason='',
            actor=self.admin_user,
            sync_remote=False,
        )
        mongo_user.refresh_from_db()
        self.assertFalse(mongo_user.is_blocked)
        self.assertEqual(mongo_user.blocked_reason, '')
        self.assertIsNone(mongo_user.blocked_at)
        self.assertTrue(AuditLog.objects.filter(action='user_unblocked').exists())

        self.client.force_login(self.admin_user)
        changelist = self.client.get('/admin/core/mongouser/')
        self.assertContains(changelist, 'toggle-block')
