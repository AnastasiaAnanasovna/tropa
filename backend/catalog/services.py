from django.db import transaction
from django.utils import timezone

from catalog.models import Review


class ReviewError(ValueError):
    pass


def create_review(*, product, author, rating, text):
    review, created = Review.objects.get_or_create(
        product=product,
        author=author,
        defaults={"rating": rating, "text": text},
    )
    if not created:
        raise ReviewError("Вы уже оставили отзыв на этот товар.")
    return review


@transaction.atomic
def moderate_review(*, review_id, moderator, status):
    review = Review.objects.select_for_update().get(pk=review_id)
    if review.status == status:
        return review
    if review.status != Review.Status.PENDING:
        raise ReviewError("Модерация этого отзыва уже завершена.")
    review.status = status
    review.moderated_by = moderator
    review.moderated_at = timezone.now()
    review.save(update_fields=["status", "moderated_by", "moderated_at"])
    return review
