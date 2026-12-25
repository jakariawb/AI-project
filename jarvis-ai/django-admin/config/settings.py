import os
from datetime import timedelta
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BASE_DIR.parent

load_dotenv(BASE_DIR / '.env')
load_dotenv(REPO_ROOT / 'backend' / '.env')

SECRET_KEY = os.getenv(
    'DJANGO_SECRET_KEY',
    'django-insecure-dev-only-change-before-production-9f8a7c6d5e4b3a21',
)
DEBUG = os.getenv('DJANGO_DEBUG', 'true').lower() in ('1', 'true', 'yes')
ALLOWED_HOSTS = [
    h.strip()
    for h in os.getenv('DJANGO_ALLOWED_HOSTS', '127.0.0.1,localhost').split(',')
    if h.strip()
]

NEXUS_BACKEND_URL = os.getenv('NEXUS_BACKEND_URL', 'http://127.0.0.1:5000').rstrip('/')

INSTALLED_APPS = [
    'jazzmin',
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    'corsheaders',
    'django_filters',
    'rest_framework',
    'rest_framework_simplejwt',
    'drf_spectacular',
    'core',
]

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'corsheaders.middleware.CorsMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'config.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [BASE_DIR / 'templates'],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.debug',
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'config.wsgi.application'

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.sqlite3',
        'NAME': BASE_DIR / 'db.sqlite3',
    }
}

AUTH_PASSWORD_VALIDATORS = [
    {'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator'},
    {'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator'},
    {'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator'},
    {'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator'},
]

LANGUAGE_CODE = 'en-us'
TIME_ZONE = 'Asia/Dhaka'
USE_I18N = True
USE_TZ = True

STATIC_URL = 'static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'
DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

CORS_ALLOWED_ORIGINS = [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:5000',
    'http://127.0.0.1:5000',
]

REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': (
        'rest_framework_simplejwt.authentication.JWTAuthentication',
        'rest_framework.authentication.SessionAuthentication',
    ),
    'DEFAULT_PERMISSION_CLASSES': (
        'rest_framework.permissions.IsAuthenticated',
    ),
    'DEFAULT_FILTER_BACKENDS': (
        'django_filters.rest_framework.DjangoFilterBackend',
        'rest_framework.filters.SearchFilter',
        'rest_framework.filters.OrderingFilter',
    ),
    'DEFAULT_SCHEMA_CLASS': 'drf_spectacular.openapi.AutoSchema',
    'DEFAULT_PAGINATION_CLASS': 'rest_framework.pagination.PageNumberPagination',
    'PAGE_SIZE': 25,
}

SIMPLE_JWT = {
    'ACCESS_TOKEN_LIFETIME': timedelta(hours=4),
    'REFRESH_TOKEN_LIFETIME': timedelta(days=7),
}

SPECTACULAR_SETTINGS = {
    'TITLE': 'Personal Assistant — Django Admin & Operations API',
    'DESCRIPTION': 'Admin management API for tasks, contacts, phone message logs, email campaigns, and Python service diagnostics.',
    'VERSION': '1.0.0',
}

JAZZMIN_SETTINGS = {
    'site_title': 'Personal Assistant Admin',
    'site_header': 'Personal Assistant Control Panel',
    'site_brand': 'Admin Console',
    'welcome_sign': 'Welcome to Personal Assistant Django Admin',
    'copyright': 'Personal Assistant (Python + Django 6)',
    'search_model': ['core.MongoUser', 'auth.User', 'core.ManagedContact', 'core.AutomationTask'],
    'topmenu_links': [
        {'name': 'Dashboard', 'url': 'admin:index', 'permissions': ['auth.view_user']},
        {'name': 'Sync MongoDB', 'url': 'admin-sync-mongodb', 'permissions': ['auth.view_user']},
        {'name': 'System Diagnostics', 'url': 'admin-diagnostics', 'permissions': ['auth.view_user']},
        {'name': 'API Docs (Swagger)', 'url': 'swagger-ui', 'permissions': ['auth.view_user']},
    ],
    'usermenu_links': [
        {'name': 'System Diagnostics', 'url': 'admin-diagnostics', 'icon': 'fas fa-heartbeat'},
    ],
    'show_sidebar': True,
    'navigation_expanded': True,
    'icons': {
        'auth': 'fas fa-users-cog',
        'auth.user': 'fas fa-user-shield',
        'auth.Group': 'fas fa-users',
        'core.MongoUser': 'fas fa-database',
        'core.ManagedContact': 'fas fa-address-book',
        'core.AutomationTask': 'fas fa-tasks',
        'core.VoiceMessageRecord': 'fas fa-microphone-alt',
        'core.EmailCampaignRecord': 'fas fa-envelope-open-text',
        'core.SystemSetting': 'fas fa-sliders-h',
        'core.AuditLog': 'fas fa-clipboard-list',
    },
    'default_icon_parents': 'fas fa-chevron-circle-right',
    'default_icon_children': 'fas fa-circle',
    'custom_links': {
        'core': [
            {
                'name': 'Sync MongoDB Data',
                'url': 'admin-sync-mongodb',
                'icon': 'fas fa-sync-alt',
                'permissions': ['auth.view_user'],
            },
            {
                'name': 'Python & Backend Diagnostics',
                'url': 'admin-diagnostics',
                'icon': 'fas fa-stethoscope',
                'permissions': ['auth.view_user'],
            },
            {
                'name': 'Swagger API Docs',
                'url': 'swagger-ui',
                'icon': 'fas fa-book-open',
                'permissions': ['auth.view_user'],
            },
        ]
    },
    'changeform_format': 'horizontal_tabs',
    'default_theme_mode': 'dark',
}

JAZZMIN_UI_TWEAKS = {
    'theme': 'darkly',
    'navbar': 'navbar-dark',
    'sidebar': 'sidebar-dark-info',
    'accent': 'accent-info',
    'brand_colour': 'navbar-dark',
    'sidebar_nav_small_text': False,
    'button_classes': {
        'primary': 'btn-info',
        'secondary': 'btn-secondary',
        'info': 'btn-info',
        'warning': 'btn-warning',
        'danger': 'btn-danger',
        'success': 'btn-success',
    },
}
