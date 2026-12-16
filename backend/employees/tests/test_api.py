from accounts.models import User
from django.contrib.auth.models import Permission
from django.contrib.contenttypes.models import ContentType
from django.test import TestCase
from django.urls import reverse

from employees.models import Department, Employee


class EmployeeApiPermissionTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.department = Department.objects.create(name="Склад")
        cls.employee = Employee.objects.create(
            department=cls.department,
            first_name="Тест",
            last_name="Сотрудник",
            position="Кладовщик",
        )
        cls.user = User.objects.create_user(username="customer", password="password")

    def setUp(self):
        self.client.force_login(self.user)

    def test_get_is_forbidden_without_view_permission(self):
        response = self.client.get(reverse("employee-list"))

        self.assertEqual(response.status_code, 403)

    def test_get_is_allowed_with_view_permission(self):
        content_type = ContentType.objects.get_for_model(Employee)
        permission = Permission.objects.get(
            content_type=content_type,
            codename="view_employee",
        )
        self.user.user_permissions.add(permission)

        response = self.client.get(reverse("employee-list"))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()[0]["id"], self.employee.pk)
