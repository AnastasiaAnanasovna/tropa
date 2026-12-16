from django.db import models


class Department(models.Model):
    name = models.CharField("название", max_length=120, unique=True)
    description = models.TextField("описание", blank=True)
    created_at = models.DateTimeField("создан", auto_now_add=True)
    updated_at = models.DateTimeField("изменён", auto_now=True)

    class Meta:
        ordering = ("name",)
        verbose_name = "отдел"
        verbose_name_plural = "отделы"

    def __str__(self):
        return self.name


class Employee(models.Model):
    department = models.ForeignKey(
        Department,
        verbose_name="отдел",
        on_delete=models.PROTECT,
        related_name="employees",
    )
    first_name = models.CharField("имя", max_length=150)
    last_name = models.CharField("фамилия", max_length=150)
    position = models.CharField("должность", max_length=150)
    is_active = models.BooleanField("работает", default=True)
    created_at = models.DateTimeField("создан", auto_now_add=True)
    updated_at = models.DateTimeField("изменён", auto_now=True)

    class Meta:
        ordering = ("last_name", "first_name")
        verbose_name = "сотрудник"
        verbose_name_plural = "сотрудники"

    def __str__(self):
        return f"{self.last_name} {self.first_name}"

