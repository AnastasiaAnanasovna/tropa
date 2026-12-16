from django.test import TestCase

from employees.models import Department, Employee


class DirectoryAuditLogTests(TestCase):
    def test_employee_creation_and_deletion_are_logged_without_names(self):
        department = Department.objects.create(name="Логистика")

        with self.assertLogs("employees.signals", level="INFO") as captured:
            employee = Employee.objects.create(
                department=department,
                first_name="Секретное имя",
                last_name="Секретная фамилия",
                position="Специалист",
            )
            employee.delete()

        output = " ".join(captured.output)
        self.assertIn("directory_record_created", output)
        self.assertIn("directory_record_deleted", output)
        self.assertNotIn("Секретное имя", output)
        self.assertNotIn("Секретная фамилия", output)
