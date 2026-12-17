from rest_framework.permissions import BasePermission

from apps.staff.models import StaffProfile


class HasHavenStaffPermission(BasePermission):
    def has_permission(self, request, view):
        user = request.user
        permission = getattr(view, "required_permission", "")
        if not user.is_authenticated or not user.is_staff or not permission:
            return False
        profile = StaffProfile.objects.filter(user=user, is_active=True).first()
        return profile is not None and user.has_perm(permission)
