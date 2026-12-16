from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    """Application user with an optional link to an employee profile."""

    phone = models.CharField("телефон", max_length=32, blank=True)
    employee = models.OneToOneField(
        "employees.Employee",
        verbose_name="сотрудник",
        on_delete=models.SET_NULL,
        related_name="user",
        null=True,
        blank=True,
    )

