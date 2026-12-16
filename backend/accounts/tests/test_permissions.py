from unittest.mock import patch

from django.contrib.auth.models import Group
from django.test import RequestFactory, TestCase

from accounts.models import User
from accounts.permissions import IsManager


class IsManagerTests(TestCase):
    def setUp(self):
        self.request = RequestFactory().get("/")
        self.permission = IsManager()

    def test_rejects_ordinary_user(self):
        self.request.user = User.objects.create_user(username="customer", password="password")

        self.assertFalse(self.permission.has_permission(self.request, None))

    def test_allows_manager_group_member(self):
        user = User.objects.create_user(username="manager", password="password")
        user.groups.add(Group.objects.create(name="Менеджеры"))
        self.request.user = user

        self.assertTrue(self.permission.has_permission(self.request, None))

    def test_allows_order_editor(self):
        user = User.objects.create_user(username="order-editor", password="password")
        self.request.user = user

        with patch.object(user, "has_perm", return_value=True) as has_perm:
            self.assertTrue(self.permission.has_permission(self.request, None))

        has_perm.assert_called_once_with("orders.change_order")
