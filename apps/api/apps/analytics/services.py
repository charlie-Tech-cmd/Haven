from apps.analytics.models import AnalyticsEvent


def record_event(*, event_type, order=None, actor=None, amount_kobo=None, metadata=None):
    event = AnalyticsEvent(
        event_type=event_type,
        order=order,
        actor=actor,
        amount_kobo=amount_kobo,
        metadata=metadata or {},
    )
    event.full_clean()
    event.save()
    return event
