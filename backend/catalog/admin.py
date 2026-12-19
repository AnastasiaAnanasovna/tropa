from django import forms
from django.contrib import admin

from catalog.models import Category


class CategoryForm(forms.ModelForm):
    class Meta:
        model = Category
        fields = ("name", "slug", "parent")

    def clean_parent(self):
        parent = self.cleaned_data["parent"]
        if self.instance.pk and parent:
            if parent.pk == self.instance.pk or parent.pk in self.instance.get_descendant_ids():
                raise forms.ValidationError(
                    "Категорию нельзя вложить в неё саму или её подкатегорию."
                )
        return parent


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    form = CategoryForm
    list_display = ("name", "slug", "parent")
    list_select_related = ("parent",)
    search_fields = ("name", "slug")
