from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group, Permission
from django.contrib.contenttypes.models import ContentType
from django.test import TestCase
from rest_framework.response import Response
from rest_framework.test import APIRequestFactory, force_authenticate
from rest_framework.views import APIView

from apps.menu.models import MenuItem
from apps.staff.models import StaffProfile
from apps.staff.permissions import HasHavenStaffPermission


class MenuAdminProbe(APIView):
    permission_classes = [HasHavenStaffPermission]
    required_permission = "menu.view_menuitem"

    def get(self, request):
        return Response({"allowed": True})


class StaffRolePermissionTests(TestCase):
    def setUp(self):
        content_type = ContentType.objects.get_for_model(MenuItem)
        self.permission = Permission.objects.get(
            content_type=content_type,
            codename="view_menuitem",
        )
        self.factory = APIRequestFactory()

    def test_active_staff_group_permission_is_required(self):
        user_model = get_user_model()
        staff_user = user_model.objects.create_user(
            username="kitchen-staff",
            password="secret",
            is_staff=True,
        )
        group = Group.objects.create(name="Haven Kitchen")
        group.permissions.add(self.permission)
        staff_user.groups.add(group)
        StaffProfile.objects.create(
            user=staff_user,
            role=StaffProfile.Role.KITCHEN,
        )
        allowed_request = self.factory.get("/api/v1/admin/menu/")
        force_authenticate(allowed_request, user=staff_user)

        response = MenuAdminProbe.as_view()(allowed_request)

        self.assertEqual(response.status_code, 200)

        unassigned_user = user_model.objects.create_user(
            username="unassigned-staff",
            password="secret",
            is_staff=True,
        )
        StaffProfile.objects.create(
            user=unassigned_user,
            role=StaffProfile.Role.KITCHEN,
        )
        denied_request = self.factory.get("/api/v1/admin/menu/")
        force_authenticate(denied_request, user=unassigned_user)

        response = MenuAdminProbe.as_view()(denied_request)

        self.assertEqual(response.status_code, 403)

    def test_inactive_staff_profile_is_denied_even_with_group_permission(self):
        user = get_user_model().objects.create_user(
            username="inactive-staff",
            password="secret",
            is_staff=True,
        )
        group = Group.objects.create(name="Inactive Kitchen")
        group.permissions.add(self.permission)
        user.groups.add(group)
        StaffProfile.objects.create(
            user=user,
            role=StaffProfile.Role.KITCHEN,
            is_active=False,
        )
        request = self.factory.get("/api/v1/admin/menu/")
        force_authenticate(request, user=user)

        response = MenuAdminProbe.as_view()(request)

        self.assertEqual(response.status_code, 403)
