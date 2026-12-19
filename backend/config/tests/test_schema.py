from io import StringIO

import yaml
from django.core.management import call_command
from django.test import SimpleTestCase


class OpenAPIContractTests(SimpleTestCase):
    def test_schema_is_valid_and_describes_public_routes(self):
        rendered = StringIO()
        call_command("spectacular", validate=True, fail_on_warn=True, stdout=rendered)
        schema = yaml.safe_load(rendered.getvalue())
        paths = schema["paths"]
        self.assertIn("/api/auth/token/refresh/", paths)
        self.assertIn("jwtAuth", schema["components"]["securitySchemes"])
        review_path = paths["/api/catalog/products/{slug}/reviews/"]
        self.assertIn("201", review_path["post"]["responses"])
        self.assertIn("200", review_path["get"]["responses"])
        self.assertIn("can_review", schema["components"]["schemas"]["ProductDetail"]["properties"])
        self.assertIn(
            "multipart/form-data", paths["/api/manager/products/"]["post"]["requestBody"]["content"]
        )
        self.assertIn("/api/cart/merge/", paths)
        self.assertIn("/api/manager/orders/{id}/status/", paths)
        self.assertIn("201", paths["/api/orders/"]["post"]["responses"])
        schemas = schema["components"]["schemas"]
        self.assertIn("allowed_transitions", schemas["ManagerOrderOutput"]["properties"])
        self.assertNotIn("allowed_transitions", schemas["OrderOutput"]["properties"])
