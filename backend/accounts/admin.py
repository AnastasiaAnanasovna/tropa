from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from accounts.models import User


@admin.register(User)
class CustomUserAdmin(UserAdmin):
    fieldsets = (*UserAdmin.fieldsets, ("Профиль", {"fields": ("phone", "employee")}))
    add_fieldsets = (*UserAdmin.add_fieldsets, ("Профиль", {"fields": ("phone", "employee")}))
    list_select_related = ("employee",)

