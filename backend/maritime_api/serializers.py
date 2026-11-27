from rest_framework import serializers
from .models import PortTerminal, AISVesselCall, CommodityTimeseries, MacroOfficialBenchmark


class PortTerminalSerializer(serializers.ModelSerializer):
    class Meta:
        model = PortTerminal
        fields = "__all__"


class AISVesselCallSerializer(serializers.ModelSerializer):
    class Meta:
        model = AISVesselCall
        fields = "__all__"


class CommodityTimeseriesSerializer(serializers.ModelSerializer):
    class Meta:
        model = CommodityTimeseries
        fields = "__all__"


class MacroOfficialBenchmarkSerializer(serializers.ModelSerializer):
    class Meta:
        model = MacroOfficialBenchmark
        fields = "__all__"

