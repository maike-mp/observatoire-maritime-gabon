from django.apps import AppConfig


class MaritimeApiConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "maritime_api"
    verbose_name = "Observatoire Maritime & Matières Premières du Gabon"

    def ready(self):
        # Démarre automatiquement le récepteur WebSocket AISStream.io au lancement du serveur Django
        try:
            from .aisstream_worker import start_aisstream_background_worker
            start_aisstream_background_worker()
        except Exception:
            pass
