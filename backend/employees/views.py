from rest_framework.permissions import IsAuthenticated
from rest_framework.viewsets import ModelViewSet

from employees.models import Department, Employee
from employees.permissions import StrictDjangoModelPermissions
from employees.serializers import DepartmentSerializer, EmployeeSerializer


class DepartmentViewSet(ModelViewSet):
    queryset = Department.objects.all()
    serializer_class = DepartmentSerializer
    permission_classes = (IsAuthenticated, StrictDjangoModelPermissions)


class EmployeeViewSet(ModelViewSet):
    queryset = Employee.objects.select_related("department")
    serializer_class = EmployeeSerializer
    permission_classes = (IsAuthenticated, StrictDjangoModelPermissions)

