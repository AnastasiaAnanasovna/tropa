import logging

from django.db.models.signals import post_delete, post_save

from employees.models import Department, Employee

logger = logging.getLogger(__name__)


def _log_created(sender, instance, created, **_kwargs):
    if created:
        logger.info(
            "directory_record_created",
            extra={"model": sender._meta.label_lower, "object_id": instance.pk},
        )


def _log_deleted(sender, instance, **_kwargs):
    logger.info(
        "directory_record_deleted",
        extra={"model": sender._meta.label_lower, "object_id": instance.pk},
    )


post_save.connect(_log_created, sender=Department, dispatch_uid="department_created_audit")
post_save.connect(_log_created, sender=Employee, dispatch_uid="employee_created_audit")
post_delete.connect(_log_deleted, sender=Department, dispatch_uid="department_deleted_audit")
post_delete.connect(_log_deleted, sender=Employee, dispatch_uid="employee_deleted_audit")

